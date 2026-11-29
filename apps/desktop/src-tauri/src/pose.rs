use std::sync::{Mutex, Once};
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine};
use opensekai_contracts::{AppError, ErrorCode};
use opensekai_transport_spike::{
    connect_pose, open_pose, random_room_key, relay_is_routed, seal_pose, wrap_room_key, Identity, Session,
};
use serde_json::{json, Value};

struct Link {
    identity: Identity,
    group: Option<[u8; 32]>,
    session: Option<Session>,
    stats: PoseStats,
}

/// Counts of the pose channel since `prepare`, for the Debug part of the Collab panel.
#[derive(Default)]
struct PoseStats {
    /// Poses that the channel accepted, and their sealed size.
    tx_frames: u64,
    tx_bytes: u64,
    /// Poses that the channel did not accept: it was not open yet, or its buffer was full.
    tx_dropped: u64,
    /// Poses that came in and opened with the room key, and their sealed size.
    rx_frames: u64,
    rx_bytes: u64,
    /// Messages that did not open with the room key, or were not a pose.
    rx_rejected: u64,
}

static LINK: Mutex<Option<Link>> = Mutex::new(None);
static PUMP: Once = Once::new();

fn invalid(message: &str) -> AppError {
    AppError {
        code: ErrorCode::InvalidInput,
        message: message.into(),
        ids: vec![],
    }
}

fn unavailable(message: &str) -> AppError {
    AppError {
        code: ErrorCode::Unavailable,
        message: message.into(),
        ids: vec![],
    }
}

fn lock() -> std::sync::MutexGuard<'static, Option<Link>> {
    LINK.lock().unwrap_or_else(|err| err.into_inner())
}

/// The room key of the open room, for the seal of an avatar.
pub(crate) fn room_key() -> Option<[u8; 32]> {
    lock().as_ref().and_then(|link| link.group)
}

