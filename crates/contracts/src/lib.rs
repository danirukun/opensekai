#![forbid(unsafe_code)]
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
pub type Id = String;
pub type Vec3 = [f64; 3];
pub type Quat = [f64; 4];
pub const MAX_DIAGNOSTICS_BYTES: usize = 2048;
pub const MAX_CLOCK_BYTES: usize = 2048;
pub const MAX_TRACKING_CLOCK_BYTES: usize = 65536;
pub const MAX_MESSAGE_BYTES: usize = 256 * 1024;
pub const MAX_CAPTURE_MESSAGE_BYTES: usize = 3 * 1024 * 1024;
pub const MAX_CAPTURE_PNG_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_SCREENSHOT_PNG_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_SCREENSHOT_MESSAGE_BYTES: usize = 12 * 1024 * 1024;
pub const SCREENSHOT_TIMEOUT_MS: u64 = 5000;
pub const MAX_CAMERAS: usize = 8;
pub const MAX_LIGHTS: usize = 32;
pub const MAX_LIT_LIGHTS: usize = 8;
pub const MAX_SHADOW_LIGHTS: usize = 2;
/// B34b R3. Keep in step with `LIGHT_BUDGET_MESSAGES` in `schema.ts`.
pub const LIGHT_BUDGET_LIGHTS_MESSAGE: &str = "Scene has the maximum of 32 lights";
pub const LIGHT_BUDGET_LIT_MESSAGE: &str = "Scene has the maximum of 8 lit lights";
pub const LIGHT_BUDGET_SHADOW_MESSAGE: &str = "Scene has the maximum of 2 shadow lights";
pub const MAX_HAZES: usize = 1;
pub const MAX_SNOWS: usize = 1;
pub const MAX_FPS_COUNTERS: usize = 1;
pub const MAX_SCREENS: usize = 16;
pub const MAX_WEB_SCREENS: usize = 4;
/// B29 R8. Keep in step with `LIMITS.videoScreens`.
pub const MAX_VIDEO_SCREENS: usize = 4;
/// The video limits of B29 R1. Keep in step with `VIDEO_LIMITS` in `packages/contracts/src/schema.ts`.
pub const MAX_VIDEO_SIDE: u32 = 4096;
pub const MAX_VIDEO_DURATION_MS: u64 = 14_400_000;
pub const MAX_VIDEO_BYTES: u64 = 256 * 1024 * 1024;
/// The image limits of B28 R1. Keep in step with `IMAGE_LIMITS` in `packages/contracts/src/schema.ts`.
pub const MAX_IMAGE_SIDE: u32 = 8192;
pub const MAX_IMAGE_AREA: u64 = 33_554_432;
pub const MAX_IMAGE_FRAMES: u32 = 4096;
pub const MAX_IMAGE_BYTES: u64 = 64 * 1024 * 1024;
macro_rules! object { ($name:ident { $($(#[$meta:meta])* $field:ident : $ty:ty),* $(,)? }) => {#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)] #[serde(rename_all="camelCase", deny_unknown_fields)] pub struct $name {$($(#[$meta])* pub $field: $ty),*}} }
macro_rules! strings { ($name:ident { $($variant:ident => $wire:literal),* $(,)? }) => {#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)] pub enum $name {$(#[serde(rename=$wire)] $variant),*}} }
mod tracking;
pub use tracking::*;
mod avatar_animation;
pub use avatar_animation::*;
mod devices;
pub use devices::*;
mod vmc_sender;
pub use vmc_sender::*;
mod youtube;
pub use youtube::*;
mod capture;
pub use capture::*;
mod physics;
pub use physics::*;
strings!(Backend { Webgpu=>"webgpu", Webgl2=>"webgl2" });
// Light scale R2: WebGPU timestamps on, or the WebGL 2 timer query extension.
strings!(GpuTimerSupport { Supported=>"supported", Unsupported=>"unsupported" });
strings!(Capability { Read=>"read", Edit=>"edit", Capture=>"capture", Benchmark=>"benchmark" });
strings!(Role { Publisher=>"publisher", Operator=>"operator", Renderer=>"renderer" });
strings!(ErrorCode { InvalidInput=>"INVALID_INPUT", Conflict=>"CONFLICT", Forbidden=>"FORBIDDEN", Unavailable=>"UNAVAILABLE", NotFound=>"NOT_FOUND", Unsupported=>"UNSUPPORTED", Timeout=>"TIMEOUT", RateLimited=>"RATE_LIMITED", Busy=>"BUSY", Cancelled=>"CANCELLED", VersionMismatch=>"VERSION_MISMATCH", StaleFrame=>"STALE_FRAME" });
strings!(RunState { Warming=>"warming", Measuring=>"measuring", Complete=>"complete", Cancelled=>"cancelled", Failed=>"failed" });
strings!(AssetFormat { Glb=>"glb", Vrm=>"vrm", Vrma=>"vrma", Fbx=>"fbx", Png=>"png", Jpeg=>"jpeg", Webp=>"webp", Gif=>"gif", Mp4=>"mp4", Webm=>"webm", Hdr=>"hdr" });
impl AssetFormat {
    pub fn is_image(&self) -> bool {
        matches!(self, Self::Png | Self::Jpeg | Self::Webp | Self::Gif)
    }
    pub fn is_video(&self) -> bool {
        matches!(self, Self::Mp4 | Self::Webm)
    }
    pub fn is_hdr(&self) -> bool {
        matches!(self, Self::Hdr)
    }
    pub fn is_animation(&self) -> bool {
        matches!(self, Self::Vrma | Self::Fbx)
    }
    /// The library file extension (B28 R2).
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Glb => "glb",
            Self::Vrm => "vrm",
            Self::Vrma => "vrma",
            Self::Fbx => "fbx",
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::Webp => "webp",
            Self::Gif => "gif",
            Self::Mp4 => "mp4",
            Self::Webm => "webm",
            Self::Hdr => "hdr",
        }
    }
    pub fn content_type(&self) -> &'static str {
        match self {
            Self::Glb | Self::Vrm | Self::Vrma => "model/gltf-binary",
            Self::Fbx => "application/octet-stream",
            Self::Png => "image/png",
            Self::Jpeg => "image/jpeg",
            Self::Webp => "image/webp",
            Self::Gif => "image/gif",
            Self::Mp4 => "video/mp4",
            Self::Webm => "video/webm",
            Self::Hdr => "image/vnd.radiance",
        }
    }
}
strings!(EvidenceKind { Capture=>"capture", Benchmark=>"benchmark" });
strings!(CapturePreset { DiagnosticV1=>"diagnostic_v1" });
strings!(FixtureId { SmokeV1=>"smoke_v1" });
strings!(ProfileId { WebgpuSmokeV1=>"webgpu_smoke_v1", Webgl2SmokeV1=>"webgl2_smoke_v1" });
strings!(QualityProfileId { PreviewV1=>"preview_v1", ProductionV1=>"production_v1", PerformanceV1=>"performance_v1" });
strings!(CameraAntiAliasing { None=>"none", Fxaa=>"fxaa" });
strings!(CameraSkyKind { None=>"none", Color=>"color", Image=>"image", Hdr=>"hdr" });
object!(CameraSky {
    kind: CameraSkyKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none", rename = "assetId")]
    asset_id: Option<Option<Id>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    intensity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    blurriness: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    ibl: Option<bool>
});
impl Validate for CameraSky {
    fn validate(&self) -> Result<(), AppError> {
        if self.kind == CameraSkyKind::Color {
            require(
                self.color.as_ref().is_some_and(|c| light_color_ok(c)),
                "invalid sky color",
            )?;
        }
        if self.kind == CameraSkyKind::Image || self.kind == CameraSkyKind::Hdr {
            require(
                self.asset_id.as_ref().is_some_and(|id| id.is_some()),
                "sky image/hdr requires assetId",
            )?;
        }
        if let Some(intensity) = self.intensity {
            require(within(intensity, 0., 2.), "invalid sky intensity")?;
        }
        if let Some(blurriness) = self.blurriness {
            require(within(blurriness, 0., 1.), "invalid sky blurriness")?;
        }
        Ok(())
    }
}
// Camera color grading, tone mapping, and bloom (CAM-06 slice 1).
strings!(CameraToneMapping { None=>"none", Aces=>"aces", Neutral=>"neutral" });
object!(CameraBloom {
    intensity: f64,
    threshold: f64,
    radius: f64
});
object!(CameraGrading {
    tone_mapping: CameraToneMapping,
    exposure: f64,
    brightness: f64,
    contrast: f64,
    vibrance: f64,
    tint: String,
    bloom: CameraBloom
});
// Camera effects (CAM-15, B37 R1). Each group is optional; a missing group is off.
object!(CameraLensDirt {
    /// Required, and null for no dirt (as the TypeScript schema).
    #[serde(deserialize_with = "nullable")]
    asset_id: Option<Id>,
    intensity: f64,
    threshold: f64
});
object!(CameraVignetting {
    enabled: bool,
    color: String,
    alpha: f64,
    fade_out: f64,
    blink: f64
});
object!(CameraNightVision {
    enabled: bool,
    color: String,
    alpha: f64
});
object!(CameraBlur {
    enabled: bool,
    intensity: f64
});
object!(CameraPixelate {
    enabled: bool,
    intensity: u16
});
// Look-stack effect groups (#343 R14-R17). Nested here, not a separate schema (D9), so they share
// one `setCameraEffects` patch with the B37 groups above.
object!(CameraDepthOfField {
    enabled: bool,
    high_quality: bool,
    focus_speed: f64
});
object!(CameraLensFlare {
    enabled: bool,
    high_quality: bool,
    threshold: f64,
    intensity: f64
});
object!(CameraAnamorphicFlare {
    enabled: bool,
    high_quality: bool,
    intensity: f64,
    spread: f64,
    vertical: bool
});
object!(CameraFilmGrain {
    enabled: bool,
    intensity: f64
});
object!(CameraEffects {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    lens_dirt: Option<CameraLensDirt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    vignetting: Option<CameraVignetting>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    night_vision: Option<CameraNightVision>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    blur: Option<CameraBlur>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pixelate: Option<CameraPixelate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    depth_of_field: Option<CameraDepthOfField>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    lens_flare: Option<CameraLensFlare>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    anamorphic_flare: Option<CameraAnamorphicFlare>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    film_grain: Option<CameraFilmGrain>
});
// Avatar lighting: rim, shade shadows, and environment fill for MToon avatars.
object!(AvatarLighting {
    rim_strength: f64,
    rim_width: f64,
    rim_tint: String,
    shadow_strength: f64,
    environment_fill: f64
});
strings!(LightType { Directional=>"directional", Point=>"point", Spot=>"spot", Ambient=>"ambient" });
strings!(MimeType { ImagePng=>"image/png" });
object!(AppError {code:ErrorCode,message:String,ids:Vec<Id>});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Reply<T> {
    Success(Success<T>),
    Failure(Failure),
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Success<T> {
    pub ok: bool,
    pub data: T,
}
object!(Failure {
    ok: bool,
    error: AppError
});
object!(Transform {
    position: Vec3,
    rotation: Quat,
    scale: Vec3
});
object!(EntityBase {
    id: Id,
    name: String,
    visible: bool,
    transform: Transform
});
// Physical camera lens (CAM-16, Task 2). Mirrors `lens-math.ts` and `LensSchema` in `schema.ts`.
strings!(SensorPreset { FullFrame=>"fullFrame", Super35=>"super35", ApsC=>"apsC", Mft=>"mft" });
impl SensorPreset {
    /// Sensor height in mm; mirrors `SENSOR_PRESETS` in `lens-math.ts`.
    fn height_mm(&self) -> f64 {
        match self {
            Self::FullFrame => 24.,
            Self::Super35 => 18.66,
            Self::ApsC => 15.6,
            Self::Mft => 13.,
        }
    }
}
const DEFAULT_LENS_F_STOP: f64 = 4.;
const DEFAULT_LENS_FOCUS_DISTANCE: f64 = 3.;
fn vertical_fov_degrees(focal_length_mm: f64, sensor_height_mm: f64) -> f64 {
    2. * (sensor_height_mm / 2. / focal_length_mm).atan() * (180. / std::f64::consts::PI)
}
fn focal_length_mm_from_vertical_fov(fov_degrees: f64, sensor_height_mm: f64) -> f64 {
    let clamped = fov_degrees.clamp(1., 179.);
    sensor_height_mm / 2. / ((clamped * (std::f64::consts::PI / 180.)) / 2.).tan()
}
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lens {
    pub focal_length_mm: f64,
    pub f_stop: f64,
    pub focus_distance: f64,
    pub autofocus: bool,
    pub sensor_preset: SensorPreset,
    pub fov_degrees: f64,
    pub near: f64,
    pub far: f64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LensFull {
    focal_length_mm: f64,
    f_stop: f64,
    focus_distance: f64,
    autofocus: bool,
    sensor_preset: SensorPreset,
    #[allow(dead_code)]
    fov_degrees: f64,
    near: f64,
    far: f64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LegacyLens {
    fov_degrees: f64,
    near: f64,
    far: f64,
}
impl From<LensFull> for Lens {
    // D12: fovDegrees always recomputes from the physical fields, so a stale readout cannot drift.
    fn from(l: LensFull) -> Self {
        Self {
            fov_degrees: vertical_fov_degrees(l.focal_length_mm, l.sensor_preset.height_mm()),
            focal_length_mm: l.focal_length_mm,
            f_stop: l.f_stop,
            focus_distance: l.focus_distance,
            autofocus: l.autofocus,
            sensor_preset: l.sensor_preset,
            near: l.near,
            far: l.far,
        }
    }
}
impl From<LegacyLens> for Lens {
    // D12: a legacy `{fovDegrees,near,far}` triple migrates once through Full Frame.
    fn from(l: LegacyLens) -> Self {
        let sensor_preset = SensorPreset::FullFrame;
        let focal_length_mm = focal_length_mm_from_vertical_fov(l.fov_degrees, sensor_preset.height_mm());
        Self {
            fov_degrees: vertical_fov_degrees(focal_length_mm, sensor_preset.height_mm()),
            focal_length_mm,
            f_stop: DEFAULT_LENS_F_STOP,
            focus_distance: DEFAULT_LENS_FOCUS_DISTANCE,
            autofocus: false,
            sensor_preset,
            near: l.near,
            far: l.far,
        }
    }
}
fn is_legacy_lens_shape(obj: &serde_json::Map<String, Value>) -> bool {
    obj.len() == 3 && obj.contains_key("fovDegrees") && obj.contains_key("near") && obj.contains_key("far")
}
impl<'de> serde::Deserialize<'de> for Lens {
    // Accepts a full physical lens or a legacy three-field lens (D12); either shape ends up full.
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        let value = Value::deserialize(deserializer)?;
        if let Some(obj) = value.as_object() {
            if is_legacy_lens_shape(obj) {
                let legacy: LegacyLens = serde_json::from_value(value).map_err(serde::de::Error::custom)?;
                return Ok(legacy.into());
            }
        }
        let full: LensFull = serde_json::from_value(value).map_err(serde::de::Error::custom)?;
        Ok(full.into())
    }
}
/// Expands a legacy lens JSON value to the full physical shape, leaving any other shape untouched
/// so `Lens`'s own deserialize and `Validate` report the real error. Keeps the `decode` round-trip
/// `shape` check (which requires the same key count on both sides) correct for legacy callers.
fn migrate_legacy_lens(value: &Value) -> Value {
    match value {
        Value::Object(o) => Value::Object(
            o.iter()
                .map(|(k, v)| (k.clone(), if k == "lens" { expand_legacy_lens_value(v) } else { migrate_legacy_lens(v) }))
                .collect(),
        ),
        Value::Array(a) => Value::Array(a.iter().map(migrate_legacy_lens).collect()),
        _ => value.clone(),
    }
}
fn expand_legacy_lens_value(lens_value: &Value) -> Value {
    if let Some(obj) = lens_value.as_object() {
        if is_legacy_lens_shape(obj) {
            if let Ok(legacy) = serde_json::from_value::<LegacyLens>(lens_value.clone()) {
                return serde_json::to_value(Lens::from(legacy)).expect("lens serializes");
            }
        }
    }
    migrate_legacy_lens(lens_value)
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum MeshSource {
    Box,
    Asset {
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
    },
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "camelCase", deny_unknown_fields)]
pub enum CameraNavigation {
    None,
    FreeLook {
        sensitivity: f64,
    },
    OrbitCharacter {
        sensitivity: f64,
        #[serde(rename = "targetId")]
        target_id: Option<Id>,
        #[serde(rename = "pivotOffset")]
        pivot_offset: Vec3,
    },
}
impl Validate for CameraNavigation {
    fn validate(&self) -> Result<(), AppError> {
        let sensitivity_ok = |s: &f64| s.is_finite() && (0.1..=10.).contains(s);
        match self {
            Self::None => Ok(()),
            Self::FreeLook { sensitivity } => {
                require(sensitivity_ok(sensitivity), "invalid camera sensitivity")
            }
            Self::OrbitCharacter {
                sensitivity,
                target_id,
                pivot_offset,
            } => {
                require(sensitivity_ok(sensitivity), "invalid camera sensitivity")?;
                require(
                    target_id.as_deref().is_none_or(id_text_ok),
                    "invalid camera target",
                )?;
                require(
                    pivot_offset
                        .iter()
                        .all(|n| n.is_finite() && (-1000. ..=1000.).contains(n)),
                    "invalid pivot offset",
                )
            }
        }
    }
}
object!(LightShadow {
    enabled: bool,
    intensity: f64,
    soft: bool,
    bias: f64,
    normal_bias: f64
});
// The full cone angle in degrees, as Warudo and Unity show it (B13 R1).
object!(LightCone {
    angle_degrees: f64,
    penumbra: f64
});
object!(LightBeam {
    enabled: bool,
    intensity: f64,
    softness: f64
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LightSettings {
    #[serde(rename = "type")]
    pub light_type: LightType,
    pub color: String,
    pub intensity: f64,
    pub range: f64,
    pub affect_characters: bool,
    pub affect_props: bool,
    pub affect_environment: bool,
    pub shadow: LightShadow,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cone: Option<LightCone>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub volumetric: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub beam: Option<LightBeam>,
}
impl LightSettings {
    /// B34b R1: a lit light has at least one affect flag on.
    pub fn is_lit(&self) -> bool {
        self.affect_characters || self.affect_props || self.affect_environment
    }
}
/// B34b R2: the first broken light limit, in the order lights, lit lights, shadow lights.
pub fn light_budget_error<'a>(
    lights: impl IntoIterator<Item = &'a LightSettings>,
) -> Option<&'static str> {
    let lights: Vec<_> = lights.into_iter().collect();
    if lights.len() > MAX_LIGHTS {
        Some(LIGHT_BUDGET_LIGHTS_MESSAGE)
    } else if lights.iter().filter(|l| l.is_lit()).count() > MAX_LIT_LIGHTS {
        Some(LIGHT_BUDGET_LIT_MESSAGE)
    } else if lights.iter().filter(|l| l.shadow.enabled).count() > MAX_SHADOW_LIGHTS {
        Some(LIGHT_BUDGET_SHADOW_MESSAGE)
    } else {
        None
    }
}
object!(HazeSettings {
    density: f64,
    smoke: f64,
    intensity: f64,
    drift: f64
});
object!(SnowSettings {
    rate: f64,
    fall_speed: f64,
    flake_size: f64,
    flutter: f64,
    wind_direction: f64,
    wind_speed: f64,
    build_up_seconds: f64,
    melt_seconds: f64,
    thickness: f64,
    settle_on_characters: bool,
    settle_on_props: bool,
    settle_on_environment: bool
});
strings!(FpsCounterCorner { TopLeft=>"topLeft", TopRight=>"topRight", BottomLeft=>"bottomLeft", BottomRight=>"bottomRight" });
// Size is in pixels of a 1080-pixel output (B19 R1).
object!(FpsCounterSettings {
    corner: FpsCounterCorner,
    size: u32,
    color: String
});
fn light_color_ok(color: &str) -> bool {
    color.len() == 7
        && color.starts_with('#')
        && color[1..]
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn within(n: f64, min: f64, max: f64) -> bool {
    n.is_finite() && (min..=max).contains(&n)
}
impl Validate for LightSettings {
    fn validate(&self) -> Result<(), AppError> {
        require(light_color_ok(&self.color), "invalid light color")?;
        require(
            within(self.intensity, 0., 1000.) && within(self.range, 0., 1000.),
            "invalid light",
        )?;
        require(
            within(self.shadow.intensity, 0., 1.)
                && within(self.shadow.bias, -0.01, 0.01)
                && within(self.shadow.normal_bias, 0., 1.),
            "invalid light shadow",
        )?;
        require(
            self.cone
                .as_ref()
                .is_none_or(|c| within(c.angle_degrees, 1., 170.) && within(c.penumbra, 0., 1.)),
            "invalid light cone",
        )?;
        require(
            self.light_type != LightType::Spot || self.cone.is_some(),
            "a spot light needs a cone",
        )?;
        require(
            self.light_type != LightType::Ambient || !self.shadow.enabled,
            "an ambient light has no shadow",
        )?;
        require(
            self.volumetric != Some(true)
                || matches!(self.light_type, LightType::Point | LightType::Spot),
            "only point and spot lights scatter in haze",
        )?;
        require(
            self.beam
                .as_ref()
                .is_none_or(|b| within(b.intensity, 0., 4.) && within(b.softness, 0., 1.)),
            "invalid light beam",
        )?;
        require(
            self.beam.as_ref().is_none_or(|b| !b.enabled) || self.light_type == LightType::Spot,
            "only a spot light has a beam",
        )
    }
}
impl Validate for CameraGrading {
    fn validate(&self) -> Result<(), AppError> {
        require(
            within(self.exposure, -4., 4.)
                && within(self.brightness, -1., 1.)
                && within(self.contrast, -1., 1.)
                && within(self.vibrance, -1., 1.)
                && light_color_ok(&self.tint)
                && within(self.bloom.intensity, 0., 4.)
                && within(self.bloom.threshold, 0., 4.)
                && within(self.bloom.radius, 0., 1.),
            "invalid camera grading",
        )
    }
}
impl Validate for CameraEffects {
    fn validate(&self) -> Result<(), AppError> {
        let dirt = self.lens_dirt.as_ref().is_none_or(|d| {
            d.asset_id
                .as_ref()
                .is_none_or(|id| !id.is_empty() && id.chars().count() <= 256)
                && within(d.intensity, 0., 1.)
                && within(d.threshold, 0., 1.)
        });
        let vignetting = self.vignetting.as_ref().is_none_or(|v| {
            light_color_ok(&v.color)
                && within(v.alpha, 0., 1.)
                && within(v.fade_out, 0., 1.)
                && within(v.blink, 0., 1.)
        });
        let night_vision = self
            .night_vision
            .as_ref()
            .is_none_or(|n| light_color_ok(&n.color) && within(n.alpha, 0., 1.));
        let blur = self
            .blur
            .as_ref()
            .is_none_or(|b| within(b.intensity, 0., 4.));
        let pixelate = self
            .pixelate
            .as_ref()
            .is_none_or(|p| (1..=256).contains(&p.intensity));
        let depth_of_field = self
            .depth_of_field
            .as_ref()
            .is_none_or(|d| within(d.focus_speed, 0., 1.));
        let lens_flare = self
            .lens_flare
            .as_ref()
            .is_none_or(|l| within(l.threshold, 0., 1.) && within(l.intensity, 0., 4.));
        let anamorphic_flare = self
            .anamorphic_flare
            .as_ref()
            .is_none_or(|a| within(a.intensity, 0., 1.) && within(a.spread, 0., 1.));
        let film_grain = self
            .film_grain
            .as_ref()
            .is_none_or(|f| within(f.intensity, 0., 1.));
        require(
            dirt && vignetting
                && night_vision
                && blur
                && pixelate
                && depth_of_field
                && lens_flare
                && anamorphic_flare
                && film_grain,
            "invalid camera effects",
        )
    }
}
impl Validate for AvatarLighting {
    fn validate(&self) -> Result<(), AppError> {
        require(
            within(self.rim_strength, 0., 2.)
                && within(self.rim_width, 0., 1.)
                && light_color_ok(&self.rim_tint)
                && within(self.shadow_strength, 0., 1.)
                && within(self.environment_fill, 0., 2.),
            "invalid avatar lighting",
        )
    }
}
impl Validate for HazeSettings {
    fn validate(&self) -> Result<(), AppError> {
        require(
            within(self.density, 0., 2.)
                && within(self.smoke, 0., 3.)
                && within(self.intensity, 0., 4.)
                && within(self.drift, 0., 2.),
            "invalid haze",
        )
    }
}
impl Validate for SnowSettings {
    fn validate(&self) -> Result<(), AppError> {
        require(
            within(self.rate, 0., 1.)
                && within(self.fall_speed, 0.2, 3.)
                && within(self.flake_size, 0.5, 2.)
                && within(self.flutter, 0., 2.)
                && within(self.wind_direction, 0., 360.)
                && within(self.wind_speed, 0., 5.)
                && within(self.build_up_seconds, 5., 600.)
                && within(self.melt_seconds, 5., 600.)
                && within(self.thickness, 0., 0.05),
            "invalid snow",
        )
    }
}
impl Validate for FpsCounterSettings {
    fn validate(&self) -> Result<(), AppError> {
        require(light_color_ok(&self.color), "invalid fps counter color")?;
        require((8..=128).contains(&self.size), "invalid fps counter size")
    }
}
fn reflections_intensity_ok(n: f64) -> bool {
    n.is_finite() && (0. ..=2.).contains(&n)
}
/// B31 adds capture members.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum ScreenContent {
    Image {
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
    },
    Web {
        url: Option<String>,
        width: u32,
        height: u32,
        #[serde(rename = "onTop")]
        on_top: bool,
    },
    Video {
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
        #[serde(rename = "autoPlay")]
        auto_play: bool,
        #[serde(rename = "loop")]
        looped: bool,
        volume: f64,
    },
    /// B31 R2: a live capture of one display or one window.
    Capture {
        target: CaptureTarget,
        source: Option<CaptureSource>,
        cursor: bool,
    },
}
/// The page settings of a web screen (B30 R1); `setScreenWeb` carries them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WebScreen {
    pub url: Option<String>,
    pub width: u32,
    pub height: u32,
    #[serde(rename = "onTop")]
    pub on_top: bool,
}
fn web_screen_ok(url: Option<&str>, width: u32, height: u32) -> bool {
    (64..=3840).contains(&width)
        && (64..=2160).contains(&height)
        && url.is_none_or(is_web_screen_url)
}
impl Validate for WebScreen {
    fn validate(&self) -> Result<(), AppError> {
        require(
            web_screen_ok(self.url.as_deref(), self.width, self.height),
            "invalid web screen",
        )
    }
}
impl Validate for ScreenContent {
    fn validate(&self) -> Result<(), AppError> {
        match self {
            Self::Image { .. } => Ok(()),
            Self::Web {
                url, width, height, ..
            } => require(
                web_screen_ok(url.as_deref(), *width, *height),
                "invalid web screen",
            ),
            Self::Video { volume, .. } => {
                require(screen_volume_ok(*volume), "invalid screen volume")
            }
            Self::Capture { target, source, .. } => capture_ok(target, source.as_ref()),
        }
    }
}
fn private_ipv4(ip: std::net::Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    a == 0
        || a == 10
        || a == 127
        || (a == 169 && b == 254)
        || (a == 172 && (16..32).contains(&b))
        || (a == 192 && b == 168)
        || (a == 100 && (64..128).contains(&b))
}
fn private_ipv6(ip: std::net::Ipv6Addr) -> bool {
    let first = ip.segments()[0];
    ip.is_unspecified()
        || ip.is_loopback()
        || (first & 0xfe00) == 0xfc00
        || (first & 0xffc0) == 0xfe80
        || ip.to_ipv4_mapped().is_some_and(private_ipv4)
}
/// The web screen URL rule (B30 R2). `isWebScreenUrl` in `packages/contracts` is the same rule;
/// `fixtures/protocol/web-urls.json` pins both.
pub fn is_web_screen_url(value: &str) -> bool {
    if !(12..=2048).contains(&value.len())
        || !value.bytes().all(|b| (0x21..=0x7e).contains(&b))
        || !value.starts_with("https://")
        || value[8..].starts_with('/')
    {
        return false;
    }
    let Ok(parsed) = url::Url::parse(value) else {
        return false;
    };
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    match parsed.host() {
        Some(url::Host::Domain(name)) => {
            let name = name.trim_end_matches('.');
            !name.is_empty()
                && name != "localhost"
                && !name.ends_with(".localhost")
                && !name.ends_with(".local")
        }
        Some(url::Host::Ipv4(ip)) => !private_ipv4(ip),
        Some(url::Host::Ipv6(ip)) => !private_ipv6(ip),
        None => false,
    }
}
/// The saved video settings of `setScreenVideo` (B29 R9).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ScreenVideo {
    pub asset_id: Option<Id>,
    pub auto_play: bool,
    #[serde(rename = "loop")]
    pub looped: bool,
    pub volume: f64,
}
fn screen_volume_ok(volume: f64) -> bool {
    volume.is_finite() && (0. ..=1.).contains(&volume)
}
strings!(ScreenVideoAction { Play=>"play", Pause=>"pause", Restart=>"restart" });
object!(ScreenPlayback {
    entity_id: Id,
    playing: bool,
    position_ms: u64
});
// B43 R1: the session-owned spring reset count of each avatar that had a teleport.
object!(SpringReset {
    avatar_id: Id,
    count: u64
});
// Snow cover R5: the session-owned cover of the snow entity.
object!(SnowCover {
    entity_id: Id,
    cover: f64
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum SceneEntity {
    Mesh {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        source: MeshSource,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        materials: Option<Box<BTreeMap<String, MaterialValues>>>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "present"
        )]
        physics: Option<MeshPhysics>,
    },
    Avatar {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tracking: Option<AvatarTracking>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            rename = "idleAnimation"
        )]
        idle_animation: Option<AvatarIdle>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        animation: Option<Box<AvatarAnimation>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        expressions: Option<BTreeMap<String, ExpressionSettings>>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            rename = "hiddenMeshes"
        )]
        hidden_meshes: Option<Vec<String>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        lighting: Option<Box<AvatarLighting>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        materials: Option<Box<BTreeMap<String, MaterialValues>>>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "present"
        )]
        physics: Option<AvatarPhysics>,
    },
    Tracking {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        config: TrackingConfig,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        smoothing: Option<TrackingSmoothing>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        calibration: Option<Box<TrackingCalibration>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mapping: Option<Box<TrackingMapping>>,
        generation: u64,
    },
    Environment {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            rename = "reflectionsIntensity"
        )]
        reflections_intensity: Option<f64>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            rename = "allowLightsToAffectCharacters"
        )]
        allow_lights_to_affect_characters: Option<bool>,
    },
    Light {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        light: LightSettings,
    },
    Haze {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        haze: HazeSettings,
    },
    Snow {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        snow: SnowSettings,
    },
    FpsCounter {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        #[serde(rename = "fpsCounter")]
        fps_counter: FpsCounterSettings,
    },
    VmcSender {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        #[serde(rename = "vmcSender")]
        vmc_sender: VmcSenderSettings,
    },
    Screen {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        content: ScreenContent,
    },
    Camera {
        id: Id,
        name: String,
        visible: bool,
        transform: Transform,
        lens: Lens,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            rename = "renderEnvironment"
        )]
        render_environment: Option<bool>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            rename = "antiAliasing"
        )]
        anti_aliasing: Option<CameraAntiAliasing>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        grading: Option<CameraGrading>,
        // Boxed: the group is large and most cameras do not have it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        effects: Option<Box<CameraEffects>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        navigation: Option<CameraNavigation>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sky: Option<CameraSky>,
    },
}
impl SceneEntity {
    pub fn id(&self) -> &str {
        match self {
            Self::Mesh { id, .. }
            | Self::Avatar { id, .. }
            | Self::Environment { id, .. }
            | Self::Camera { id, .. }
            | Self::Light { id, .. }
            | Self::Haze { id, .. }
            | Self::Snow { id, .. }
            | Self::FpsCounter { id, .. }
            | Self::VmcSender { id, .. }
            | Self::Screen { id, .. }
            | Self::Tracking { id, .. } => id,
        }
    }
    pub fn is_video_screen(&self) -> bool {
        matches!(
            self,
            Self::Screen {
                content: ScreenContent::Video { .. },
                ..
            }
        )
    }
    pub fn is_capture_screen(&self) -> bool {
        matches!(
            self,
            Self::Screen {
                content: ScreenContent::Capture { .. },
                ..
            }
        )
    }
    pub fn transform(&self) -> &Transform {
        match self {
            Self::Mesh { transform, .. }
            | Self::Avatar { transform, .. }
            | Self::Environment { transform, .. }
            | Self::Camera { transform, .. }
            | Self::Light { transform, .. }
            | Self::Haze { transform, .. }
            | Self::Snow { transform, .. }
            | Self::FpsCounter { transform, .. }
            | Self::VmcSender { transform, .. }
            | Self::Screen { transform, .. }
            | Self::Tracking { transform, .. } => transform,
        }
    }
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OutputSpec {
    pub id: Id,
    pub camera_id: Id,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    /// A missing value means 1. `null` is rejected, as the TypeScript schema does (B22 R1).
    #[serde(
        default,
        deserialize_with = "present_f64",
        skip_serializing_if = "Option::is_none"
    )]
    pub render_scale: Option<f64>,
}
fn present_f64<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Option<f64>, D::Error> {
    f64::deserialize(deserializer).map(Some)
}
/// The `output_main` formats of B22 R1. Each size is 16:9 and at most 1920 x 1080.
pub const OUTPUT_SIZES: [(u32, u32); 4] = [(1920, 1080), (1600, 900), (1280, 720), (960, 540)];
pub const OUTPUT_FRAME_LIMITS: [u32; 2] = [30, 60];
pub const OUTPUT_RENDER_SCALES: [f64; 3] = [0.5, 0.75, 1.0];
fn output_format_ok(width: u32, height: u32, fps: u32, render_scale: f64) -> bool {
    OUTPUT_SIZES.contains(&(width, height))
        && OUTPUT_FRAME_LIMITS.contains(&fps)
        && OUTPUT_RENDER_SCALES.contains(&render_scale)
}
impl OutputSpec {
    pub fn is_default_format(&self) -> bool {
        self.width == 1920
            && self.height == 1080
            && self.fps == 60
            && self.render_scale.unwrap_or(1.0) == 1.0
    }
    fn format_ok(&self) -> bool {
        output_format_ok(
            self.width,
            self.height,
            self.fps,
            self.render_scale.unwrap_or(1.0),
        )
    }
}
object!(SceneView {schema_version:u32,scene_id:Id,revision:u64,entities:Vec<SceneEntity>,outputs:Vec<OutputSpec>});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum PatchOp {
    CreateEntity {
        entity: SceneEntity,
    },
    RenameEntity {
        #[serde(rename = "entityId")]
        entity_id: Id,
        name: String,
    },
    RemoveEntity {
        #[serde(rename = "entityId")]
        entity_id: Id,
    },
    SetCameraLens {
        #[serde(rename = "entityId")]
        entity_id: Id,
        lens: Lens,
    },
    SetAvatarIdle {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "idleAnimation")]
        idle_animation: AvatarIdle,
    },
    SetAvatarAnimation {
        #[serde(rename = "entityId")]
        entity_id: Id,
        animation: AvatarAnimation,
    },
    SetAvatarTracking {
        #[serde(rename = "entityId")]
        entity_id: Id,
        tracking: AvatarTracking,
    },
    SetAvatarModel {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
    },
    SetEnvironmentModel {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
    },
    SetMeshModel {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
    },
    SetScreenImage {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "assetId")]
        asset_id: Option<Id>,
    },
    SetScreenWeb {
        #[serde(rename = "entityId")]
        entity_id: Id,
        web: WebScreen,
    },
    SetScreenVideo {
        #[serde(rename = "entityId")]
        entity_id: Id,
        video: ScreenVideo,
    },
    SetScreenCapture {
        #[serde(rename = "entityId")]
        entity_id: Id,
        capture: ScreenCapture,
    },
    /// Runtime only (B29 R10): the session never commits it.
    ControlScreenVideo {
        #[serde(rename = "entityId")]
        entity_id: Id,
        action: ScreenVideoAction,
    },
    SetEnvironmentReflections {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "reflectionsIntensity")]
        reflections_intensity: f64,
    },
    SetEnvironmentLighting {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "allowLightsToAffectCharacters")]
        allow_lights_to_affect_characters: bool,
    },
    SetLight {
        #[serde(rename = "entityId")]
        entity_id: Id,
        light: LightSettings,
    },
    SetHaze {
        #[serde(rename = "entityId")]
        entity_id: Id,
        haze: HazeSettings,
    },
    SetSnow {
        #[serde(rename = "entityId")]
        entity_id: Id,
        snow: SnowSettings,
    },
    SetFpsCounter {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "fpsCounter")]
        fps_counter: FpsCounterSettings,
    },
    SetOutputFormat {
        #[serde(rename = "outputId")]
        output_id: Id,
        width: u32,
        height: u32,
        fps: u32,
        #[serde(rename = "renderScale")]
        render_scale: f64,
    },
    SetVmcSender {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "vmcSender")]
        vmc_sender: VmcSenderSettings,
    },
    SetCameraRenderEnvironment {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "renderEnvironment")]
        render_environment: bool,
    },
    SetCameraAntiAliasing {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "antiAliasing")]
        anti_aliasing: CameraAntiAliasing,
    },
    SetCameraGrading {
        #[serde(rename = "entityId")]
        entity_id: Id,
        grading: Option<CameraGrading>,
    },
    SetCameraEffects {
        #[serde(rename = "entityId")]
        entity_id: Id,
        /// Required; null removes the group.
        #[serde(deserialize_with = "nullable")]
        effects: Option<Box<CameraEffects>>,
    },
    SetCameraNavigation {
        #[serde(rename = "entityId")]
        entity_id: Id,
        navigation: CameraNavigation,
    },
    SetCameraSky {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(deserialize_with = "nullable")]
        sky: Option<CameraSky>,
    },
    SetAvatarExpression {
        #[serde(rename = "entityId")]
        entity_id: Id,
        name: String,
        settings: Option<ExpressionSettings>,
    },
    SetHiddenMeshes {
        #[serde(rename = "entityId")]
        entity_id: Id,
        #[serde(rename = "hiddenMeshes")]
        hidden_meshes: Vec<String>,
    },
    SetMaterialValues {
        #[serde(rename = "entityId")]
        entity_id: Id,
        materials: BTreeMap<String, MaterialValues>,
    },
    SetAvatarLighting {
        #[serde(rename = "entityId")]
        entity_id: Id,
        lighting: Option<Box<AvatarLighting>>,
    },
    SetMeshPhysics {
        #[serde(rename = "entityId")]
        entity_id: Id,
        /// Required; null removes the group.
        #[serde(deserialize_with = "nullable")]
        physics: Option<MeshPhysics>,
    },
    SetAvatarPhysics {
        #[serde(rename = "entityId")]
        entity_id: Id,
        /// Required; null removes the group.
        #[serde(deserialize_with = "nullable")]
        physics: Option<AvatarPhysics>,
    },
    SetTrackingSmoothing {
        #[serde(rename = "entityId")]
        entity_id: Id,
        smoothing: TrackingSmoothing,
    },
    SetTrackingConfig {
        #[serde(rename = "entityId")]
        entity_id: Id,
        config: TrackingConfig,
    },
    CalibrateTracking {
        #[serde(rename = "entityId")]
        entity_id: Id,
    },
    FitBlendShapeRanges {
        #[serde(rename = "entityId")]
        entity_id: Id,
        neutral: BTreeMap<String, f64>,
    },
    SetTrackingCalibration {
        #[serde(rename = "entityId")]
        entity_id: Id,
        calibration: Option<TrackingCalibration>,
    },
    SetTrackingMapping {
        #[serde(rename = "entityId")]
        entity_id: Id,
        mapping: TrackingMapping,
    },
    SetTransform {
        #[serde(rename = "entityId")]
        entity_id: Id,
        transform: Transform,
    },
    SetVisibility {
        #[serde(rename = "entityId")]
        entity_id: Id,
        visible: bool,
    },
}
object!(ScenePatch {scene_id:Id,expected_revision:u64,operations:Vec<PatchOp>});
object!(AssetCredits {
    title: Option<String>,
    author: Option<String>,
    license: Option<String>,
    source_url: Option<String>
});
object!(AssetCatalog {
    description: Option<String>,
    tags: Vec<String>
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetRecord {
    pub id: Id,
    pub format: AssetFormat,
    pub sha256: String,
    pub bytes: u64,
    pub source_url: Option<String>,
    pub license_label: String,
    pub importer_version: u32,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub credits: Option<AssetCredits>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog: Option<AssetCatalog>,
    pub expressions: Vec<AssetExpression>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eye_bones: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rig: Option<AvatarRig>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub meshes: Option<Vec<AssetMesh>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub materials: Option<Vec<AssetMaterial>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bounds: Option<AssetBounds>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<AssetImage>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub video: Option<AssetVideo>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub animation: Option<AssetAnimation>,
}
/// Physics slice 1 R1: the box around a model at rest, in the frame of the file, in metres.
/// Keep in step with `BOUNDS_LIMIT` in `packages/contracts/src/schema.ts`.
pub const BOUNDS_LIMIT: f64 = 10_000.;
object!(AssetBounds {
    min: Vec3,
    max: Vec3
});
impl AssetBounds {
    pub fn is_valid(&self) -> bool {
        let in_range = |v: &Vec3| v.iter().all(|n| n.is_finite() && n.abs() <= BOUNDS_LIMIT);
        in_range(&self.min)
            && in_range(&self.max)
            && self.min.iter().zip(&self.max).all(|(min, max)| min <= max)
    }
}
object!(AssetImage {
    width: u32,
    height: u32,
    frames: u32
});
pub const MAX_ANIMATION_DURATION_MS: u64 = 600_000;
pub const MAX_ANIMATION_BONES: usize = 64;
pub const MAX_ANIMATION_KEYS: usize = 4096;
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetAnimationTrack {
    pub times: Vec<f64>,
    pub rotations: Vec<f64>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetAnimation {
    pub duration_ms: u64,
    pub bones: std::collections::BTreeMap<String, AssetAnimationTrack>,
}
impl AssetAnimation {
    pub fn is_valid(&self) -> bool {
        if !(1..=MAX_ANIMATION_DURATION_MS).contains(&self.duration_ms) {
            return false;
        }
        let count = self.bones.len();
        if !(1..=MAX_ANIMATION_BONES).contains(&count) {
            return false;
        }
        self.bones.iter().all(|(name, track)| {
            crate::tracking::HUMANOID_BONES.iter().any(|bone| bone == name)
                && track_ok(track)
        })
    }
}
fn track_ok(track: &AssetAnimationTrack) -> bool {
    let keys = track.times.len();
    if !(1..=MAX_ANIMATION_KEYS).contains(&keys) || track.rotations.len() != keys * 4 {
        return false;
    }
    for i in 1..keys {
        if !(track.times[i].is_finite()
            && track.times[i - 1].is_finite()
            && track.times[i] >= track.times[i - 1]
            && track.times[i - 1] >= 0.0)
        {
            return false;
        }
    }
    if keys > 0 && !(track.times[0].is_finite() && track.times[0] >= 0.0) {
        return false;
    }
    for i in 0..keys {
        let o = i * 4;
        let (x, y, z, w) = (
            track.rotations[o],
            track.rotations[o + 1],
            track.rotations[o + 2],
            track.rotations[o + 3],
        );
        if !(x.is_finite() && y.is_finite() && z.is_finite() && w.is_finite()) {
            return false;
        }
        let len = (x * x + y * y + z * z + w * w).sqrt();
        if (len - 1.0).abs() > 0.001 {
            return false;
        }
    }
    true
}
impl AssetImage {
    pub fn size_ok(width: u32, height: u32) -> bool {
        (1..=MAX_IMAGE_SIDE).contains(&width)
            && (1..=MAX_IMAGE_SIDE).contains(&height)
            && u64::from(width) * u64::from(height) <= MAX_IMAGE_AREA
    }
}
strings!(VideoCodec { H264=>"h264", Hevc=>"hevc", Vp8=>"vp8", Vp9=>"vp9", Av1=>"av1" });
strings!(VideoAudioCodec { Aac=>"aac", Mp3=>"mp3", Opus=>"opus", Vorbis=>"vorbis" });
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetVideo {
    pub width: u32,
    pub height: u32,
    pub duration_ms: u64,
    pub video_codec: VideoCodec,
    /// Required, and null for a video without audio (as `AssetVideoSchema`).
    #[serde(deserialize_with = "nullable")]
    pub audio_codec: Option<VideoAudioCodec>,
    pub alpha: bool,
}
fn nullable<'de, D: serde::Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    Option::<T>::deserialize(deserializer)
}
impl AssetVideo {
    /// B29 R1: the size, duration, and codec rules of one container.
    pub fn ok_for(&self, format: &AssetFormat) -> bool {
        let size = (1..=MAX_VIDEO_SIDE).contains(&self.width)
            && (1..=MAX_VIDEO_SIDE).contains(&self.height)
            && (1..=MAX_VIDEO_DURATION_MS).contains(&self.duration_ms);
        let codecs = match format {
            AssetFormat::Mp4 => {
                matches!(
                    self.video_codec,
                    VideoCodec::H264 | VideoCodec::Hevc | VideoCodec::Av1
                ) && !matches!(self.audio_codec, Some(VideoAudioCodec::Vorbis))
                    && !self.alpha
            }
            AssetFormat::Webm => {
                matches!(
                    self.video_codec,
                    VideoCodec::Vp8 | VideoCodec::Vp9 | VideoCodec::Av1
                ) && matches!(
                    self.audio_codec,
                    None | Some(VideoAudioCodec::Opus) | Some(VideoAudioCodec::Vorbis)
                ) && (!self.alpha || self.video_codec != VideoCodec::Av1)
            }
            _ => false,
        };
        size && codecs
    }
}
object!(AssetMesh {
    node: u32,
    name: String
});
object!(MeshView {
    name: String,
    hidden: bool
});
object!(MeshList {
    meshes: Vec<MeshView>,
    unknown: Vec<String>
});
object!(MeshListParams { avatar_id: Id });
/// The mesh limits of B26. Keep in step with `packages/contracts/src/meshes.ts`.
pub const MAX_MESHES: usize = 256;
pub const MAX_MESH_NAME: usize = 128;
pub fn mesh_name_ok(name: &str) -> bool {
    (1..=MAX_MESH_NAME).contains(&name.encode_utf16().count())
}
/// A list of at most 256 unique mesh names.
pub fn mesh_names_ok<'a>(names: impl IntoIterator<Item = &'a String>) -> bool {
    let mut seen = HashSet::new();
    let mut count = 0;
    names.into_iter().all(|name| {
        count += 1;
        count <= MAX_MESHES && mesh_name_ok(name) && seen.insert(name.as_str())
    })
}
impl Validate for MeshList {
    fn validate(&self) -> Result<(), AppError> {
        require(
            mesh_names_ok(self.meshes.iter().map(|m| &m.name)) && mesh_names_ok(&self.unknown),
            "invalid mesh list",
        )
    }
}
// The material list of B38 R13–R14. Keep in step with `packages/contracts/src/material-parameters.ts`.
pub const MAX_MATERIALS: usize = 256;
pub const MAX_MATERIAL_NAME: usize = 64;
strings!(MaterialProfile { Mtoon=>"mtoon", Pbr=>"pbr", Unlit=>"unlit", Liltoon=>"liltoon" });
/// A missing value means none. `null` is rejected, as the TypeScript schema does (B38 R19).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MaterialModel {
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    pub base_color: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_f64",
        skip_serializing_if = "Option::is_none"
    )]
    pub opacity: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    pub emission_color: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_f64",
        skip_serializing_if = "Option::is_none"
    )]
    pub emission_strength: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    pub shade_color: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    pub rim_color: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_string",
        skip_serializing_if = "Option::is_none"
    )]
    pub outline_color: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_f64",
        skip_serializing_if = "Option::is_none"
    )]
    pub outline_width: Option<f64>,
}
fn present_string<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}
/// A model value: a lowercase `#rrggbb` color or a number.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum MaterialValue {
    Number(f64),
    Color(String),
}
/// R14: each parameter key with its number range (`None` for a color), in R14 order.
pub const MATERIAL_PARAMETERS: [(&str, Option<(f64, f64)>); 8] = [
    ("baseColor", None),
    ("opacity", Some((0.0, 1.0))),
    ("emissionColor", None),
    ("emissionStrength", Some((0.0, 100.0))),
    ("shadeColor", None),
    ("rimColor", None),
    ("outlineColor", None),
    ("outlineWidth", Some((0.0, 0.05))),
];
impl MaterialModel {
    /// The values in R14 order, each with its key.
    pub fn entries(&self) -> Vec<(&'static str, MaterialValue)> {
        let color = |v: &Option<String>| v.clone().map(MaterialValue::Color);
        let number = |v: &Option<f64>| v.map(MaterialValue::Number);
        [
            color(&self.base_color),
            number(&self.opacity),
            color(&self.emission_color),
            number(&self.emission_strength),
            color(&self.shade_color),
            color(&self.rim_color),
            color(&self.outline_color),
            number(&self.outline_width),
        ]
        .into_iter()
        .zip(MATERIAL_PARAMETERS)
        .filter_map(|(value, (key, _))| value.map(|v| (key, v)))
        .collect()
    }
}
object!(AssetMaterial {
    index: u32,
    name: String,
    profile: MaterialProfile,
    blend: bool,
    outline: bool,
    model: MaterialModel
});
impl AssetMaterial {
    /// R14 "Applies to".
    pub fn applies(&self, parameter: &str) -> bool {
        // A liltoon material has no editable parameter.
        if self.profile == MaterialProfile::Liltoon {
            return false;
        }
        match parameter {
            "baseColor" => true,
            "opacity" => self.blend,
            "emissionColor" | "emissionStrength" => self.profile != MaterialProfile::Unlit,
            "shadeColor" | "rimColor" => self.profile == MaterialProfile::Mtoon,
            "outlineColor" | "outlineWidth" => self.outline,
            _ => false,
        }
    }
}
pub fn material_value_ok(parameter: &str, value: &MaterialValue) -> bool {
    match (
        MATERIAL_PARAMETERS
            .iter()
            .find(|(key, _)| *key == parameter),
        value,
    ) {
        (Some((_, None)), MaterialValue::Color(color)) => light_color_ok(color),
        (Some((_, Some((min, max)))), MaterialValue::Number(n)) => within(*n, *min, *max),
        _ => false,
    }
}
pub fn material_name_ok(name: &str) -> bool {
    (1..=MAX_MATERIAL_NAME).contains(&name.encode_utf16().count())
}
/// At most 256 materials with unique names; each model value applies and is in range.
pub fn asset_materials_ok(materials: &[AssetMaterial]) -> bool {
    let mut seen = HashSet::new();
    materials.len() <= MAX_MATERIALS
        && materials.iter().all(|m| {
            material_name_ok(&m.name)
                && seen.insert(m.name.as_str())
                && (!m.outline || m.profile == MaterialProfile::Mtoon)
                && m.model
                    .entries()
                    .iter()
                    .all(|(key, value)| m.applies(key) && material_value_ok(key, value))
        })
}
/// R19: the saved values of one material. The same shape as a model, with at least one value.
pub type MaterialValues = MaterialModel;
/// R19: at most 256 material names of 1 to 64 UTF-16 units, each with a non-empty group of values in range.
pub fn material_group_ok(group: &BTreeMap<String, MaterialValues>) -> bool {
    group.len() <= MAX_MATERIALS
        && group.iter().all(|(name, values)| {
            let entries = values.entries();
            material_name_ok(name)
                && !entries.is_empty()
                && entries
                    .iter()
                    .all(|(key, value)| material_value_ok(key, value))
        })
}
// The `materialList` call of B38 R18 and R30. Keep in step with `MaterialListSchema`.
object!(MaterialParameterView {
    parameter: String,
    model: MaterialValue,
    /// R30: the saved value, when there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    value: Option<MaterialValue>
});
object!(MaterialListEntry {
    name: String,
    profile: MaterialProfile,
    parameters: Vec<MaterialParameterView>
});
object!(MaterialList {
    materials: Vec<MaterialListEntry>,
    /// R30: the saved names that the record does not have.
    unknown: Vec<String>
});
object!(MaterialListParams { entity_id: Id });
impl Validate for MaterialList {
    fn validate(&self) -> Result<(), AppError> {
        let shape_ok = |value: &MaterialValue| match value {
            MaterialValue::Color(color) => light_color_ok(color),
            MaterialValue::Number(n) => n.is_finite(),
        };
        let value_ok = |view: &MaterialParameterView| {
            MATERIAL_PARAMETERS
                .iter()
                .any(|(key, _)| *key == view.parameter)
                && shape_ok(&view.model)
                && view.value.as_ref().is_none_or(shape_ok)
        };
        require(
            self.materials.len() <= MAX_MATERIALS
                && self.materials.iter().all(|m| {
                    material_name_ok(&m.name)
                        && m.parameters.len() <= MATERIAL_PARAMETERS.len()
                        && m.parameters.iter().all(value_ok)
                })
                && self.unknown.len() <= MAX_MATERIALS
                && self.unknown.iter().all(|name| material_name_ok(name)),
            "invalid material list",
        )
    }
}
object!(AssetExpression {
    name: String,
    preset: bool
});
object!(ExpressionSuppress {
    blink: bool,
    mouth: bool,
    brow: bool
});
object!(ExpressionSettings {
    layer: u32,
    fade_seconds: f64,
    suppress: ExpressionSuppress
});
object!(ExpressionView {
    name: String,
    preset: bool,
    layer: u32,
    fade_seconds: f64,
    suppress: ExpressionSuppress,
    active: bool,
    weight: f64
});
object!(ExpressionState {
    avatar_id: Id,
    expressions: Vec<ExpressionView>
});
object!(ExpressionGetParams { avatar_id: Id });
object!(ExpressionSetParams {
    avatar_id: Id,
    name: String,
    active: bool
});
pub const MAX_EXPRESSIONS: usize = 64;
pub const ARKIT_NAMES: [&str; 52] = [
    "eyeBlinkLeft",
    "eyeLookDownLeft",
    "eyeLookInLeft",
    "eyeLookOutLeft",
    "eyeLookUpLeft",
    "eyeSquintLeft",
    "eyeWideLeft",
    "eyeBlinkRight",
    "eyeLookDownRight",
    "eyeLookInRight",
    "eyeLookOutRight",
    "eyeLookUpRight",
    "eyeSquintRight",
    "eyeWideRight",
    "jawForward",
    "jawLeft",
    "jawRight",
    "jawOpen",
    "mouthClose",
    "mouthFunnel",
    "mouthPucker",
    "mouthLeft",
    "mouthRight",
    "mouthSmileLeft",
    "mouthSmileRight",
    "mouthFrownLeft",
    "mouthFrownRight",
    "mouthDimpleLeft",
    "mouthDimpleRight",
    "mouthStretchLeft",
    "mouthStretchRight",
    "mouthRollLower",
    "mouthRollUpper",
    "mouthShrugLower",
    "mouthShrugUpper",
    "mouthPressLeft",
    "mouthPressRight",
    "mouthLowerDownLeft",
    "mouthLowerDownRight",
    "mouthUpperUpLeft",
    "mouthUpperUpRight",
    "browDownLeft",
    "browDownRight",
    "browInnerUp",
    "browOuterUpLeft",
    "browOuterUpRight",
    "cheekPuff",
    "cheekSquintLeft",
    "cheekSquintRight",
    "noseSneerLeft",
    "noseSneerRight",
    "tongueOut",
];
/// Names that face tracking or lip sync drives, compared without case. Keep in step with `isTrackedExpression` in TypeScript.
const TRACKED_EXPRESSIONS: [&str; 23] = [
    "aa",
    "ih",
    "ou",
    "ee",
    "oh",
    "blink",
    "blinkleft",
    "blinkright",
    "lookup",
    "lookdown",
    "lookleft",
    "lookright",
    "neutral",
    "sil",
    "pp",
    "ff",
    "th",
    "dd",
    "kk",
    "ch",
    "ss",
    "nn",
    "rr",
];
pub fn is_tracked_expression(name: &str) -> bool {
    let lower = name.to_lowercase();
    TRACKED_EXPRESSIONS.contains(&lower.as_str())
        || ARKIT_NAMES.iter().any(|arkit| {
            let side = arkit
                .strip_suffix("Left")
                .map(|base| format!("{base}_L"))
                .or_else(|| arkit.strip_suffix("Right").map(|base| format!("{base}_R")));
            arkit.to_lowercase() == lower || side.is_some_and(|side| side.to_lowercase() == lower)
        })
}
fn expression_name_ok(name: &str) -> bool {
    (1..=128).contains(&name.encode_utf16().count())
}
impl Validate for ExpressionSettings {
    fn validate(&self) -> Result<(), AppError> {
        require(
            self.layer <= 15
                && self.fade_seconds.is_finite()
                && (0. ..=5.).contains(&self.fade_seconds),
            "invalid expression settings",
        )
    }
}
fn expressions_ok(list: &[AssetExpression]) -> Result<(), AppError> {
    let mut names = HashSet::new();
    require(
        list.len() <= MAX_EXPRESSIONS
            && list
                .iter()
                .all(|e| expression_name_ok(&e.name) && names.insert(e.name.as_str())),
        "invalid expression list",
    )
}
impl Validate for ExpressionState {
    fn validate(&self) -> Result<(), AppError> {
        require(
            id_text_ok(&self.avatar_id) && self.expressions.len() <= MAX_EXPRESSIONS,
            "invalid expression state",
        )?;
        for view in &self.expressions {
            require(
                expression_name_ok(&view.name)
                    && view.weight.is_finite()
                    && (0. ..=1.).contains(&view.weight),
                "invalid expression view",
            )?;
            ExpressionSettings {
                layer: view.layer,
                fade_seconds: view.fade_seconds,
                suppress: view.suppress.clone(),
            }
            .validate()?;
        }
        Ok(())
    }
}
object!(ConnectionDescriptor {schema_version:u32,session_id:Id,http_origin:String,ws_url:String,role:Role,token:String,capabilities:Vec<Capability>,output_id:Option<Id>});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RuntimeFrame {
    pub schema_version: u32,
    pub session_id: Id,
    pub sequence: u64,
    pub tick: u64,
    pub elapsed_ms: f64,
    pub scene: SceneView,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avatar_poses: Option<Vec<AvatarPose>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tracking_status: Option<Vec<TrackingStatus>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blueprint_revision: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub screen_playback: Option<Vec<ScreenPlayback>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spring_resets: Option<Vec<SpringReset>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snow: Option<SnowCover>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FrameApplied {
    pub output_id: Id,
    pub session_id: Id,
    pub sequence: u64,
    pub tick: u64,
    pub revision: u64,
    pub camera_id: Id,
    pub backend: Backend,
    pub cpu_ms: f64,
    pub gpu_ms: Option<f64>,
    pub warnings: Vec<AppError>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quality_profile: Option<QualityProfileId>,
}
object!(RendererDiagnostics {
    session_id: Id,
    output_id: Id,
    renderer_epoch: Id,
    sequence: u64,
    revision: u64,
    backend: Backend,
    geometries: u64,
    textures: u64,
    live_materials: u64,
    asset_cache_entries: u64,
    active_render_job: bool,
    queued_frames: u64,
    queued_captures: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    video_decoder: Option<VideoDecoderSupport>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    gpu_timer: Option<GpuTimerSupport>
});
object!(OutputStatus {
    output_id: Id,
    connected: bool,
    last_frame: Option<FrameApplied>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    video_decoder: Option<VideoDecoderSupport>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    gpu_timer: Option<GpuTimerSupport>
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AppStatus {
    pub schema_version: u32,
    pub session_id: Id,
    pub ready: bool,
    pub revision: Option<u64>,
    pub capabilities: Vec<Capability>,
    pub warnings: Vec<AppError>,
    pub outputs: Vec<OutputStatus>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scene_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tracking_status: Option<Vec<TrackingStatus>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blueprint_revision: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub local_addresses: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vmc_senders: Option<Vec<VmcSenderStatus>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub youtube: Option<YouTubeStatus>,
    #[serde(default, rename = "relayUrl", skip_serializing_if = "Option::is_none")]
    pub relay_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub captures: Option<Vec<CaptureStatusEntry>>,
}
object!(CaptureParams {
    output_id: Id,
    expected_revision: u64,
    preset: CapturePreset,
    max_age_ms: u32
});
object!(CaptureRecord {
    id: Id,
    output_id: Id,
    revision: u64,
    tick: u64,
    sequence: u64,
    backend: Backend,
    camera_id: Id,
    width: u32,
    height: u32,
    mime_type: MimeType,
    bytes: u64,
    sha256: String,
    resource_uri: String,
    created_at_utc: String
});
object!(BenchmarkParams {
    request_id: Id,
    fixture_id: FixtureId,
    profile_id: ProfileId
});
object!(BenchmarkRun {id:Id,state:RunState,progress:f64,summary_resource_uri:Option<String>,error:Option<ErrorCode>});
object!(EvidenceResource {
    uri: String,
    mime_type: String,
    sha256: String,
    bytes: u64
});
object!(EvidenceManifest {id:Id,kind:EvidenceKind,session_id:Id,fixture_id:FixtureId,app_commit:String,resources:Vec<EvidenceResource>});
object!(CaptureBytes {frame:FrameApplied,png:Vec<u8>,width:u32,height:u32});
object!(DiagnosticMarker {
    session_tag: u32,
    sequence: u32,
    tick: u32,
    revision: u32,
    camera_tag: u32
});
object!(Call {
    kind: String,
    request_id: Id,
    method: String,
    params: Value
});
object!(SceneInspectParams { scene_id: Id });
object!(SceneReplaceParams {
    scene: SceneView,
    expected_revision: u64
});
object!(CameraSelectParams {
    output_id: Id,
    camera_id: Id,
    expected_revision: u64
});
object!(CameraScreenshotParams {
    camera_id: Id,
    expected_revision: u64
});
object!(CameraScreenshotResult {
    file_name: String,
    width: u32,
    height: u32,
    bytes: u64,
    sha256: String,
    camera_id: Id,
    revision: u64
});
object!(ScreenshotReplyData {
    session_id: Id,
    revision: u64,
    camera_id: Id,
    width: u32,
    height: u32,
    png_base64: String
});
impl Validate for CameraScreenshotParams {
    fn validate(&self) -> Result<(), AppError> {
        require(
            id_text_ok(&self.camera_id) && self.expected_revision <= 9_007_199_254_740_991,
            "invalid screenshot call",
        )
    }
}
/// `<yyyyMMdd>-<HHmmss>-<SSS>-<camera part>[-1..-9].png`, the name the host makes.
pub fn screenshot_file_name_ok(name: &str) -> bool {
    let Some(stem) = name.strip_suffix(".png") else {
        return false;
    };
    let b = stem.as_bytes();
    if b.len() < 21 || b[8] != b'-' || b[15] != b'-' || b[19] != b'-' {
        return false;
    }
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(u8::is_ascii_digit);
    if !(digits(0..8) && digits(9..15) && digits(16..19)) {
        return false;
    }
    let rest = &stem[20..];
    let camera = match rest.rsplit_once('-') {
        Some((camera, n))
            if n.len() == 1 && (b'1'..=b'9').contains(&n.as_bytes()[0]) && !camera.is_empty() =>
        {
            camera
        }
        _ => rest,
    };
    let part_ok = |p: &str| {
        (1..=64).contains(&p.len())
            && p.bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
    };
    part_ok(camera) || part_ok(rest)
}
impl Validate for CameraScreenshotResult {
    fn validate(&self) -> Result<(), AppError> {
        require(
            screenshot_file_name_ok(&self.file_name),
            "invalid screenshot name",
        )?;
        require(
            self.width == 1920
                && self.height == 1080
                && self.bytes > 0
                && self.bytes <= MAX_SCREENSHOT_PNG_BYTES as u64
                && self.revision <= 9_007_199_254_740_991,
            "invalid screenshot size",
        )?;
        require(id_text_ok(&self.camera_id), "invalid camera ID")?;
        hash(&self.sha256)
    }
}
impl Validate for ScreenshotReplyData {
    fn validate(&self) -> Result<(), AppError> {
        require(
            id_text_ok(&self.session_id)
                && id_text_ok(&self.camera_id)
                && self.revision <= 9_007_199_254_740_991,
            "invalid screenshot reply",
        )?;
        require(
            self.width == 1920 && self.height == 1080,
            "invalid screenshot dimensions",
        )?;
        validate_base64(&self.png_base64, MAX_SCREENSHOT_PNG_BYTES)
    }
}
/// Either `{ graphId, triggerNodeId }` (a Manual Trigger) or `{ event, payload? }` (a custom event).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlueprintRunParams {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub graph_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trigger_node_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event: Option<String>,
    /// `null` stays `Some(Value::Null)`, so `validate` rejects it as the TypeScript schema does.
    #[serde(
        default,
        deserialize_with = "present_value",
        skip_serializing_if = "Option::is_none"
    )]
    pub payload: Option<Value>,
}
fn present_value<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<Value>, D::Error> {
    Value::deserialize(deserializer).map(Some)
}
impl BlueprintRunParams {
    pub fn validate(&self) -> Result<(), AppError> {
        let trigger = self.graph_id.is_some() && self.trigger_node_id.is_some();
        let event = self.event.as_deref().is_some_and(|name| {
            let name = name.trim();
            !name.is_empty() && name.encode_utf16().count() <= 64
        });
        require(
            (trigger && self.event.is_none() && self.payload.is_none())
                || (event && self.graph_id.is_none() && self.trigger_node_id.is_none()),
            "invalid Blueprint run",
        )?;
        require(
            self.payload.as_ref().is_none_or(inline_value_ok),
            "invalid event payload",
        )
    }
}
object!(BlueprintEditParams { client_id: Id, batch_id: Id, ops: Vec<Value> });
object!(Expectation { id: Id, fingerprint: Option<String> });
object!(ProposalExpect { entities: Vec<Expectation>, blueprints: Vec<Expectation> });
object!(ProposalOutput {
    output_id: Id,
    camera_id: Id
});
object!(ProposalApplyParams {
    scene_id: Id,
    expect: ProposalExpect,
    scene_ops: Vec<PatchOp>,
    blueprint: Option<BlueprintEditParams>,
    output: Option<ProposalOutput>
});
impl Validate for ProposalApplyParams {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        let list = |items: &[Expectation], max: usize| {
            require(
                items.len() <= max
                    && items.iter().all(|e| {
                        e.fingerprint.as_ref().is_none_or(|f| {
                            f.len() == 16
                                && f.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
                        })
                    }),
                "invalid expectations",
            )
        };
        list(&self.expect.entities, 64)?;
        list(&self.expect.blueprints, 16)?;
        validate_patch_ops(&self.scene_ops, 64)?;
        if let Some(batch) = &self.blueprint {
            validate_blueprint_ops(&batch.ops)?;
        }
        require(
            !self.scene_ops.is_empty() || self.blueprint.is_some() || self.output.is_some(),
            "a proposal must change something",
        )
    }
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlueprintEditResult {
    pub revision: u64,
    pub keystrokes: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub held_keys: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub devices: Option<Vec<DeviceKind>>,
    /// Present (and true) when a listened graph has a YouTube node.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub youtube: Option<bool>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProposalApplyResult {
    pub revision: u64,
    pub blueprint: Option<BlueprintEditResult>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlueprintInspectParams {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since_revision: Option<u64>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlueprintDebugParams {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum InputEvent {
    Keystroke { accelerator: String },
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct InputUpdate {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub events: Vec<InputEvent>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub held: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub devices: Option<DeviceUpdate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub youtube: Option<YouTubeInput>,
}
impl InputUpdate {
    pub fn validate(&self) -> Result<(), AppError> {
        require(
            self.events.len() <= 16
                && self.held.len() <= 16
                && !(self.events.is_empty()
                    && self.held.is_empty()
                    && self.devices.is_none()
                    && self.youtube.is_none()),
            "invalid input event count",
        )?;
        if let Some(devices) = &self.devices {
            devices.validate()?;
        }
        if let Some(youtube) = &self.youtube {
            youtube.validate()?;
        }
        for code in &self.held {
            require(
                !code.is_empty() && code.chars().count() <= 32,
                "invalid held key",
            )?;
        }
        for InputEvent::Keystroke { accelerator } in &self.events {
            require(
                !accelerator.is_empty() && accelerator.chars().count() <= 64,
                "invalid accelerator",
            )?;
        }
        Ok(())
    }
}

fn id_ok(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|s| !s.is_empty() && s.chars().count() <= 256)
}
fn port_ok(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|s| !s.is_empty() && s.chars().count() <= 64)
}
fn node_type_ok(value: &str) -> bool {
    let part = |p: Option<&str>| {
        p.is_some_and(|p| {
            p.starts_with(|c: char| c.is_ascii_lowercase())
                && p.chars().all(|c| c.is_ascii_alphanumeric())
        })
    };
    let mut parts = value.split('.');
    value.len() <= 64 && part(parts.next()) && part(parts.next()) && parts.next().is_none()
}
fn keys_within(value: &Value, allowed: &[&str]) -> bool {
    value
        .as_object()
        .is_some_and(|o| o.keys().all(|k| allowed.contains(&k.as_str())))
}
fn position_ok(value: &Value) -> bool {
    keys_within(value, &["x", "y"])
        && ["x", "y"]
            .iter()
            .all(|a| value[*a].as_f64().is_some_and(f64::is_finite))
}
fn variable_name_ok(name: &Value) -> bool {
    name.as_str()
        .is_some_and(|n| !n.trim().is_empty() && n.chars().count() <= 64)
}
const BLUEPRINT_SCALAR_TYPES: [&str; 6] =
    ["number", "integer", "boolean", "string", "vector3", "color"];
const MAX_BLUEPRINT_STRING_CHARS: usize = 1024;
const MAX_BLUEPRINT_LIST_ITEMS: usize = 256;
const MAX_BLUEPRINT_INLINE_INPUTS: usize = 16;
const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;
fn finite_number(v: &Value) -> bool {
    v.as_f64().is_some_and(f64::is_finite)
}
fn safe_integer(v: &Value) -> bool {
    v.as_f64()
        .is_some_and(|f| f.fract() == 0.0 && f.abs() <= MAX_SAFE_INTEGER)
}
fn blueprint_string_ok(v: &Value) -> bool {
    v.as_str()
        .is_some_and(|s| s.chars().count() <= MAX_BLUEPRINT_STRING_CHARS)
}
fn vector3_ok(v: &Value) -> bool {
    v.as_array()
        .is_some_and(|a| a.len() == 3 && a.iter().all(finite_number))
}
// A scalar type name, or a scalar type name with `[]` for a list.
fn blueprint_data_type_ok(kind: &str) -> bool {
    BLUEPRINT_SCALAR_TYPES.contains(&kind.strip_suffix("[]").unwrap_or(kind))
}
fn blueprint_scalar_ok(kind: &str, v: &Value) -> bool {
    match kind {
        "number" => finite_number(v),
        "integer" => safe_integer(v),
        "boolean" => v.is_boolean(),
        "string" => blueprint_string_ok(v),
        "vector3" => vector3_ok(v),
        "color" => v.as_str().is_some_and(light_color_ok),
        _ => false,
    }
}
fn blueprint_value_ok(kind: &str, v: &Value) -> bool {
    blueprint_data_type_ok(kind)
        && match kind.strip_suffix("[]") {
            Some(item) => v.as_array().is_some_and(|a| {
                a.len() <= MAX_BLUEPRINT_LIST_ITEMS
                    && a.iter().all(|x| blueprint_scalar_ok(item, x))
            }),
            None => blueprint_scalar_ok(kind, v),
        }
}
// Any scalar shape; the session checks the value against the port type.
fn inline_value_ok(v: &Value) -> bool {
    finite_number(v) || v.is_boolean() || blueprint_string_ok(v) || vector3_ok(v)
}
fn inline_inputs_ok(v: &Value) -> bool {
    v.as_object().is_some_and(|o| {
        o.len() <= MAX_BLUEPRINT_INLINE_INPUTS
            && o.iter().all(|(port, value)| {
                !port.is_empty() && port.chars().count() <= 64 && inline_value_ok(value)
            })
    })
}
fn variable_ok(v: &Value) -> bool {
    keys_within(v, &["id", "name", "type", "default"])
        && id_ok(&v["id"])
        && variable_name_ok(&v["name"])
        && v["type"]
            .as_str()
            .is_some_and(|kind| blueprint_value_ok(kind, &v["default"]))
}

pub fn validate_blueprint_node(node: &Value) -> Result<(), AppError> {
    require(
        keys_within(
            node,
            &["id", "version", "type", "settings", "position", "inputs"],
        ) && id_ok(&node["id"])
            && node["version"].as_u64() == Some(1)
            && position_ok(&node["position"])
            && node["type"].as_str().is_some_and(node_type_ok)
            && node["settings"].as_object().is_some_and(|s| s.len() <= 16)
            && node.get("inputs").is_none_or(inline_inputs_ok),
        "Invalid Blueprint node",
    )
}
pub fn validate_blueprint_connection(c: &Value) -> Result<(), AppError> {
    require(
        keys_within(
            c,
            &[
                "id",
                "sourceNodeId",
                "sourcePort",
                "targetNodeId",
                "targetPort",
            ],
        ) && id_ok(&c["id"])
            && id_ok(&c["sourceNodeId"])
            && id_ok(&c["targetNodeId"])
            && port_ok(&c["sourcePort"])
            && port_ok(&c["targetPort"]),
        "Invalid Blueprint connection",
    )
}
pub fn validate_blueprint_graph(graph: &Value) -> Result<(), AppError> {
    require(
        keys_within(
            graph,
            &[
                "schemaVersion",
                "id",
                "name",
                "enabled",
                "nodes",
                "connections",
                "variables",
                "comments",
            ],
        ),
        "Invalid Blueprint graph",
    )?;
    require(
        graph["schemaVersion"].as_u64() == Some(1),
        "unsupported Blueprint version",
    )?;
    require(
        id_ok(&graph["id"])
            && graph["name"]
                .as_str()
                .is_some_and(|n| !n.trim().is_empty() && n.chars().count() <= 128)
            && (graph.get("enabled").is_none() || graph["enabled"].is_boolean()),
        "Invalid Blueprint graph",
    )?;
    let nodes = graph["nodes"]
        .as_array()
        .filter(|n| n.len() <= 128)
        .ok_or_else(|| invalid("invalid Blueprint nodes"))?;
    let connections = graph["connections"]
        .as_array()
        .filter(|c| c.len() <= 256)
        .ok_or_else(|| invalid("invalid Blueprint connections"))?;
    let mut ids = std::collections::HashSet::new();
    for node in nodes {
        validate_blueprint_node(node)?;
        require(
            ids.insert(node["id"].as_str().unwrap_or_default()),
            "Duplicate node ID",
        )?;
    }
    let mut wires = std::collections::HashSet::new();
    for c in connections {
        validate_blueprint_connection(c)?;
        require(
            wires.insert(c["id"].as_str().unwrap_or_default()),
            "Duplicate connection ID",
        )?;
    }
    if let Some(vars) = graph.get("variables") {
        let vars = vars
            .as_array()
            .filter(|v| v.len() <= 32)
            .ok_or_else(|| invalid("invalid Blueprint variables"))?;
        let mut ids = std::collections::HashSet::new();
        for v in vars {
            require(variable_ok(v), "Invalid Blueprint variable")?;
            require(
                ids.insert(v["id"].as_str().unwrap_or_default()),
                "Duplicate variable ID",
            )?;
        }
    }
    validate_blueprint_comments(graph)?;
    Ok(())
}
pub fn validate_blueprint_set(values: &[Value]) -> Result<(), AppError> {
    require(values.len() <= 8, "too many Blueprints")?;
    let mut ids = std::collections::HashSet::new();
    for graph in values {
        validate_blueprint_graph(graph)?;
        require(
            ids.insert(graph["id"].as_str().unwrap_or_default()),
            "duplicate Blueprint ID",
        )?;
    }
    Ok(())
}
fn comment_text_ok(text: &Value) -> bool {
    text.as_str()
        .is_some_and(|t| t.encode_utf16().count() <= 512)
}
fn comment_size_ok(size: &Value) -> bool {
    keys_within(size, &["width", "height"])
        && ["width", "height"].iter().all(|a| {
            size[*a]
                .as_f64()
                .is_some_and(|v| v.is_finite() && (64.0..=8192.0).contains(&v))
        })
}
fn comment_ok(c: &Value) -> bool {
    keys_within(c, &["id", "text", "position", "size"])
        && id_ok(&c["id"])
        && comment_text_ok(&c["text"])
        && position_ok(&c["position"])
        && comment_size_ok(&c["size"])
}
// Comments are optional: a graph without the key is valid.
fn validate_blueprint_comments(graph: &Value) -> Result<(), AppError> {
    let Some(comments) = graph.get("comments") else {
        return Ok(());
    };
    let comments = comments
        .as_array()
        .filter(|c| c.len() <= 32)
        .ok_or_else(|| invalid("invalid Blueprint comments"))?;
    let mut ids = std::collections::HashSet::new();
    for c in comments {
        require(comment_ok(c), "Invalid Blueprint comment")?;
        require(
            ids.insert(c["id"].as_str().unwrap_or_default()),
            "Duplicate comment ID",
        )?;
    }
    Ok(())
}
fn blueprint_authoring_op_ok(op: &Value) -> Option<bool> {
    Some(match op["kind"].as_str()? {
        "addComment" => {
            keys_within(op, &["kind", "graphId", "comment"])
                && id_ok(&op["graphId"])
                && comment_ok(&op["comment"])
        }
        "updateComment" => {
            keys_within(
                op,
                &["kind", "graphId", "commentId", "text", "position", "size"],
            ) && id_ok(&op["graphId"])
                && id_ok(&op["commentId"])
                && op.get("text").is_none_or(comment_text_ok)
                && op.get("position").is_none_or(position_ok)
                && op.get("size").is_none_or(comment_size_ok)
        }
        "removeComment" => {
            keys_within(op, &["kind", "graphId", "commentId"])
                && id_ok(&op["graphId"])
                && id_ok(&op["commentId"])
        }
        "duplicateGraph" => {
            keys_within(op, &["kind", "graphId", "newGraphId", "name"])
                && id_ok(&op["graphId"])
                && id_ok(&op["newGraphId"])
                && op.get("name").is_none_or(|n| {
                    n.as_str()
                        .is_some_and(|n| !n.trim().is_empty() && n.chars().count() <= 128)
                })
        }
        _ => return None,
    })
}
pub fn validate_blueprint_ops(ops: &[Value]) -> Result<(), AppError> {
    require(
        (1..=64).contains(&ops.len()),
        "invalid Blueprint batch size",
    )?;
    for op in ops {
        let ok = match op["kind"].as_str() {
            Some("replaceAll") => {
                keys_within(op, &["kind", "graphs"])
                    && op["graphs"]
                        .as_array()
                        .is_some_and(|g| validate_blueprint_set(g).is_ok())
            }
            Some("createGraph") => {
                keys_within(op, &["kind", "graph"])
                    && validate_blueprint_graph(&op["graph"]).is_ok()
            }
            Some("removeGraph") => keys_within(op, &["kind", "graphId"]) && id_ok(&op["graphId"]),
            Some("updateGraph") => {
                keys_within(op, &["kind", "graphId", "name", "enabled"])
                    && id_ok(&op["graphId"])
                    && op.get("name").is_none_or(|n| {
                        n.as_str()
                            .is_some_and(|n| !n.trim().is_empty() && n.chars().count() <= 128)
                    })
                    && op.get("enabled").is_none_or(Value::is_boolean)
            }
            Some("addNode") => {
                keys_within(op, &["kind", "graphId", "node"])
                    && id_ok(&op["graphId"])
                    && validate_blueprint_node(&op["node"]).is_ok()
            }
            Some("removeNode") => {
                keys_within(op, &["kind", "graphId", "nodeId"])
                    && id_ok(&op["graphId"])
                    && id_ok(&op["nodeId"])
            }
            Some("moveNode") => {
                keys_within(op, &["kind", "graphId", "nodeId", "position"])
                    && id_ok(&op["graphId"])
                    && id_ok(&op["nodeId"])
                    && position_ok(&op["position"])
            }
            Some("setNodeSettings") => {
                keys_within(op, &["kind", "graphId", "nodeId", "settings"])
                    && id_ok(&op["graphId"])
                    && id_ok(&op["nodeId"])
                    && op["settings"].as_object().is_some_and(|s| s.len() <= 16)
            }
            Some("connect") => {
                keys_within(op, &["kind", "graphId", "connection"])
                    && id_ok(&op["graphId"])
                    && validate_blueprint_connection(&op["connection"]).is_ok()
            }
            Some("disconnect") => {
                keys_within(op, &["kind", "graphId", "connectionId"])
                    && id_ok(&op["graphId"])
                    && id_ok(&op["connectionId"])
            }
            Some("addVariable") => {
                keys_within(op, &["kind", "graphId", "variable"])
                    && id_ok(&op["graphId"])
                    && variable_ok(&op["variable"])
            }
            Some("updateVariable") => {
                keys_within(
                    op,
                    &["kind", "graphId", "variableId", "name", "type", "default"],
                ) && id_ok(&op["graphId"])
                    && id_ok(&op["variableId"])
                    && op.get("name").is_none_or(variable_name_ok)
                    && op
                        .get("type")
                        .is_none_or(|t| t.as_str().is_some_and(blueprint_data_type_ok))
                    && op.get("default").is_none_or(|d| {
                        inline_value_ok(d)
                            || d.as_array()
                                .is_some_and(|a| a.len() <= MAX_BLUEPRINT_LIST_ITEMS)
                    })
            }
            Some("removeVariable") => {
                keys_within(op, &["kind", "graphId", "variableId"])
                    && id_ok(&op["graphId"])
                    && id_ok(&op["variableId"])
            }
            Some("setNodeInput") => {
                keys_within(op, &["kind", "graphId", "nodeId", "port", "value"])
                    && id_ok(&op["graphId"])
                    && id_ok(&op["nodeId"])
                    && port_ok(&op["port"])
                    && op
                        .get("value")
                        .is_some_and(|v| v.is_null() || inline_value_ok(v))
            }
            _ => blueprint_authoring_op_ok(op).unwrap_or(false),
        };
        require(ok, "Invalid Blueprint operation")?;
    }
    Ok(())
}

fn validate_blueprint_errors(data: &Value) -> Result<(), AppError> {
    let errors = data["errors"]
        .as_array()
        .filter(|e| e.len() <= 16)
        .ok_or_else(|| invalid("invalid Blueprint errors"))?;
    for e in errors {
        require(
            keys_within(e, &["graphId", "kind", "error"])
                && id_ok(&e["graphId"])
                && matches!(e["kind"].as_str(), Some("compile" | "runtime")),
            "invalid Blueprint error",
        )?;
        decode::<AppError>(&e["error"])?;
    }
    Ok(())
}
const MAX_DEBUG_PAGE: usize = 50;
const MAX_DEBUG_VALUES: usize = 64;
const MAX_DEBUG_TEXT_CHARS: usize = 256;
fn debug_count_ok(v: &Value) -> bool {
    v.as_u64().is_some_and(|n| n as f64 <= MAX_SAFE_INTEGER)
}
fn debug_seq_ok(v: &Value) -> bool {
    debug_count_ok(v) && v.as_u64() != Some(0)
}
fn debug_text_ok(v: &Value) -> bool {
    v.as_str()
        .is_some_and(|s| s.chars().count() <= MAX_DEBUG_TEXT_CHARS)
}
fn debug_time_ok(v: &Value) -> bool {
    v.as_f64().is_some_and(|t| t.is_finite() && t >= 0.0)
}
fn debug_entry_ok(e: &Value) -> bool {
    let common = debug_seq_ok(&e["seq"])
        && debug_time_ok(&e["atMs"])
        && id_ok(&e["graphId"])
        && id_ok(&e["nodeId"])
        && e.get("dropped").is_none_or(debug_seq_ok);
    let keys = |extra: &[&str]| {
        let mut allowed = vec!["seq", "atMs", "graphId", "nodeId", "kind", "dropped"];
        allowed.extend_from_slice(extra);
        keys_within(e, &allowed)
    };
    common
        && match e["kind"].as_str() {
            Some("log") => {
                keys(&["level", "message"])
                    && matches!(
                        e["level"].as_str(),
                        Some("debug" | "info" | "warning" | "error")
                    )
                    && blueprint_string_ok(&e["message"])
            }
            Some("toast") => {
                keys(&["variant", "header", "caption", "durationSeconds"])
                    && matches!(
                        e["variant"].as_str(),
                        Some("success" | "info" | "warning" | "error")
                    )
                    && blueprint_string_ok(&e["header"])
                    && blueprint_string_ok(&e["caption"])
                    && e["durationSeconds"]
                        .as_f64()
                        .is_some_and(|d| (1.0..=30.0).contains(&d))
            }
            Some("event") => {
                keys(&["name", "valueType", "text"])
                    && blueprint_string_ok(&e["name"])
                    && e.get("valueType")
                        .is_none_or(|t| t.as_str().is_some_and(blueprint_data_type_ok))
                    && e.get("text").is_none_or(debug_text_ok)
            }
            _ => false,
        }
}
fn debug_value_ok(v: &Value) -> bool {
    keys_within(
        v,
        &["graphId", "nodeId", "valueType", "text", "changedMs", "seq"],
    ) && id_ok(&v["graphId"])
        && id_ok(&v["nodeId"])
        && v["valueType"].as_str().is_some_and(blueprint_data_type_ok)
        && debug_text_ok(&v["text"])
        && debug_time_ok(&v["changedMs"])
        && debug_seq_ok(&v["seq"])
}
// The Blueprint debug log page of slice F: entries, Debug Value values, and counters.
pub fn validate_blueprint_debug(data: &Value) -> Result<(), AppError> {
    require(
        keys_within(
            data,
            &["epoch", "latest", "next", "dropped", "entries", "values"],
        ) && id_ok(&data["epoch"])
            && debug_count_ok(&data["latest"])
            && debug_count_ok(&data["next"])
            && debug_count_ok(&data["dropped"])
            && data["entries"].as_array().is_some_and(|entries| {
                entries.len() <= MAX_DEBUG_PAGE && entries.iter().all(debug_entry_ok)
            })
            && data["values"].as_array().is_some_and(|values| {
                values.len() <= MAX_DEBUG_VALUES && values.iter().all(debug_value_ok)
            }),
        "invalid Blueprint debug log",
    )
}
fn validate_blueprint_inspect(data: &Value) -> Result<(), AppError> {
    require(
        data["revision"].as_u64().is_some(),
        "invalid Blueprint revision",
    )?;
    if let Some(held) = data.get("heldKeys") {
        require(
            held.as_array().is_some_and(|codes| {
                (1..=16).contains(&codes.len())
                    && codes.iter().all(|c| {
                        c.as_str()
                            .is_some_and(|c| (1..=32).contains(&c.chars().count()))
                    })
            }),
            "invalid held keys",
        )?;
    }
    if let Some(devices) = data.get("devices") {
        validate_device_kinds(&Some(decode::<Vec<DeviceKind>>(devices)?))?;
    }
    if let Some(youtube) = data.get("youtube") {
        require(youtube.as_bool() == Some(true), "invalid YouTube flag")?;
    }
    match data["kind"].as_str() {
        Some("snapshot") => {
            require(
                keys_within(
                    data,
                    &[
                        "kind",
                        "revision",
                        "blueprints",
                        "errors",
                        "keystrokes",
                        "heldKeys",
                        "devices",
                        "youtube",
                    ],
                ),
                "invalid Blueprint snapshot",
            )?;
            validate_blueprint_set(
                data["blueprints"]
                    .as_array()
                    .ok_or_else(|| invalid("invalid Blueprints"))?,
            )?;
        }
        Some("delta") => {
            require(
                keys_within(
                    data,
                    &[
                        "kind",
                        "revision",
                        "batches",
                        "errors",
                        "keystrokes",
                        "heldKeys",
                        "devices",
                        "youtube",
                    ],
                ),
                "invalid Blueprint delta",
            )?;
            let batches = data["batches"]
                .as_array()
                .filter(|b| b.len() <= 32)
                .ok_or_else(|| invalid("invalid Blueprint batches"))?;
            for b in batches {
                require(
                    keys_within(b, &["revision", "clientId", "batchId", "ops"])
                        && b["revision"].as_u64().is_some()
                        && id_ok(&b["clientId"])
                        && id_ok(&b["batchId"]),
                    "invalid Blueprint batch",
                )?;
                let ops = b["ops"]
                    .as_array()
                    .ok_or_else(|| invalid("invalid Blueprint ops"))?;
                validate_blueprint_ops(ops)?;
                require(
                    ops.iter()
                        .all(|o| !matches!(o["kind"].as_str(), Some("replaceAll" | "createGraph"))),
                    "delta cannot carry replaceAll or createGraph",
                )?;
            }
        }
        _ => return Err(invalid("invalid Blueprint inspect kind")),
    }
    if let Some(list) = data.get("keystrokes") {
        require(
            list.as_array().is_some_and(|k| {
                k.len() <= 64
                    && k.iter().all(|k| {
                        k.as_str()
                            .is_some_and(|k| (1..=64).contains(&k.chars().count()))
                    })
            }),
            "invalid keystrokes",
        )?;
    }
    validate_blueprint_errors(data)
}
object!(RunParams { run_id: Id });
strings!(AssetKind { Avatar=>"avatar", Scene=>"scene", Image=>"image", Video=>"video", Hdr=>"hdr", Animation=>"animation", Fixture=>"fixture" });
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetSummary {
    pub id: Id,
    pub kind: AssetKind,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub credits: Option<AssetCredits>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog: Option<AssetCatalog>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetListParams {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<Id>,
}
object!(AssetList { assets: Vec<AssetSummary>, next: Option<Id> });
pub const ASSET_LIST_PAGE: usize = 64;
pub const ASSET_LIST_BYTES: usize = 192 * 1024;
impl AssetSummary {
    pub fn of(record: &AssetRecord) -> Self {
        let kind = if record.id.starts_with("avatar_") {
            AssetKind::Avatar
        } else if record.id.starts_with("scene_") {
            AssetKind::Scene
        } else if record.id.starts_with("image_") {
            AssetKind::Image
        } else if record.id.starts_with("video_") {
            AssetKind::Video
        } else if record.id.starts_with("hdr_") {
            AssetKind::Hdr
        } else if record.id.starts_with("animation_") {
            AssetKind::Animation
        } else {
            AssetKind::Fixture
        };
        Self {
            id: record.id.clone(),
            kind,
            name: record.name.clone(),
            credits: record.credits.clone(),
            catalog: record.catalog.clone(),
        }
    }
}
impl AssetList {
    /// One page of summaries in ascending ID order after `after`, bounded by `ASSET_LIST_PAGE` and `ASSET_LIST_BYTES`.
    pub fn page(records: &[AssetRecord], after: Option<&str>) -> Self {
        let mut sorted: Vec<&AssetRecord> = records
            .iter()
            .filter(|r| after.is_none_or(|a| r.id.as_str() > a))
            .collect();
        sorted.sort_by(|a, b| a.id.cmp(&b.id));
        let mut assets = Vec::new();
        let mut bytes = 0usize;
        for record in &sorted {
            let summary = AssetSummary::of(record);
            let size = serde_json::to_vec(&summary).map_or(usize::MAX, |b| b.len() + 1);
            // A page always takes one summary, so paging always advances.
            if !assets.is_empty()
                && (assets.len() == ASSET_LIST_PAGE
                    || bytes.saturating_add(size) > ASSET_LIST_BYTES)
            {
                break;
            }
            bytes += size;
            assets.push(summary);
        }
        let next = (assets.len() < sorted.len())
            .then(|| assets.last().map(|a| a.id.clone()))
            .flatten();
        Self { assets, next }
    }
}
fn credits_ok(credits: &Option<AssetCredits>) -> Result<(), AppError> {
    require(
        credits
            .as_ref()
            .and_then(|c| c.source_url.as_ref())
            .is_none_or(|s| {
                (s.starts_with("http://") || s.starts_with("https://"))
                    && url::Url::parse(s).is_ok()
            }),
        "invalid credits source URL",
    )
}
fn catalog_ok(catalog: &Option<AssetCatalog>) -> Result<(), AppError> {
    let Some(c) = catalog else { return Ok(()) };
    require(
        c.description
            .as_ref()
            .is_none_or(|d| (1..=280).contains(&d.encode_utf16().count())),
        "invalid catalog description",
    )?;
    require(
        c.tags.len() <= 8
            && c.tags
                .iter()
                .all(|t| (1..=32).contains(&t.encode_utf16().count()) && *t == t.to_lowercase()),
        "invalid catalog tags",
    )
}
fn id_text_ok(id: &str) -> bool {
    !id.is_empty() && id.encode_utf16().count() <= 256
}
impl Validate for AssetListParams {
    fn validate(&self) -> Result<(), AppError> {
        require(self.after.as_deref().is_none_or(id_text_ok), "invalid ID")
    }
}
impl Validate for AssetList {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.assets.len() <= ASSET_LIST_PAGE, "too many assets")?;
        require(self.next.as_deref().is_none_or(id_text_ok), "invalid ID")?;
        for asset in &self.assets {
            require(
                !asset.name.trim().is_empty() && asset.name.encode_utf16().count() <= 128,
                "invalid asset name",
            )?;
            credits_ok(&asset.credits)?;
            catalog_ok(&asset.catalog)?;
        }
        Ok(())
    }
}
object!(EvidenceReadParams { evidence_id: Id });
object!(RevisionResult { revision: u64 });
object!(CaptureMetadata {
    frame: FrameApplied,
    width: u32,
    height: u32
});
object!(CaptureReplyData {
    metadata: CaptureMetadata,
    png_base64: String
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum WireMessage {
    Clock {
        #[serde(rename = "sessionId")]
        session_id: Id,
        #[serde(rename = "elapsedMs")]
        elapsed_ms: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tracking: Option<TrackingUpdate>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        input: Option<InputUpdate>,
    },
    Auth {
        role: Role,
        token: String,
        #[serde(rename = "schemaVersion")]
        schema_version: u32,
        #[serde(rename = "outputId")]
        output_id: Option<Id>,
    },
    AuthReply {
        #[serde(rename = "sessionId")]
        session_id: Id,
        #[serde(rename = "schemaVersion")]
        schema_version: u32,
        capabilities: Vec<Capability>,
    },
    Call {
        #[serde(rename = "requestId")]
        request_id: Id,
        method: String,
        params: Value,
    },
    Reply {
        #[serde(rename = "requestId")]
        request_id: Id,
        result: Value,
    },
    Frame {
        frame: RuntimeFrame,
    },
    Applied {
        frame: FrameApplied,
    },
    Diagnostics {
        diagnostics: RendererDiagnostics,
    },
    CaptureRequest {
        #[serde(rename = "requestId")]
        request_id: Id,
        params: CaptureParams,
    },
    CaptureReply {
        #[serde(rename = "requestId")]
        request_id: Id,
        result: Value,
    },
    ScreenshotRequest {
        #[serde(rename = "requestId")]
        request_id: Id,
        params: CameraScreenshotParams,
    },
    ScreenshotReply {
        #[serde(rename = "requestId")]
        request_id: Id,
        result: Value,
    },
    /// The poses of the enabled VMC senders for one tick, from the publisher only (B21 R8).
    VmcPoses {
        #[serde(rename = "sessionId")]
        session_id: Id,
        tick: u64,
        poses: Vec<VmcSendPose>,
    },
    /// The host state of each capture screen, from the host to renderers only (B31 R9).
    CaptureStatus {
        revision: u64,
        screens: Vec<CaptureScreenStatus>,
    },
    Ping {
        #[serde(rename = "requestId")]
        request_id: Id,
    },
    Pong {
        #[serde(rename = "requestId")]
        request_id: Id,
    },
}
pub fn invalid(message: impl Into<String>) -> AppError {
    AppError {
        code: ErrorCode::InvalidInput,
        message: message.into(),
        ids: vec![],
    }
}
fn require(condition: bool, message: &str) -> Result<(), AppError> {
    if condition {
        Ok(())
    } else {
        Err(invalid(message))
    }
}
fn decode<T: serde::de::DeserializeOwned + Serialize>(value: &Value) -> Result<T, AppError> {
    // Migrate any legacy lens before the round-trip `shape` check, so a caller sending the old
    // three-field lens still passes: input and canonical then agree on key count (D12).
    let value = migrate_legacy_lens(value);
    let normalized = normalize_numbers(&value);
    scalar_checks(&normalized)?;
    let typed: T = serde_json::from_value(normalized).map_err(|e| invalid(e.to_string()))?;
    shape(
        &value,
        &serde_json::to_value(&typed).map_err(|e| invalid(e.to_string()))?,
    )?;
    Ok(typed)
}
pub trait Validate {
    fn validate(&self) -> Result<(), AppError>;
}
impl Validate for Transform {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.position
                .iter()
                .chain(self.rotation.iter())
                .chain(self.scale.iter())
                .all(|n| n.is_finite()),
            "non-finite transform",
        )?;
        require(self.scale.iter().all(|n| *n > 0.), "non-positive scale")?;
        require(
            (self.rotation.iter().map(|n| n * n).sum::<f64>().sqrt() - 1.).abs() <= 0.001,
            "non-unit quaternion",
        )
    }
}
impl Validate for Lens {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.focal_length_mm.is_finite()
                && (12. ..=300.).contains(&self.focal_length_mm)
                && self.f_stop.is_finite()
                && (1. ..=32.).contains(&self.f_stop)
                && self.focus_distance.is_finite()
                && self.focus_distance > 0.
                && self.fov_degrees.is_finite()
                && (1. ..=179.).contains(&self.fov_degrees)
                && self.near.is_finite()
                && self.far.is_finite()
                && self.near > 0.
                && self.far > self.near,
            "invalid lens",
        )
    }
}
impl Validate for SceneView {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.schema_version == 1, "unsupported schema version")?;
        require(
            self.entities.len() <= 64 && self.outputs.len() <= 64,
            "too many entities",
        )?;
        let mut ids = HashSet::new();
        let mut cameras = HashSet::new();
        for e in &self.entities {
            require(ids.insert(e.id()), "duplicate entity")?;
            e.validate()?;
            if let SceneEntity::Camera { id, lens, .. } = e {
                lens.validate()?;
                cameras.insert(id.as_str());
            }
        }
        let sources: HashSet<_> = self
            .entities
            .iter()
            .filter_map(|e| {
                if matches!(e, SceneEntity::Tracking { .. }) {
                    Some(e.id())
                } else {
                    None
                }
            })
            .collect();
        require(
            sources.len() <= 4
                && self
                    .entities
                    .iter()
                    .filter(|e| matches!(e, SceneEntity::Avatar { .. }))
                    .count()
                    <= 2,
            "too many live entities",
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| matches!(e, SceneEntity::Environment { .. }))
                .count()
                <= 1,
            "too many environments",
        )?;
        require(cameras.len() <= MAX_CAMERAS, "too many cameras")?;
        if let Some(message) = light_budget_error(self.entities.iter().filter_map(|e| match e {
            SceneEntity::Light { light, .. } => Some(light),
            _ => None,
        })) {
            return Err(invalid(message));
        }
        // A haze does not count as a light (B13 R2).
        require(
            self.entities
                .iter()
                .filter(|e| matches!(e, SceneEntity::Haze { .. }))
                .count()
                <= MAX_HAZES,
            "too many hazes",
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| matches!(e, SceneEntity::Snow { .. }))
                .count()
                <= MAX_SNOWS,
            "too many snows",
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| matches!(e, SceneEntity::FpsCounter { .. }))
                .count()
                <= MAX_FPS_COUNTERS,
            "too many fps counters",
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| matches!(e, SceneEntity::Mesh { physics: Some(_), .. }))
                .count()
                <= MAX_PHYSICAL_PROPS,
            PHYSICAL_PROPS_MESSAGE,
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| matches!(e, SceneEntity::Screen { .. }))
                .count()
                <= MAX_SCREENS,
            "too many screens",
        )?;
        require(
            self.entities.iter().filter(|e| e.is_video_screen()).count() <= MAX_VIDEO_SCREENS,
            "too many video screens",
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| {
                    matches!(
                        e,
                        SceneEntity::Screen {
                            content: ScreenContent::Web { .. },
                            ..
                        }
                    )
                })
                .count()
                <= MAX_WEB_SCREENS,
            "too many web screens",
        )?;
        require(
            self.entities
                .iter()
                .filter(|e| e.is_capture_screen())
                .count()
                <= MAX_CAPTURE_SCREENS,
            "too many capture screens",
        )?;
        let senders: Vec<_> = self
            .entities
            .iter()
            .filter_map(|e| match e {
                SceneEntity::VmcSender { vmc_sender, .. } => Some(vmc_sender),
                _ => None,
            })
            .collect();
        require(senders.len() <= MAX_VMC_SENDERS, "too many VMC senders")?;
        for sender in senders {
            if let Some(avatar) = &sender.avatar_id {
                require(
                    self.entities
                        .iter()
                        .any(|e| matches!(e, SceneEntity::Avatar { id, .. } if id == avatar)),
                    "missing VMC sender character",
                )?;
            }
        }
        for e in &self.entities {
            if let SceneEntity::Camera {
                navigation:
                    Some(CameraNavigation::OrbitCharacter {
                        target_id: Some(target),
                        ..
                    }),
                ..
            } = e
            {
                require(
                    self.entities
                        .iter()
                        .any(|a| matches!(a, SceneEntity::Avatar { id, .. } if id == target)),
                    "missing camera target",
                )?;
            }
        }
        for e in &self.entities {
            if let SceneEntity::Avatar {
                tracking: Some(t), ..
            } = e
            {
                if let Some(body) = &t.body {
                    require(body.is_valid(), "invalid body tracking")?;
                }
                for id in [&t.body_source_id, &t.face_source_id, &t.fingers_source_id]
                    .into_iter()
                    .flatten()
                {
                    require(sources.contains(id.as_str()), "missing tracking source")?;
                    // Only the face slot accepts an iFacialMocap or OpenSeeFace source.
                    if t.body_source_id.as_ref() == Some(id)
                        || t.fingers_source_id.as_ref() == Some(id)
                    {
                        require(self.entities.iter().any(|e| matches!(e, SceneEntity::Tracking { id: source_id, config, .. } if source_id == id && !config.face_only())), "invalid body source")?;
                    }
                }
            }
        }
        let mut outputs = HashSet::new();
        for o in &self.outputs {
            require(outputs.insert(&o.id), "duplicate output")?;
            require(
                cameras.contains(o.camera_id.as_str()),
                "missing output camera",
            )?;
            require(
                o.format_ok() && (o.id != "preview_main" || o.is_default_format()),
                "invalid output spec",
            )?;
        }
        Ok(())
    }
}
pub fn validate_show_scene(scene: &SceneView) -> Result<(), AppError> {
    scene.validate()?;
    let outputs: HashSet<_> = scene
        .outputs
        .iter()
        .map(|output| output.id.as_str())
        .collect();
    require(
        outputs.contains("output_main") && outputs.contains("preview_main"),
        "show requires main and preview outputs",
    )
}
impl Validate for SceneReplaceParams {
    fn validate(&self) -> Result<(), AppError> {
        require(
            self.expected_revision <= 9_007_199_254_740_991,
            "invalid expected revision",
        )?;
        validate_show_scene(&self.scene)
    }
}
impl Validate for ScenePatch {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(!self.operations.is_empty(), "invalid operation count")?;
        validate_patch_ops(&self.operations, 32)
    }
}
pub fn validate_patch_ops(ops: &[PatchOp], max: usize) -> Result<(), AppError> {
    require(ops.len() <= max, "invalid operation count")?;
    for o in ops {
        match o {
            PatchOp::RenameEntity { name, .. } => require(
                !name.trim().is_empty() && name.trim().encode_utf16().count() <= 128,
                "invalid entity name",
            )?,
            PatchOp::SetTransform { transform, .. } => transform.validate()?,
            PatchOp::CreateEntity { entity } => entity.validate()?,
            PatchOp::SetAvatarTracking { tracking, .. } => require(
                tracking.body.as_ref().is_none_or(|body| body.is_valid()),
                "invalid body tracking",
            )?,
            PatchOp::SetAvatarAnimation { animation, .. } => {
                require(animation.is_valid(), "invalid avatar animation")?
            }
            PatchOp::SetCameraLens { lens, .. } => lens.validate()?,
            PatchOp::SetCameraNavigation { navigation, .. } => navigation.validate()?,
            PatchOp::SetCameraGrading {
                grading: Some(grading),
                ..
            } => grading.validate()?,
            PatchOp::SetAvatarLighting {
                lighting: Some(lighting),
                ..
            } => lighting.validate()?,
            PatchOp::SetMeshPhysics {
                physics: Some(physics),
                ..
            } => physics.validate()?,
            PatchOp::SetAvatarPhysics {
                physics: Some(physics),
                ..
            } => physics.validate()?,
            PatchOp::SetCameraEffects {
                effects: Some(effects),
                ..
            } => effects.validate()?,
            PatchOp::SetCameraSky {
                sky: Some(sky),
                ..
            } => sky.validate()?,
            PatchOp::SetLight { light, .. } => light.validate()?,
            PatchOp::SetHaze { haze, .. } => haze.validate()?,
            PatchOp::SetSnow { snow, .. } => snow.validate()?,
            PatchOp::SetFpsCounter { fps_counter, .. } => fps_counter.validate()?,
            PatchOp::SetScreenWeb { web, .. } => web.validate()?,
            PatchOp::SetScreenCapture { capture, .. } => capture.validate()?,
            PatchOp::SetVmcSender { vmc_sender, .. } => vmc_sender.validate()?,
            PatchOp::SetOutputFormat {
                width,
                height,
                fps,
                render_scale,
                ..
            } => require(
                output_format_ok(*width, *height, *fps, *render_scale),
                "invalid output format",
            )?,
            PatchOp::SetEnvironmentReflections {
                reflections_intensity,
                ..
            } => require(
                reflections_intensity_ok(*reflections_intensity),
                "invalid reflections intensity",
            )?,
            PatchOp::SetTrackingConfig { config, .. } => config.validate()?,
            PatchOp::SetTrackingSmoothing { smoothing, .. } => smoothing.validate()?,
            PatchOp::SetTrackingCalibration {
                calibration: Some(calibration),
                ..
            } => calibration.validate()?,
            PatchOp::SetTrackingMapping { mapping, .. } => mapping.validate()?,
            PatchOp::FitBlendShapeRanges { neutral, .. } => require(
                neutral.iter().all(|(name, value)| {
                    ARKIT_NAMES.contains(&name.as_str()) && (0. ..=1.).contains(value)
                }),
                "invalid blend shape neutral",
            )?,
            PatchOp::SetAvatarExpression { name, settings, .. } => {
                require(expression_name_ok(name), "invalid expression name")?;
                if let Some(settings) = settings {
                    settings.validate()?;
                }
            }
            PatchOp::SetHiddenMeshes { hidden_meshes, .. } => {
                require(mesh_names_ok(hidden_meshes), "invalid hidden meshes")?
            }
            PatchOp::SetMaterialValues { materials, .. } => {
                require(material_group_ok(materials), "invalid material values")?
            }
            PatchOp::SetScreenVideo { video, .. } => {
                require(screen_volume_ok(video.volume), "invalid screen volume")?
            }
            _ => {}
        }
    }
    Ok(())
}
impl Validate for RuntimeFrame {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.schema_version == 1, "unsupported schema version")?;
        require(
            self.elapsed_ms.is_finite() && self.elapsed_ms >= 0.,
            "invalid elapsed time",
        )?;
        if let Some(poses) = &self.avatar_poses {
            require(poses.len() <= 2, "too many avatar poses")?;
            for pose in poses {
                pose.validate()?;
            }
        }
        if let Some(statuses) = &self.tracking_status {
            validate_statuses(statuses)?;
        }
        if let Some(playback) = &self.screen_playback {
            let ids: HashSet<_> = playback.iter().map(|p| &p.entity_id).collect();
            require(
                playback.len() <= MAX_VIDEO_SCREENS
                    && ids.len() == playback.len()
                    && playback
                        .iter()
                        .all(|p| p.position_ms as f64 <= MAX_SAFE_INTEGER),
                "invalid screen playback",
            )?;
        }
        if let Some(resets) = &self.spring_resets {
            let ids: HashSet<_> = resets.iter().map(|r| &r.avatar_id).collect();
            require(
                resets.len() <= 2
                    && ids.len() == resets.len()
                    && resets
                        .iter()
                        .all(|r| r.count >= 1 && r.count as f64 <= MAX_SAFE_INTEGER),
                "invalid spring resets",
            )?;
        }
        if let Some(snow) = &self.snow {
            require(
                snow.cover.is_finite() && (0. ..=1.).contains(&snow.cover),
                "invalid snow cover",
            )?;
        }
        self.scene.validate()
    }
}
impl Validate for FrameApplied {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.cpu_ms.is_finite()
                && self.cpu_ms >= 0.
                && self.gpu_ms.is_none_or(|x| x.is_finite() && x >= 0.),
            "invalid timing",
        )
    }
}
impl Validate for RendererDiagnostics {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            !self.renderer_epoch.is_empty() && self.renderer_epoch.encode_utf16().count() <= 256,
            "invalid renderer epoch",
        )?;
        require(
            [
                self.geometries,
                self.textures,
                self.live_materials,
                self.asset_cache_entries,
                self.queued_frames,
                self.queued_captures,
            ]
            .iter()
            .all(|n| *n <= 1_000_000),
            "diagnostic count exceeds budget",
        )
    }
}
impl Validate for CaptureParams {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.max_age_ms == 500, "invalid capture age")
    }
}
impl Validate for BenchmarkRun {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.progress.is_finite() && (0. ..=1.).contains(&self.progress),
            "invalid progress",
        )
    }
}
impl Validate for CaptureRecord {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.width > 0
                && self.width <= 1920
                && self.height > 0
                && self.height <= 1080
                && self.bytes <= 2 * 1024 * 1024,
            "invalid capture size",
        )?;
        require(
            !self.resource_uri.is_empty() && utc_datetime(&self.created_at_utc),
            "invalid capture resource or date",
        )?;
        hash(&self.sha256)
    }
}
fn hash(s: &str) -> Result<(), AppError> {
    require(
        s.len() == 64
            && s.bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),
        "invalid SHA-256",
    )
}
impl Validate for AppStatus {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.schema_version == 1, "unsupported schema version")?;
        if let Some(statuses) = &self.tracking_status {
            validate_statuses(statuses)?;
        }
        if let Some(statuses) = &self.vmc_senders {
            validate_vmc_statuses(statuses)?;
        }
        if let Some(youtube) = &self.youtube {
            youtube.validate()?;
        }
        if let Some(captures) = &self.captures {
            validate_capture_entries(captures)?;
        }
        if let Some(addresses) = &self.local_addresses {
            require(
                addresses.len() <= 8
                    && addresses
                        .iter()
                        .all(|a| a.parse::<std::net::Ipv4Addr>().is_ok()),
                "invalid local addresses",
            )?;
        }
        for o in &self.outputs {
            if let Some(f) = &o.last_frame {
                f.validate()?;
            }
        }
        Ok(())
    }
}
impl Validate for EvidenceManifest {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        for r in &self.resources {
            hash(&r.sha256)?;
        }
        Ok(())
    }
}
impl Validate for AssetRecord {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.importer_version == 1, "unsupported importer version")?;
        require(
            !self.name.trim().is_empty() && self.name.encode_utf16().count() <= 128,
            "invalid asset name",
        )?;
        require(
            self.source_url
                .as_ref()
                .is_none_or(|s| url::Url::parse(s).is_ok()),
            "invalid source URL",
        )?;
        credits_ok(&self.credits)?;
        catalog_ok(&self.catalog)?;
        expressions_ok(&self.expressions)?;
        if let Some(rig) = &self.rig {
            rig.validate()?;
        }
        if let Some(meshes) = &self.meshes {
            require(
                mesh_names_ok(meshes.iter().map(|m| &m.name)),
                "invalid mesh list",
            )?;
        }
        if let Some(materials) = &self.materials {
            require(asset_materials_ok(materials), "invalid material list")?;
        }
        if let Some(bounds) = &self.bounds {
            require(
                bounds.is_valid() && matches!(self.format, AssetFormat::Glb | AssetFormat::Vrm),
                "invalid bounds",
            )?;
        }
        // B28 R1: the same cross-field rules as `AssetRecordSchema`.
        if self.format.is_image() {
            let image = self
                .image
                .as_ref()
                .ok_or_else(|| invalid("image record needs image"))?;
            require(
                AssetImage::size_ok(image.width, image.height)
                    && (1..=MAX_IMAGE_FRAMES).contains(&image.frames),
                "invalid image size",
            )?;
            require(
                self.id.starts_with("image_")
                    && self.expressions.is_empty()
                    && self.rig.is_none()
                    && self.eye_bones.is_none()
                    && self.meshes.is_none()
                    && self.materials.is_none()
                    && self.animation.is_none(),
                "invalid image record",
            )?;
        } else if self.format.is_hdr() {
            let image = self
                .image
                .as_ref()
                .ok_or_else(|| invalid("HDR record needs image"))?;
            require(
                AssetImage::size_ok(image.width, image.height),
                "invalid HDR size",
            )?;
            require(
                self.id.starts_with("hdr_")
                    && self.expressions.is_empty()
                    && self.rig.is_none()
                    && self.eye_bones.is_none()
                    && self.meshes.is_none()
                    && self.materials.is_none()
                    && self.animation.is_none(),
                "invalid HDR record",
            )?;
        } else {
            require(
                self.image.is_none() && !self.id.starts_with("image_") && !self.id.starts_with("hdr_"),
                "invalid model record",
            )?;
        }
        // B29 R1: the same cross-field rules as `AssetRecordSchema`.
        if self.format.is_video() {
            let video = self
                .video
                .as_ref()
                .ok_or_else(|| invalid("video record needs video"))?;
            require(video.ok_for(&self.format), "invalid video fields")?;
            require(
                self.id.starts_with("video_")
                    && self.bytes <= MAX_VIDEO_BYTES
                    && self.expressions.is_empty()
                    && self.rig.is_none()
                    && self.eye_bones.is_none()
                    && self.meshes.is_none()
                    && self.materials.is_none()
                    && self.animation.is_none(),
                "invalid video record",
            )?;
        } else {
            require(
                self.video.is_none() && !self.id.starts_with("video_"),
                "invalid model record",
            )?;
        }
        if self.format.is_animation() {
            let animation = self
                .animation
                .as_ref()
                .ok_or_else(|| invalid("animation record needs animation"))?;
            require(animation.is_valid(), "invalid animation fields")?;
            require(
                self.id.starts_with("animation_")
                    && self.expressions.is_empty()
                    && self.rig.is_none()
                    && self.eye_bones.is_none()
                    && self.meshes.is_none()
                    && self.materials.is_none()
                    && self.image.is_none()
                    && self.video.is_none(),
                "invalid animation record",
            )?;
        } else {
            require(
                self.animation.is_none() && !self.id.starts_with("animation_"),
                "invalid model record",
            )?;
        }
        hash(&self.sha256)
    }
}
pub fn validate_call(method: &str, params: &Value) -> Result<(), AppError> {
    match method {
        "appStatus" => require(
            params.as_object().is_some_and(|o| o.is_empty()),
            "expected empty params",
        ),
        "sceneInspect" => decode::<SceneInspectParams>(params).map(|_| ()),
        "scenePatch" => decode::<ScenePatch>(params)?.validate(),
        "sceneReplace" => decode::<SceneReplaceParams>(params)?.validate(),
        "cameraSelect" => decode::<CameraSelectParams>(params).map(|_| ()),
        "blueprintRun" => decode::<BlueprintRunParams>(params)?.validate(),
        "blueprintEdit" => validate_blueprint_ops(&decode::<BlueprintEditParams>(params)?.ops),
        "proposalApply" => decode::<ProposalApplyParams>(params)?.validate(),
        "blueprintInspect" => decode::<BlueprintInspectParams>(params).map(|_| ()),
        "blueprintDebug" => decode::<BlueprintDebugParams>(params).map(|_| ()),
        "trackingProbe" => {
            let p = decode::<TrackingProbeParams>(params)?;
            require(id_text_ok(&p.source_id), "invalid source ID")
        }
        "physicsProbe" => require(
            params.as_object().is_some_and(|o| o.is_empty()),
            "expected empty params",
        ),
        "captureFrame" => decode::<CaptureParams>(params)?.validate(),
        "benchmarkStart" => decode::<BenchmarkParams>(params).map(|_| ()),
        "benchmarkStatus" | "benchmarkCancel" => decode::<RunParams>(params).map(|_| ()),
        "evidenceRead" => decode::<EvidenceReadParams>(params).map(|_| ()),
        "assetList" => decode::<AssetListParams>(params)?.validate(),
        "cameraScreenshot" => decode::<CameraScreenshotParams>(params)?.validate(),
        "integrationsSet" => decode::<IntegrationsSetParams>(params)?.validate(),
        "expressionGet" => {
            let p = decode::<ExpressionGetParams>(params)?;
            require(id_text_ok(&p.avatar_id), "invalid avatar ID")
        }
        "meshList" => {
            let p = decode::<MeshListParams>(params)?;
            require(id_text_ok(&p.avatar_id), "invalid avatar ID")
        }
        "materialList" => {
            let p = decode::<MaterialListParams>(params)?;
            require(id_text_ok(&p.entity_id), "invalid entity ID")
        }
        "expressionSet" => {
            let p = decode::<ExpressionSetParams>(params)?;
            require(
                id_text_ok(&p.avatar_id) && expression_name_ok(&p.name),
                "invalid expression call",
            )
        }
        _ => Err(invalid("unknown method")),
    }
}
pub fn parse_call(bytes: &[u8]) -> Result<Call, AppError> {
    require(bytes.len() <= MAX_MESSAGE_BYTES, "oversized message")?;
    let value: Value = serde_json::from_slice(bytes).map_err(|e| invalid(e.to_string()))?;
    let c: Call = decode(&value)?;
    require(c.kind == "call", "expected call")?;
    validate_call(&c.method, &c.params)?;
    Ok(c)
}
fn reply_data(result: &Value) -> Result<Option<&Value>, AppError> {
    let o = result.as_object().ok_or_else(|| invalid("invalid reply"))?;
    match o.get("ok").and_then(Value::as_bool) {
        Some(true) => {
            require(
                o.len() == 2 && o.contains_key("data"),
                "invalid success reply",
            )?;
            Ok(o.get("data"))
        }
        Some(false) => {
            require(
                o.len() == 2 && o.contains_key("error"),
                "invalid error reply",
            )?;
            decode::<AppError>(&o["error"])?;
            Ok(None)
        }
        _ => Err(invalid("invalid reply discriminator")),
    }
}
fn validate_blueprint_edit_result(r: &BlueprintEditResult) -> Result<(), AppError> {
    require(
        r.keystrokes.len() <= 64
            && r.keystrokes
                .iter()
                .all(|k| (1..=64).contains(&k.chars().count())),
        "invalid keystrokes",
    )?;
    require(
        r.held_keys.len() <= 16
            && r.held_keys
                .iter()
                .all(|k| (1..=32).contains(&k.chars().count())),
        "invalid held keys",
    )?;
    require(r.youtube.is_none_or(|y| y), "invalid YouTube flag")?;
    validate_device_kinds(&r.devices)
}
pub fn validate_result(method: &str, result: &Value) -> Result<(), AppError> {
    let known = matches!(
        method,
        "appStatus"
            | "sceneInspect"
            | "scenePatch"
            | "sceneReplace"
            | "cameraSelect"
            | "blueprintRun"
            | "blueprintEdit"
            | "proposalApply"
            | "blueprintInspect"
            | "blueprintDebug"
            | "trackingProbe"
            | "physicsProbe"
            | "captureFrame"
            | "benchmarkStart"
            | "benchmarkStatus"
            | "benchmarkCancel"
            | "evidenceRead"
            | "assetList"
            | "expressionGet"
            | "expressionSet"
            | "meshList"
            | "materialList"
            | "cameraScreenshot"
            | "integrationsSet"
    );
    require(known, "unknown method")?;
    let Some(data) = reply_data(result)? else {
        return Ok(());
    };
    match method {
        "appStatus" => decode::<AppStatus>(data)?.validate(),
        "sceneInspect" => decode::<SceneView>(data)?.validate(),
        "sceneReplace" => validate_show_scene(&decode::<SceneView>(data)?),
        "scenePatch" | "cameraSelect" | "blueprintRun" => {
            decode::<RevisionResult>(data).map(|_| ())
        }
        "blueprintEdit" => validate_blueprint_edit_result(&decode::<BlueprintEditResult>(data)?),
        "proposalApply" => {
            let r = decode::<ProposalApplyResult>(data)?;
            r.blueprint
                .as_ref()
                .map_or(Ok(()), validate_blueprint_edit_result)
        }
        "blueprintInspect" => validate_blueprint_inspect(data),
        "blueprintDebug" => validate_blueprint_debug(data),
        "trackingProbe" => decode::<TrackingProbe>(data)?.validate(),
        "physicsProbe" => decode::<PhysicsProbe>(data)?.validate(),
        "captureFrame" => decode::<CaptureRecord>(data)?.validate(),
        "benchmarkStart" | "benchmarkStatus" | "benchmarkCancel" => {
            decode::<BenchmarkRun>(data)?.validate()
        }
        "evidenceRead" => decode::<EvidenceManifest>(data)?.validate(),
        "assetList" => decode::<AssetList>(data)?.validate(),
        "expressionGet" | "expressionSet" => decode::<ExpressionState>(data)?.validate(),
        "meshList" => decode::<MeshList>(data)?.validate(),
        "materialList" => decode::<MaterialList>(data)?.validate(),
        "cameraScreenshot" => decode::<CameraScreenshotResult>(data)?.validate(),
        "integrationsSet" => decode::<YouTubeStatus>(data)?.validate(),
        _ => unreachable!(),
    }
}
/// The byte limit of a clock message (mirrors `clockByteLimit` in TypeScript). A clock with
/// tracking, device input, or YouTube events uses the large limit: tracking samples, 32 device
/// events with 4 pads, and 8 chat events do not fit the plain limit. Any other clock uses the
/// plain limit.
pub fn clock_byte_limit(tracking: Option<&TrackingUpdate>, input: Option<&InputUpdate>) -> usize {
    if tracking.is_some() || input.is_some_and(|i| i.devices.is_some() || i.youtube.is_some()) {
        MAX_TRACKING_CLOCK_BYTES
    } else {
        MAX_CLOCK_BYTES
    }
}
pub fn parse_wire(bytes: &[u8]) -> Result<WireMessage, AppError> {
    require(
        bytes.len() <= MAX_SCREENSHOT_MESSAGE_BYTES,
        "oversized message",
    )?;
    let value: Value = serde_json::from_slice(bytes).map_err(|e| invalid(e.to_string()))?;
    let msg: WireMessage = decode(&value)?;
    let limit = match msg {
        WireMessage::ScreenshotReply { .. } => MAX_SCREENSHOT_MESSAGE_BYTES,
        WireMessage::CaptureReply { .. } => MAX_CAPTURE_MESSAGE_BYTES,
        _ => MAX_MESSAGE_BYTES,
    };
    require(bytes.len() <= limit, "oversized ordinary message")?;
    match &msg {
        WireMessage::Clock {
            elapsed_ms,
            tracking,
            input,
            ..
        } => {
            if let Some(update) = tracking {
                update.validate()?;
            }
            if let Some(update) = input {
                update.validate()?;
            }
            require(
                bytes.len() <= clock_byte_limit(tracking.as_ref(), input.as_ref()),
                "oversized clock",
            )?;
            require(*elapsed_ms <= 9_007_199_254_740_991, "unsafe clock time")?;
        }
        WireMessage::Auth {
            schema_version,
            token,
            ..
        } => {
            require(!token.is_empty(), "empty token")?;
            require(*schema_version == 1, "unsupported schema version")?;
        }
        WireMessage::AuthReply { schema_version, .. } => {
            require(*schema_version == 1, "unsupported schema version")?
        }
        WireMessage::Call { method, params, .. } => validate_call(method, params)?,
        WireMessage::Reply { result, .. } => {
            reply_data(result)?;
        }
        WireMessage::Frame { frame } => frame.validate()?,
        WireMessage::Applied { frame } => frame.validate()?,
        WireMessage::Diagnostics { diagnostics } => {
            require(
                bytes.len() <= MAX_DIAGNOSTICS_BYTES,
                "oversized diagnostics",
            )?;
            diagnostics.validate()?;
        }
        WireMessage::CaptureRequest { params, .. } => params.validate()?,
        WireMessage::CaptureReply { result, .. } => {
            if let Some(data) = reply_data(result)? {
                let d: CaptureReplyData = decode(data)?;
                d.metadata.frame.validate()?;
                require(
                    d.metadata.width > 0
                        && d.metadata.width <= 1920
                        && d.metadata.height > 0
                        && d.metadata.height <= 1080,
                    "invalid capture dimensions",
                )?;
                validate_base64(&d.png_base64, MAX_CAPTURE_PNG_BYTES)?;
            }
        }
        WireMessage::ScreenshotRequest { params, .. } => params.validate()?,
        WireMessage::ScreenshotReply { result, .. } => {
            if let Some(data) = reply_data(result)? {
                decode::<ScreenshotReplyData>(data)?.validate()?;
            }
        }
        WireMessage::VmcPoses { tick, poses, .. } => {
            require(*tick <= 9_007_199_254_740_991, "unsafe VMC tick")?;
            validate_vmc_poses(poses)?;
        }
        WireMessage::CaptureStatus { revision, screens } => {
            require(*revision <= 9_007_199_254_740_991, "unsafe revision")?;
            validate_capture_screens(screens)?;
        }
        _ => {}
    }
    Ok(msg)
}
impl Validate for ConnectionDescriptor {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.schema_version == 1, "unsupported schema version")?;
        require(!self.token.is_empty(), "empty token")?;
        require(
            loopback_authority(&self.http_origin, "http://", false)
                .is_some_and(|a| loopback_authority(&self.ws_url, "ws://", true) == Some(a)),
            "invalid loopback endpoints",
        )?;
        match self.role {
            Role::Renderer => require(
                self.output_id.is_some()
                    && self.capabilities.iter().all(|c| *c == Capability::Read),
                "invalid renderer grant",
            )?,
            Role::Publisher | Role::Operator => {}
        }
        Ok(())
    }
}
fn shape(input: &Value, canonical: &Value) -> Result<(), AppError> {
    match (input, canonical) {
        (Value::Object(a), Value::Object(b)) => {
            require(
                a.len() == b.len() && b.keys().all(|k| a.contains_key(k)),
                "missing required field",
            )?;
            for (k, v) in b {
                shape(&a[k], v)?;
            }
        }
        (Value::Array(a), Value::Array(b)) => {
            for (x, y) in a.iter().zip(b) {
                shape(x, y)?;
            }
        }
        _ => {}
    }
    Ok(())
}
fn scalar_checks(v: &Value) -> Result<(), AppError> {
    match v {
        Value::Object(o) => {
            for (k, v) in o {
                if matches!(
                    k.as_str(),
                    "id" | "sceneId"
                        | "sessionId"
                        | "requestId"
                        | "entityId"
                        | "assetId"
                        | "cameraId"
                        | "outputId"
                        | "runId"
                        | "evidenceId"
                        | "sourceId"
                        | "avatarId"
                        | "bodySourceId"
                        | "faceSourceId"
                ) && !v.is_null()
                {
                    require(
                        v.as_str()
                            .is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 256),
                        "invalid ID",
                    )?;
                }
                if matches!(
                    k.as_str(),
                    "revision"
                        | "generation"
                        | "packets"
                        | "invalidPackets"
                        | "expectedRevision"
                        | "sequence"
                        | "tick"
                        | "bytes"
                        | "width"
                        | "height"
                        | "sessionTag"
                        | "cameraTag"
                ) && !v.is_null()
                {
                    require(
                        v.as_u64().is_some_and(|n| n <= 9_007_199_254_740_991),
                        "invalid unsigned safe integer",
                    )?;
                }
                if k == "sha256" {
                    hash(v.as_str().ok_or_else(|| invalid("invalid SHA-256"))?)?;
                }
                if k == "capabilities" {
                    let values = v
                        .as_array()
                        .ok_or_else(|| invalid("invalid capabilities"))?;
                    let mut seen = HashSet::new();
                    require(
                        values.iter().all(|x| seen.insert(x.as_str())),
                        "duplicate capabilities",
                    )?;
                }
                if k == "ids" {
                    for id in v.as_array().ok_or_else(|| invalid("invalid IDs"))? {
                        require(
                            id.as_str()
                                .is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 256),
                            "invalid ID",
                        )?;
                    }
                }
                if k != "expressions" {
                    scalar_checks(v)?;
                }
            }
        }
        Value::Array(a) => {
            for v in a {
                scalar_checks(v)?;
            }
        }
        _ => {}
    }
    Ok(())
}
fn validate_base64(s: &str, max_bytes: usize) -> Result<(), AppError> {
    let bytes = s.as_bytes();
    let padding = if s.ends_with("==") {
        2
    } else if s.ends_with('=') {
        1
    } else {
        0
    };
    require(
        bytes.len().is_multiple_of(4) && bytes.len() <= max_bytes.div_ceil(3) * 4,
        "invalid base64 length",
    )?;
    require(
        bytes[..bytes.len() - padding]
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || *b == b'+' || *b == b'/'),
        "invalid base64",
    )?;
    require(
        bytes.len() / 4 * 3 - padding <= max_bytes,
        "oversized PNG encoding",
    )
}
impl<T> Reply<T> {
    pub fn success(data: T) -> Self {
        Self::Success(Success { ok: true, data })
    }
    pub fn failure(error: AppError) -> Self {
        Self::Failure(Failure { ok: false, error })
    }
}
pub fn validate_value<T: serde::de::DeserializeOwned + Serialize + Validate>(
    value: &Value,
) -> Result<T, AppError> {
    let typed: T = decode(value)?;
    typed.validate()?;
    Ok(typed)
}
fn loopback_authority(url: &str, prefix: &str, websocket: bool) -> Option<String> {
    let parsed = url::Url::parse(url).ok()?;
    if parsed.scheme() != prefix.trim_end_matches("://")
        || parsed.host_str() != Some("127.0.0.1")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || parsed.path() != if websocket { "/ws" } else { "/" }
    {
        return None;
    }
    Some(format!(
        "{}:{}",
        parsed.host_str()?,
        parsed.port_or_known_default()?
    ))
}
fn utc_datetime(s: &str) -> bool {
    let Some(s) = s.strip_suffix('Z') else {
        return false;
    };
    let (whole, fraction) = s.split_once('.').unwrap_or((s, ""));
    if whole.len() != 19
        || (s.contains('.') && fraction.is_empty())
        || (!fraction.is_empty() && !fraction.bytes().all(|b| b.is_ascii_digit()))
    {
        return false;
    }
    let b = whole.as_bytes();
    if b[4] != b'-' || b[7] != b'-' || b[10] != b'T' || b[13] != b':' || b[16] != b':' {
        return false;
    }
    let parse = |start, end| whole.get(start..end).and_then(|x| x.parse::<u32>().ok());
    let (Some(year), Some(month), Some(day), Some(hour), Some(minute), Some(second)) = (
        parse(0, 4),
        parse(5, 7),
        parse(8, 10),
        parse(11, 13),
        parse(14, 16),
        parse(17, 19),
    ) else {
        return false;
    };
    let days = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) {
                29
            } else {
                28
            }
        }
        _ => 0,
    };
    day > 0 && day <= days && hour < 24 && minute < 60 && second < 60
}
impl Validate for DiagnosticMarker {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        Ok(())
    }
}
impl Validate for CaptureBytes {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        self.frame.validate()?;
        require(
            self.png.len() <= 2 * 1024 * 1024
                && self.width > 0
                && self.width <= 1920
                && self.height > 0
                && self.height <= 1080,
            "invalid capture bytes",
        )
    }
}
impl Validate for AppError {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)
    }
}
impl Validate for OutputSpec {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.format_ok(), "invalid output spec")
    }
}
impl Validate for EntityBase {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        self.transform.validate()
    }
}
impl Validate for SceneEntity {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        self.transform().validate()?;
        if let Self::Tracking {
            config,
            smoothing,
            calibration,
            mapping,
            ..
        } = self
        {
            config.validate()?;
            if let Some(smoothing) = smoothing {
                smoothing.validate()?;
            }
            if let Some(calibration) = calibration {
                calibration.validate()?;
            }
            if let Some(mapping) = mapping {
                mapping.validate()?;
            }
        }
        if let Self::Camera {
            lens,
            navigation,
            grading,
            effects,
            sky,
            ..
        } = self
        {
            lens.validate()?;
            if let Some(grading) = grading {
                grading.validate()?;
            }
            if let Some(effects) = effects {
                effects.validate()?;
            }
            if let Some(navigation) = navigation {
                navigation.validate()?;
            }
            if let Some(sky) = sky {
                sky.validate()?;
            }
        }
        if let Self::Light { light, .. } = self {
            light.validate()?;
        }
        if let Self::Haze { haze, .. } = self {
            haze.validate()?;
        }
        if let Self::Snow { snow, .. } = self {
            snow.validate()?;
        }
        if let Self::FpsCounter { fps_counter, .. } = self {
            fps_counter.validate()?;
        }
        if let Self::VmcSender { vmc_sender, .. } = self {
            vmc_sender.validate()?;
        }
        if let Self::Screen { content, .. } = self {
            content.validate()?;
        }
        if let Self::Environment {
            reflections_intensity: Some(n),
            ..
        } = self
        {
            require(
                reflections_intensity_ok(*n),
                "invalid reflections intensity",
            )?;
        }
        if let Self::Avatar {
            expressions: Some(expressions),
            ..
        } = self
        {
            require(
                expressions.len() <= MAX_EXPRESSIONS
                    && expressions.keys().all(|name| expression_name_ok(name)),
                "invalid avatar expressions",
            )?;
            for settings in expressions.values() {
                settings.validate()?;
            }
        }
        if let Self::Avatar {
            hidden_meshes: Some(hidden),
            ..
        } = self
        {
            require(mesh_names_ok(hidden), "invalid hidden meshes")?;
        }
        if let Self::Avatar {
            lighting: Some(lighting),
            ..
        } = self
        {
            lighting.validate()?;
        }
        if let Self::Mesh {
            physics: Some(physics),
            ..
        } = self
        {
            physics.validate()?;
        }
        if let Self::Avatar {
            physics: Some(physics),
            ..
        } = self
        {
            physics.validate()?;
        }
        if let Self::Avatar {
            materials: Some(materials),
            ..
        }
        | Self::Mesh {
            materials: Some(materials),
            ..
        } = self
        {
            require(material_group_ok(materials), "invalid material values")?;
        }
        if let Self::Avatar {
            tracking: Some(tracking),
            ..
        } = self
        {
            require(
                tracking.body.as_ref().is_none_or(|body| body.is_valid()),
                "invalid body tracking",
            )?;
        }
        if let Self::Avatar {
            animation: Some(animation),
            ..
        } = self
        {
            require(animation.is_valid(), "invalid avatar animation")?;
        }
        Ok(())
    }
}
impl Validate for BenchmarkParams {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)
    }
}
impl Validate for Call {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(self.kind == "call", "expected call")?;
        validate_call(&self.method, &self.params)
    }
}
impl Validate for CaptureReplyData {
    fn validate(&self) -> Result<(), AppError> {
        self.metadata.frame.validate()?;
        require(
            self.metadata.width > 0
                && self.metadata.width <= 1920
                && self.metadata.height > 0
                && self.metadata.height <= 1080,
            "invalid capture dimensions",
        )?;
        validate_base64(&self.png_base64, MAX_CAPTURE_PNG_BYTES)
    }
}

fn normalize_numbers(value: &Value) -> Value {
    match value {
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                if f.is_finite() && f.fract() == 0. && (0. ..=9_007_199_254_740_991.).contains(&f) {
                    return Value::from(f as u64);
                }
            }
            value.clone()
        }
        Value::Array(a) => Value::Array(a.iter().map(normalize_numbers).collect()),
        Value::Object(o) => Value::Object(
            o.iter()
                .map(|(k, v)| (k.clone(), normalize_numbers(v)))
                .collect(),
        ),
        _ => value.clone(),
    }
}
