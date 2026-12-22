use super::*;
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum TrackingConfig {
    Vmc {
        enabled: bool,
        #[serde(rename = "bindAddress")]
        bind_address: String,
        port: u16,
        #[serde(rename = "senderAddress")]
        sender_address: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        positions: Option<VmcPositionRule>,
    },
    #[serde(rename = "ifacialmocap")]
    IFacialMocap {
        enabled: bool,
        #[serde(rename = "bindAddress")]
        bind_address: String,
        port: u16,
        #[serde(rename = "phoneAddress")]
        phone_address: Option<String>,
    },
    #[serde(rename = "openseeface")]
    OpenSeeFace {
        enabled: bool,
        #[serde(rename = "bindAddress")]
        bind_address: String,
        port: u16,
        #[serde(rename = "senderAddress")]
        sender_address: Option<String>,
    },
    Mediapipe {
        enabled: bool,
        #[serde(rename = "deviceId")]
        device_id: String,
        face: bool,
        #[serde(rename = "upperBody")]
        upper_body: bool,
        hands: bool,
        mirror: bool,
    },
    #[serde(rename = "facekit")]
    FaceKit {
        enabled: bool,
        #[serde(rename = "deviceId")]
        device_id: String,
    },
    Remote {
        enabled: bool,
        #[serde(rename = "participantId")]
        participant_id: String,
        #[serde(rename = "offsetMs")]
        offset_ms: u16,
    },
}
/// Which VMC bone positions the composer keeps. A missing rule means `All`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VmcPositionRule {
    All,
    RotationsOnly,
    HipsOnly,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum AvatarIdle {
    #[serde(rename_all = "camelCase")]
    Builtin {
        enabled: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pose: Option<OverlayPoseId>,
    },
    #[serde(rename_all = "camelCase")]
    Clip { enabled: bool, asset_id: Id },
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AvatarTracking {
    pub body_source_id: Option<Id>,
    pub face_source_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fingers_source_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<AvatarBodyTracking>,
}
// The parts of a character that tracking can drive (TRK-05 slice 2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BodyPart {
    Head,
    Body,
    LeftArm,
    RightArm,
    LeftFingers,
    RightFingers,
    LeftLeg,
    RightLeg,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AvatarBodyTracking {
    pub movement_intensity: f64,
    pub tracked_parts: Vec<BodyPart>,
}
impl AvatarBodyTracking {
    /// The intensity is 0 to 2, and the list has at most 8 parts with no duplicate.
    pub fn is_valid(&self) -> bool {
        let unique: std::collections::HashSet<_> = self.tracked_parts.iter().collect();
        self.movement_intensity.is_finite()
            && (0. ..=2.).contains(&self.movement_intensity)
            && self.tracked_parts.len() <= 8
            && unique.len() == self.tracked_parts.len()
    }
}
pub const CALIBRATION_BONES: [&str; 6] = ["hips", "spine", "chest", "upperChest", "neck", "head"];
object!(CalibrationNeutral {
    rotation: Quat,
    space: BoneSpace
});
object!(TrackingCalibration {
    bones: BTreeMap<String, CalibrationNeutral>,
    #[serde(rename = "headPosition", skip_serializing_if = "Option::is_none", default)]
    head_position: Option<Vec3>
});
object!(BlendShapeRange {
    input_min: f64,
    input_max: f64,
    output_min: f64,
    output_max: f64
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackingMapping {
    pub head_intensity: f64,
    pub head_offset: Vec3,
    pub eye_intensity: f64,
    pub blend_shape_sensitivity: f64,
    pub linked_blink: bool,
    pub blend_shapes: BTreeMap<String, BlendShapeRange>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub use_eye_bones: Option<bool>,
}
strings!(BoneSpace { Raw=>"raw",Normalized=>"normalized" });
strings!(TrackingState { Stopped=>"stopped",Waiting=>"waiting",Receiving=>"receiving",Stale=>"stale",Error=>"error",Unavailable=>"unavailable",PermissionNeeded=>"permissionNeeded" });
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackingBone {
    pub rotation: Quat,
    pub space: BoneSpace,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<Vec3>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weight: Option<f64>,
}
object!(TrackingRoot {
    position: Vec3,
    rotation: Quat
});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackingSample {
    pub source_id: Id,
    pub generation: u64,
    pub received_at_ms: f64,
    pub bones: BTreeMap<String, TrackingBone>,
    pub expressions: BTreeMap<String, f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<TrackingRoot>,
    #[serde(
        rename = "headPosition",
        skip_serializing_if = "Option::is_none",
        default
    )]
    pub head_position: Option<Vec3>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackingStatus {
    pub source_id: Id,
    pub generation: u64,
    pub state: TrackingState,
    pub packets: u64,
    pub invalid_packets: u64,
    pub last_received_at_ms: Option<f64>,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inference_ms: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unmatched_packets: Option<u64>,
}
object!(TrackingUpdate {samples:Vec<TrackingSample>,statuses:Vec<TrackingStatus>});
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackingProbeParams {
    pub source_id: Id,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reset_peaks: Option<bool>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackingProbe {
    pub source_id: Id,
    pub generation: u64,
    pub state: TrackingState,
    pub values: BTreeMap<String, f64>,
    pub peaks: BTreeMap<String, f64>,
    pub present_channels: Vec<String>,
    pub eye_bones: bool,
}
impl Validate for TrackingProbe {
    fn validate(&self) -> Result<(), AppError> {
        require(
            crate::id_text_ok(&self.source_id) && self.generation <= 9_007_199_254_740_991,
            "invalid probe source",
        )?;
        for map in [&self.values, &self.peaks] {
            for (name, value) in map {
                require(
                    crate::ARKIT_NAMES.contains(&name.as_str()) && within(*value, 0., 1.),
                    "invalid probe value",
                )?;
            }
        }
        let unique: HashSet<&String> = self.present_channels.iter().collect();
        require(
            self.present_channels.len() <= crate::ARKIT_NAMES.len()
                && unique.len() == self.present_channels.len()
                && self
                    .present_channels
                    .iter()
                    .all(|name| crate::ARKIT_NAMES.contains(&name.as_str())),
            "invalid probe channels",
        )
    }
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct IdleBone {
    pub rotation: Quat,
    pub space: BoneSpace,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<Vec3>,
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AvatarPose {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_bones: Option<BTreeMap<String, IdleBone>>,
    pub avatar_id: Id,
    pub bones: BTreeMap<String, TrackingBone>,
    pub expressions: BTreeMap<String, f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<TrackingRoot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bone_offsets: Option<BTreeMap<String, Quat>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bone_translations: Option<BTreeMap<String, Vec3>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bone_scales: Option<BTreeMap<String, f64>>,
    #[serde(
        rename = "headPosition",
        skip_serializing_if = "Option::is_none",
        default
    )]
    pub head_position: Option<Vec3>,
}
/// The humanoid bones in the order of `HUMANOID_BONES` in TypeScript (the VMC sender sends them in this order).
pub const HUMANOID_BONES: [&str; 55] = [
    "hips",
    "spine",
    "chest",
    "upperChest",
    "neck",
    "head",
    "leftEye",
    "rightEye",
    "jaw",
    "leftUpperLeg",
    "leftLowerLeg",
    "leftFoot",
    "leftToes",
    "rightUpperLeg",
    "rightLowerLeg",
    "rightFoot",
    "rightToes",
    "leftShoulder",
    "leftUpperArm",
    "leftLowerArm",
    "leftHand",
    "rightShoulder",
    "rightUpperArm",
    "rightLowerArm",
    "rightHand",
    "leftThumbMetacarpal",
    "leftThumbProximal",
    "leftThumbDistal",
    "leftIndexProximal",
    "leftIndexIntermediate",
    "leftIndexDistal",
    "leftMiddleProximal",
    "leftMiddleIntermediate",
    "leftMiddleDistal",
    "leftRingProximal",
    "leftRingIntermediate",
    "leftRingDistal",
    "leftLittleProximal",
    "leftLittleIntermediate",
    "leftLittleDistal",
    "rightThumbMetacarpal",
    "rightThumbProximal",
    "rightThumbDistal",
    "rightIndexProximal",
    "rightIndexIntermediate",
    "rightIndexDistal",
    "rightMiddleProximal",
    "rightMiddleIntermediate",
    "rightMiddleDistal",
    "rightRingProximal",
    "rightRingIntermediate",
    "rightRingDistal",
    "rightLittleProximal",
    "rightLittleIntermediate",
    "rightLittleDistal",
];
pub fn humanoid_bone(name: &str) -> bool {
    const CORE: &[&str] = &[
        "hips",
        "spine",
        "chest",
        "upperChest",
        "neck",
        "head",
        "leftEye",
        "rightEye",
        "jaw",
        "leftUpperLeg",
        "leftLowerLeg",
        "leftFoot",
        "leftToes",
        "rightUpperLeg",
        "rightLowerLeg",
        "rightFoot",
        "rightToes",
        "leftShoulder",
        "leftUpperArm",
        "leftLowerArm",
        "leftHand",
        "rightShoulder",
        "rightUpperArm",
        "rightLowerArm",
        "rightHand",
    ];
    CORE.contains(&name)
        || ["left", "right"].iter().any(|side| {
            name.strip_prefix(side).is_some_and(|n| {
                [
                    "ThumbMetacarpal",
                    "ThumbProximal",
                    "ThumbDistal",
                    "IndexProximal",
                    "IndexIntermediate",
                    "IndexDistal",
                    "MiddleProximal",
                    "MiddleIntermediate",
                    "MiddleDistal",
                    "RingProximal",
                    "RingIntermediate",
                    "RingDistal",
                    "LittleProximal",
                    "LittleIntermediate",
                    "LittleDistal",
                ]
                .contains(&n)
            })
        })
}
impl TrackingConfig {
    /// iFacialMocap, OpenSeeFace and FaceKit give a head and a face only, so an avatar uses them only in the face slot.
    pub fn face_only(&self) -> bool {
        matches!(
            self,
            Self::IFacialMocap { .. } | Self::OpenSeeFace { .. } | Self::FaceKit { .. }
        )
    }
}
impl Validate for TrackingConfig {
    fn validate(&self) -> Result<(), AppError> {
        match self {
            Self::Vmc {
                bind_address,
                port,
                sender_address,
                ..
            }
            | Self::IFacialMocap {
                bind_address,
                port,
                phone_address: sender_address,
                ..
            }
            | Self::OpenSeeFace {
                bind_address,
                port,
                sender_address,
                ..
            } => {
                require(
                    bind_address.parse::<std::net::IpAddr>().is_ok() && *port > 0,
                    "invalid receiver endpoint",
                )?;
                if let Some(s) = sender_address {
                    require(
                        s.parse::<std::net::IpAddr>().is_ok(),
                        "invalid sender address",
                    )?;
                }
            }
            Self::Mediapipe {
                enabled,
                device_id,
                face,
                upper_body,
                hands,
                ..
            } => require(
                device_id.encode_utf16().count() <= 512
                    && (!enabled || *face || *upper_body || *hands),
                "invalid webcam config",
            )?,
            Self::FaceKit { device_id, .. } => require(
                device_id.encode_utf16().count() <= 512,
                "invalid facekit config",
            )?,
            Self::Remote {
                participant_id,
                offset_ms,
                ..
            } => require(
                participant_id.encode_utf16().count() <= 64
                    && *offset_ms <= 2000
                    && offset_ms % 100 == 0,
                "invalid remote config",
            )?,
        }
        Ok(())
    }
}
fn rotation(q: &Quat) -> Result<(), AppError> {
    require(
        q.iter().all(|v| v.is_finite())
            && (q.iter().map(|v| v * v).sum::<f64>().sqrt() - 1.).abs() <= 0.001,
        "invalid tracking rotation",
    )
}
fn channels(
    bones: &BTreeMap<String, TrackingBone>,
    expressions: &BTreeMap<String, f64>,
    root: &Option<TrackingRoot>,
) -> Result<(), AppError> {
    require(
        bones.len() <= 64 && expressions.len() <= 64,
        "too many tracking channels",
    )?;
    for (name, bone) in bones {
        require(humanoid_bone(name), "unknown humanoid bone")?;
        rotation(&bone.rotation)?;
        require(
            bone.weight
                .is_none_or(|w| w.is_finite() && (0. ..=1.).contains(&w)),
            "invalid bone weight",
        )?;
        if let Some(p) = bone.position {
            require(p.iter().all(|n| n.is_finite()), "invalid bone position")?;
        }
    }
    for (name, weight) in expressions {
        require(
            !name.is_empty() && name.encode_utf16().count() <= 128 && (0. ..=1.).contains(weight),
            "invalid expression",
        )?;
    }
    if let Some(r) = root {
        rotation(&r.rotation)?;
        require(
            r.position.iter().all(|n| n.is_finite()),
            "invalid root position",
        )?;
    }
    Ok(())
}
fn head_position_ok(position: &Option<Vec3>) -> Result<(), AppError> {
    require(
        position.is_none_or(|p| p.iter().all(|n| n.is_finite())),
        "invalid head position",
    )
}
impl Validate for TrackingSample {
    fn validate(&self) -> Result<(), AppError> {
        head_position_ok(&self.head_position)?;
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.received_at_ms.is_finite()
                && (0. ..=9_007_199_254_740_991.).contains(&self.received_at_ms),
            "invalid tracking time",
        )?;
        channels(&self.bones, &self.expressions, &self.root)
    }
}
impl Validate for AvatarPose {
    fn validate(&self) -> Result<(), AppError> {
        head_position_ok(&self.head_position)?;
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        channels(&self.bones, &self.expressions, &self.root)?;
        if let Some(base) = &self.base_bones {
            require(base.len() <= 64, "too many idle channels")?;
            for (name, bone) in base {
                require(
                    humanoid_bone(name) && bone.space == BoneSpace::Normalized,
                    "invalid idle baseline",
                )?;
                rotation(&bone.rotation)?;
                require(
                    bone.position
                        .is_none_or(|p| p.iter().all(|n| n.is_finite())),
                    "invalid idle position",
                )?;
            }
        }
        if let Some(offsets) = &self.bone_offsets {
            require(offsets.len() <= 55, "too many bone offsets")?;
            for (name, offset) in offsets {
                require(humanoid_bone(name), "invalid bone offset")?;
                rotation(offset)?;
            }
        }
        if let Some(translations) = &self.bone_translations {
            require(translations.len() <= 55, "too many bone translations")?;
            for (name, translation) in translations {
                require(
                    humanoid_bone(name) && translation.iter().all(|v| v.is_finite()),
                    "invalid bone translation",
                )?;
            }
        }
        if let Some(scales) = &self.bone_scales {
            require(scales.len() <= 55, "too many bone scales")?;
            for (name, scale) in scales {
                require(
                    humanoid_bone(name) && scale.is_finite() && (0.5..=1.5).contains(scale),
                    "invalid bone scale",
                )?;
            }
        }
        Ok(())
    }
}
impl Validate for TrackingStatus {
    fn validate(&self) -> Result<(), AppError> {
        scalar_checks(&serde_json::to_value(self).map_err(|e| invalid(e.to_string()))?)?;
        require(
            self.error
                .as_ref()
                .is_none_or(|s| s.encode_utf16().count() <= 512)
                && self
                    .inference_ms
                    .is_none_or(|n| n.is_finite() && (0. ..=60_000.).contains(&n))
                && self
                    .last_received_at_ms
                    .is_none_or(|n| n.is_finite() && (0. ..=9_007_199_254_740_991.).contains(&n)),
            "invalid tracking status",
        )
    }
}
pub(crate) fn validate_statuses(statuses: &[TrackingStatus]) -> Result<(), AppError> {
    require(statuses.len() <= 4, "too many tracking statuses")?;
    let mut ids = HashSet::new();
    for s in statuses {
        require(ids.insert(&s.source_id), "duplicate tracking status")?;
        s.validate()?;
    }
    Ok(())
}
impl Validate for TrackingUpdate {
    fn validate(&self) -> Result<(), AppError> {
        validate_statuses(&self.statuses)?;
        require(self.samples.len() <= 4, "too many tracking samples")?;
        let mut ids = HashSet::new();
        for s in &self.samples {
            require(ids.insert(&s.source_id), "duplicate tracking sample")?;
            s.validate()?;
        }
        Ok(())
    }
}

object!(TrackingSmoothing {
    enabled: bool,
    min_cutoff: f64,
    beta: f64,
    derivative_cutoff: f64
});
impl Validate for TrackingSmoothing {
    fn validate(&self) -> Result<(), AppError> {
        require(
            self.min_cutoff.is_finite() && (0.01..=120.).contains(&self.min_cutoff),
            "invalid smoothing min cutoff",
        )?;
        require(
            self.beta.is_finite() && (0. ..=100.).contains(&self.beta),
            "invalid smoothing beta",
        )?;
        require(
            self.derivative_cutoff.is_finite() && (0.01..=120.).contains(&self.derivative_cutoff),
            "invalid smoothing derivative cutoff",
        )
    }
}
impl Validate for TrackingCalibration {
    fn validate(&self) -> Result<(), AppError> {
        head_position_ok(&self.head_position)?;
        require(
            (1..=6).contains(&self.bones.len()),
            "invalid calibration bone count",
        )?;
        for (name, neutral) in &self.bones {
            require(
                CALIBRATION_BONES.contains(&name.as_str()),
                "invalid calibration bone",
            )?;
            rotation(&neutral.rotation)?;
        }
        Ok(())
    }
}
impl Validate for TrackingMapping {
    fn validate(&self) -> Result<(), AppError> {
        let within = |v: f64, min: f64, max: f64| v.is_finite() && (min..=max).contains(&v);
        require(
            within(self.head_intensity, 0., 2.) && within(self.eye_intensity, 0., 2.),
            "invalid mapping intensity",
        )?;
        require(
            self.head_offset.iter().all(|v| within(*v, -90., 90.)),
            "invalid mapping head offset",
        )?;
        require(
            within(self.blend_shape_sensitivity, 0., 3.),
            "invalid mapping sensitivity",
        )?;
        require(self.blend_shapes.len() <= 52, "too many blend shape ranges")?;
        for (name, r) in &self.blend_shapes {
            require(
                crate::ARKIT_NAMES.contains(&name.as_str()),
                "invalid blend shape name",
            )?;
            require(
                [r.input_min, r.input_max, r.output_min, r.output_max]
                    .iter()
                    .all(|v| within(*v, 0., 1.))
                    && r.input_min < r.input_max
                    && r.output_min <= r.output_max,
                "invalid blend shape range",
            )?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{AvatarPose, TrackingCalibration, TrackingConfig, TrackingMapping, TrackingSample};
    use serde_json::json;

    #[test]
    fn head_position_must_be_finite() {
        use crate::Validate;
        let mut sample: TrackingSample = serde_json::from_value(
            json!({"sourceId":"s","generation":1,"receivedAtMs":0.0,"bones":{},"expressions":{}}),
        )
        .unwrap();
        assert!(sample.validate().is_ok());
        sample.head_position = Some([0., f64::NAN, 0.]);
        assert!(sample.validate().is_err());
    }

    #[test]
    fn head_position_round_trips_present_and_absent() {
        let sample =
            json!({"sourceId":"s","generation":1,"receivedAtMs":0.0,"bones":{},"expressions":{}});
        let pose = json!({"avatarId":"a","bones":{},"expressions":{}});
        let calibration = json!({"bones":{"head":{"rotation":[0.0,0.0,0.0,1.0],"space":"raw"}}});
        for base in [sample, pose, calibration] {
            let mut with = base.clone();
            with["headPosition"] = json!([0.0, 0.02, 0.05]);
            let round = |value: &serde_json::Value| {
                if value.get("sourceId").is_some() {
                    serde_json::to_value(
                        serde_json::from_value::<TrackingSample>(value.clone()).unwrap(),
                    )
                } else if value.get("avatarId").is_some() {
                    serde_json::to_value(
                        serde_json::from_value::<AvatarPose>(value.clone()).unwrap(),
                    )
                } else {
                    serde_json::to_value(
                        serde_json::from_value::<TrackingCalibration>(value.clone()).unwrap(),
                    )
                }
                .unwrap()
            };
            assert_eq!(round(&base), base);
            assert_eq!(round(&with), with);
        }
    }

    #[test]
    fn vmc_positions_round_trip_present_and_absent() {
        let base = json!({"kind":"vmc","enabled":true,"bindAddress":"0.0.0.0","port":39539,"senderAddress":null});
        let absent: TrackingConfig = serde_json::from_value(base.clone()).unwrap();
        assert_eq!(serde_json::to_value(&absent).unwrap(), base);
        for rule in ["all", "rotationsOnly", "hipsOnly"] {
            let mut with = base.clone();
            with["positions"] = json!(rule);
            let parsed: TrackingConfig = serde_json::from_value(with.clone()).unwrap();
            assert_eq!(serde_json::to_value(&parsed).unwrap(), with);
        }
        let mut bad = base.clone();
        bad["positions"] = json!("none");
        assert!(serde_json::from_value::<TrackingConfig>(bad).is_err());
        let ifm = json!({"kind":"ifacialmocap","enabled":true,"bindAddress":"0.0.0.0","port":49983,"phoneAddress":null,"positions":"all"});
        assert!(serde_json::from_value::<TrackingConfig>(ifm).is_err());
    }

    #[test]
    fn use_eye_bones_round_trips_present_and_absent() {
        let base = json!({"headIntensity":1.0,"headOffset":[0.0,0.0,0.0],"eyeIntensity":1.0,"blendShapeSensitivity":1.0,"linkedBlink":false,"blendShapes":{}});
        let absent: TrackingMapping = serde_json::from_value(base.clone()).unwrap();
        assert_eq!(absent.use_eye_bones, None);
        assert_eq!(serde_json::to_value(&absent).unwrap(), base);
        for flag in [true, false] {
            let mut with = base.clone();
            with["useEyeBones"] = json!(flag);
            let parsed: TrackingMapping = serde_json::from_value(with.clone()).unwrap();
            assert_eq!(parsed.use_eye_bones, Some(flag));
            assert_eq!(serde_json::to_value(&parsed).unwrap(), with);
        }
    }
}
