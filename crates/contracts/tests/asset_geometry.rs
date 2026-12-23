use opensekai_contracts::{AssetBounds, AssetRecord, AvatarRig, RigMetaVersion, Validate, BOUNDS_LIMIT};
use serde_json::Value;
use std::collections::BTreeMap;
fn vectors() -> Value {
    serde_json::from_str(include_str!(
        "../../../fixtures/protocol/asset-geometry.json"
    ))
    .unwrap()
}
// Physics slice 1 R3: the same vectors as packages/contracts/test/asset-geometry.test.ts.
#[test]
fn asset_geometry_matches_the_shared_vectors() {
    let vectors = vectors();
    for vector in vectors["valid"].as_array().unwrap() {
        let record: AssetRecord = serde_json::from_value(vector["record"].clone())
            .unwrap_or_else(|e| panic!("{}: {e}", vector["name"]));
        assert!(record.validate().is_ok(), "{}", vector["name"]);
        // R4: a missing field stays out, and a present field goes out as it came in.
        assert_eq!(
            serde_json::to_value(&record).unwrap(),
            vector["record"],
            "{}",
            vector["name"]
        );
    }
    for vector in vectors["invalid"].as_array().unwrap() {
        let ok = serde_json::from_value::<AssetRecord>(vector["record"].clone())
            .is_ok_and(|record| record.validate().is_ok());
        assert!(!ok, "{} passed", vector["name"]);
    }
}
#[test]
fn a_record_without_the_geometry_fields_is_written_without_them() {
    let vectors = vectors();
    let plain = vectors["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["name"] == "a vrm record with neither field")
        .unwrap();
    let record: AssetRecord = serde_json::from_value(plain["record"].clone()).unwrap();
    let text = serde_json::to_string(&record).unwrap();
    assert!(!text.contains("bounds"));
    assert!(!text.contains("modelPositions"));
}
#[test]
fn bounds_values_that_are_not_finite_or_outside_the_limit_are_invalid() {
    let bounds = |value: f64| AssetBounds {
        min: [0., 0., 0.],
        max: [value, 1., 1.],
    };
    assert!(bounds(BOUNDS_LIMIT).is_valid());
    assert!(!bounds(BOUNDS_LIMIT + 1.).is_valid());
    assert!(!bounds(f64::INFINITY).is_valid());
    assert!(!bounds(f64::NAN).is_valid());
    assert!(!AssetBounds {
        min: [f64::NEG_INFINITY, 0., 0.],
        max: [1., 1., 1.]
    }
    .is_valid());
    assert!(!AssetBounds {
        min: [2., 0., 0.],
        max: [1., 1., 1.]
    }
    .is_valid());
}
#[test]
fn a_model_position_that_is_not_finite_is_invalid() {
    let rig = |value: f64| AvatarRig {
        meta_version: RigMetaVersion::V1,
        rest_positions: BTreeMap::new(),
        identity_rest: true,
        model_positions: Some(BTreeMap::from([("hips".to_string(), [0., value, 0.])])),
    };
    assert!(rig(1.).validate().is_ok());
    assert!(rig(f64::INFINITY).validate().is_err());
    assert!(rig(f64::NAN).validate().is_err());
}
