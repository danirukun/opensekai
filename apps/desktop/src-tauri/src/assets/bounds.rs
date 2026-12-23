//! The rest geometry of a glTF document, read from its JSON chunk only (physics slice 1 R5 and R6).
use super::vrm::numbers;
use opensekai_contracts::AssetBounds;
use serde_json::Value;
use std::collections::HashSet;

/// A 4x4 transform with its columns one after the other, as glTF stores a `matrix`.
pub(super) type Mat4 = [f64; 16];
const IDENTITY: Mat4 = [
    1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.,
];

/// The local transform of a glTF node: its `matrix`, or its translation, rotation, and scale.
/// The rotation is used as the file gives it, as `Matrix4.compose` of three.js does.
pub(super) fn local_matrix(node: &Value) -> Option<Mat4> {
    if let Some(matrix) = node.get("matrix") {
        return numbers::<16>(Some(matrix));
    }
    let [tx, ty, tz] = match node.get("translation") {
        Some(t) => numbers::<3>(Some(t))?,
        None => [0.; 3],
    };
    let [x, y, z, w] = match node.get("rotation") {
        Some(r) => numbers::<4>(Some(r))?,
        None => [0., 0., 0., 1.],
    };
    let [sx, sy, sz] = match node.get("scale") {
        Some(s) => numbers::<3>(Some(s))?,
        None => [1.; 3],
    };
    let (x2, y2, z2) = (x + x, y + y, z + z);
    let (xx, xy, xz) = (x * x2, x * y2, x * z2);
    let (yy, yz, zz) = (y * y2, y * z2, z * z2);
    let (wx, wy, wz) = (w * x2, w * y2, w * z2);
    Some([
        (1. - (yy + zz)) * sx,
        (xy + wz) * sx,
        (xz - wy) * sx,
        0.,
        (xy - wz) * sy,
        (1. - (xx + zz)) * sy,
        (yz + wx) * sy,
        0.,
        (xz + wy) * sz,
        (yz - wx) * sz,
        (1. - (xx + yy)) * sz,
        0.,
        tx,
        ty,
        tz,
        1.,
    ])
}
fn multiply(a: &Mat4, b: &Mat4) -> Mat4 {
    let mut out = [0.; 16];
    for column in 0..4 {
        for row in 0..4 {
            out[column * 4 + row] = (0..4).map(|k| a[k * 4 + row] * b[column * 4 + k]).sum();
        }
    }
    out
}
fn point(m: &Mat4, [x, y, z]: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|row| m[row] * x + m[4 + row] * y + m[8 + row] * z + m[12 + row])
}
/// The rest world transform of a node: the product of the local transforms from its root down
/// to it. `parents` has the parent of each node. None when a transform cannot be read or the
/// parents make a loop.
pub(super) fn world_matrix(
    nodes: &[Value],
    parents: &[Option<usize>],
    index: usize,
) -> Option<Mat4> {
    let mut world = local_matrix(nodes.get(index)?)?;
    let mut seen = HashSet::from([index]);
    let mut parent = *parents.get(index)?;
    while let Some(index) = parent {
        if !seen.insert(index) {
            return None;
        }
        world = multiply(&local_matrix(nodes.get(index)?)?, &world);
        parent = *parents.get(index)?;
    }
    Some(world)
}
/// The box around a glTF model at rest, in the frame of the file (R5). Each node of the default
/// scene with a mesh gives the 8 corners of the `min` and `max` of the `POSITION` accessor of
/// each primitive. A node without a skin moves the corners with its rest world transform. A
/// node with a skin does not move them: glTF ignores the transform of a skinned node. No vertex
/// data is read. None when no accessor has the limits, when a node transform of the scene
/// cannot be read, or when a result is not a valid `AssetBounds`.
pub(super) fn model_bounds(json: &Value) -> Option<AssetBounds> {
    let nodes = json.get("nodes")?.as_array()?;
    let scene = json.get("scene").and_then(Value::as_u64).unwrap_or(0) as usize;
    let indexes = |list: Option<&Value>| -> Vec<usize> {
        list.and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|v| v.as_u64().map(|n| n as usize))
            .collect()
    };
    let roots = indexes(json.get("scenes")?.as_array()?.get(scene)?.get("nodes"));
    let mut stack: Vec<(usize, Mat4)> = roots.into_iter().map(|n| (n, IDENTITY)).collect();
    let mut seen = HashSet::new();
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    while let Some((index, parent)) = stack.pop() {
        if !seen.insert(index) {
            continue;
        }
        let node = nodes.get(index)?;
        let world = multiply(&parent, &local_matrix(node)?);
        stack.extend(
            indexes(node.get("children"))
                .into_iter()
                .map(|n| (n, world)),
        );
        let Some(mesh) = node.get("mesh").and_then(Value::as_u64) else {
            continue;
        };
        let skinned = node.get("skin").is_some();
        let primitives = json
            .pointer(&format!("/meshes/{mesh}/primitives"))
            .and_then(Value::as_array);
        for primitive in primitives.into_iter().flatten() {
            let accessor = primitive
                .pointer("/attributes/POSITION")
                .and_then(Value::as_u64)
                .and_then(|n| json.get("accessors")?.get(n as usize));
            let Some(accessor) = accessor else { continue };
            let (Some(low), Some(high)) = (
                numbers::<3>(accessor.get("min")),
                numbers::<3>(accessor.get("max")),
            ) else {
                continue;
            };
            for corner in 0..8 {
                let local = [0, 1, 2].map(|axis| {
                    if corner >> axis & 1 == 0 {
                        low[axis]
                    } else {
                        high[axis]
                    }
                });
                let moved = if skinned { local } else { point(&world, local) };
                for axis in 0..3 {
                    min[axis] = min[axis].min(moved[axis]);
                    max[axis] = max[axis].max(moved[axis]);
                }
            }
        }
    }
    let bounds = AssetBounds { min, max };
    bounds.is_valid().then_some(bounds)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const QUARTER_TURN_Y: [f64; 4] = [0., std::f64::consts::FRAC_1_SQRT_2, 0., std::f64::consts::FRAC_1_SQRT_2];
    /// A document with one mesh whose limits are x -1..1, y 0..2, z -0.5..0.5.
    fn document(nodes: Value) -> Value {
        json!({
            "asset": {"version": "2.0"},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": nodes,
            "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
            "accessors": [{"min": [-1., 0., -0.5], "max": [1., 2., 0.5]}],
        })
    }
    fn close(bounds: &AssetBounds, min: [f64; 3], max: [f64; 3]) -> bool {
        let near = |a: &[f64; 3], b: &[f64; 3]| a.iter().zip(b).all(|(a, b)| (a - b).abs() < 1e-9);
        near(&bounds.min, &min) && near(&bounds.max, &max)
    }
    #[test]
    fn a_node_without_a_transform_gives_the_accessor_limits() {
        let bounds = model_bounds(&document(json!([{"mesh": 0}]))).unwrap();
        assert_eq!(bounds.min, [-1., 0., -0.5]);
        assert_eq!(bounds.max, [1., 2., 0.5]);
    }
    #[test]
    fn an_unskinned_node_moves_the_corners_with_its_world_transform() {
        // The parent moves by 1 on X and has a scale of 2. The child has a quarter turn about Y:
        // (x, y, z) becomes (z, y, -x).
        let bounds = model_bounds(&document(json!([
            {"translation": [1., 0., 0.], "scale": [2., 2., 2.], "children": [1]},
            {"rotation": QUARTER_TURN_Y, "mesh": 0},
        ])))
        .unwrap();
        assert!(close(&bounds, [0., 0., -2.], [2., 4., 2.]), "{bounds:?}");
        // The same transforms as one `matrix` node give the same box.
        let matrix = model_bounds(&document(json!([
            {"matrix": [0., 0., -2., 0., 0., 2., 0., 0., 2., 0., 0., 0., 1., 0., 0., 1.], "mesh": 0},
        ])))
        .unwrap();
        assert!(close(&matrix, [0., 0., -2.], [2., 4., 2.]), "{matrix:?}");
    }
    #[test]
    fn a_skinned_node_does_not_move_the_corners() {
        let bounds = model_bounds(&document(json!([
            {"translation": [5., 5., 5.], "scale": [3., 3., 3.], "mesh": 0, "skin": 0},
        ])))
        .unwrap();
        assert_eq!(bounds.min, [-1., 0., -0.5]);
        assert_eq!(bounds.max, [1., 2., 0.5]);
    }
    #[test]
    fn the_box_is_around_each_primitive_of_each_node_of_the_default_scene() {
        let mut json = document(json!([
            {"mesh": 0, "children": [1]},
            {"translation": [0., 10., 0.], "mesh": 1},
            {"translation": [100., 100., 100.], "mesh": 0},
        ]));
        json["meshes"] = json!([
            {"primitives": [{"attributes": {"POSITION": 0}}]},
            {"primitives": [{"attributes": {"POSITION": 1}}, {"attributes": {"POSITION": 2}}]},
        ]);
        json["accessors"] = json!([
            {"min": [-1., 0., -0.5], "max": [1., 2., 0.5]},
            {"min": [-3., 0., 0.], "max": [0., 1., 0.]},
            {"min": [0., 0., 0.], "max": [0., 0., 4.]},
        ]);
        // Node 2 is not in a scene: it gives no corner.
        let bounds = model_bounds(&json).unwrap();
        assert!(close(&bounds, [-3., 0., -0.5], [1., 11., 4.]), "{bounds:?}");
        // The `scene` field selects the default scene. Without the field, it is the first scene.
        json["scenes"] = json!([{"nodes": [0]}, {"nodes": [2]}]);
        json["scene"] = json!(1);
        let second = model_bounds(&json).unwrap();
        assert!(close(&second, [99., 100., 99.5], [101., 102., 100.5]), "{second:?}");
        json.as_object_mut().unwrap().remove("scene");
        assert!(close(&model_bounds(&json).unwrap(), [-3., 0., -0.5], [1., 11., 4.]));
    }
    #[test]
    fn a_document_without_usable_limits_gives_nothing() {
        // No mesh.
        assert!(model_bounds(&document(json!([{"name": "empty"}]))).is_none());
        // An accessor without `min` and `max`.
        let mut bare = document(json!([{"mesh": 0}]));
        bare["accessors"] = json!([{"count": 3}]);
        assert!(model_bounds(&bare).is_none());
        // A primitive without a `POSITION` attribute.
        let mut flat = document(json!([{"mesh": 0}]));
        flat["meshes"] = json!([{"primitives": [{"attributes": {"NORMAL": 0}}]}]);
        assert!(model_bounds(&flat).is_none());
        // No scene.
        let mut sceneless = document(json!([{"mesh": 0}]));
        sceneless.as_object_mut().unwrap().remove("scenes");
        assert!(model_bounds(&sceneless).is_none());
        // A node transform that cannot be read.
        assert!(model_bounds(&document(json!([{"translation": [0., "a", 0.], "mesh": 0}]))).is_none());
        // A result above the limit of the contract.
        assert!(model_bounds(&document(json!([{"scale": [20000., 1., 1.], "mesh": 0}]))).is_none());
        // A loop in the children does not hang the walk.
        let looped = document(json!([{"mesh": 0, "children": [1]}, {"children": [0]}]));
        assert!(model_bounds(&looped).is_some());
    }
    #[test]
    fn the_world_transform_multiplies_from_the_root_down() {
        let nodes = json!([
            {"translation": [1., 0., 0.], "rotation": QUARTER_TURN_Y, "scale": [0.5, 0.5, 0.5]},
            {"translation": [2., 4., 6.]},
        ]);
        let nodes = nodes.as_array().unwrap();
        let world = world_matrix(nodes, &[None, Some(0)], 1).unwrap();
        // [2, 4, 6] with the scale is [1, 2, 3]; the turn gives [3, 2, -1]; the move gives [4, 2, -1].
        let position = [world[12], world[13], world[14]];
        assert!(position.iter().zip([4., 2., -1.]).all(|(a, b)| (a - b).abs() < 1e-9), "{position:?}");
        // A loop in the parents and a missing node give nothing.
        assert!(world_matrix(nodes, &[Some(1), Some(0)], 1).is_none());
        assert!(world_matrix(nodes, &[None, Some(0)], 2).is_none());
    }
}
