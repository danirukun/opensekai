//! The avatar of a guest (guest rooms R44 to R51). The guest side seals the stored model of its character
//! and sends it to the relay. The host side takes the blob, opens it, checks it as a VRM import does, and
//! keeps the model as a memory asset. The model file never goes through the window.
use std::time::Duration;

use opensekai_contracts::{AppError, AssetFormat, AssetRecord, ErrorCode};
use opensekai_transport_spike::{open_avatar, seal_avatar};
use serde_json::{json, Value};

use crate::assets::{avatar_meta, guest_avatar_record, read_located, GUEST_AVATAR_MAX_BYTES};
use crate::service::ServicePorts;

/// The nonce and the tag that the seal adds to the model.
const SEAL_BYTES: u64 = 12 + 16;
/// A model of 256 MiB needs some minutes on a slow uplink.
const TRANSFER_TIMEOUT: Duration = Duration::from_secs(600);

/// The reply of one call, and the records that the session worker must learn.
pub struct AvatarReply {
    pub body: Value,
    pub added: Option<AssetRecord>,
    pub removed: Vec<String>,
}

impl AvatarReply {
    fn body(body: Value) -> Self {
        Self {
            body,
            added: None,
            removed: vec![],
        }
    }
}

fn fail(code: ErrorCode, message: &str) -> AppError {
    AppError {
        code,
        message: message.into(),
        ids: vec![],
    }
}

fn text<'a>(payload: &'a Value, key: &str) -> Result<&'a str, AppError> {
    payload
        .get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| fail(ErrorCode::InvalidInput, "Invalid avatar call"))
}

fn client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .timeout(TRANSFER_TIMEOUT)
        .build()
        .map_err(|_| fail(ErrorCode::Unavailable, "Relay call failed"))
}

/// The message for the guest when the relay did not take the avatar.
fn send_failure(status: u16) -> &'static str {
    match status {
        413 => "The avatar is too large for the relay",
        507 => "The relay is full. Try again later",
        403 | 404 => "You are not in the room",
        _ => "The relay did not take the avatar",
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|_| fail(ErrorCode::Unavailable, "Avatar step failed"))?
}

