//! VRM document checks that read the glTF JSON: humanoid rig diagnostics, expression names, mesh names, and the rest data of the rig.
use opensekai_contracts::{
    is_tracked_expression, AppError, AssetExpression, AssetMesh, AvatarRig, ErrorCode,
    RigMetaVersion, MAX_EXPRESSIONS, MAX_MESHES, MAX_MESH_NAME,
};
use serde::de::{Deserializer, IgnoredAny, MapAccess, Visitor};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashSet;

const REQUIRED_BONES: [&str; 15] = [
    "hips",
    "spine",
    "head",
    "leftUpperLeg",
    "leftLowerLeg",
    "leftFoot",
    "rightUpperLeg",
    "rightLowerLeg",
    "rightFoot",
    "leftUpperArm",
    "leftLowerArm",
    "leftHand",
    "rightUpperArm",
    "rightLowerArm",
    "rightHand",
];
/// The most bone names that one diagnostic message lists. `ids` carries all of them.
const LISTED: usize = 8;

fn rig_error(message: &str, mut names: Vec<String>) -> AppError {
    names.sort();
    names.dedup();
    let shown = names
        .iter()
        .take(LISTED)
        .cloned()
        .collect::<Vec<_>>()
        .join(", ");
    let more = names.len().saturating_sub(LISTED);
    AppError {
        code: ErrorCode::InvalidInput,
        message: if more > 0 {
            format!("{message}: {shown} and {more} more")
        } else {
            format!("{message}: {shown}")
        },
        ids: names,
    }
}

/// Checks the humanoid of a VRM 1.0 or 0.x document. Each error names the bones that fail.
pub(super) fn validate_humanoid(json: &Value, vrm0: bool) -> Result<(), AppError> {
    let invalid = |message: &str| AppError {
        code: ErrorCode::InvalidInput,
        message: message.into(),
        ids: vec![],
    };
    let nodes = json
        .get("nodes")
        .and_then(Value::as_array)
        .ok_or_else(|| invalid("Missing VRM nodes"))?;
    let bones: Vec<(String, Option<&Value>)> = if vrm0 {
        json.pointer("/extensions/VRM/humanoid/humanBones")
            .and_then(Value::as_array)
            .map(|b| {
                b.iter()
                    .map(|v| {
                        (
                            v.get("bone")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string(),
                            v.get("node"),
                        )
                    })
                    .collect()
            })
    } else {
        json.pointer("/extensions/VRMC_vrm/humanoid/humanBones")
            .and_then(Value::as_object)
            .map(|b| {
                b.iter()
                    .map(|(name, v)| (name.clone(), v.get("node")))
                    .collect()
            })
    }
    .filter(|bones: &Vec<_>| !bones.is_empty())
    .ok_or_else(|| invalid("Missing VRM humanoid"))?;
    let known = |name: &str| {
        opensekai_contracts::humanoid_bone(name)
            || (vrm0 && ["leftThumbIntermediate", "rightThumbIntermediate"].contains(&name))
    };
    let unknown: Vec<String> = bones
        .iter()
        .filter(|(name, _)| !known(name))
        .map(|(name, _)| {
            if name.is_empty() {
                "(empty)".into()
            } else {
                name.clone()
            }
        })
        .collect();
    if !unknown.is_empty() {
        return Err(rig_error("Unknown VRM humanoid bones", unknown));
    }
    let mut seen = HashSet::new();
    let duplicate: Vec<String> = bones
        .iter()
        .filter(|(name, _)| !seen.insert(name.as_str()))
        .map(|(name, _)| name.clone())
        .collect();
    if !duplicate.is_empty() {
        return Err(rig_error("Duplicate VRM humanoid bones", duplicate));
    }
    let missing: Vec<String> = REQUIRED_BONES
        .iter()
        .copied()
        .chain(vrm0.then_some("chest"))
        .filter(|required| !bones.iter().any(|(name, _)| name == required))
        .map(String::from)
        .collect();
    if !missing.is_empty() {
        return Err(rig_error("Missing VRM humanoid bones", missing));
    }
    let bad_node: Vec<String> = bones
        .iter()
        .filter(|(_, node)| {
            node.and_then(Value::as_u64)
                .is_none_or(|n| n >= nodes.len() as u64)
        })
        .map(|(name, _)| name.clone())
        .collect();
    if !bad_node.is_empty() {
        return Err(rig_error("VRM humanoid bones have no valid node", bad_node));
    }
    let mut by_node: std::collections::HashMap<u64, Vec<String>> = Default::default();
    for (name, node) in &bones {
        if let Some(node) = node.and_then(Value::as_u64) {
            by_node.entry(node).or_default().push(name.clone());
        }
    }
    let shared: Vec<String> = by_node
        .into_values()
        .filter(|names| names.len() > 1)
        .flatten()
        .collect();
    if !shared.is_empty() {
        return Err(rig_error("VRM humanoid bones share one node", shared));
    }
    Ok(())
}

