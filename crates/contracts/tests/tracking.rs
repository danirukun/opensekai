use opensekai_contracts::{
    parse_wire, validate_value, AppStatus, AvatarPose, Lens, SceneEntity, ScenePatch, SceneView,
    TrackingStatus,
};
use serde_json::json;
fn source() -> serde_json::Value {
    json!({"kind":"tracking","id":"s","name":"VMC","visible":true,"transform":{"position":[0,0,0],"rotation":[0,0,0,1],"scale":[1,1,1]},"generation":2,"config":{"kind":"vmc","enabled":true,"bindAddress":"127.0.0.1","port":39539,"senderAddress":null}})
}
#[test]
fn tracking_entity_and_authoring_patch_are_accepted() {
    assert!(validate_value::<SceneEntity>(&source()).is_ok());
    assert!(validate_value::<ScenePatch>(&json!({"sceneId":"s","expectedRevision":1,"operations":[{"kind":"createEntity","entity":source()}]})).is_ok());
}
#[test]
fn clock_carries_bounded_valid_tracking() {
    let v = json!({"kind":"clock","sessionId":"s","elapsedMs":2,"tracking":{"samples":[{"sourceId":"s","generation":2,"receivedAtMs":1,"bones":{"head":{"rotation":[0,0,0,1],"space":"raw"}},"expressions":{"jawOpen":0.5}}],"statuses":[]}});
    assert!(parse_wire(&serde_json::to_vec(&v).unwrap()).is_ok());
}
#[test]
fn tracking_config_rejects_hostname() {
    let mut v = source();
    v["config"]["bindAddress"] = json!("localhost");
    assert!(validate_value::<SceneEntity>(&v).is_err());
}
#[test]
fn expression_names_are_not_reserved_contract_fields() {
    let v = json!({"kind":"clock","sessionId":"s","elapsedMs":2,"tracking":{"samples":[{"sourceId":"s","generation":2,"receivedAtMs":1,"bones":{},"expressions":{"generation":0.5,"sourceId":0.5,"avatarId":0.5,"packets":0.5}}],"statuses":[]}});
    assert!(parse_wire(&serde_json::to_vec(&v).unwrap()).is_ok());
}

#[test]
fn optional_inference_duration_is_bounded_and_legacy_compatible() {
    let base = serde_json::json!({"sourceId":"source","generation":1,"state":"receiving","packets":1,"invalidPackets":0,"lastReceivedAtMs":100,"error":null});
    let legacy: opensekai_contracts::TrackingStatus = serde_json::from_value(base.clone()).unwrap();
    assert!(opensekai_contracts::Validate::validate(&legacy).is_ok());
    assert!(serde_json::to_value(&legacy)
        .unwrap()
        .get("inferenceMs")
        .is_none());
    for inference_ms in [0., 12.5, 60000.] {
        let mut value = base.clone();
        value["inferenceMs"] = serde_json::json!(inference_ms);
        let parsed: opensekai_contracts::TrackingStatus = serde_json::from_value(value).unwrap();
        assert!(opensekai_contracts::Validate::validate(&parsed).is_ok());
    }
    for inference_ms in [-1., 60001.] {
        let mut value = base.clone();
        value["inferenceMs"] = serde_json::json!(inference_ms);
        let parsed: opensekai_contracts::TrackingStatus = serde_json::from_value(value).unwrap();
        assert!(opensekai_contracts::Validate::validate(&parsed).is_err());
    }
}