pub async fn guest_avatar(ports: &ServicePorts, action: &str, payload: &Value) -> Result<AvatarReply, AppError> {
    match action {
        // The facts for the consent of the guest: the name, the size, and the VRM meta with the license.
        "describe" => {
            let (path, record) = ports.asset_file(text(payload, "assetId")?)?;
            if record.format != AssetFormat::Vrm {
                return Err(fail(ErrorCode::InvalidInput, "Not an avatar"));
            }
            let meta = blocking(move || Ok(avatar_meta(&path))).await?;
            Ok(AvatarReply::body(json!({
                "name": record.name,
                "bytes": record.bytes,
                "tooLarge": record.bytes > GUEST_AVATAR_MAX_BYTES,
                "version": meta.as_ref().map(|(version, _)| *version),
                "meta": meta.map(|(_, meta)| meta),
            })))
        }
        // The guest seals the stored model of its character and gives it to the relay.
        "send" => {
            let url = crate::relay_https_rooms(text(payload, "url")?)?;
            let secret = text(payload, "participantSecret")?.to_string();
            let participant = text(payload, "participantId")?.to_string();
            // A memory asset has no file, so the model of another guest cannot go out here.
            let (path, record) = ports.asset_file(text(payload, "assetId")?)?;
            if record.format != AssetFormat::Vrm {
                return Err(fail(ErrorCode::InvalidInput, "Not an avatar"));
            }
            if record.bytes > GUEST_AVATAR_MAX_BYTES {
                return Err(fail(ErrorCode::InvalidInput, "The avatar is larger than 256 MB"));
            }
            let key = crate::pose::room_key().ok_or_else(|| fail(ErrorCode::Unavailable, "No room key"))?;
            let sealed = blocking(move || {
                let plain = read_located(&path, &record)?;
                Ok(seal_avatar(&key, &participant, &plain))
            })
            .await?;
            let bytes = sealed.len();
            let response = client()?
                .post(url)
                .header("content-type", "application/octet-stream")
                .header("x-participant-secret", secret)
                .body(sealed)
                .send()
                .await
                .map_err(|_| fail(ErrorCode::Unavailable, "Could not reach the relay"))?;
            let status = response.status().as_u16();
            if status != 200 {
                return Err(fail(ErrorCode::Unavailable, send_failure(status)));
            }
            let reply = response.json::<Value>().await.unwrap_or(Value::Null);
            Ok(AvatarReply::body(json!({ "sent": true, "bytes": bytes, "avatarId": reply.get("avatarId") })))
        }
        // The host takes the sealed avatar of one guest, opens it, checks it, and keeps it in memory.
        "take" => {
            let url = crate::relay_https_rooms(text(payload, "url")?)?;
            let participant = text(payload, "participantId")?.to_string();
            let body = json!({ "hostSecret": text(payload, "hostSecret")?, "participantId": participant });
            let key = crate::pose::room_key().ok_or_else(|| fail(ErrorCode::Unavailable, "No room key"))?;
            let mut response = client()?
                .post(url)
                .json(&body)
                .send()
                .await
                .map_err(|_| fail(ErrorCode::Unavailable, "Could not reach the relay"))?;
            if response.status().as_u16() != 200 {
                return Err(fail(ErrorCode::NotFound, "The relay does not have the avatar"));
            }
            // The relay is not trusted with the size: the read stops at the limit.
            let limit = (GUEST_AVATAR_MAX_BYTES + SEAL_BYTES) as usize;
            let mut sealed = Vec::new();
            while let Some(chunk) = response
                .chunk()
                .await
                .map_err(|_| fail(ErrorCode::Unavailable, "The avatar did not arrive"))?
            {
                if sealed.len() + chunk.len() > limit {
                    return Err(fail(ErrorCode::InvalidInput, "The avatar is too large"));
                }
                sealed.extend_from_slice(&chunk);
            }
            let (record, plain) = blocking(move || {
                let plain = open_avatar(&key, &participant, &sealed)
                    .ok_or_else(|| fail(ErrorCode::InvalidInput, "The avatar did not open"))?;
                drop(sealed);
                let record = guest_avatar_record(&plain, &participant)?;
                Ok((record, plain))
            })
            .await?;
            ports.put_guest_asset(record.clone(), plain);
            Ok(AvatarReply {
                body: json!({ "record": record }),
                added: Some(record),
                removed: vec![],
            })
        }
        // The guest of an avatar is gone, or took the avatar back: the bytes go.
        "drop" => {
            let ids: Vec<String> = payload
                .get("assetIds")
                .and_then(Value::as_array)
                .map(|list| list.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_default();
            let removed = ports.drop_guest_assets(Some(&ids));
            Ok(AvatarReply {
                body: json!({ "removed": removed }),
                added: None,
                removed,
            })
        }
        // The host has no room: it has no memory asset.
        "clear" => {
            let removed = ports.drop_guest_assets(None);
            Ok(AvatarReply {
                body: json!({ "removed": removed }),
                added: None,
                removed,
            })
        }
        _ => Err(fail(ErrorCode::InvalidInput, "Invalid avatar call")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_guest_reads_why_the_relay_did_not_take_the_avatar() {
        assert_eq!(send_failure(413), "The avatar is too large for the relay");
        assert_eq!(send_failure(507), "The relay is full. Try again later");
        assert_eq!(send_failure(403), "You are not in the room");
        assert_eq!(send_failure(500), "The relay did not take the avatar");
    }

    #[test]
    fn a_call_needs_each_text_value() {
        let payload = json!({ "assetId": "avatar_a", "empty": "", "number": 1 });
        assert_eq!(text(&payload, "assetId").unwrap(), "avatar_a");
        assert!(text(&payload, "empty").is_err());
        assert!(text(&payload, "number").is_err());
        assert!(text(&payload, "missing").is_err());
    }
}
