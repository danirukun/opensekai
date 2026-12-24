use crate::local_file::{read_bounded, write_atomic, ReadError};
use opensekai_contracts::{AppError, ErrorCode, SceneView, Validate, MAX_MESSAGE_BYTES};
use serde::Deserialize;
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

/// The open show file and its unsaved state. Only the host keeps the path.
#[derive(Default)]
pub struct ShowFile {
    path: Mutex<Option<PathBuf>>,
    /// The file of a show that was read but not yet accepted by the editor. `Some(None)` is a template.
    staged: Mutex<Option<Option<PathBuf>>>,
    dirty: AtomicBool,
    quit_confirmed: AtomicBool,
}

impl ShowFile {
    pub fn path(&self) -> Option<PathBuf> {
        self.path.lock().map(|path| path.clone()).unwrap_or(None)
    }
    pub fn set_path(&self, path: PathBuf) {
        if let Ok(mut staged) = self.staged.lock() {
            *staged = None;
        }
        if let Ok(mut current) = self.path.lock() {
            *current = Some(path);
        }
    }
    /// Keeps the file of a show that was read. The current path changes only at `commit_open`,
    /// so a scene replace that fails in the editor cannot point Save at another file.
    pub fn stage_open(&self, path: Option<PathBuf>) {
        if let Ok(mut staged) = self.staged.lock() {
            *staged = Some(path);
        }
    }
    /// Makes the staged file the current path and returns it. A template clears the path.
    pub fn commit_open(&self) -> Option<PathBuf> {
        let staged = self.staged.lock().ok()?.take()?;
        if let Ok(mut current) = self.path.lock() {
            current.clone_from(&staged);
        }
        staged
    }
    pub fn set_dirty(&self, dirty: bool) {
        self.dirty.store(dirty, Ordering::SeqCst);
    }
    /// True when a quit must ask first. A confirmed quit does not ask again.
    pub fn quit_needs_confirmation(&self) -> bool {
        self.dirty.load(Ordering::SeqCst) && !self.quit_confirmed.load(Ordering::SeqCst)
    }
    pub fn confirm_quit(&self) {
        self.quit_confirmed.store(true, Ordering::SeqCst);
    }
}

fn invalid(message: impl Into<String>) -> AppError {
    AppError {
        code: ErrorCode::InvalidInput,
        message: message.into(),
        ids: vec![],
    }
}