fn smoothing() -> serde_json::Value {
    json!({"enabled":true,"minCutoff":5.,"beta":0.5,"derivativeCutoff":1.})
}
fn smoothing_patch(settings: serde_json::Value) -> serde_json::Value {
    json!({"sceneId":"s","expectedRevision":1,"operations":[{"kind":"setTrackingSmoothing","entityId":"s","smoothing":settings}]})
}
#[test]
fn smoothing_round_trips_on_entity_and_patch_and_preserves_legacy() {
    let legacy = validate_value::<SceneEntity>(&source()).unwrap();
    assert!(serde_json::to_value(legacy)
        .unwrap()
        .get("smoothing")
        .is_none());
    let mut entity = source();
    entity["smoothing"] = smoothing();
    let parsed = validate_value::<SceneEntity>(&entity).unwrap();
    let serialized = serde_json::to_value(parsed).unwrap();
    assert_eq!(serialized["smoothing"], entity["smoothing"]);
    assert_eq!(serialized["config"], entity["config"]);
    assert_eq!(serialized["generation"], entity["generation"]);
    let patch = smoothing_patch(smoothing());
    let parsed = validate_value::<ScenePatch>(&patch).unwrap();
    assert_eq!(serde_json::to_value(parsed).unwrap(), patch);
}
#[test]
fn smoothing_bounds_and_unknown_fields_are_checked_on_entity_and_patch() {
    for (field, values) in [
        ("minCutoff", vec![0.01, 120.]),
        ("beta", vec![0., 100.]),
        ("derivativeCutoff", vec![0.01, 120.]),
    ] {
        for value in values {
            let mut settings = smoothing();
            settings[field] = json!(value);
            let mut entity = source();
            entity["smoothing"] = settings.clone();
            assert!(validate_value::<SceneEntity>(&entity).is_ok());
            assert!(validate_value::<ScenePatch>(&smoothing_patch(settings)).is_ok());
        }
    }
    for (field, values) in [
        ("minCutoff", vec![0., 120.01]),
        ("beta", vec![-0.01, 100.01]),
        ("derivativeCutoff", vec![0., 120.01]),
    ] {
        for value in values {
            let mut settings = smoothing();
            settings[field] = json!(value);
            let mut entity = source();
            entity["smoothing"] = settings.clone();
            assert!(validate_value::<SceneEntity>(&entity).is_err());
            assert!(validate_value::<ScenePatch>(&smoothing_patch(settings)).is_err());
        }
    }
    let mut settings = smoothing();
    settings["extra"] = json!(true);
    let mut entity = source();
    entity["smoothing"] = settings.clone();
    assert!(validate_value::<SceneEntity>(&entity).is_err());
    assert!(validate_value::<ScenePatch>(&smoothing_patch(settings)).is_err());
}

