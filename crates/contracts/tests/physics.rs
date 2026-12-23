use opensekai_contracts::{
    parse_wire, validate_call, validate_patch_ops, validate_result, AvatarPhysics, MeshPhysics,
    PatchOp, PhysicsProbe, SceneEntity, SceneView, Validate, MAX_PHYSICAL_PROPS,
    PHYSICAL_PROPS_MESSAGE,
};
use serde_json::{json, Value};
fn vectors(section: &str, validity: &str) -> Vec<Value> {
    let all: Value =
        serde_json::from_str(include_str!("../../../fixtures/protocol/physics.json")).unwrap();
    all[section][validity].as_array().unwrap().clone()
}
fn patch(operation: Value) -> Value {
    json!({"sceneId":"scene_physics","expectedRevision":0,"operations":[operation]})
}
fn reply(data: &Value) -> Value {
    json!({"ok":true,"data":data})
}
// 1 and 1.0 are the same number on the wire.
fn floats(value: &Value) -> Value {
    match value {
        Value::Number(n) => json!(n.as_f64().unwrap()),
        Value::Array(a) => Value::Array(a.iter().map(floats).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, v)| (k.clone(), floats(v))).collect()),
        _ => value.clone(),
    }
}
fn same<T: serde::Serialize>(typed: &T, wire: &Value) -> bool {
    floats(&serde_json::to_value(typed).unwrap()) == floats(wire)
}
// Physics slice 2 R5: the same vectors as packages/contracts/test/physics.test.ts.
#[test]
fn the_prop_group_matches_the_shared_vectors() {
    let op =
        |value: &Value| patch(json!({"kind":"setMeshPhysics","entityId":"prop","physics":value}));
    for vector in vectors("meshPhysics", "valid") {
        let name = &vector["name"];
        let group: MeshPhysics = serde_json::from_value(vector["value"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(group.validate().is_ok(), "{name}");
        assert!(same(&group, &vector["value"]), "{name}");
        assert!(
            validate_call("scenePatch", &op(&vector["value"])).is_ok(),
            "{name}"
        );
    }
    for vector in vectors("meshPhysics", "invalid") {
        let name = &vector["name"];
        let typed = serde_json::from_value::<MeshPhysics>(vector["value"].clone())
            .is_ok_and(|group| group.validate().is_ok());
        assert!(!typed, "{name} passed");
        assert!(
            validate_call("scenePatch", &op(&vector["value"])).is_err(),
            "{name} passed"
        );
    }
}
#[test]
fn the_character_group_matches_the_shared_vectors() {
    let op = |value: &Value| {
        patch(json!({"kind":"setAvatarPhysics","entityId":"performer","physics":value}))
    };
    for vector in vectors("avatarPhysics", "valid") {
        let name = &vector["name"];
        let group: AvatarPhysics = serde_json::from_value(vector["value"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(group.validate().is_ok(), "{name}");
        assert!(same(&group, &vector["value"]), "{name}");
        assert!(
            validate_call("scenePatch", &op(&vector["value"])).is_ok(),
            "{name}"
        );
    }
    for vector in vectors("avatarPhysics", "invalid") {
        let name = &vector["name"];
        let typed = serde_json::from_value::<AvatarPhysics>(vector["value"].clone())
            .is_ok_and(|group| group.validate().is_ok());
        assert!(!typed, "{name} passed");
        assert!(
            validate_call("scenePatch", &op(&vector["value"])).is_err(),
            "{name} passed"
        );
    }
}
#[test]
fn the_entities_match_the_shared_vectors() {
    let op = |entity: &Value| patch(json!({"kind":"createEntity","entity":entity}));
    for vector in vectors("entities", "valid") {
        let name = &vector["name"];
        let entity: SceneEntity = serde_json::from_value(vector["entity"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(entity.validate().is_ok(), "{name}");
        // A missing group stays out, and a present group goes out as it came in.
        assert!(same(&entity, &vector["entity"]), "{name}");
        assert!(
            validate_call("scenePatch", &op(&vector["entity"])).is_ok(),
            "{name}"
        );
    }
    for vector in vectors("entities", "invalid") {
        let name = &vector["name"];
        let typed = serde_json::from_value::<SceneEntity>(vector["entity"].clone())
            .is_ok_and(|entity| entity.validate().is_ok());
        assert!(!typed, "{name} passed");
        assert!(
            validate_call("scenePatch", &op(&vector["entity"])).is_err(),
            "{name} passed"
        );
    }
}
#[test]
fn the_patch_operations_match_the_shared_vectors() {
    for vector in vectors("operations", "valid") {
        let name = &vector["name"];
        let operation: PatchOp = serde_json::from_value(vector["operation"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(
            validate_patch_ops(std::slice::from_ref(&operation), 32).is_ok(),
            "{name}"
        );
        assert!(same(&operation, &vector["operation"]), "{name}");
        assert!(
            validate_call("scenePatch", &patch(vector["operation"].clone())).is_ok(),
            "{name}"
        );
    }
    for vector in vectors("operations", "invalid") {
        let name = &vector["name"];
        let typed = serde_json::from_value::<PatchOp>(vector["operation"].clone())
            .is_ok_and(|operation| validate_patch_ops(&[operation], 32).is_ok());
        assert!(!typed, "{name} passed");
        assert!(
            validate_call("scenePatch", &patch(vector["operation"].clone())).is_err(),
            "{name} passed"
        );
    }
}
#[test]
fn the_scenes_match_the_shared_vectors() {
    for vector in vectors("scenes", "valid") {
        let name = &vector["name"];
        let scene: SceneView = serde_json::from_value(vector["scene"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(scene.validate().is_ok(), "{name}");
        assert!(same(&scene, &vector["scene"]), "{name}");
        assert!(
            validate_result("sceneInspect", &reply(&vector["scene"])).is_ok(),
            "{name}"
        );
    }
    for vector in vectors("scenes", "invalid") {
        let name = &vector["name"];
        let scene: SceneView = serde_json::from_value(vector["scene"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!(
            scene.validate().unwrap_err().message,
            PHYSICAL_PROPS_MESSAGE,
            "{name}"
        );
        assert!(
            validate_result("sceneInspect", &reply(&vector["scene"])).is_err(),
            "{name} passed"
        );
    }
}
#[test]
fn the_limit_counts_only_the_props_with_a_group() {
    assert_eq!(MAX_PHYSICAL_PROPS, 16);
    assert_eq!(PHYSICAL_PROPS_MESSAGE, "Too many physical props");
    let over = vectors("scenes", "invalid")
        .into_iter()
        .find(|vector| vector["name"] == "17 physical props")
        .unwrap();
    let mut scene: SceneView = serde_json::from_value(over["scene"].clone()).unwrap();
    assert_eq!(scene.entities.len(), MAX_PHYSICAL_PROPS + 1);
    // The scene is invalid only because of the count: without one group it is valid.
    if let SceneEntity::Mesh { physics, .. } = &mut scene.entities[0] {
        *physics = None;
    }
    assert!(scene.validate().is_ok());
}
#[test]
fn the_probe_parameters_match_the_shared_vectors() {
    for vector in vectors("probeParams", "valid") {
        assert!(
            validate_call("physicsProbe", &vector["params"]).is_ok(),
            "{}",
            vector["name"]
        );
    }
    for vector in vectors("probeParams", "invalid") {
        assert!(
            validate_call("physicsProbe", &vector["params"]).is_err(),
            "{} passed",
            vector["name"]
        );
    }
}
#[test]
fn the_probe_results_match_the_shared_vectors() {
    for vector in vectors("probes", "valid") {
        let name = &vector["name"];
        let probe: PhysicsProbe = serde_json::from_value(vector["probe"].clone())
            .unwrap_or_else(|e| panic!("{name}: {e}"));
        assert!(probe.validate().is_ok(), "{name}");
        assert!(same(&probe, &vector["probe"]), "{name}");
        assert!(
            validate_result("physicsProbe", &reply(&vector["probe"])).is_ok(),
            "{name}"
        );
    }
    for vector in vectors("probes", "invalid") {
        let name = &vector["name"];
        let typed = serde_json::from_value::<PhysicsProbe>(vector["probe"].clone())
            .is_ok_and(|probe| probe.validate().is_ok());
        assert!(!typed, "{name} passed");
        assert!(
            validate_result("physicsProbe", &reply(&vector["probe"])).is_err(),
            "{name} passed"
        );
    }
    // A failure reply needs no probe.
    let failure = json!({"ok":false,"error":{"code":"UNAVAILABLE","message":"Publisher disconnected","ids":[]}});
    assert!(validate_result("physicsProbe", &failure).is_ok());
}
// R5: a prop and a character without a group go out as they came in, without a physics field.
#[test]
fn a_scene_without_a_group_is_written_without_the_field() {
    let text = include_str!("../../../fixtures/protocol/valid-scene.json");
    let wire: Value = serde_json::from_str(text).unwrap();
    let scene: SceneView = serde_json::from_str(text).unwrap();
    assert!(scene.validate().is_ok());
    assert!(!serde_json::to_string(&scene).unwrap().contains("physics"));
    let mut checked = 0;
    for (entity, input) in scene
        .entities
        .iter()
        .zip(wire["entities"].as_array().unwrap())
    {
        if matches!(
            entity,
            SceneEntity::Mesh { .. } | SceneEntity::Avatar { .. }
        ) {
            assert!(same(entity, input), "{input}");
            checked += 1;
        }
    }
    assert_eq!(checked, 3);
}
// The host relays each frame to the renderers: a frame with the groups passes the wire checks, and a wrong group stops it.
#[test]
fn a_frame_with_the_groups_passes_the_wire_checks() {
    let frame: Value =
        serde_json::from_str(include_str!("../../../fixtures/protocol/valid-frame.json")).unwrap();
    let wire = |frame: &Value| serde_json::to_vec(&json!({"kind":"frame","frame":frame})).unwrap();
    assert!(parse_wire(&wire(&frame)).is_ok());
    let mut with_groups = frame.clone();
    with_groups["scene"]["entities"][0]["physics"] =
        json!({"body":"dynamic","shape":"box","mass":1,"bounce":0.3,"friction":0.5});
    with_groups["scene"]["entities"][1]["physics"] = json!({"collide":true,"reaction":1});
    assert!(parse_wire(&wire(&with_groups)).is_ok());
    let mut heavy = with_groups.clone();
    heavy["scene"]["entities"][0]["physics"]["mass"] = json!(1001);
    assert!(parse_wire(&wire(&heavy)).is_err());
    let mut null_group = with_groups.clone();
    null_group["scene"]["entities"][1]["physics"] = json!(null);
    assert!(parse_wire(&wire(&null_group)).is_err());
}
