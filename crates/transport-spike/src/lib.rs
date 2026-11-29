mod connect;
mod livekit;
mod measure;
mod metrics;
mod playout;
mod pose;
mod room_key;
mod signal;
mod str0m_client;

pub use connect::{connect_pose, exchange_frames, exchange_one_pose, relay_is_routed};
pub use room_key::{open_avatar, open_pose, random_room_key, seal_avatar, seal_pose, wrap_room_key, Identity};
pub use str0m_client::Session;

pub async fn run() -> i32 {
    let fly_run = std::env::var("SPIKE_PLACE").ok().as_deref() == Some("fly");
    let mut report = serde_json::json!({
        "place": if fly_run { "fly" } else { "loopback" },
        "adapter": "ex_webrtc",
        "fly": null,
        "macos": null,
        "windows": null,
        "livekitLinked": livekit::linked(),
        "livekit": null,
        "notes": if fly_run {
            serde_json::json!([
                "This run targets the Fly relay.",
                "macOS and Windows were not measured in this run.",
                "WebTransport and Cloudflare Realtime were not built."
            ])
        } else {
            serde_json::json!([
                "Fly, macOS, and Windows were not measured in this run.",
                "WebTransport and Cloudflare Realtime were not built."
            ])
        }
    });
    if let Ok(base) = std::env::var("RELAY_URL") {
        let hz: u32 = std::env::var("SPIKE_HZ")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(60);
        let seconds: u64 = std::env::var("SPIKE_SECONDS")
            .ok()
            .and_then(|v| v.parse().ok())
            .unwrap_or(2);
        let measured = measure::run(&base, hz, seconds).await;
        if let Some(object) = report.as_object_mut() {
            if let Some(measured) = measured.as_object() {
                for (key, value) in measured {
                    object.insert(key.clone(), value.clone());
                }
            }
        }
        if fly_run {
            if let Some(object) = report.as_object_mut() {
                object.insert("fly".to_string(), serde_json::json!("ams"));
            }
        }
    } else {
        if let Some(object) = report.as_object_mut() {
            object.insert("iceSuccess".to_string(), serde_json::Value::Null);
            object.insert(
                "notes".to_string(),
                serde_json::json!([
                    "RELAY_URL is unset, so the loopback session did not run.",
                    "Fly, macOS, and Windows were not measured in this run."
                ]),
            );
        }
    }
    println!(
        "{}",
        serde_json::to_string_pretty(&report).unwrap_or_else(|_| "{}".to_string())
    );
    0
}
