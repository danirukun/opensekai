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
            *lock() = Some(Link { identity, group, session: None });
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
            let plain = serde_json::to_vec(payload.get("frame").unwrap_or(&Value::Null)).map_err(|_| invalid("Invalid pose"))?;
            if plain.len() > 64 * 1024 {
                return Err(invalid("Pose is too large"));
            }
            let mut link = lock();
            let link = link.as_mut().ok_or_else(|| unavailable("Pose channel is closed"))?;
            let group = link.group.ok_or_else(|| unavailable("No room key"))?;
            let session = link.session.as_mut().ok_or_else(|| unavailable("Pose channel is closed"))?;
            session.send(&seal_pose(&group, &plain)).map_err(|_| unavailable("Pose send failed"))?;
            Ok(json!({ "sent": true }))
        }
        "take" => {
            let mut link = lock();
            let link = link.as_mut().ok_or_else(|| unavailable("Pose channel is closed"))?;
            let group = link.group.ok_or_else(|| unavailable("No room key"))?;
            let frames = link.session.as_mut().map(Session::drain_inbound).unwrap_or_default();
            let frames = frames
                .into_iter()
                .filter_map(|(bytes, _at)| open_pose(&group, &bytes))
                .filter_map(|plain| serde_json::from_slice::<Value>(&plain).ok())
                .collect::<Vec<_>>();
            Ok(json!({ "frames": frames }))
        }
        _ => Err(invalid("Invalid pose call")),
    }
}