#[test]
fn smoothing_rejects_nonfinite_native_values() {
    use opensekai_contracts::{TrackingSmoothing, Validate};
    for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        for field in 0..3 {
            let mut settings = TrackingSmoothing {
                enabled: false,
                min_cutoff: 5.,
                beta: 0.5,
                derivative_cutoff: 1.,
            };
            match field {
                0 => settings.min_cutoff = value,
                1 => settings.beta = value,
                _ => settings.derivative_cutoff = value,
            }
            assert!(settings.validate().is_err());
        }
    }
}
#[test]
fn b5_optional_fields_match_typescript() {
    let mut app = json!({"schemaVersion":1,"sessionId":"s","ready":true,"revision":0,"capabilities":[],"warnings":[],"outputs":[],"localAddresses":["192.168.1.20"]});
    assert!(validate_value::<AppStatus>(&app).is_ok());
    app["localAddresses"] = json!(["fe80::1"]);
    assert!(validate_value::<AppStatus>(&app).is_err());
    app["localAddresses"] = json!((0..9).map(|i| format!("10.0.0.{i}")).collect::<Vec<_>>());
    assert!(validate_value::<AppStatus>(&app).is_err());
    let status = json!({"sourceId":"s","generation":1,"state":"waiting","packets":0,"invalidPackets":0,"lastReceivedAtMs":null,"error":null,"unmatchedPackets":3});
    assert!(validate_value::<TrackingStatus>(&status).is_ok());
    let mut pose = json!({"avatarId":"a","bones":{},"expressions":{},"boneOffsets":{"chest":[0,0.1045,0,0.9945]}});
    assert!(validate_value::<AvatarPose>(&pose).is_ok());
    pose["boneOffsets"] = json!({"tail":[0,0,0,1]});
    assert!(validate_value::<AvatarPose>(&pose).is_err());
    pose["boneOffsets"] = json!({"chest":[0,1,0,1]});
    assert!(validate_value::<AvatarPose>(&pose).is_err());
}
#[test]
fn bone_translations_and_scales_are_optional_and_bounded() {
    let base = json!({"avatarId":"a","bones":{},"expressions":{}});
    assert!(validate_value::<AvatarPose>(&base).is_ok());
    let mut pose = base.clone();
    pose["boneTranslations"] = json!({"spine":[0,-0.02,0]});
    pose["boneScales"] = json!({"chest":0.95});
    assert!(validate_value::<AvatarPose>(&pose).is_ok());
    let mut bad_scale = base.clone();
    bad_scale["boneScales"] = json!({"chest":0.4});
    assert!(validate_value::<AvatarPose>(&bad_scale).is_err());
    let mut edge_low = base.clone();
    edge_low["boneScales"] = json!({"chest":0.5});
    assert!(validate_value::<AvatarPose>(&edge_low).is_ok());
    let mut edge_high = base.clone();
    edge_high["boneScales"] = json!({"chest":1.5});
    assert!(validate_value::<AvatarPose>(&edge_high).is_ok());
    let mut bad_bone = base.clone();
    bad_bone["boneTranslations"] = json!({"tail":[0,0,0]});
    assert!(validate_value::<AvatarPose>(&bad_bone).is_err());
    let mut bad_scale_bone = base;
    bad_scale_bone["boneScales"] = json!({"tail":1});
    assert!(validate_value::<AvatarPose>(&bad_scale_bone).is_err());
}
fn overrides_fixture() -> serde_json::Value {
    serde_json::from_str(include_str!(
        "../../../fixtures/protocol/tracking-overrides.json"
    ))
    .unwrap()
}
fn calibration_patch(calibration: serde_json::Value) -> serde_json::Value {
    json!({"sceneId":"s","expectedRevision":1,"operations":[{"kind":"setTrackingCalibration","entityId":"s","calibration":calibration}]})
}
fn mapping() -> serde_json::Value {
    overrides_fixture()["withFields"]["entities"][3]["mapping"].clone()
}
fn mapping_patch(mapping: serde_json::Value) -> serde_json::Value {
    json!({"sceneId":"s","expectedRevision":1,"operations":[{"kind":"setTrackingMapping","entityId":"s","mapping":mapping}]})
}
// Rust writes 0 as 0.0, so numbers compare by value. Keys and nulls must match.
fn numbers_as_f64(value: &serde_json::Value) -> serde_json::Value {
    match value {
        serde_json::Value::Number(n) => json!(n.as_f64().unwrap()),
        serde_json::Value::Array(items) => items.iter().map(numbers_as_f64).collect(),
        serde_json::Value::Object(map) => map
            .iter()
            .map(|(k, v)| (k.clone(), numbers_as_f64(v)))
            .collect::<serde_json::Map<_, _>>()
            .into(),
        other => other.clone(),
    }
}
// The camera lens migrates to the full physical shape on parse (D12); every other field round-trips unchanged.
fn with_migrated_lens(scene: &serde_json::Value) -> serde_json::Value {
    let mut scene = scene.clone();
    for entity in scene["entities"].as_array_mut().unwrap() {
        if entity["kind"] == "camera" {
            let lens: Lens = serde_json::from_value(entity["lens"].clone()).unwrap();
            entity["lens"] = serde_json::to_value(lens).unwrap();
        }
    }
    scene
}
#[test]
fn b6_fixture_scenes_round_trip_without_added_nulls() {
    let fixture = overrides_fixture();
    for key in ["withFields", "withoutFields"] {
        let scene = &fixture[key];
        assert!(validate_value::<SceneView>(scene).is_ok(), "{key}");
        let parsed: SceneView = serde_json::from_value(scene.clone()).unwrap();
        assert_eq!(
            numbers_as_f64(&serde_json::to_value(&parsed).unwrap()),
            numbers_as_f64(&with_migrated_lens(scene)),
            "{key}"
        );
    }
}
#[test]
fn b6_calibration_mapping_and_finger_slot_are_checked() {
    let fixture = overrides_fixture();
    let one = json!({"bones":{"head":{"rotation":[0,0,0,1],"space":"raw"}}});
    assert!(validate_value::<ScenePatch>(&calibration_patch(one.clone())).is_ok());
    assert!(validate_value::<ScenePatch>(&calibration_patch(json!(null))).is_ok());
    assert!(validate_value::<ScenePatch>(&json!({"sceneId":"s","expectedRevision":1,"operations":[{"kind":"calibrateTracking","entityId":"s"}]})).is_ok());
    let names = ["hips", "spine", "chest", "upperChest", "neck", "head"];
    let all: serde_json::Map<_, _> = names
        .iter()
        .map(|n| {
            (
                n.to_string(),
                json!({"rotation":[0,0,0,1],"space":"normalized"}),
            )
        })
        .collect();
    assert!(validate_value::<ScenePatch>(&calibration_patch(json!({ "bones": all }))).is_ok());
    for bad in [
        json!({"bones":{}}),
        json!({"bones":{"leftEye":{"rotation":[0,0,0,1],"space":"raw"}}}),
        json!({"bones":{"head":{"rotation":[0,0,0,2],"space":"raw"}}}),
        json!({"bones":{"head":{"rotation":[0,0,0,1],"space":"world"}}}),
    ] {
        assert!(
            validate_value::<ScenePatch>(&calibration_patch(bad.clone())).is_err(),
            "{bad}"
        );
    }
    let mut seven = all.clone();
    seven.insert(
        "leftEye".into(),
        json!({"rotation":[0,0,0,1],"space":"normalized"}),
    );
    assert!(validate_value::<ScenePatch>(&calibration_patch(json!({ "bones": seven }))).is_err());
    assert!(validate_value::<ScenePatch>(&mapping_patch(mapping())).is_ok());
    let range = |a: f64, b: f64, c: f64, d: f64| json!({"jawOpen":{"inputMin":a,"inputMax":b,"outputMin":c,"outputMax":d}});
    for (field, value) in [
        ("headIntensity", json!(2.01)),
        ("eyeIntensity", json!(-0.01)),
        ("headOffset", json!([0, 91, 0])),
        ("blendShapeSensitivity", json!(3.01)),
        ("blendShapes", range(0.5, 0.5, 0., 1.)),
        ("blendShapes", range(0., 1., 0.6, 0.5)),
        (
            "blendShapes",
            json!({"tail":{"inputMin":0,"inputMax":1,"outputMin":0,"outputMax":1}}),
        ),
    ] {
        let mut m = mapping();
        m[field] = value;
        assert!(
            validate_value::<ScenePatch>(&mapping_patch(m)).is_err(),
            "{field}"
        );
    }
    let mut scene = fixture["withFields"].clone();
    scene["entities"][0]["tracking"]["fingersSourceId"] = json!("source_face");
    assert!(validate_value::<SceneView>(&scene).is_err());
    scene["entities"][0]["tracking"]["fingersSourceId"] = json!("missing");
    assert!(validate_value::<SceneView>(&scene).is_err());
}