fn num3(value: &Value) -> Option<[f64; 3]> {
    let list = value.as_array()?;
    if list.len() != 3 {
        return None;
    }
    Some([list[0].as_f64()?, list[1].as_f64()?, list[2].as_f64()?])
}
fn num4(value: &Value) -> Option<[f64; 4]> {
    let list = value.as_array()?;
    if list.len() != 4 {
        return None;
    }
    Some([
        list[0].as_f64()?,
        list[1].as_f64()?,
        list[2].as_f64()?,
        list[3].as_f64()?,
    ])
}
fn guest_frame(frame: &Value) -> Result<crate::tracking::osc_out::GuestPoseFrame, AppError> {
    use opensekai_contracts::{VmcTransform, HUMANOID_BONES};
    let participant_id = frame
        .get("participantId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let sequence = frame.get("seq").and_then(Value::as_u64).unwrap_or(0);
    let send_at_ms = frame
        .get("sendAtMs")
        .and_then(Value::as_u64)
        .or_else(|| frame.get("sendAtMs").and_then(Value::as_f64).map(|n| n as u64))
        .unwrap_or(0);
    let root = frame.get("root").cloned().unwrap_or(Value::Null);
    let root = VmcTransform {
        position: root.get("position").and_then(num3).unwrap_or([0., 0., 0.]),
        rotation: root
            .get("rotation")
            .and_then(num4)
            .unwrap_or([0., 0., 0., 1.]),
    };
    let mut bones = std::collections::BTreeMap::new();
    if let Some(map) = frame.get("bones").and_then(Value::as_object) {
        for name in HUMANOID_BONES {
            let Some(bone) = map.get(name) else { continue };
            let Some(rotation) = bone.get("rotation").and_then(num4) else { continue };
            bones.insert(
                name.to_string(),
                VmcTransform {
                    position: bone.get("position").and_then(num3).unwrap_or([0., 0., 0.]),
                    rotation,
                },
            );
        }
    }
    let mut blends = std::collections::BTreeMap::new();
    if let Some(map) = frame.get("expressions").and_then(Value::as_object) {
        for (name, value) in map {
            let Some(weight) = value.as_f64() else { continue };
            if blends.len() == 64 {
                break;
            }
            blends.insert(name.clone(), weight);
        }
    }
    Ok(crate::tracking::osc_out::GuestPoseFrame {
        sequence: u32::try_from(sequence).unwrap_or(u32::MAX),
        send_at_ms,
        participant_id,
        root,
        bones,
        blends,
    })
}
fn frame_json(frame: &crate::tracking::osc_out::GuestPoseFrame) -> Value {
    let bone = |t: &opensekai_contracts::VmcTransform| {
        json!({ "rotation": t.rotation, "position": t.position })
    };
    let mut bones = serde_json::Map::new();
    for (name, transform) in &frame.bones {
        bones.insert(name.clone(), bone(transform));
    }
    let mut expressions = serde_json::Map::new();
    for (name, weight) in &frame.blends {
        expressions.insert(name.clone(), json!(weight));
    }
    json!({
        "participantId": frame.participant_id,
        "seq": frame.sequence,
        "sendAtMs": frame.send_at_ms,
        "bones": bones,
        "expressions": expressions,
        "root": bone(&frame.root),
    })
}
fn decode32(value: &str) -> Result<[u8; 32], AppError> {
    let bytes = STANDARD.decode(value).map_err(|_| invalid("Invalid key"))?;
    <[u8; 32]>::try_from(bytes.as_slice()).map_err(|_| invalid("Invalid key"))
}

pub async fn pose(action: &str, payload: &Value) -> Result<Value, AppError> {
    match action {
        "prepare" => {
            let identity = Identity::generate();
            let public_key = STANDARD.encode(identity.public_bytes());
            let host = payload.get("role").and_then(Value::as_str) == Some("host");
            let group = host.then(random_room_key);
            *lock() = Some(Link { identity, group, session: None, stats: PoseStats::default() });
            Ok(json!({ "publicKey": public_key }))
        }
        "wrap" => {
            let recipient = decode32(payload.get("publicKey").and_then(Value::as_str).unwrap_or(""))?;
            let mut link = lock();
            let link = link.as_mut().ok_or_else(|| unavailable("No room key"))?;
            let group = link.group.ok_or_else(|| unavailable("No room key"))?;
            Ok(json!({ "wrappedKey": STANDARD.encode(wrap_room_key(&group, &recipient)) }))
        }
        "unwrap" => {
            let wrapped = STANDARD
                .decode(payload.get("wrappedKey").and_then(Value::as_str).unwrap_or(""))
                .map_err(|_| invalid("Invalid wrap"))?;
            let mut link = lock();
            let link = link.as_mut().ok_or_else(|| unavailable("No identity"))?;
            let group = link.identity.open_room_key(&wrapped).ok_or_else(|| invalid("Invalid wrap"))?;
            link.group = Some(group);
            Ok(json!({ "ready": true }))
        }
        "connect" => {
            let base = payload.get("relayUrl").and_then(Value::as_str).unwrap_or("");
            let room_id = payload.get("roomId").and_then(Value::as_str).unwrap_or("");
            let secret = payload.get("participantSecret").and_then(Value::as_str).unwrap_or("");
            if base.is_empty() || room_id.is_empty() || secret.is_empty() {
                return Err(invalid("Invalid pose call"));
            }
            let routed = relay_is_routed(base);
            let session = connect_pose(base, room_id, secret, routed).await.map_err(|_| unavailable("Pose channel failed"))?;
            lock().as_mut().ok_or_else(|| unavailable("No identity"))?.session = Some(session);
            PUMP.call_once(|| {
                std::thread::spawn(|| loop {
                    if let Some(link) = lock().as_mut() {
                        if let Some(session) = link.session.as_mut() {
                            let _ = session.poll_once();
                        }
                    }
                    std::thread::sleep(Duration::from_millis(2));
                });
            });
            Ok(json!({ "open": true }))
        }
        "send" => {
            let frame = guest_frame(payload.get("frame").unwrap_or(&Value::Null))?;
            let plain = crate::tracking::osc_out::encode_guest_pose(&frame)?;
            if plain.len() > 64 * 1024 {
                return Err(invalid("Pose is too large"));
            }
            let mut link = lock();
            let link = link.as_mut().ok_or_else(|| unavailable("Pose channel is closed"))?;
            let group = link.group.ok_or_else(|| unavailable("No room key"))?;
            let session = link.session.as_mut().ok_or_else(|| unavailable("Pose channel is closed"))?;
            let sealed = seal_pose(&group, &plain);
            let accepted = session.send(&sealed).map_err(|_| unavailable("Pose send failed"))?;
            if accepted {
                link.stats.tx_frames += 1;
                link.stats.tx_bytes += sealed.len() as u64;
            } else {
                link.stats.tx_dropped += 1;
            }
            Ok(json!({ "sent": accepted }))
        }
        "take" => {
            let mut link = lock();
            let link = link.as_mut().ok_or_else(|| unavailable("Pose channel is closed"))?;
            let group = link.group.ok_or_else(|| unavailable("No room key"))?;
            let inbound = link.session.as_mut().map(Session::drain_inbound).unwrap_or_default();
            let mut frames = Vec::with_capacity(inbound.len());
            for (bytes, _at) in inbound {
                let pose = open_pose(&group, &bytes)
                    .and_then(|plain| crate::tracking::osc_out::decode_guest_pose(&plain).ok());
                match pose {
                    Some(frame) => {
                        link.stats.rx_frames += 1;
                        link.stats.rx_bytes += bytes.len() as u64;
                        frames.push(frame_json(&frame));
                    }
                    None => link.stats.rx_rejected += 1,
                }
            }
            Ok(json!({ "frames": frames }))
        }
        // The counts of the pose channel. `channel` is false before `connect` and after `close`.
        "stats" => {
            let link = lock();
            let stats = link.as_ref().map(|link| &link.stats);
            Ok(json!({
                "channel": link.as_ref().is_some_and(|link| link.session.is_some()),
                "roomKey": link.as_ref().is_some_and(|link| link.group.is_some()),
                "txFrames": stats.map_or(0, |s| s.tx_frames),
                "txBytes": stats.map_or(0, |s| s.tx_bytes),
                "txDropped": stats.map_or(0, |s| s.tx_dropped),
                "rxFrames": stats.map_or(0, |s| s.rx_frames),
                "rxBytes": stats.map_or(0, |s| s.rx_bytes),
                "rxRejected": stats.map_or(0, |s| s.rx_rejected),
            }))
        }
        // Leave, Stop hosting, and a room that ended: the channel, the identity, and the room key go.
        "close" => {
            *lock() = None;
            Ok(json!({ "closed": true }))
        }
        _ => Err(invalid("Invalid pose call")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn close_drops_the_identity_and_the_room_key() {
        tauri::async_runtime::block_on(async {
            let key = json!({ "publicKey": STANDARD.encode([7u8; 32]) });
            pose("prepare", &json!({ "role": "host" })).await.unwrap();
            assert!(pose("wrap", &key).await.is_ok());
            let stats = pose("stats", &json!({})).await.unwrap();
            assert_eq!(stats["channel"], false);
            assert_eq!(stats["roomKey"], true);
            assert_eq!(stats["txFrames"], 0);
            assert_eq!(stats["rxRejected"], 0);
            assert_eq!(pose("close", &json!({})).await.unwrap(), json!({ "closed": true }));
            assert_eq!(pose("stats", &json!({})).await.unwrap()["roomKey"], false);
            // After Leave or Stop hosting, no call can use the old room key.
            assert!(pose("wrap", &key).await.is_err());
            assert!(pose("take", &json!({})).await.is_err());
            // A second close is not an error: the room can end from the two sides at one time.
            assert!(pose("close", &json!({})).await.is_ok());
        });
    }
}