/// The keys of a JSON object in document order. `serde_json::Value` sorts keys, so the expression list reads them here.
struct OrderedKeys(Vec<String>);
impl<'de> Deserialize<'de> for OrderedKeys {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Keys;
        impl<'de> Visitor<'de> for Keys {
            type Value = OrderedKeys;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("an object")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<OrderedKeys, A::Error> {
                let mut keys = Vec::new();
                while let Some(key) = map.next_key::<String>()? {
                    map.next_value::<IgnoredAny>()?;
                    keys.push(key);
                }
                Ok(OrderedKeys(keys))
            }
        }
        deserializer.deserialize_map(Keys)
    }
}
#[derive(Deserialize)]
struct Document {
    extensions: Option<Extensions>,
}
#[derive(Deserialize)]
struct Extensions {
    #[serde(rename = "VRMC_vrm")]
    vrm1: Option<Vrm1>,
}
#[derive(Deserialize)]
struct Vrm1 {
    expressions: Option<Vrm1Expressions>,
}
#[derive(Deserialize)]
struct Vrm1Expressions {
    preset: Option<OrderedKeys>,
    custom: Option<OrderedKeys>,
}

fn vrm0_name(preset: &str) -> Option<&'static str> {
    Some(match preset {
        "joy" => "happy",
        "angry" => "angry",
        "sorrow" => "sad",
        "fun" => "relaxed",
        "a" => "aa",
        "i" => "ih",
        "u" => "ou",
        "e" => "ee",
        "o" => "oh",
        "blink" => "blink",
        "blink_l" => "blinkLeft",
        "blink_r" => "blinkRight",
        "lookup" => "lookUp",
        "lookdown" => "lookDown",
        "lookleft" => "lookLeft",
        "lookright" => "lookRight",
        "neutral" => "neutral",
        _ => return None,
    })
}

/// The triggerable expression names of a VRM document, in document order. `raw` is the JSON chunk that `json` was parsed from.
/// Names that tracking drives are dropped before the limit, as Warudo imports every other VRM expression.
pub(super) fn vrm_expressions(json: &Value, raw: &[u8]) -> Vec<AssetExpression> {
    let entries: Vec<(String, bool)> = if json.pointer("/extensions/VRMC_vrm").is_some() {
        serde_json::from_slice::<Document>(raw)
            .ok()
            .and_then(|d| d.extensions?.vrm1?.expressions)
            .map(|e| {
                let preset = e.preset.map(|k| k.0).unwrap_or_default();
                let custom = e.custom.map(|k| k.0).unwrap_or_default();
                preset
                    .into_iter()
                    .map(|name| (name, true))
                    .chain(custom.into_iter().map(|name| (name, false)))
                    .collect()
            })
            .unwrap_or_default()
    } else {
        json.pointer("/extensions/VRM/blendShapeMaster/blendShapeGroups")
            .and_then(Value::as_array)
            .map(|groups| {
                groups
                    .iter()
                    .map(|group| {
                        let name = group.get("name").and_then(Value::as_str).unwrap_or("");
                        match group
                            .get("presetName")
                            .and_then(Value::as_str)
                            .and_then(|p| vrm0_name(&p.to_ascii_lowercase()))
                        {
                            Some(preset) => (preset.to_string(), true),
                            None => (name.to_string(), false),
                        }
                    })
                    .collect()
            })
            .unwrap_or_default()
    };
    let mut seen = HashSet::new();
    entries
        .into_iter()
        .filter(|(name, _)| {
            (1..=128).contains(&name.encode_utf16().count())
                && !is_tracked_expression(name)
                && seen.insert(name.clone())
        })
        .take(MAX_EXPRESSIONS)
        .map(|(name, preset)| AssetExpression { name, preset })
        .collect()
}

