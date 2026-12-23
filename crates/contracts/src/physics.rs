use super::*;
// Physical props, slice 2 (R1 to R5). Mirrors `packages/contracts/src/physics.ts`.
/// R3. Keep in step with `LIMITS.physicalProps`.
pub const MAX_PHYSICAL_PROPS: usize = 16;
/// R3. Keep in step with `PHYSICAL_PROPS_MESSAGE` in `physics.ts`.
pub const PHYSICAL_PROPS_MESSAGE: &str = "Too many physical props";
/// The limits of the probe (R4). Keep in step with `PHYSICS_PROBE_LIMITS` in `physics.ts`.
pub const MAX_CHARACTER_BODIES: u64 = 34;
pub const MAX_REACTING: usize = 2;
pub const MAX_PHYSICS_STEPS: u64 = 4;
pub const MAX_PHYSICS_SKIPPED: usize = 64;
strings!(MeshPhysicsBody { Dynamic=>"dynamic", Fixed=>"fixed" });
strings!(MeshPhysicsShape { Box=>"box", Sphere=>"sphere", Capsule=>"capsule" });
object!(MeshPhysics {
    body: MeshPhysicsBody,
    shape: MeshPhysicsShape,
    mass: f64,
    bounce: f64,
    friction: f64
});
object!(AvatarPhysics {
    collide: bool,
    reaction: f64
});
impl Validate for MeshPhysics {
    fn validate(&self) -> Result<(), AppError> {
        require(
            within(self.mass, 0.01, 1000.)
                && within(self.bounce, 0., 1.)
                && within(self.friction, 0., 2.),
            "invalid prop physics",
        )
    }
}
impl Validate for AvatarPhysics {
    fn validate(&self) -> Result<(), AppError> {
        require(within(self.reaction, 0., 2.), "invalid character physics")
    }
}
/// A present field. `null` is rejected, as the TypeScript schema does.
pub(crate) fn present<'de, D: serde::Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}
strings!(PhysicsEngineState { Off=>"off", Loading=>"loading", Ready=>"ready", Failed=>"failed", Stopped=>"stopped" });
strings!(PhysicsSkipReason { NoModel=>"noModel", NoBounds=>"noBounds", NoRig=>"noRig", NoModelPositions=>"noModelPositions", RawBones=>"rawBones" });
object!(PhysicsSkipped {
    entity_id: Id,
    reason: PhysicsSkipReason
});
object!(PhysicsStageMs {
    mean: f64,
    max: f64
});
// Each nullable field is required, as in `PhysicsProbeSchema`.
object!(PhysicsProbe {
    engine: PhysicsEngineState,
    #[serde(deserialize_with = "nullable")]
    error: Option<String>,
    #[serde(deserialize_with = "nullable")]
    load_ms: Option<f64>,
    props: u64,
    character_bodies: u64,
    reacting: Vec<Id>,
    steps: u64,
    #[serde(deserialize_with = "nullable")]
    stage_ms: Option<PhysicsStageMs>,
    resets: u64,
    skipped: Vec<PhysicsSkipped>
});
impl Validate for PhysicsProbe {
    fn validate(&self) -> Result<(), AppError> {
        let time = |n: f64| n.is_finite() && n >= 0.;
        let mut seen = HashSet::new();
        require(
            self.error
                .as_ref()
                .is_none_or(|error| error.encode_utf16().count() <= 512)
                && self.load_ms.is_none_or(time)
                && self.props <= MAX_PHYSICAL_PROPS as u64
                && self.character_bodies <= MAX_CHARACTER_BODIES
                && self.reacting.len() <= MAX_REACTING
                && self
                    .reacting
                    .iter()
                    .all(|id| id_text_ok(id) && seen.insert(id))
                && self.steps <= MAX_PHYSICS_STEPS
                && self
                    .stage_ms
                    .as_ref()
                    .is_none_or(|stage| time(stage.mean) && time(stage.max))
                && self.resets <= 9_007_199_254_740_991
                && self.skipped.len() <= MAX_PHYSICS_SKIPPED
                && self
                    .skipped
                    .iter()
                    .all(|entry| id_text_ok(&entry.entity_id)),
            "invalid physics probe",
        )
    }
}