#[test]
fn trk23_fit_blend_shape_ranges_is_checked() {
    let fit = |neutral: serde_json::Value| json!({"sceneId":"s","expectedRevision":1,"operations":[{"kind":"fitBlendShapeRanges","entityId":"s","neutral":neutral}]});
    assert!(validate_value::<ScenePatch>(&fit(json!({}))).is_ok());
    assert!(validate_value::<ScenePatch>(&fit(json!({"jawOpen":0,"eyeBlinkLeft":1}))).is_ok());
    for bad in [
        json!({"notAChannel":0}),
        json!({"jawOpen":1.01}),
        json!({"jawOpen":-0.01}),
    ] {
        assert!(
            validate_value::<ScenePatch>(&fit(bad.clone())).is_err(),
            "{bad}"
        );
    }
    let mut extra = fit(json!({}));
    extra["operations"][0]["extra"] = json!(1);
    assert!(validate_value::<ScenePatch>(&extra).is_err());
}
#[test]
fn remote_config_round_trip() {
    use opensekai_contracts::{TrackingConfig, Validate};
    let config: TrackingConfig = serde_json::from_str(
        r#"{"kind":"remote","enabled":true,"participantId":"guest-1","offsetMs":200}"#,
    )
    .unwrap();
    assert!(config.validate().is_ok());
    assert!(!config.face_only());
    assert!(TrackingConfig::Remote {
        enabled: true,
        participant_id: "guest".into(),
        offset_ms: 150
    }
    .validate()
    .is_err());
}
#[test]
fn facekit_config_and_states_round_trip() {
    use opensekai_contracts::{TrackingConfig, TrackingState, Validate};
    let config: TrackingConfig =
        serde_json::from_str(r#"{"kind":"facekit","enabled":true,"deviceId":""}"#).unwrap();
    assert_eq!(
        config,
        TrackingConfig::FaceKit {
            enabled: true,
            device_id: String::new()
        }
    );
    assert!(config.face_only() && config.validate().is_ok());
    assert!(TrackingConfig::FaceKit {
        enabled: true,
        device_id: "x".repeat(513)
    }
    .validate()
    .is_err());
    assert!(serde_json::from_str::<TrackingConfig>(
        r#"{"kind":"facekit","enabled":true,"deviceId":"","mirror":false}"#
    )
    .is_err());
    for (state, text) in [
        (TrackingState::Unavailable, "unavailable"),
        (TrackingState::PermissionNeeded, "permissionNeeded"),
    ] {
        let value = json!({"sourceId":"s","generation":1,"state":text,"packets":0,"invalidPackets":0,"lastReceivedAtMs":null,"error":null});
        let status = validate_value::<TrackingStatus>(&value).unwrap();
        assert_eq!(status.state, state);
        assert_eq!(serde_json::to_value(&status).unwrap()["state"], text);
    }
}