/// True when the humanoid lists both eye bones, in a VRM 1.0 or 0.x document.
pub(super) fn vrm_has_eye_bones(json: &Value) -> bool {
    let has = |name: &str| match json.pointer("/extensions/VRMC_vrm/humanoid/humanBones") {
        Some(Value::Object(bones)) => bones.contains_key(name),
        _ => json
            .pointer("/extensions/VRM/humanoid/humanBones")
            .and_then(Value::as_array)
            .is_some_and(|bones| {
                bones
                    .iter()
                    .any(|b| b.get("bone").and_then(Value::as_str) == Some(name))
            }),
    };
    has("leftEye") && has("rightEye")
}
/// The humanoid bones of a VRM document as (name, node index), with the VRM 0 thumb names
/// changed to the VRM 1 names, as the renderer and the tracking decoder name them.
fn humanoid_nodes(json: &Value) -> Option<Vec<(String, usize)>> {
    let thumb = |name: &str| -> String {
        match name {
            "leftThumbProximal" => "leftThumbMetacarpal",
            "rightThumbProximal" => "rightThumbMetacarpal",
            "leftThumbIntermediate" => "leftThumbProximal",
            "rightThumbIntermediate" => "rightThumbProximal",
            other => other,
        }
        .into()
    };
    let node = |v: &Value| v.get("node").and_then(Value::as_u64).map(|n| n as usize);
    if let Some(bones) = json
        .pointer("/extensions/VRMC_vrm/humanoid/humanBones")
        .and_then(Value::as_object)
    {
        return bones
            .iter()
            .map(|(name, v)| Some((name.clone(), node(v)?)))
            .collect();
    }
    json.pointer("/extensions/VRM/humanoid/humanBones")
        .and_then(Value::as_array)?
        .iter()
        .map(|v| Some((thumb(v.get("bone")?.as_str()?), node(v)?)))
        .collect()
}
const IDENTITY_EPSILON: f64 = 1e-5;
pub(super) fn numbers<const N: usize>(value: Option<&Value>) -> Option<[f64; N]> {
    let list = value?.as_array()?;
    if list.len() != N {
        return None;
    }
    let mut out = [0.; N];
    for (slot, v) in out.iter_mut().zip(list) {
        *slot = v.as_f64().filter(|n| n.is_finite())?;
    }
    Some(out)
}
/// The local translation of a glTF node and whether its rotation is the identity, and with
/// `unit_scale` also its scale. A `matrix` node reads its translation column and its 3x3 part:
/// without a rotation each column is on its own axis.
fn node_rest(node: &Value, unit_scale: bool) -> Option<([f64; 3], bool)> {
    if let Some(m) = node.get("matrix") {
        let m = numbers::<16>(Some(m))?;
        let identity = (0..3).all(|c| {
            (0..3).all(|r| {
                let v = m[c * 4 + r];
                if c != r {
                    v.abs() <= IDENTITY_EPSILON
                } else if unit_scale {
                    (v - 1.).abs() <= IDENTITY_EPSILON
                } else {
                    v > 0.
                }
            })
        });
        return Some(([m[12], m[13], m[14]], identity));
    }
    let translation = match node.get("translation") {
        Some(t) => numbers::<3>(Some(t))?,
        None => [0.; 3],
    };
    let rotation = match node.get("rotation") {
        Some(r) => numbers::<4>(Some(r))?,
        None => [0., 0., 0., 1.],
    };
    let scale = match node.get("scale") {
        Some(s) => numbers::<3>(Some(s))?,
        None => [1.; 3],
    };
    let identity = rotation[..3].iter().all(|n| n.abs() <= IDENTITY_EPSILON)
        && (!unit_scale || scale.iter().all(|n| (n - 1.).abs() <= IDENTITY_EPSILON));
    Some((translation, identity))
}
/// The rest data that the VRM sender needs (B21 R6): the VRM version, the local translation of
/// each humanoid bone node, and `identityRest`. `identityRest` is true only when each humanoid
/// bone node has an identity rest rotation and each ancestor node of `hips` has an identity
/// rotation and a scale of 1. None when the document has no readable humanoid.
/// `model_positions` has the translation of the rest world transform of each humanoid bone node
/// (physics slice 1 R6). It is None when one of these transforms cannot be read.
pub(super) fn vrm_rig(json: &Value) -> Option<AvatarRig> {
    let nodes = json.get("nodes")?.as_array()?;
    let bones = humanoid_nodes(json)?;
    let mut parents = vec![None; nodes.len()];
    for (index, node) in nodes.iter().enumerate() {
        for child in node
            .get("children")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let child = child.as_u64()? as usize;
            *parents.get_mut(child)? = Some(index);
        }
    }
    let mut rest_positions = std::collections::BTreeMap::new();
    let mut identity_rest = true;
    for (name, index) in &bones {
        if !opensekai_contracts::humanoid_bone(name) {
            return None;
        }
        let (translation, identity) = node_rest(nodes.get(*index)?, false)?;
        identity_rest &= identity;
        rest_positions.insert(name.clone(), translation);
    }
    let hips = bones.iter().find(|(name, _)| name == "hips")?.1;
    let mut seen = HashSet::new();
    let mut parent = parents[hips];
    while let Some(index) = parent {
        if !seen.insert(index) {
            return None;
        }
        identity_rest &= node_rest(&nodes[index], true)?.1;
        parent = parents[index];
    }
    // Physics slice 1 R6: the position of each bone in the model at rest, in the frame of the file.
    let model_positions = bones
        .iter()
        .map(|(name, index)| {
            let world = super::bounds::world_matrix(nodes, &parents, *index)?;
            let position = [world[12], world[13], world[14]];
            position
                .iter()
                .all(|n| n.is_finite())
                .then(|| (name.clone(), position))
        })
        .collect();
    Some(AvatarRig {
        meta_version: if json.pointer("/extensions/VRMC_vrm").is_some() {
            RigMetaVersion::V1
        } else {
            RigMetaVersion::V0
        },
        rest_positions,
        identity_rest,
        model_positions,
    })
}