fn unavailable(message: impl Into<String>) -> AppError {
    AppError {
        code: ErrorCode::Unavailable,
        message: message.into(),
        ids: vec![],
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ShowDocument {
    schema_version: u32,
    name: String,
    scene: SceneView,
    blueprints: Vec<Value>,
}

fn valid_name(name: &str) -> bool {
    !name.trim().is_empty() && name.chars().count() <= 128
}

pub fn validate_show(value: &Value) -> Result<(), AppError> {
    let bytes = serde_json::to_vec(value).map_err(|_| invalid("Invalid show document"))?;
    if bytes.len() > MAX_MESSAGE_BYTES {
        return Err(invalid("Show file is too large"));
    }
    let show: ShowDocument =
        serde_json::from_value(value.clone()).map_err(|_| invalid("Invalid show document"))?;
    if show.schema_version != 1 || !valid_name(&show.name) {
        return Err(invalid("Unsupported show document"));
    }
    show.scene.validate()?;
    opensekai_contracts::validate_value::<SceneView>(&value["scene"])?;
    if !["output_main", "preview_main"]
        .iter()
        .all(|id| show.scene.outputs.iter().any(|output| output.id == *id))
    {
        return Err(invalid("Show requires main and preview outputs"));
    }
    opensekai_contracts::validate_blueprint_set(&show.blueprints)?;
    Ok(())
}

pub fn read_show(path: &Path) -> Result<Value, AppError> {
    let bytes = read_bounded(path, MAX_MESSAGE_BYTES as u64).map_err(|failure| match failure {
        ReadError::Open => unavailable("Show file could not be opened"),
        ReadError::Read => unavailable("Show file could not be read"),
        ReadError::TooLarge => invalid("Show file is too large"),
    })?;
    let value = serde_json::from_slice(&bytes).map_err(|_| invalid("Invalid show JSON"))?;
    validate_show(&value)?;
    Ok(value)
}

pub fn write_show(path: &Path, value: &Value) -> Result<(), AppError> {
    validate_show(value)?;
    let bytes = serde_json::to_vec(value).map_err(|_| invalid("Invalid show document"))?;
    if path
        .parent()
        .is_none_or(|parent| parent.as_os_str().is_empty())
    {
        return Err(invalid("Invalid show path"));
    }
    write_atomic(path, &bytes).map_err(|_| unavailable("Show file could not be saved"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn show() -> Value {
        let scene: Value = serde_json::from_str(include_str!(
            "../../../../fixtures/protocol/valid-scene.json"
        ))
        .unwrap();
        json!({"schemaVersion":1,"name":"Concert","scene":scene,"blueprints":[{
            "schemaVersion":1,"id":"graph_1","name":"Lights","nodes":[],"connections":[]
        }]})
    }

    #[test]
    fn staged_open_keeps_current_path_until_commit() {
        let file = ShowFile::default();
        file.set_path(PathBuf::from("/x/a.osekai"));
        file.stage_open(Some(PathBuf::from("/x/b.osekai")));
        assert_eq!(file.path(), Some(PathBuf::from("/x/a.osekai")));
        assert_eq!(file.commit_open(), Some(PathBuf::from("/x/b.osekai")));
        assert_eq!(file.path(), Some(PathBuf::from("/x/b.osekai")));
    }

    #[test]
    fn staged_template_forgets_current_file_on_commit() {
        let file = ShowFile::default();
        file.set_path(PathBuf::from("/x/a.osekai"));
        file.stage_open(None);
        assert_eq!(file.path(), Some(PathBuf::from("/x/a.osekai")));
        assert_eq!(file.commit_open(), None);
        assert_eq!(file.path(), None);
    }

    #[test]
    fn commit_without_staged_open_keeps_path() {
        let file = ShowFile::default();
        file.set_path(PathBuf::from("/x/a.osekai"));
        assert_eq!(file.commit_open(), None);
        file.stage_open(Some(PathBuf::from("/x/b.osekai")));
        file.set_path(PathBuf::from("/x/c.osekai"));
        assert_eq!(file.commit_open(), None);
        assert_eq!(file.path(), Some(PathBuf::from("/x/c.osekai")));
    }

    #[test]
    fn quit_asks_only_for_unconfirmed_unsaved_changes() {
        let file = ShowFile::default();
        assert!(!file.quit_needs_confirmation());
        file.set_dirty(true);
        assert!(file.quit_needs_confirmation());
        file.confirm_quit();
        assert!(!file.quit_needs_confirmation());
    }

    #[test]
    fn round_trip_keeps_references_and_replaces_existing_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("concert.osekai");
        let mut document = show();
        document["scene"]["entities"][1]["assetId"] = json!("missing_avatar");
        assert!(validate_show(&document).is_ok());
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
        document["name"] = json!("Second take");
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
    }

    #[test]
    fn round_trip_keeps_an_environment_with_an_unknown_model_and_the_camera_flag() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("room.osekai");
        let mut document = show();
        document["scene"]["entities"][3]["renderEnvironment"] = json!(false);
        document["scene"]["entities"]
            .as_array_mut()
            .unwrap()
            .push(json!({
                "id": "stage", "name": "Environment", "visible": true, "kind": "environment",
                "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]},
                "assetId": "scene_gone"
            }));
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
    }

    // B28 R22: Save As and Open keep a screen and its image, also an image that is not in the library.
    #[test]
    fn round_trip_keeps_a_screen_with_an_unknown_image() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sign.osekai");
        let mut document = show();
        document["scene"]["entities"]
            .as_array_mut()
            .unwrap()
            .push(json!({
                "id": "sign", "name": "Screen", "visible": true, "kind": "screen",
                "transform": {"position": [0, 1, 0], "rotation": [0, 0, 0, 1], "scale": [2, 2, 1]},
                "content": {"kind": "image", "assetId": format!("image_{}", "b".repeat(64))}
            }));
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
    }

    // B30 R16: Save As and Open keep a web screen and its content; it has no asset reference.
    #[test]
    fn round_trip_keeps_a_web_screen() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("chat.osekai");
        let mut document = show();
        document["scene"]["entities"]
            .as_array_mut()
            .unwrap()
            .push(json!({
                "id": "chat", "name": "Screen", "visible": true, "kind": "screen",
                "transform": {"position": [1, 1, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]},
                "content": {"kind": "web", "url": "https://example.com/chat?room=1", "width": 400, "height": 900, "onTop": true}
            }));
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
    }

    #[test]
    fn round_trip_keeps_the_output_format_and_rejects_a_preview_change() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("small.osekai");
        let mut document = show();
        let outputs = document["scene"]["outputs"].as_array_mut().unwrap();
        let main = outputs
            .iter_mut()
            .find(|o| o["id"] == "output_main")
            .unwrap();
        main["width"] = json!(1280);
        main["height"] = json!(720);
        main["fps"] = json!(30);
        main["renderScale"] = json!(0.75);
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
        let mut preview = show();
        let outputs = preview["scene"]["outputs"].as_array_mut().unwrap();
        let preview_main = outputs
            .iter_mut()
            .find(|o| o["id"] == "preview_main")
            .unwrap();
        preview_main["width"] = json!(1280);
        preview_main["height"] = json!(720);
        assert!(validate_show(&preview).is_err());
        let mut null_scale = show();
        null_scale["scene"]["outputs"][0]["renderScale"] = Value::Null;
        assert!(validate_show(&null_scale).is_err());
    }

    #[test]
    fn example_stage_show_opens() {
        let dir = tempfile::tempdir().unwrap();
        for (name, text) in [
            (
                "stage-lights.osekai",
                include_str!("../../../../fixtures/shows/stage-lights.osekai"),
            ),
            (
                "stage-beams.osekai",
                include_str!("../../../../fixtures/shows/stage-beams.osekai"),
            ),
            (
                "stage-rig.osekai",
                include_str!("../../../../fixtures/shows/stage-rig.osekai"),
            ),
            (
                "test-stage.osekai",
                include_str!("../../../../fixtures/shows/test-stage.osekai"),
            ),
            (
                "lighting-demo.osekai",
                include_str!("../../../../fixtures/shows/lighting-demo.osekai"),
            ),
        ] {
            let path = dir.path().join(name);
            std::fs::write(&path, text).unwrap();
            assert!(read_show(&path).is_ok(), "{name}");
        }
    }

    #[test]
    fn a_show_with_nine_lit_lights_gives_the_lit_light_message() {
        let mut document = show();
        let entities = document["scene"]["entities"].as_array_mut().unwrap();
        for i in 0..9 {
            entities.push(json!({"id":format!("light_{i}"),"name":"Light","visible":true,"transform":{"position":[0,3,0],"rotation":[0,0,0,1],"scale":[1,1,1]},"kind":"light","light":{"type":"point","color":"#ffffff","intensity":3,"range":10,"affectCharacters":true,"affectProps":false,"affectEnvironment":false,"shadow":{"enabled":false,"intensity":1,"soft":true,"bias":-0.0005,"normalBias":0.02}}}));
        }
        let error = validate_show(&document).unwrap_err();
        assert_eq!(error.message, opensekai_contracts::LIGHT_BUDGET_LIT_MESSAGE);
    }

    #[test]
    fn invalid_open_or_save_preserves_existing_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("concert.osekai");
        let document = show();
        write_show(&path, &document).unwrap();
        let original = std::fs::read(&path).unwrap();
        let mut invalid = document.clone();
        invalid["schemaVersion"] = json!(2);
        assert!(write_show(&path, &invalid).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), original);
        std::fs::write(dir.path().join("bad.osekai"), b"{broken").unwrap();
        assert!(read_show(&dir.path().join("bad.osekai")).is_err());
        assert_eq!(std::fs::read(&path).unwrap(), original);
    }

    #[test]
    fn show_accepts_unknown_settings_and_leaves_semantics_to_typescript() {
        let mut document = show();
        document["blueprints"][0]["nodes"] = json!([{"id":"n","version":1,"position":{"x":0,"y":0},"type":"value.number","settings":{"value":1,"extra":true}}]);
        assert!(validate_show(&document).is_ok());
    }

    #[test]
    fn rejects_bad_graph_too_many_graphs_and_missing_output() {
        let mut document = show();
        document["blueprints"][0]["schemaVersion"] = json!(2);
        assert!(validate_show(&document).is_err());
        let graph = show()["blueprints"][0].clone();
        let nine: Vec<Value> = (0..9)
            .map(|i| {
                let mut g = graph.clone();
                g["id"] = json!(format!("g{i}"));
                g
            })
            .collect();
        document = show();
        document["blueprints"] = json!(nine);
        assert!(validate_show(&document).is_err());
        document["blueprints"] =
            json!([{"schemaVersion":1,"id":"no_enabled","name":"N","nodes":[],"connections":[]}]);
        assert!(validate_show(&document).is_ok());
        document["blueprints"] = json!([]);
        document["scene"]["outputs"] = json!([]);
        assert!(validate_show(&document).is_err());
    }
    // Physics slice 2 R5 and R6: the groups go to the file and come back, and a show without a group has no physics field.
    #[test]
    fn round_trip_keeps_the_physics_groups_and_refuses_a_seventeenth_physical_prop() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("physics.osekai");
        let mut document = show();
        write_show(&path, &document).unwrap();
        assert!(!std::fs::read_to_string(&path).unwrap().contains("physics"));
        let group = json!({"body":"dynamic","shape":"sphere","mass":2,"bounce":0.4,"friction":0.6});
        document["scene"]["entities"][0]["physics"] = group.clone();
        document["scene"]["entities"][1]["physics"] = json!({"collide":false,"reaction":1.5});
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
        let mut null_group = document.clone();
        null_group["scene"]["entities"][0]["physics"] = json!(null);
        assert!(validate_show(&null_group).is_err());
        let entities = document["scene"]["entities"].as_array_mut().unwrap();
        for i in 0..15 {
            entities.push(json!({"id":format!("prop_{i}"),"name":"Prop","visible":true,"transform":{"position":[0,1,0],"rotation":[0,0,0,1],"scale":[1,1,1]},"kind":"mesh","source":{"kind":"box"},"physics":group}));
        }
        assert!(validate_show(&document).is_ok());
        document["scene"]["entities"][2]["physics"] = group;
        let error = write_show(&path, &document).unwrap_err();
        assert_eq!(error.message, opensekai_contracts::PHYSICAL_PROPS_MESSAGE);
    }

    #[test]
    fn round_trip_keeps_a_character_without_model() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("empty-character.osekai");
        let mut document = show();
        document["scene"]["entities"][1]["assetId"] = json!(null);
        assert!(validate_show(&document).is_ok());
        write_show(&path, &document).unwrap();
        assert_eq!(read_show(&path).unwrap(), document);
        document["scene"]["entities"][1]
            .as_object_mut()
            .unwrap()
            .remove("assetId");
        assert!(validate_show(&document).is_err());
    }
}
