use std::time::Duration;

use serde_json::json;

use super::room_key::{open_pose, random_room_key, seal_pose, wrap_room_key, Identity};
use super::signal::Http;
use super::str0m_client::Session;

pub async fn connect_pose(base: &str, room_id: &str, secret: &str, routed: bool) -> Result<Session, String> {
    let http = Http::new(base);
    let offer = if routed { Session::offer_routed() } else { Session::offer() }?;
    let mid = offer.sdp.lines().find_map(|line| line.strip_prefix("a=mid:")).unwrap_or("0");
    let signal = http
        .signal(
            room_id,
            secret,
            &offer.sdp,
            &[json!({
                "candidate": offer.candidate,
                "sdpMid": mid,
                "sdpMLineIndex": 0
            })],
        )
        .await?;
    let answer = signal
        .get("description")
        .and_then(|value| value.get("sdp"))
        .and_then(|value| value.as_str())
        .ok_or("answer sdp")?
        .to_string();
    let remote = signal
        .get("candidates")
        .and_then(|value| value.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|item| item.get("candidate").and_then(|value| value.as_str()).map(str::to_string))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let mut session = Session::accept(offer, &answer, &remote)?;
    // A channel opens in 2 s or less. The caller tries again after a failure, so a long wait only makes the try late.
    if !session.wait_open(Duration::from_secs(8))? {
        return Err("pose channel did not open".to_string());
    }
    Ok(session)
}

pub async fn exchange_one_pose(base: &str, plain: &[u8]) -> Result<(), String> {
    let got = exchange_frames(base, &[plain.to_vec()], std::time::Duration::from_millis(16)).await?;
    if got < 1 {
        return Err("pose did not arrive".to_string());
    }
    Ok(())
}

pub async fn exchange_frames(base: &str, frames: &[Vec<u8>], gap: std::time::Duration) -> Result<usize, String> {
    let host_id = Identity::generate();
    let guest_id = Identity::generate();
    let group = random_room_key();
    let http = Http::new(base);
    let room = http
        .create_with_key("host", &b64(&host_id.public_bytes()))
        .await?;
    let knocked = http
        .knock_with_key(&room, "guest", &b64(&guest_id.public_bytes()))
        .await?;
    let guest_participant = knocked
        .get("participantId")
        .and_then(|value| value.as_str())
        .ok_or("participantId")?
        .to_string();
    let wait_secret = knocked
        .get("waitSecret")
        .and_then(|value| value.as_str())
        .ok_or("waitSecret")?
        .to_string();
    http.wrap(
        &room.room_id,
        &room.host_secret,
        &guest_participant,
        &b64(&wrap_room_key(&group, &guest_id.public_bytes())),
    )
    .await?;
    let secret = http
        .approve(&room.room_id, &room.host_secret, &guest_participant)
        .await?;
    let waited = http.wait(&room.room_id, &guest_participant, &wait_secret).await?;
    let wrapped = waited
        .get("wrappedKey")
        .and_then(|value| value.as_str())
        .ok_or("wrappedKey")?;
    let opened = guest_id
        .open_room_key(&openssl::base64::decode_block(wrapped).map_err(|err| err.to_string())?)
        .ok_or("unwrap")?;
    if opened != group {
        return Err("room key mismatch".to_string());
    }
    let routed = relay_is_routed(base);
    let mut host = connect_pose(base, &room.room_id, &room.participant_secret, routed).await?;
    let mut guest = connect_pose(base, &room.room_id, &secret, routed).await?;
    let mut left: Vec<Vec<u8>> = frames.to_vec();
    let take = |host: &mut Session, left: &mut Vec<Vec<u8>>| -> Result<(), String> {
        host.poll_once()?;
        for (bytes, _) in host.drain_inbound() {
            let Some(plain) = open_pose(&group, &bytes) else { continue };
            if let Some(index) = left.iter().position(|item| item == &plain) {
                left.remove(index);
            }
        }
        Ok(())
    };
    for plain in frames {
        guest.send(&seal_pose(&group, plain))?;
        guest.poll_once()?;
        take(&mut host, &mut left)?;
        if !gap.is_zero() {
            std::thread::sleep(gap);
        }
    }
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(3);
    while !left.is_empty() && std::time::Instant::now() < deadline {
        guest.poll_once()?;
        take(&mut host, &mut left)?;
        std::thread::sleep(std::time::Duration::from_millis(2));
    }
    Ok(frames.len() - left.len())
}

fn b64(bytes: &[u8]) -> String {
    openssl::base64::encode_block(bytes)
}

pub fn relay_is_routed(base: &str) -> bool {
    let host = base.trim_start_matches("https://").trim_start_matches("http://").split('/').next().unwrap_or("");
    let host = host.split(':').next().unwrap_or(host);
    !matches!(host, "localhost" | "127.0.0.1" | "::1")
}

#[cfg(test)]
mod tests {
    use super::*;

    // Real relay boundary: a guest that left and joined again must get a pose channel in the same room.
    #[tokio::test]
    async fn a_guest_joins_again_in_the_same_room_when_a_relay_is_set() {
        let Ok(base) = std::env::var("RELAY_URL") else {
            return;
        };
        let http = Http::new(&base);
        let routed = relay_is_routed(&base);
        let room = http.create("host").await.expect("room");
        let mut host = connect_pose(&base, &room.room_id, &room.participant_secret, routed).await.expect("host channel");
        for round in 1..=3 {
            let knocked = http.knock(&room, "guest").await.expect("knock");
            let id = knocked["participantId"].as_str().expect("participantId").to_string();
            let wait_secret = knocked["waitSecret"].as_str().expect("waitSecret").to_string();
            let secret = http.approve(&room.room_id, &room.host_secret, &id).await.expect("approve");
            // The first connection of the guest is lost, as after a failed try. The second try of the same guest must open.
            drop(connect_pose(&base, &room.room_id, &secret, routed).await);
            let mut guest = connect_pose(&base, &room.room_id, &secret, routed)
                .await
                .unwrap_or_else(|err| panic!("guest channel in round {round}: {err}"));
            // The guest sends poses for a moment, as the app does, and the host reads them.
            let mut got = 0;
            for _ in 0..60 {
                guest.send(b"pose").expect("send");
                guest.poll_once().expect("guest poll");
                host.poll_once().expect("host poll");
                got += host.drain_inbound().len();
                std::thread::sleep(Duration::from_millis(16));
            }
            assert!(got > 0, "no pose in round {round}");
            http.leave(&room.room_id, &id, &wait_secret).await.expect("leave");
            drop(guest);
        }
    }

    #[tokio::test]
    async fn one_guest_exchanges_a_pose_when_a_relay_is_set() {
        let Ok(base) = std::env::var("RELAY_URL") else {
            return;
        };
        exchange_one_pose(&base, b"pose-body").await.expect("pose exchange");
    }
}