/// The ECMAScript `String.prototype.trim` set: Unicode white space without U+0085, and U+FEFF.
fn js_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}
/// The first `units` UTF-16 code units of `name`, without half of a surrogate pair at the end.
fn cut_units(name: &str, units: usize) -> &str {
    let mut used = 0;
    for (index, c) in name.char_indices() {
        if used + c.len_utf16() > units {
            return &name[..index];
        }
        used += c.len_utf16();
    }
    name
}
/// The B26 R1 name rule (B38 R13 reuses it for materials): trim, the fallback when empty, cut to `max` units, then
/// ` (2)`, ` (3)` against the names already taken. It adds the result to `taken`. Keep in step with `uniqueName` in
/// `packages/contracts/src/meshes.ts`.
pub(super) fn unique_name(
    raw: &Value,
    fallback: &str,
    max: usize,
    taken: &mut HashSet<String>,
) -> String {
    let trimmed = raw.as_str().unwrap_or("").trim_matches(js_space);
    let base = cut_units(
        if trimmed.is_empty() {
            fallback
        } else {
            trimmed
        },
        max,
    )
    .to_string();
    let mut name = base.clone();
    let mut n = 2;
    while taken.contains(&name) {
        let suffix = format!(" ({n})");
        name = format!("{}{suffix}", cut_units(&base, max - suffix.len()));
        n += 1;
    }
    taken.insert(name.clone());
    name
}
/// The mesh nodes of a glTF document in node order, each with a unique name (B26 R1).
/// Keep in step with `meshEntries` in `packages/contracts/src/meshes.ts`; `fixtures/protocol/mesh-names.json` pins both.
pub(super) fn vrm_meshes(json: &Value) -> Vec<AssetMesh> {
    let nodes = json["nodes"].as_array().map(Vec::as_slice).unwrap_or(&[]);
    let mut taken = HashSet::new();
    let mut entries = Vec::new();
    let mut found = 0usize;
    for (node, value) in nodes.iter().enumerate() {
        if !value.get("mesh").is_some_and(Value::is_number) {
            continue;
        }
        found += 1;
        if entries.len() >= MAX_MESHES {
            continue;
        }
        let Ok(node) = u32::try_from(node) else {
            continue;
        };
        let name = unique_name(
            &value["name"],
            &format!("Mesh {node}"),
            MAX_MESH_NAME,
            &mut taken,
        );
        entries.push(AssetMesh { node, name });
    }
    if found > MAX_MESHES {
        eprintln!(
            "OpenSekai keeps the first {MAX_MESHES} of {found} mesh nodes; {} cannot be hidden",
            found - MAX_MESHES
        );
    }
    entries
}

#[cfg(test)]
mod tests {
    #[test]
    fn mesh_names_match_the_shared_vectors() {
        let vectors: Value = serde_json::from_str(include_str!(
            "../../../../../fixtures/protocol/mesh-names.json"
        ))
        .unwrap();
        for case in vectors["cases"].as_array().unwrap() {
            let json = serde_json::json!({ "nodes": case["nodes"] });
            assert_eq!(
                serde_json::to_value(vrm_meshes(&json)).unwrap(),
                case["expected"],
                "{}",
                case["name"]
            );
        }
    }
    use super::*;
    fn vrm1() -> Value {
        serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm1.json")).unwrap()
    }
    fn vrm0() -> Value {
        serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm0.json")).unwrap()
    }
    #[test]
    fn eye_bones_need_both_eyes() {
        let mut v1 = vrm1();
        assert!(!vrm_has_eye_bones(&v1));
        let bones = v1["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
            .as_object_mut()
            .unwrap();
        bones.insert("leftEye".into(), serde_json::json!({"node": 0}));
        assert!(!vrm_has_eye_bones(&v1));
        v1["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
            .as_object_mut()
            .unwrap()
            .insert("rightEye".into(), serde_json::json!({"node": 0}));
        assert!(vrm_has_eye_bones(&v1));
        let mut v0 = vrm0();
        assert!(!vrm_has_eye_bones(&v0));
        let list = v0["extensions"]["VRM"]["humanoid"]["humanBones"]
            .as_array_mut()
            .unwrap();
        list.push(serde_json::json!({"bone": "leftEye", "node": 0}));
        list.push(serde_json::json!({"bone": "rightEye", "node": 0}));
        assert!(vrm_has_eye_bones(&v0));
    }
    #[test]
    fn humanoid_errors_name_the_failing_bones() {
        assert!(validate_humanoid(&vrm1(), false).is_ok());
        assert!(validate_humanoid(&vrm0(), true).is_ok());
        let mut missing = vrm1();
        let bones = missing["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
            .as_object_mut()
            .unwrap();
        bones.remove("head");
        bones.remove("leftHand");
        let error = validate_humanoid(&missing, false).unwrap_err();
        assert_eq!(error.message, "Missing VRM humanoid bones: head, leftHand");
        assert_eq!(error.ids, ["head", "leftHand"]);

        let mut shared = vrm1();
        shared["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"] =
            serde_json::json!(0);
        let error = validate_humanoid(&shared, false).unwrap_err();
        assert_eq!(
            error.message,
            "VRM humanoid bones share one node: head, hips"
        );

        let mut unknown = vrm1();
        unknown["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["tail"] =
            serde_json::json!({"node": 0});
        assert_eq!(
            validate_humanoid(&unknown, false).unwrap_err().message,
            "Unknown VRM humanoid bones: tail"
        );

        let mut out_of_range = vrm1();
        out_of_range["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"] =
            serde_json::json!(999);
        assert_eq!(
            validate_humanoid(&out_of_range, false).unwrap_err().ids,
            ["head"]
        );

        let mut no_chest = vrm0();
        no_chest["extensions"]["VRM"]["humanoid"]["humanBones"]
            .as_array_mut()
            .unwrap()
            .retain(|bone| bone["bone"] != "chest");
        assert_eq!(
            validate_humanoid(&no_chest, true).unwrap_err().message,
            "Missing VRM humanoid bones: chest"
        );

        let mut duplicate = vrm0();
        let list = duplicate["extensions"]["VRM"]["humanoid"]["humanBones"]
            .as_array_mut()
            .unwrap();
        list.push(list[0].clone());
        let error = validate_humanoid(&duplicate, true).unwrap_err();
        assert!(error.message.starts_with("Duplicate VRM humanoid bones: "));
        assert_eq!(error.ids.len(), 1);
    }
    #[test]
    fn rig_reads_version_rest_translations_and_vrm0_thumbs() {
        let rig = vrm_rig(&vrm1()).unwrap();
        assert_eq!(rig.meta_version, RigMetaVersion::V1);
        assert!(rig.identity_rest);
        assert_eq!(rig.rest_positions.len(), 16);
        assert_eq!(rig.rest_positions["hips"], [0., 1., 0.]);
        assert_eq!(rig.rest_positions["leftFoot"], [0., -0.4, 0.1]);
        let rig = vrm_rig(&vrm0()).unwrap();
        assert_eq!(rig.meta_version, RigMetaVersion::V0);
        // VRM 0 names its first thumb bone Proximal; the rig uses the VRM 1 names.
        let names = vrm0()["extensions"]["VRM"]["humanoid"]["humanBones"].clone();
        let thumb = |bone: &str| {
            names
                .as_array()
                .unwrap()
                .iter()
                .find(|b| b["bone"] == bone)
                .map(|b| b["node"].as_u64().unwrap() as usize)
        };
        let nodes = vrm0()["nodes"].clone();
        let translation = |node: usize| -> [f64; 3] {
            serde_json::from_value(nodes[node]["translation"].clone()).unwrap_or([0.; 3])
        };
        if let Some(node) = thumb("leftThumbIntermediate") {
            assert_eq!(rig.rest_positions["leftThumbProximal"], translation(node));
            assert!(!rig.rest_positions.contains_key("leftThumbIntermediate"));
        }
        if let Some(node) = thumb("leftThumbProximal") {
            assert_eq!(rig.rest_positions["leftThumbMetacarpal"], translation(node));
        }
        assert!(thumb("leftThumbIntermediate").is_some() || thumb("leftThumbProximal").is_some());
    }
    fn near_by(a: [f64; 3], b: [f64; 3], tolerance: f64) -> bool {
        a.iter().zip(&b).all(|(a, b)| (a - b).abs() <= tolerance)
    }
    fn near(a: [f64; 3], b: [f64; 3]) -> bool {
        near_by(a, b, 1e-9)
    }
    #[test]
    fn rig_gives_the_model_position_of_each_bone() {
        let rig = vrm_rig(&vrm1()).unwrap();
        let positions = rig.model_positions.as_ref().unwrap();
        assert_eq!(positions.len(), rig.rest_positions.len());
        assert!(near(positions["hips"], [0., 1., 0.]));
        assert!(near(positions["head"], [0., 1.7, 0.]));
        assert!(near(positions["leftFoot"], [-0.1, 0.1, 0.1]));
        assert!(near(positions["rightHand"], [0.7, 1.55, 0.]));
        // VRM 0: the values stay in the frame of the file, and the thumb has its VRM 1 name.
        let rig = vrm_rig(&vrm0()).unwrap();
        let positions = rig.model_positions.as_ref().unwrap();
        assert!(near(positions["leftHand"], [-0.7, 1.55, 0.]));
        assert!(near(positions["leftThumbProximal"], [-0.72, 1.55, 0.01]));
        assert!(!positions.contains_key("leftThumbIntermediate"));
    }
    #[test]
    fn model_positions_include_each_ancestor_transform() {
        let plain = vrm_rig(&vrm1()).unwrap();
        let turn = std::f64::consts::FRAC_1_SQRT_2;
        // An armature above the hips: a move of 1 on X, a quarter turn about Y, and a scale of 0.5.
        // The turn changes (x, y, z) to (z, y, -x).
        for armature in [
            serde_json::json!({"children": [0], "translation": [1., 0., 0.], "rotation": [0., turn, 0., turn], "scale": [0.5, 0.5, 0.5]}),
            serde_json::json!({"children": [0], "matrix": [0., 0., -0.5, 0., 0., 0.5, 0., 0., 0.5, 0., 0., 0., 1., 0., 0., 1.]}),
        ] {
            let mut parented = vrm1();
            parented["nodes"].as_array_mut().unwrap().push(armature);
            let rig = vrm_rig(&parented).unwrap();
            let positions = rig.model_positions.as_ref().unwrap();
            assert!(near(positions["hips"], [1., 0.5, 0.]), "{positions:?}");
            assert!(near(positions["leftHand"], [1., 0.775, 0.35]), "{positions:?}");
            assert!(near(positions["leftFoot"], [1.05, 0.05, 0.05]), "{positions:?}");
            // The local translations and the rest rule do not change (B21 R6).
            assert_eq!(rig.rest_positions, plain.rest_positions);
            assert!(!rig.identity_rest);
        }
        // A node that is not a humanoid bone, between the lower arm and the hand.
        let mut split = vrm1();
        let nodes = split["nodes"].as_array_mut().unwrap();
        nodes.push(serde_json::json!({"name": "twist", "translation": [0., 0.05, 0.], "children": [12]}));
        nodes[11]["children"] = serde_json::json!([16]);
        let rig = vrm_rig(&split).unwrap();
        assert!(near(rig.model_positions.as_ref().unwrap()["leftHand"], [-0.7, 1.6, 0.]));
        assert_eq!(rig.rest_positions, plain.rest_positions);
        assert!(rig.identity_rest);
        // A transform between two bones that cannot be read: the rig stays, without the positions.
        split["nodes"][16]["translation"] = serde_json::json!([0., "a", 0.]);
        let rig = vrm_rig(&split).unwrap();
        assert!(rig.model_positions.is_none());
        assert_eq!(rig.rest_positions, plain.rest_positions);
    }
    /// The rig of each model of the skeleton vectors (physics slice 1 R14) is the rig that the host gives for
    /// the same node tree. three-vrm made the model positions of the file, in the renderer test.
    #[test]
    fn the_host_rig_is_the_rig_of_the_skeleton_vectors() {
        let vectors: Value = serde_json::from_str(include_str!(
            "../../../../../fixtures/pose/skeleton-vectors.json"
        ))
        .unwrap();
        let models = vectors["models"].as_object().unwrap();
        assert!(models.len() >= 6);
        for (name, model) in models {
            let bones = model["humanBones"].as_object().unwrap();
            let extensions = if model["metaVersion"] == "1" {
                let bones: serde_json::Map<String, Value> = bones
                    .iter()
                    .map(|(bone, node)| (bone.clone(), serde_json::json!({"node": node})))
                    .collect();
                serde_json::json!({"VRMC_vrm": {"humanoid": {"humanBones": bones}}})
            } else {
                let bones: Vec<Value> = bones
                    .iter()
                    .map(|(bone, node)| serde_json::json!({"bone": bone, "node": node}))
                    .collect();
                serde_json::json!({"VRM": {"humanoid": {"humanBones": bones}}})
            };
            let json = serde_json::json!({"asset": {"version": "2.0"}, "nodes": model["nodes"], "extensions": extensions});
            let rig = vrm_rig(&json).unwrap();
            let file: AvatarRig = serde_json::from_value(model["rig"].clone()).unwrap();
            assert_eq!(rig.meta_version, file.meta_version, "{name}");
            assert_eq!(rig.identity_rest, file.identity_rest, "{name}");
            assert_eq!(rig.rest_positions, file.rest_positions, "{name}");
            let (host, three) = (rig.model_positions.unwrap(), file.model_positions.unwrap());
            assert_eq!(
                host.keys().collect::<Vec<_>>(),
                three.keys().collect::<Vec<_>>(),
                "{name}"
            );
            for (bone, position) in &host {
                assert!(near_by(*position, three[bone], 1e-5), "{name} {bone}: {position:?} {:?}", three[bone]);
            }
        }
    }
    #[test]
    fn rig_without_chest_and_rotated_rest_poses() {
        let mut chestless = vrm1();
        chestless["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
            .as_object_mut()
            .unwrap()
            .remove("chest");
        let rig = vrm_rig(&chestless).unwrap();
        assert!(!rig.rest_positions.contains_key("chest"));
        assert!(rig.identity_rest);
        // A humanoid bone with a rest rotation breaks the Warudo rule.
        let mut rotated = vrm1();
        rotated["nodes"][3]["rotation"] = serde_json::json!([0., 0.6, 0., 0.8]);
        assert!(!vrm_rig(&rotated).unwrap().identity_rest);
        // A scaled humanoid bone keeps an identity rotation.
        let mut scaled = vrm1();
        scaled["nodes"][3]["scale"] = serde_json::json!([2., 2., 2.]);
        assert!(vrm_rig(&scaled).unwrap().identity_rest);
        // A rotated or scaled parent of the hips moves the hips: not supported.
        for (key, value) in [
            ("rotation", serde_json::json!([0., 1., 0., 0.])),
            ("scale", serde_json::json!([0.01, 0.01, 0.01])),
        ] {
            let mut parented = vrm1();
            let nodes = parented["nodes"].as_array_mut().unwrap();
            nodes.push(serde_json::json!({"name":"Armature","children":[0]}));
            let last = nodes.len() - 1;
            nodes[last][key] = value;
            assert!(!vrm_rig(&parented).unwrap().identity_rest, "{key}");
        }
        let mut translated = vrm1();
        let nodes = translated["nodes"].as_array_mut().unwrap();
        nodes.push(serde_json::json!({"name":"Armature","translation":[0,0.5,0],"children":[0]}));
        assert!(vrm_rig(&translated).unwrap().identity_rest);
        // A matrix node gives its translation column.
        let mut matrix = vrm1();
        matrix["nodes"][3]
            .as_object_mut()
            .unwrap()
            .remove("translation");
        matrix["nodes"][3]["matrix"] =
            serde_json::json!([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.1, 0.2, 0.3, 1]);
        let rig = vrm_rig(&matrix).unwrap();
        assert_eq!(rig.rest_positions["head"], [0.1, 0.2, 0.3]);
        assert!(rig.identity_rest);
        matrix["nodes"][3]["matrix"] =
            serde_json::json!([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        assert!(!vrm_rig(&matrix).unwrap().identity_rest);
    }
    #[test]
    fn long_bone_lists_are_shortened_in_the_message() {
        let mut empty = vrm1();
        let bones = empty["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
            .as_object_mut()
            .unwrap();
        bones.retain(|name, _| name == "hips");
        let error = validate_humanoid(&empty, false).unwrap_err();
        assert_eq!(error.ids.len(), 14);
        assert!(error.message.ends_with(" and 6 more"), "{}", error.message);
    }
    #[test]
    fn vrm1_expressions_keep_document_order_presets_first() {
        let raw = br#"{"extensions":{"VRMC_vrm":{"expressions":{
            "custom":{"Wink":{},"Angry2":{},"":{}},
            "preset":{"happy":{},"blink":{},"aa":{},"surprised":{}}}}}}"#;
        let json: Value = serde_json::from_slice(raw).unwrap();
        let names: Vec<_> = vrm_expressions(&json, raw)
            .into_iter()
            .map(|e| (e.name, e.preset))
            .collect();
        assert_eq!(
            names,
            [
                ("happy".into(), true),
                ("surprised".into(), true),
                ("Wink".into(), false),
                ("Angry2".into(), false)
            ]
        );
    }
    #[test]
    fn vrm0_expressions_map_presets_and_drop_duplicates() {
        let raw = br#"{"extensions":{"VRM":{"blendShapeMaster":{"blendShapeGroups":[
            {"name":"Joy","presetName":"joy"},
            {"name":"A","presetName":"a"},
            {"name":"Blink_L","presetName":"blink_l"},
            {"name":"Smirk","presetName":"unknown"},
            {"name":"Tears"},
            {"name":"Smirk","presetName":"unknown"},
            {"name":"","presetName":"unknown"}]}}}}"#;
        let json: Value = serde_json::from_slice(raw).unwrap();
        let names: Vec<_> = vrm_expressions(&json, raw)
            .into_iter()
            .map(|e| (e.name, e.preset))
            .collect();
        assert_eq!(
            names,
            [
                ("happy".into(), true),
                ("Smirk".into(), false),
                ("Tears".into(), false)
            ]
        );
    }
    #[test]
    fn tracked_names_do_not_use_the_limit() {
        // The layout of a perfect sync VRM 0.x model: presets, visemes, and the 52 ARKit clips before the modeler clips.
        let group =
            |name: &str, preset: &str| format!(r#"{{"name":"{name}","presetName":"{preset}"}}"#);
        let groups: Vec<String> = [group("Blink", "blink"), group("A", "a")]
            .into_iter()
            .chain(
                ["SIL", "PP", "FF", "TH", "DD", "KK", "CH", "SS", "NN", "RR"]
                    .map(|name| group(name, "unknown")),
            )
            .chain(opensekai_contracts::ARKIT_NAMES.map(|name| group(name, "unknown")))
            .chain([group("Joy", "joy"), group("ToggleHat", "unknown")])
            .collect();
        assert!(groups.len() > MAX_EXPRESSIONS);
        let raw = format!(
            r#"{{"extensions":{{"VRM":{{"blendShapeMaster":{{"blendShapeGroups":[{}]}}}}}}}}"#,
            groups.join(",")
        );
        let json: Value = serde_json::from_str(&raw).unwrap();
        let names: Vec<_> = vrm_expressions(&json, raw.as_bytes())
            .into_iter()
            .map(|e| (e.name, e.preset))
            .collect();
        assert_eq!(names, [("happy".into(), true), ("ToggleHat".into(), false)]);
    }
    #[test]
    fn expressions_stop_at_the_limit_and_tolerate_bad_shapes() {
        let custom: Vec<String> = (0..70).map(|i| format!("\"c{i}\":{{}}")).collect();
        let raw = format!(
            r#"{{"extensions":{{"VRMC_vrm":{{"expressions":{{"custom":{{{}}}}}}}}}}}"#,
            custom.join(",")
        );
        let json: Value = serde_json::from_str(&raw).unwrap();
        let list = vrm_expressions(&json, raw.as_bytes());
        assert_eq!(list.len(), MAX_EXPRESSIONS);
        assert_eq!(list[63].name, "c63");
        let raw = br#"{"extensions":{"VRMC_vrm":{"expressions":{"preset":[1,2]}}}}"#;
        let json: Value = serde_json::from_slice(raw).unwrap();
        assert!(vrm_expressions(&json, raw).is_empty());
    }
}
