use super::image::parse_image;
use super::scene_import::PackedScene;
use super::video::parse_video;
use opensekai_contracts::{
    invalid, is_tracked_expression, AppError, AssetRecord, ErrorCode, Validate,
};
use opensekai_contracts::{AssetFormat, AssetImage, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::{Read, Seek, SeekFrom, Write};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Arc,
};
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Manifest {
    schema_version: u32,
    fixture_id: String,
    assets: Vec<Entry>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    record: AssetRecord,
    path: PathBuf,
}
/// A model that the host process holds in memory only: the avatar of a guest (guest rooms R48, R49).
struct MemoryAsset {
    record: AssetRecord,
    bytes: Arc<Vec<u8>>,
}
pub struct AssetRegistry {
    root: PathBuf,
    library: PathBuf,
    entries: HashMap<String, Entry>,
    memory: HashMap<String, MemoryAsset>,
}
fn error(code: ErrorCode, id: &str) -> AppError {
    AppError {
        code,
        message: "Asset unavailable or invalid".into(),
        ids: if id.is_empty() {
            vec![]
        } else {
            vec![id.into()]
        },
    }
}
fn opaque(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 256
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub record: AssetRecord,
    pub name: String,
}
fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
pub const MAX_IMPORT_BYTES: u64 = 256 * 1024 * 1024;
pub const MAX_GLB_JSON_BYTES: usize = 16 * 1024 * 1024;
/// The largest model that a guest can share (guest rooms `GUEST_AVATAR_MAX_BYTES`). It is the import limit,
/// so a guest can share each model that it can import.
pub const GUEST_AVATAR_MAX_BYTES: u64 = MAX_IMPORT_BYTES;
/// The ID prefix of a memory asset. The same value is `GUEST_ASSET_PREFIX` in `packages/contracts`.
pub const GUEST_ASSET_PREFIX: &str = "guest_";
impl AssetRegistry {
    pub fn empty(root: &Path) -> Result<Self, AppError> {
        std::fs::create_dir_all(root).map_err(|_| error(ErrorCode::Unavailable, ""))?;
        let root = root
            .canonicalize()
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
        let mut result = Self {
            library: root.join("library"),
            root,
            entries: HashMap::new(),
            memory: HashMap::new(),
        };
        result.load_library()?;
        Ok(result)
    }
    pub fn set_library(&mut self, root: &Path) -> Result<(), AppError> {
        std::fs::create_dir_all(root).map_err(|_| error(ErrorCode::Unavailable, ""))?;
        self.library = root
            .canonicalize()
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
        self.load_library()
    }
    fn load_library(&mut self) -> Result<(), AppError> {
        let library = self.library.clone();
        std::fs::create_dir_all(&library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
        for item in std::fs::read_dir(&library).map_err(|_| error(ErrorCode::Unavailable, ""))? {
            let p = item.map_err(|_| error(ErrorCode::Unavailable, ""))?.path();
            if p.extension().is_some_and(|s| s == "json") {
                let Ok(mut value) = std::fs::read(&p)
                    .map_err(|_| ())
                    .and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|_| ()))
                else {
                    continue;
                };
                let stored = p.with_extension("vrm");
                // The first importer kept the names that tracking drives and stopped at 64 names, so it lost later clips.
                let stale = value
                    .get("expressions")
                    .and_then(Value::as_array)
                    .is_some_and(|list| {
                        list.iter()
                            .any(|entry| entry["name"].as_str().is_some_and(is_tracked_expression))
                    });
                // Records from before B21 have no rig: the VMC sender needs its rest data.
                let rigless = value.get("format").and_then(Value::as_str) == Some("vrm")
                    && value.get("rig").is_none();
                // Records from before B26 have no mesh list.
                let meshless = value.get("format").and_then(Value::as_str) == Some("vrm")
                    && value.get("meshes").is_none();
                // Records from before B38 have no material list.
                let format = value
                    .get("format")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned();
                let materialless =
                    matches!(format.as_str(), "vrm" | "glb") && value.get("materials").is_none();
                // Records from before physics slice 1 have no bounds, and their rig has no model positions.
                let boundless =
                    matches!(format.as_str(), "vrm" | "glb") && value.get("bounds").is_none();
                let positionless = format == "vrm"
                    && value
                        .get("rig")
                        .is_some_and(|rig| rig.is_object() && rig.get("modelPositions").is_none());
                let named = value.is_object()
                    && (value.get("name").is_none() || value.get("expressions").is_none() || stale);
                let mut backfilled = named
                    || (value.is_object()
                        && (rigless || meshless || materialless || boundless || positionless));
                if backfilled {
                    // Each field has its own flag: a field that cannot be read does not cause a write.
                    let mut written = named;
                    // Older records have no name or expression list: read them from the stored file.
                    let vrm = stored.is_file().then(|| stored_vrm(&stored)).flatten();
                    if value.get("name").is_none() {
                        value["name"] = Value::String(
                            vrm.as_ref()
                                .and_then(|(json, _)| meta_name(json))
                                .unwrap_or_else(|| "Avatar".into()),
                        );
                    }
                    if value.get("expressions").is_none() || stale {
                        let expressions = vrm
                            .as_ref()
                            .map(|(json, raw)| super::vrm::vrm_expressions(json, raw))
                            .unwrap_or_default();
                        value["expressions"] =
                            serde_json::to_value(expressions).unwrap_or_default();
                    }
                    if rigless {
                        match vrm.as_ref().and_then(|(json, _)| super::vrm::vrm_rig(json)) {
                            Some(rig) => {
                                value["rig"] = serde_json::to_value(rig).unwrap_or_default();
                                written = true;
                            }
                            None => eprintln!(
                                "OpenSekai cannot read the rig of asset {}",
                                value["id"].as_str().unwrap_or("")
                            ),
                        }
                    }
                    if meshless {
                        if let Some((json, _)) = vrm.as_ref() {
                            value["meshes"] = serde_json::to_value(super::vrm::vrm_meshes(json))
                                .unwrap_or_default();
                            written = true;
                        }
                    }
                    // The JSON chunk of the stored model, for the fields that a scene and an avatar share.
                    let glb = (format == "glb" && (materialless || boundless))
                        .then(|| stored_glb(&p.with_extension("glb")))
                        .flatten();
                    let model = match format.as_str() {
                        "vrm" => vrm.as_ref().map(|(json, _)| json),
                        _ => glb.as_ref(),
                    };
                    if materialless {
                        match model {
                            Some(json) => {
                                value["materials"] =
                                    serde_json::to_value(super::materials::model_materials(json))
                                        .unwrap_or_default();
                                written = true;
                            }
                            None => eprintln!(
                                "OpenSekai cannot read the materials of asset {}",
                                value["id"].as_str().unwrap_or("")
                            ),
                        }
                    }
                    // Physics slice 1 R7. A model that gives no value adds nothing, and nothing is written.
                    if boundless || positionless {
                        match model {
                            Some(json) => {
                                let bounds = boundless
                                    .then(|| super::bounds::model_bounds(json))
                                    .flatten();
                                if let Some(bounds) = bounds {
                                    value["bounds"] =
                                        serde_json::to_value(bounds).unwrap_or_default();
                                    written = true;
                                }
                                let positions = positionless
                                    .then(|| super::vrm::vrm_rig(json)?.model_positions)
                                    .flatten();
                                if let Some(positions) = positions {
                                    value["rig"]["modelPositions"] =
                                        serde_json::to_value(positions).unwrap_or_default();
                                    written = true;
                                }
                            }
                            None => eprintln!(
                                "OpenSekai cannot read the geometry of asset {}",
                                value["id"].as_str().unwrap_or("")
                            ),
                        }
                    }
                    backfilled = written;
                }
                let Ok(record) = serde_json::from_value::<AssetRecord>(value) else {
                    continue;
                };
                let extension = (record.id
                    == format!("{}_{}", library_prefix(&record.format), record.sha256))
                .then(|| record.format.extension());
                if let (true, true, Some(extension)) =
                    (record.validate().is_ok(), opaque(&record.id), extension)
                {
                    if backfilled {
                        if let Ok(bytes) = serde_json::to_vec(&record) {
                            if let Ok(mut temp) = tempfile::NamedTempFile::new_in(&library) {
                                // A write that fails keeps the record file as it was: the
                                // temporary file is removed when it goes out of scope.
                                let written = temp
                                    .write_all(&bytes)
                                    .and_then(|_| temp.as_file().sync_all());
                                if written.is_ok() {
                                    let _ = temp.persist(&p);
                                }
                            }
                        }
                    }
                    self.entries.insert(
                        record.id.clone(),
                        Entry {
                            path: library.join(format!("{}.{extension}", record.id)),
                            record,
                        },
                    );
                }
            }
        }
        Ok(())
    }
    pub fn library(&self) -> PathBuf {
        self.library.clone()
    }
    /// The record of an entry whose library file exists with the recorded length.
    pub fn intact(&self, id: &str) -> Option<ImportResult> {
        self.entries
            .get(id)
            .filter(|entry| {
                std::fs::metadata(&entry.path)
                    .is_ok_and(|m| m.is_file() && m.len() == entry.record.bytes)
            })
            .map(|entry| ImportResult {
                name: entry.record.name.clone(),
                record: entry.record.clone(),
            })
    }
    /// Renames the staged files into the library and inserts the record. Keep this step short: callers hold the registry lock.
    pub fn commit(&mut self, staged: StagedAsset) -> Result<ImportResult, AppError> {
        if let Some(existing) = self
            .intact(&staged.record.id)
            .filter(|_| staged.deduplicate)
        {
            return Ok(existing);
        }
        if staged.library != self.library {
            return Err(error(ErrorCode::Unavailable, ""));
        }
        let mut target = None;
        for (temp, name) in staged.files {
            let path = self.library.join(name);
            temp.persist(&path)
                .map_err(|_| error(ErrorCode::Unavailable, ""))?;
            target.get_or_insert(path);
        }
        let path = target.ok_or_else(|| error(ErrorCode::Unavailable, ""))?;
        self.entries.insert(
            staged.record.id.clone(),
            Entry {
                path,
                record: staged.record.clone(),
            },
        );
        Ok(ImportResult {
            record: staged.record,
            name: staged.name,
        })
    }
    pub fn import_avatar(&mut self, path: &Path) -> Result<ImportResult, AppError> {
        let staged = stage_avatar(&self.library, path)?;
        self.commit(staged)
    }
    pub fn store_scene(&mut self, packed: PackedScene) -> Result<ImportResult, AppError> {
        let prepared = prepare_scene(packed)?;
        if let Some(existing) = self.intact(&prepared.record.id) {
            return Ok(existing);
        }
        let staged = stage_scene(&self.library, prepared)?;
        self.commit(staged)
    }
    pub fn load(manifest: &Path) -> Result<Self, AppError> {
        let path = manifest
            .canonicalize()
            .map_err(|_| error(ErrorCode::NotFound, ""))?;
        let root = path
            .parent()
            .ok_or_else(|| invalid("Invalid manifest location"))?
            .to_path_buf();
        let bytes = std::fs::read(&path).map_err(|_| error(ErrorCode::NotFound, ""))?;
        let mut value: Value =
            serde_json::from_slice(&bytes).map_err(|_| invalid("Invalid asset manifest"))?;
        // Older local manifests have records without a name: use the record ID as the name.
        if let Some(assets) = value.get_mut("assets").and_then(Value::as_array_mut) {
            for entry in assets.iter_mut().filter_map(Value::as_object_mut) {
                let path = entry.get("path").and_then(Value::as_str).map(PathBuf::from);
                let Some(record) = entry.get_mut("record").and_then(Value::as_object_mut) else {
                    continue;
                };
                if !record.contains_key("name") {
                    if let Some(id) = record.get("id").cloned() {
                        record.insert("name".into(), id);
                    }
                }
                // Older manifests have no expression list: read it from a VRM fixture file.
                if !record.contains_key("expressions") {
                    let expressions = path
                        .clone()
                        .filter(|_| record.get("format").and_then(Value::as_str) == Some("vrm"))
                        .and_then(|path| stored_vrm(&path))
                        .map(|(json, raw)| super::vrm::vrm_expressions(&json, &raw))
                        .unwrap_or_default();
                    record.insert(
                        "expressions".into(),
                        serde_json::to_value(expressions).unwrap_or_default(),
                    );
                }
                // Fixture avatars get the rig from the same reader as an import (B21 R6).
                if !record.contains_key("rig")
                    && record.get("format").and_then(Value::as_str) == Some("vrm")
                {
                    if let Some(rig) = path
                        .as_ref()
                        .and_then(|path| stored_vrm(path))
                        .and_then(|(json, _)| super::vrm::vrm_rig(&json))
                    {
                        record.insert("rig".into(), serde_json::to_value(rig).unwrap_or_default());
                    }
                }
                // Fixture avatars get the mesh list in memory only (B26 R3).
                if !record.contains_key("meshes")
                    && record.get("format").and_then(Value::as_str) == Some("vrm")
                {
                    if let Some((json, _)) = path.as_ref().and_then(|path| stored_vrm(path)) {
                        record.insert(
                            "meshes".into(),
                            serde_json::to_value(super::vrm::vrm_meshes(&json)).unwrap_or_default(),
                        );
                    }
                }
                // Fixture models get the material list in memory only (B38 R16).
                if !record.contains_key("materials") {
                    let json = match (record.get("format").and_then(Value::as_str), &path) {
                        (Some("vrm"), Some(path)) => stored_vrm(path).map(|(json, _)| json),
                        (Some("glb"), Some(path)) => stored_glb(path),
                        _ => None,
                    };
                    if let Some(json) = json {
                        record.insert(
                            "materials".into(),
                            serde_json::to_value(super::materials::model_materials(&json))
                                .unwrap_or_default(),
                        );
                    }
                }
                // Fixture models get the bounds and the model positions in memory only (physics slice 1 R7).
                let format = record.get("format").and_then(Value::as_str);
                let boundless =
                    matches!(format, Some("vrm" | "glb")) && !record.contains_key("bounds");
                let positionless = format == Some("vrm")
                    && record
                        .get("rig")
                        .is_some_and(|rig| rig.is_object() && rig.get("modelPositions").is_none());
                if boundless || positionless {
                    let json = match (format, &path) {
                        (Some("vrm"), Some(path)) => stored_vrm(path).map(|(json, _)| json),
                        (Some("glb"), Some(path)) => stored_glb(path),
                        _ => None,
                    };
                    let bounds = json
                        .as_ref()
                        .filter(|_| boundless)
                        .and_then(super::bounds::model_bounds);
                    if let Some(bounds) = bounds {
                        record.insert(
                            "bounds".into(),
                            serde_json::to_value(bounds).unwrap_or_default(),
                        );
                    }
                    let positions = json
                        .as_ref()
                        .filter(|_| positionless)
                        .and_then(|json| super::vrm::vrm_rig(json)?.model_positions);
                    if let (Some(positions), Some(rig)) = (
                        positions,
                        record.get_mut("rig").and_then(Value::as_object_mut),
                    ) {
                        rig.insert(
                            "modelPositions".into(),
                            serde_json::to_value(positions).unwrap_or_default(),
                        );
                    }
                }
            }
        }
        let manifest: Manifest =
            serde_json::from_value(value).map_err(|_| invalid("Invalid asset manifest"))?;
        if manifest.schema_version != 1 || manifest.fixture_id != "smoke_v1" {
            return Err(invalid("Invalid asset manifest version or fixture"));
        }
        let mut entries = HashMap::new();
        for entry in manifest.assets {
            entry.record.validate()?;
            if !opaque(&entry.record.id)
                || !entry.path.is_absolute()
                || entries.contains_key(&entry.record.id)
            {
                return Err(invalid("Invalid asset registration"));
            }
            entries.insert(entry.record.id.clone(), entry);
        }
        // Individual missing/corrupt fixtures must not prevent the local service from starting.
        Ok(Self {
            library: root.join("library"),
            root,
            entries,
            memory: HashMap::new(),
        })
    }
    pub fn fixture_records(&self) -> Vec<AssetRecord> {
        self.stored_records()
            .into_iter()
            .filter(|r| {
                !r.id.starts_with("avatar_")
                    && !r.id.starts_with("scene_")
                    && !r.id.starts_with("image_")
                    && !r.id.starts_with("video_")
                    && !r.id.starts_with("hdr_")
            })
            .collect()
    }
    /// Each record that the session and the Editor know: the stored assets and the memory assets.
    pub fn records(&self) -> Vec<AssetRecord> {
        let mut records: Vec<_> = self
            .entries
            .values()
            .map(|e| e.record.clone())
            .chain(self.memory.values().map(|m| m.record.clone()))
            .collect();
        records.sort_by(|a, b| a.id.cmp(&b.id));
        records
    }
    /// The records of the assets that have a file. The operator API lists only these (guest rooms R49).
    pub fn stored_records(&self) -> Vec<AssetRecord> {
        let mut records: Vec<_> = self.entries.values().map(|e| e.record.clone()).collect();
        records.sort_by(|a, b| a.id.cmp(&b.id));
        records
    }
    /// Keeps the checked model of a guest in memory. It writes no file.
    pub fn put_memory(&mut self, record: AssetRecord, bytes: Vec<u8>) {
        self.memory.insert(
            record.id.clone(),
            MemoryAsset {
                record,
                bytes: Arc::new(bytes),
            },
        );
    }
    /// The bytes and the record of a memory asset.
    pub fn memory(&self, id: &str) -> Option<(Arc<Vec<u8>>, AssetRecord)> {
        self.memory
            .get(id)
            .map(|asset| (asset.bytes.clone(), asset.record.clone()))
    }
    /// Drops the named memory assets and returns the IDs that it had.
    pub fn remove_memory(&mut self, ids: &[String]) -> Vec<String> {
        ids.iter()
            .filter(|id| self.memory.remove(id.as_str()).is_some())
            .cloned()
            .collect()
    }
    /// Drops each memory asset and returns the IDs.
    pub fn clear_memory(&mut self) -> Vec<String> {
        let mut ids: Vec<_> = self.memory.drain().map(|(id, _)| id).collect();
        ids.sort();
        ids
    }
    pub fn read(&self, id: &str) -> Result<Vec<u8>, AppError> {
        let (path, record) = self.locate(id)?;
        read_located(&path, &record)
    }
    /// Resolves an ID to its library path and record. Callers read the file with `read_located` after they release the lock.
    pub fn locate(&self, id: &str) -> Result<(PathBuf, AssetRecord), AppError> {
        let record = self
            .entries
            .get(id)
            .ok_or_else(|| error(ErrorCode::NotFound, id))?
            .record
            .clone();
        Ok((resolve_asset(id, self)?, record))
    }
}
/// Reads a located asset and checks its length, hash, and container. It does not need the registry.
pub fn read_located(path: &Path, record: &AssetRecord) -> Result<Vec<u8>, AppError> {
    let id = record.id.as_str();
    let bytes = std::fs::read(path).map_err(|_| error(ErrorCode::NotFound, id))?;
    if bytes.len() as u64 != record.bytes || hex(&Sha256::digest(&bytes)) != record.sha256 {
        return Err(error(ErrorCode::InvalidInput, id));
    }
    if record.format.is_image() {
        // B28 R6: the detected type and display size must equal the record.
        let header = parse_image(&bytes).map_err(|_| error(ErrorCode::InvalidInput, id))?;
        let matches = record.image.as_ref().is_some_and(|image| {
            header.format == record.format
                && header.width == image.width
                && header.height == image.height
        });
        if !matches {
            return Err(error(ErrorCode::InvalidInput, id));
        }
    } else if record.format.is_hdr() {
        // ENV-02: the magic bytes must start the Radiance HDR file.
        let header = super::hdr::parse_hdr(&bytes).map_err(|_| error(ErrorCode::InvalidInput, id))?;
        let matches = record.image.as_ref().is_some_and(|image| {
            header.width == image.width && header.height == image.height
        });
        if !matches {
            return Err(error(ErrorCode::InvalidInput, id));
        }
    } else if record.format.is_video() {
        // B29 R6: the detected container, codecs, size, and duration must equal the record.
        let header = parse_video(&bytes).map_err(|_| error(ErrorCode::InvalidInput, id))?;
        if header.format != record.format || record.video.as_ref() != Some(&header.video()) {
            return Err(error(ErrorCode::InvalidInput, id));
        }
    } else if matches!(record.format, AssetFormat::Fbx) {
        super::mixamo::prepare_mixamo_fbx(&bytes).map_err(|_| error(ErrorCode::InvalidInput, id))?;
    } else {
        validate_glb(&bytes).map_err(|_| error(ErrorCode::InvalidInput, id))?;
    }
    Ok(bytes)
}
/// The ID prefix of a library record of each format (B28 R2).
fn library_prefix(format: &AssetFormat) -> &'static str {
    match format {
        AssetFormat::Vrm => "avatar",
        AssetFormat::Glb => "scene",
        AssetFormat::Png | AssetFormat::Jpeg | AssetFormat::Webp | AssetFormat::Gif => "image",
        AssetFormat::Mp4 | AssetFormat::Webm => "video",
        AssetFormat::Hdr => "hdr",
        AssetFormat::Vrma | AssetFormat::Fbx => "animation",
    }
}
/// Reads, checks, and hashes an image into temporary library files. Runs without the registry lock (B28 R5).
pub fn stage_image(library: &Path, path: &Path) -> Result<StagedAsset, AppError> {
    let source = std::fs::File::open(path).map_err(|_| error(ErrorCode::NotFound, ""))?;
    let size = source
        .metadata()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?
        .len();
    if size > MAX_IMAGE_BYTES {
        return Err(invalid("Image is larger than 64 MiB"));
    }
    let mut bytes = Vec::new();
    source
        .take(MAX_IMAGE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err(invalid("Image is larger than 64 MiB"));
    }
    let header = parse_image(&bytes)?;
    let sha256 = hex(&Sha256::digest(&bytes));
    let id = format!("image_{sha256}");
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .and_then(bounded_name)
        .unwrap_or_else(|| "Image".into());
    let record = AssetRecord {
        id: id.clone(),
        format: header.format.clone(),
        sha256,
        bytes: bytes.len() as u64,
        source_url: None,
        license_label: "User supplied".into(),
        importer_version: 1,
        name: name.clone(),
        credits: None,
        catalog: None,
        expressions: vec![],
        eye_bones: None,
        rig: None,
        meshes: None,
        materials: None,
        bounds: None,
        image: Some(AssetImage {
            width: header.width,
            height: header.height,
            frames: header.frames,
        }),
        video: None,
        animation: None,
    };
    record.validate()?;
    std::fs::create_dir_all(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let file = (
        temp_file(library, &bytes)?,
        format!("{id}.{}", header.format.extension()),
    );
    let json = record_file(library, &record)?;
    Ok(StagedAsset {
        record,
        name,
        library: library.to_path_buf(),
        files: vec![file, json],
        deduplicate: true,
    })
}
/// Reads, checks, and prepares a VRMA or Mixamo-format FBX into temporary library files.
pub fn stage_animation(library: &Path, path: &Path) -> Result<StagedAsset, AppError> {
    let source = std::fs::File::open(path).map_err(|_| error(ErrorCode::NotFound, ""))?;
    let size = source
        .metadata()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?
        .len();
    if size > MAX_IMPORT_BYTES {
        return Err(invalid("Animation exceeds import budget"));
    }
    let mut bytes = Vec::new();
    source
        .take(MAX_IMPORT_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    if bytes.len() as u64 > MAX_IMPORT_BYTES {
        return Err(invalid("Animation exceeds import budget"));
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let (format, animation) = match ext.as_str() {
        "vrma" => {
            let json = validate_glb(&bytes)?;
            let bin = super::animation::glb_bin_chunk(&bytes)?;
            (
                AssetFormat::Vrma,
                super::animation::prepare_animation(&json, bin)?,
            )
        }
        "fbx" => (
            AssetFormat::Fbx,
            super::mixamo::prepare_mixamo_fbx(&bytes)?,
        ),
        _ => return Err(invalid("Choose a .vrma or .fbx file")),
    };
    let sha256 = hex(&Sha256::digest(&bytes));
    let id = format!("animation_{sha256}");
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .and_then(bounded_name)
        .unwrap_or_else(|| "Animation".into());
    let record = AssetRecord {
        id: id.clone(),
        format: format.clone(),
        sha256,
        bytes: bytes.len() as u64,
        source_url: None,
        license_label: "User supplied".into(),
        importer_version: 1,
        name: name.clone(),
        credits: None,
        catalog: None,
        expressions: vec![],
        eye_bones: None,
        rig: None,
        meshes: None,
        materials: None,
        bounds: None,
        image: None,
        video: None,
        animation: Some(animation),
    };
    record.validate()?;
    std::fs::create_dir_all(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let file = (
        temp_file(library, &bytes)?,
        format!("{id}.{}", format.extension()),
    );
    let json = record_file(library, &record)?;
    Ok(StagedAsset {
        record,
        name,
        library: library.to_path_buf(),
        files: vec![file, json],
        deduplicate: true,
    })
}
/// Reads, checks, and hashes a Radiance HDR into temporary library files. Runs without the registry lock.
pub fn stage_hdr(library: &Path, path: &Path) -> Result<StagedAsset, AppError> {
    let source = std::fs::File::open(path).map_err(|_| error(ErrorCode::NotFound, ""))?;
    let size = source
        .metadata()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?
        .len();
    if size > super::hdr::MAX_HDR_BYTES {
        return Err(invalid("HDR image is larger than 128 MiB"));
    }
    let mut bytes = Vec::new();
    source
        .take(super::hdr::MAX_HDR_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    if bytes.len() as u64 > super::hdr::MAX_HDR_BYTES {
        return Err(invalid("HDR image is larger than 128 MiB"));
    }
    let header = super::hdr::parse_hdr(&bytes)?;
    let sha256 = hex(&Sha256::digest(&bytes));
    let id = format!("hdr_{sha256}");
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .and_then(bounded_name)
        .unwrap_or_else(|| "HDR".into());
    let record = AssetRecord {
        id: id.clone(),
        format: AssetFormat::Hdr,
        sha256,
        bytes: bytes.len() as u64,
        source_url: None,
        license_label: "User supplied".into(),
        importer_version: 1,
        name: name.clone(),
        credits: None,
        catalog: None,
        expressions: vec![],
        eye_bones: None,
        rig: None,
        meshes: None,
        materials: None,
        bounds: None,
        image: Some(AssetImage {
            width: header.width,
            height: header.height,
            frames: 1,
        }),
        video: None,
        animation: None,
    };
    record.validate()?;
    std::fs::create_dir_all(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let file = (
        temp_file(library, &bytes)?,
        format!("{id}.hdr"),
    );
    let json = record_file(library, &record)?;
    Ok(StagedAsset {
        record,
        name,
        library: library.to_path_buf(),
        files: vec![file, json],
        deduplicate: true,
    })
}
const VIDEO_TOO_LARGE: &str = "Video is larger than 256 MiB";
/// Copies `source` to `target` in 1 MiB chunks and hashes each chunk. Stops when the copy passes `limit`.
fn copy_hashed(
    mut source: impl Read,
    mut target: impl Write,
    limit: u64,
    too_large: &str,
) -> Result<(u64, String), AppError> {
    let mut hash = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    let mut count = 0u64;
    loop {
        let n = match source.read(&mut buffer) {
            Ok(n) => n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return Err(error(ErrorCode::Unavailable, "")),
        };
        if n == 0 {
            break;
        }
        count += n as u64;
        if count > limit {
            return Err(invalid(too_large));
        }
        hash.update(&buffer[..n]);
        target
            .write_all(&buffer[..n])
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    }
    Ok((count, hex(&hash.finalize())))
}
/// Copies, hashes, and checks a video into temporary library files. Runs without the registry lock (B29 R5).
pub fn stage_video(library: &Path, path: &Path) -> Result<StagedAsset, AppError> {
    let source = std::fs::File::open(path).map_err(|_| error(ErrorCode::NotFound, ""))?;
    let size = source
        .metadata()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?
        .len();
    if size > MAX_VIDEO_BYTES {
        return Err(invalid(VIDEO_TOO_LARGE));
    }
    std::fs::create_dir_all(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let mut copy =
        tempfile::NamedTempFile::new_in(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let (count, sha256) =
        copy_hashed(source, copy.as_file_mut(), MAX_VIDEO_BYTES, VIDEO_TOO_LARGE)?;
    copy.as_file()
        .sync_all()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    // Parse the copy, not the source: the hash and the parse use the same bytes.
    let header = {
        let file = copy.as_file_mut();
        file.seek(SeekFrom::Start(0))
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
        let mut bytes = Vec::with_capacity(count as usize);
        file.take(count + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
        if bytes.len() as u64 != count {
            return Err(error(ErrorCode::Unavailable, ""));
        }
        parse_video(&bytes)?
    };
    let id = format!("video_{sha256}");
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .and_then(bounded_name)
        .unwrap_or_else(|| "Video".into());
    let record = AssetRecord {
        id: id.clone(),
        format: header.format.clone(),
        sha256,
        bytes: count,
        source_url: None,
        license_label: "User supplied".into(),
        importer_version: 1,
        name: name.clone(),
        credits: None,
        catalog: None,
        expressions: vec![],
        eye_bones: None,
        rig: None,
        meshes: None,
        materials: None,
        bounds: None,
        image: None,
        video: Some(header.video()),
        animation: None,
    };
    record.validate()?;
    let json = record_file(library, &record)?;
    Ok(StagedAsset {
        record,
        name,
        library: library.to_path_buf(),
        files: vec![(copy, format!("{id}.{}", header.format.extension())), json],
        deduplicate: true,
    })
}
/// Temporary library files that `AssetRegistry::commit` renames into place. Dropping it removes the files.
pub struct StagedAsset {
    record: AssetRecord,
    name: String,
    library: PathBuf,
    files: Vec<(tempfile::NamedTempFile, String)>,
    // Scenes keep an intact existing entry (environment import R14). Avatars replace it, as before.
    deduplicate: bool,
}
impl StagedAsset {
    pub fn id(&self) -> &str {
        &self.record.id
    }
}
/// A validated scene and its record, before any library write.
pub struct PreparedScene {
    record: AssetRecord,
    name: String,
    glb: Vec<u8>,
}
impl PreparedScene {
    pub fn id(&self) -> &str {
        &self.record.id
    }
}
fn temp_file(dir: &Path, bytes: &[u8]) -> Result<tempfile::NamedTempFile, AppError> {
    let mut temp =
        tempfile::NamedTempFile::new_in(dir).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    temp.write_all(bytes)
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    temp.as_file()
        .sync_all()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    Ok(temp)
}
fn record_file(
    dir: &Path,
    record: &AssetRecord,
) -> Result<(tempfile::NamedTempFile, String), AppError> {
    let bytes = serde_json::to_vec(record).map_err(|_| invalid("Invalid asset record"))?;
    Ok((temp_file(dir, &bytes)?, format!("{}.json", record.id)))
}
pub fn prepare_scene(packed: PackedScene) -> Result<PreparedScene, AppError> {
    let json = validate_glb(&packed.glb)?;
    let materials = Some(super::materials::model_materials(&json));
    let bounds = super::bounds::model_bounds(&json);
    let sha256 = hex(&Sha256::digest(&packed.glb));
    let id = format!("scene_{sha256}");
    let credits = packed.credits;
    let catalog = packed.catalog;
    let name = credits
        .as_ref()
        .and_then(|c| c.title.as_deref())
        .filter(|t| t.encode_utf16().count() <= 128)
        .and_then(bounded_name)
        .or_else(|| bounded_name(&packed.stem))
        .unwrap_or_else(|| "Scene".into());
    let record = AssetRecord {
        id,
        format: AssetFormat::Glb,
        sha256,
        bytes: packed.glb.len() as u64,
        source_url: credits.as_ref().and_then(|c| c.source_url.clone()),
        license_label: credits
            .as_ref()
            .and_then(|c| c.license.clone())
            .unwrap_or_default(),
        importer_version: 1,
        name: name.clone(),
        credits,
        catalog,
        expressions: vec![],
        eye_bones: None,
        rig: None,
        meshes: None,
        materials,
        bounds,
        image: None,
        video: None,
        animation: None,
    };
    record.validate()?;
    Ok(PreparedScene {
        record,
        name,
        glb: packed.glb,
    })
}
/// Writes and syncs the scene and its record as temporary files in the library. Runs without the registry lock.
pub fn stage_scene(library: &Path, prepared: PreparedScene) -> Result<StagedAsset, AppError> {
    std::fs::create_dir_all(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let glb = (
        temp_file(library, &prepared.glb)?,
        format!("{}.glb", prepared.record.id),
    );
    let json = record_file(library, &prepared.record)?;
    Ok(StagedAsset {
        record: prepared.record,
        name: prepared.name,
        library: library.to_path_buf(),
        files: vec![glb, json],
        deduplicate: true,
    })
}
/// Copies, hashes, and validates an avatar into temporary library files. Runs without the registry lock.
pub fn stage_avatar(library: &Path, path: &Path) -> Result<StagedAsset, AppError> {
    let mut source = std::fs::File::open(path).map_err(|_| error(ErrorCode::NotFound, ""))?;
    let size = source
        .metadata()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?
        .len();
    if size > MAX_IMPORT_BYTES {
        return Err(invalid("Avatar exceeds import budget"));
    }
    std::fs::create_dir_all(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let mut copy =
        tempfile::NamedTempFile::new_in(library).map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let mut hash = Sha256::new();
    let mut buffer = [0u8; 65536];
    let mut count = 0u64;
    loop {
        let n = source
            .read(&mut buffer)
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
        if n == 0 {
            break;
        }
        count += n as u64;
        if count > MAX_IMPORT_BYTES {
            return Err(invalid("Avatar exceeds import budget"));
        }
        hash.update(&buffer[..n]);
        copy.write_all(&buffer[..n])
            .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    }
    copy.as_file_mut()
        .flush()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let (json, raw) = validate_import_file(copy.as_file_mut(), count)?;
    // Only a new import: a record that is already stored is not checked again.
    super::check_required(&json, super::VRM_REQUIRED)?;
    let sha256 = hex(&hash.finalize());
    let id = format!("avatar_{sha256}");
    let name = meta_name(&json)
        .or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .and_then(bounded_name)
        })
        .unwrap_or_else(|| "Avatar".into());
    let record = avatar_record(&json, &raw, id.clone(), sha256, count, name.clone(), "User supplied");
    copy.as_file()
        .sync_all()
        .map_err(|_| error(ErrorCode::Unavailable, ""))?;
    let json = record_file(library, &record)?;
    Ok(StagedAsset {
        record,
        name,
        library: library.to_path_buf(),
        files: vec![(copy, format!("{id}.vrm")), json],
        deduplicate: false,
    })
}
/// The record of a checked VRM: the names, the rig, the meshes, and the materials come from its JSON chunk.
fn avatar_record(
    json: &Value,
    raw: &[u8],
    id: String,
    sha256: String,
    bytes: u64,
    name: String,
    license_label: &str,
) -> AssetRecord {
    AssetRecord {
        id,
        format: AssetFormat::Vrm,
        sha256,
        bytes,
        source_url: None,
        license_label: license_label.into(),
        importer_version: 1,
        name,
        credits: None,
        catalog: None,
        expressions: super::vrm::vrm_expressions(json, raw),
        eye_bones: Some(super::vrm::vrm_has_eye_bones(json)),
        rig: super::vrm::vrm_rig(json),
        meshes: Some(super::vrm::vrm_meshes(json)),
        materials: Some(super::materials::model_materials(json)),
        bounds: super::bounds::model_bounds(json),
        image: None,
        video: None,
        animation: None,
    }
}
/// Checks the model that a guest sent, as a VRM import does, and gives its record. It reads only the
/// bytes: the model of another person gets no file (guest rooms R48). `owner` is the participant ID of
/// the guest, so two guests with the same file have two assets.
pub fn guest_avatar_record(bytes: &[u8], owner: &str) -> Result<AssetRecord, AppError> {
    if bytes.len() as u64 > GUEST_AVATAR_MAX_BYTES {
        return Err(invalid("Avatar exceeds the guest budget"));
    }
    let json = validate_glb(bytes)?;
    validate_vrm_json(&json)?;
    super::check_required(&json, super::VRM_REQUIRED)?;
    // `validate_glb` passed, so the JSON chunk starts at byte 20 and has the length of the word at byte 12.
    let json_len = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]) as usize;
    if json_len > MAX_GLB_JSON_BYTES {
        return Err(invalid("GLB JSON exceeds budget"));
    }
    let raw = &bytes[20..20 + json_len];
    let sha256 = hex(&Sha256::digest(bytes));
    let mut owned = Sha256::new();
    owned.update(owner.as_bytes());
    owned.update(b":");
    owned.update(sha256.as_bytes());
    let id = format!("{GUEST_ASSET_PREFIX}{}", hex(&owned.finalize()));
    let name = meta_name(&json).unwrap_or_else(|| "Guest avatar".into());
    let record = avatar_record(&json, raw, id, sha256, bytes.len() as u64, name, "Guest");
    record.validate()?;
    Ok(record)
}
/// The VRM version (0 or 1) and the meta object of a stored avatar, for the consent of a guest that
/// shares it. None when the file does not open as a VRM, or its meta is larger than 16 KiB.
pub fn avatar_meta(path: &Path) -> Option<(u8, Value)> {
    let (json, _) = stored_vrm(path)?;
    let (version, meta) = match json.pointer("/extensions/VRMC_vrm/meta") {
        Some(meta) => (1, meta),
        None => (0, json.pointer("/extensions/VRM/meta")?),
    };
    let small = meta.is_object() && serde_json::to_vec(meta).is_ok_and(|text| text.len() <= 16 * 1024);
    small.then(|| (version, meta.clone()))
}
pub fn resolve_asset(id: &str, registry: &AssetRegistry) -> Result<PathBuf, AppError> {
    if !opaque(id) {
        return Err(error(ErrorCode::InvalidInput, ""));
    }
    let entry = registry
        .entries
        .get(id)
        .ok_or_else(|| error(ErrorCode::NotFound, id))?;
    let path = entry
        .path
        .canonicalize()
        .map_err(|_| error(ErrorCode::NotFound, id))?;
    if (!path.starts_with(&registry.root) && !path.starts_with(&registry.library))
        || !path.is_file()
    {
        return Err(error(ErrorCode::InvalidInput, id));
    }
    Ok(path)
}
/// Validates a self-contained GLB and returns its JSON chunk.
pub(crate) fn validate_glb(bytes: &[u8]) -> Result<Value, AppError> {
    let word = |offset: usize| -> Result<u32, AppError> {
        let raw: [u8; 4] = bytes
            .get(offset..offset + 4)
            .ok_or_else(|| invalid("Truncated GLB"))?
            .try_into()
            .map_err(|_| invalid("Truncated GLB"))?;
        Ok(u32::from_le_bytes(raw))
    };
    if bytes.get(..4) != Some(b"glTF") || word(4)? != 2 || word(8)? as usize != bytes.len() {
        return Err(invalid("Invalid GLB"));
    }
    let mut offset = 12;
    let mut json = None;
    let mut binary = false;
    while offset < bytes.len() {
        let size = word(offset)? as usize;
        let kind = word(offset + 4)?;
        offset += 8;
        let end = offset
            .checked_add(size)
            .ok_or_else(|| invalid("Invalid GLB chunk"))?;
        let chunk = bytes
            .get(offset..end)
            .ok_or_else(|| invalid("Invalid GLB chunk"))?;
        if !size.is_multiple_of(4) {
            return Err(invalid("Unaligned GLB chunk"));
        }
        match kind {
            0x4e4f534a if json.is_none() && offset == 20 => {
                json = Some(
                    serde_json::from_slice::<Value>(chunk)
                        .map_err(|_| invalid("Invalid GLB JSON"))?,
                )
            }
            0x004e4942 if json.is_some() && !binary => binary = true,
            _ => return Err(invalid("Invalid GLB chunks")),
        }
        offset = end;
    }
    let json = json.ok_or_else(|| invalid("Missing GLB JSON"))?;
    fn external(value: &Value) -> bool {
        match value {
            Value::Object(o) => o.iter().any(|(k, v)| {
                k == "uri" && !v.as_str().is_some_and(|s| s.starts_with("data:")) || external(v)
            }),
            Value::Array(a) => a.iter().any(external),
            _ => false,
        }
    }
    if external(&json) {
        return Err(invalid("External GLB URI"));
    }
    Ok(json)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn service_asset_rejects_encoded_traversal_and_unknown() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("manifest.json");
        std::fs::write(
            &p,
            r#"{"schemaVersion":1,"fixtureId":"smoke_v1","assets":[]}"#,
        )
        .unwrap();
        let registry = AssetRegistry::load(&p).unwrap();
        assert_eq!(
            resolve_asset("%2e%2e", &registry).unwrap_err().code,
            ErrorCode::InvalidInput
        );
        assert_eq!(
            resolve_asset("missing", &registry).unwrap_err().code,
            ErrorCode::NotFound
        );
    }
    #[test]
    fn service_asset_glb_rejects_external_uri() {
        let mut json = br#"{"images":[{"uri":"secret.png"}]}"#.to_vec();
        while !json.len().is_multiple_of(4) {
            json.push(b' ');
        }
        let mut bytes = b"glTF".to_vec();
        bytes.extend(2u32.to_le_bytes());
        bytes.extend((20u32 + json.len() as u32).to_le_bytes());
        bytes.extend((json.len() as u32).to_le_bytes());
        bytes.extend(0x4e4f534au32.to_le_bytes());
        bytes.extend(json);
        assert!(validate_glb(&bytes).is_err());
    }
    // Reads the manifest that scripts/prepare-fixtures.ts writes. Without it, the test has nothing to check.
    #[test]
    fn prepared_local_fixtures_load_and_read() {
        let manifest =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../fixtures/local/manifest.json");
        if !manifest.is_file() {
            eprintln!("skip: no {}", manifest.display());
            return;
        }
        let registry = AssetRegistry::load(&manifest).unwrap();
        let records = registry.fixture_records();
        assert!(!records.is_empty());
        for record in records {
            let bytes = registry.read(&record.id).unwrap();
            assert_eq!(bytes.len() as u64, record.bytes, "{}", record.id);
            if matches!(record.format, AssetFormat::Vrm) {
                assert!(!record.expressions.is_empty(), "{}", record.id);
                // The VMC sender reads the rest data of each fixture avatar (B21 R6).
                let rig = record.rig.as_ref().expect("fixture rig");
                assert!(rig.rest_positions.contains_key("hips"), "{}", record.id);
                eprintln!(
                    "{}: VRM {:?}, {} rest positions, identityRest {}",
                    record.id,
                    rig.meta_version,
                    rig.rest_positions.len(),
                    rig.identity_rest
                );
                // The mesh list of each fixture avatar (B26 O1).
                let names: Vec<_> = record
                    .meshes
                    .as_ref()
                    .expect("fixture meshes")
                    .iter()
                    .map(|m| m.name.as_str())
                    .collect();
                match record.id.as_str() {
                    "fixture_vrm_1" => assert_eq!(names, ["Body", "Face", "Hair"]),
                    "fixture_vrm0_arkit" => {
                        assert_eq!(names.len(), 57);
                        assert_eq!(names[..3], ["Face", "Body", "Hair001"]);
                    }
                    _ => {}
                }
            }
        }
    }
}
#[cfg(test)]
mod boundary_tests {
    use super::*;
    fn glb() -> Vec<u8> {
        glb_of(r#"{"asset":{"version":"2.0"}}"#)
    }
    fn glb_of(json: &str) -> Vec<u8> {
        let mut json = json.as_bytes().to_vec();
        while !json.len().is_multiple_of(4) {
            json.push(b' ');
        }
        let mut bytes = b"glTF".to_vec();
        bytes.extend(2u32.to_le_bytes());
        bytes.extend((20 + json.len() as u32).to_le_bytes());
        bytes.extend((json.len() as u32).to_le_bytes());
        bytes.extend(0x4e4f534au32.to_le_bytes());
        bytes.extend(json);
        bytes
    }
    fn packed(title: Option<&str>, glb: Vec<u8>) -> super::super::PackedScene {
        super::super::PackedScene {
            glb,
            credits: title.map(|t| opensekai_contracts::AssetCredits {
                title: Some(t.into()),
                author: Some("CG Lads".into()),
                license: Some("CC-BY-4.0".into()),
                source_url: Some("https://sketchfab.com/3d-models/room".into()),
            }),
            catalog: None,
            stem: "scene".into(),
        }
    }
    #[test]
    fn stores_scene_with_credits_and_reloads_it() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let result = registry.store_scene(packed(Some("Room"), glb())).unwrap();
        let record = &result.record;
        assert!(record.id.starts_with("scene_"));
        assert_eq!(record.format, opensekai_contracts::AssetFormat::Glb);
        assert_eq!(record.name, "Room");
        assert_eq!(record.license_label, "CC-BY-4.0");
        assert_eq!(
            record.source_url.as_deref(),
            Some("https://sketchfab.com/3d-models/room")
        );
        assert_eq!(registry.read(&record.id).unwrap(), glb());
        let reopened = AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(reopened.records(), vec![record.clone()]);
        assert_eq!(reopened.read(&record.id).unwrap(), glb());
    }
    #[test]
    fn a_stored_scene_and_an_old_scene_record_get_the_material_list() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let bytes = glb_of(
            r#"{"asset":{"version":"2.0"},"materials":[{"name":"Floor","alphaMode":"BLEND",
            "pbrMetallicRoughness":{"baseColorFactor":[1,0,0,0.5]}},{"name":"Floor"}]}"#,
        );
        let record = registry.store_scene(packed(None, bytes)).unwrap().record;
        let names = |r: &AssetRecord| {
            r.materials
                .as_ref()
                .map(|list| list.iter().map(|m| m.name.clone()).collect::<Vec<_>>())
        };
        let materials = record.materials.as_ref().unwrap();
        assert_eq!(names(&record).unwrap(), ["Floor", "Floor (2)"]);
        assert_eq!(materials[0].model.base_color.as_deref(), Some("#ff0000"));
        assert_eq!(materials[0].model.opacity, Some(0.5));
        // A record from before B38 gets the list from its stored GLB, and the library writes it one time.
        let json_path = registry.library().join(format!("{}.json", record.id));
        let mut old: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        old.as_object_mut().unwrap().remove("materials");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let reopened = AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(reopened.records(), vec![record.clone()]);
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written["materials"][1]["name"], "Floor (2)");
        // A record that has the list is not written again.
        let pretty = serde_json::to_string_pretty(&written).unwrap();
        std::fs::write(&json_path, &pretty).unwrap();
        AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(std::fs::read_to_string(&json_path).unwrap(), pretty);
        // A stored GLB that cannot be read leaves the record without a list and does not write it.
        std::fs::write(&json_path, old.to_string()).unwrap();
        std::fs::write(
            registry.library().join(format!("{}.glb", record.id)),
            b"broken",
        )
        .unwrap();
        let broken = AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].materials.is_none());
        assert_eq!(
            std::fs::read_to_string(&json_path).unwrap(),
            old.to_string()
        );
    }
    // Physics slice 1 R7, at the file boundary, for a scene model.
    #[test]
    fn a_stored_scene_and_an_old_scene_record_get_the_bounds() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        // The node moves the mesh by 10 on X and has a scale of 2: x 8..12, y 0..4, z -1..1.
        let bytes = glb_of(
            r#"{"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],
            "nodes":[{"mesh":0,"translation":[10,0,0],"scale":[2,2,2]}],
            "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],
            "accessors":[{"min":[-1,0,-0.5],"max":[1,2,0.5]}]}"#,
        );
        let record = registry.store_scene(packed(None, bytes)).unwrap().record;
        assert_eq!(
            record.bounds,
            Some(opensekai_contracts::AssetBounds {
                min: [8., 0., -1.],
                max: [12., 4., 1.]
            })
        );
        // A record from before the slice gets the bounds from its stored GLB, and the library writes it one time.
        let json_path = registry.library().join(format!("{}.json", record.id));
        let new: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(new["bounds"]["min"][0], 8.0);
        let mut old = new.clone();
        old.as_object_mut().unwrap().remove("bounds");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let reopened = AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(reopened.records(), vec![record.clone()]);
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written, new);
        // A record that has the bounds is not written again.
        let pretty = serde_json::to_string_pretty(&written).unwrap();
        std::fs::write(&json_path, &pretty).unwrap();
        AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(std::fs::read_to_string(&json_path).unwrap(), pretty);
        // A stored GLB that cannot be read leaves the record without bounds and does not write it.
        std::fs::write(&json_path, old.to_string()).unwrap();
        std::fs::write(
            registry.library().join(format!("{}.glb", record.id)),
            b"broken",
        )
        .unwrap();
        let broken = AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].bounds.is_none());
        assert_eq!(
            std::fs::read_to_string(&json_path).unwrap(),
            old.to_string()
        );
        // A scene without mesh limits has no bounds, and a load does not write its record.
        let plain = registry.store_scene(packed(None, glb())).unwrap().record;
        assert!(plain.bounds.is_none());
        let plain_path = registry.library().join(format!("{}.json", plain.id));
        let before = std::fs::read_to_string(&plain_path).unwrap();
        let pretty = serde_json::to_string_pretty(&serde_json::from_str::<Value>(&before).unwrap()).unwrap();
        std::fs::write(&plain_path, &pretty).unwrap();
        AssetRegistry::empty(dir.path()).unwrap();
        assert_eq!(std::fs::read_to_string(&plain_path).unwrap(), pretty);
    }
    #[test]
    fn stages_an_image_deduplicates_and_reloads_it() {
        use super::super::image::tests::{gif_bytes, png_bytes};
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("Logo.png");
        std::fs::write(&source, png_bytes(40, 20)).unwrap();
        let mut registry = AssetRegistry::empty(&dir.path().join("app")).unwrap();
        let staged = stage_image(&registry.library(), &source).unwrap();
        let result = registry.commit(staged).unwrap();
        let record = &result.record;
        assert_eq!(record.id, format!("image_{}", record.sha256));
        assert_eq!(record.format, AssetFormat::Png);
        assert_eq!(record.name, "Logo");
        assert_eq!(record.license_label, "User supplied");
        assert_eq!(
            record.image,
            Some(AssetImage {
                width: 40,
                height: 20,
                frames: 1
            })
        );
        assert!(registry
            .library()
            .join(format!("{}.png", record.id))
            .is_file());
        assert_eq!(registry.read(&record.id).unwrap(), png_bytes(40, 20));
        // An image has no material list, also after a library load.
        assert!(record.materials.is_none());
        let reloaded = AssetRegistry::empty(&dir.path().join("app")).unwrap();
        assert!(reloaded.records().iter().all(|r| r.materials.is_none()));
        // The same bytes under another name keep the existing record.
        let copy = dir.path().join("Other.png");
        std::fs::write(&copy, png_bytes(40, 20)).unwrap();
        let again = registry
            .commit(stage_image(&registry.library(), &copy).unwrap())
            .unwrap();
        assert_eq!(again.record, *record);
        let gif = dir.path().join("   .gif");
        std::fs::write(&gif, gif_bytes(3, 2, 4)).unwrap();
        let animated = registry
            .commit(stage_image(&registry.library(), &gif).unwrap())
            .unwrap();
        assert_eq!(animated.record.name, "Image");
        assert_eq!(animated.record.image.as_ref().unwrap().frames, 4);
        assert!(registry
            .library()
            .join(format!("{}.gif", animated.record.id))
            .is_file());
        assert!(registry.fixture_records().is_empty());
        let reopened = AssetRegistry::empty(&dir.path().join("app")).unwrap();
        assert_eq!(reopened.records().len(), 2);
        assert_eq!(reopened.read(&record.id).unwrap(), png_bytes(40, 20));
    }
    #[test]
    fn image_import_rejects_large_and_unknown_files() {
        let dir = tempfile::tempdir().unwrap();
        let large = dir.path().join("large.png");
        std::fs::File::create(&large)
            .unwrap()
            .set_len(MAX_IMAGE_BYTES + 1)
            .unwrap();
        let error = stage_image(dir.path(), &large).err().unwrap();
        assert_eq!(error.code, ErrorCode::InvalidInput);
        assert!(error.message.contains("64 MiB"));
        let model = dir.path().join("model.png");
        std::fs::write(&model, glb()).unwrap();
        assert_eq!(
            stage_image(dir.path(), &model).err().unwrap().code,
            ErrorCode::InvalidInput
        );
    }
    #[test]
    fn serving_an_image_checks_the_type_and_the_size_against_the_record() {
        use super::super::image::tests::{gif_bytes, png_bytes};
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("a.png");
        std::fs::write(&source, png_bytes(4, 3)).unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let record = registry
            .commit(stage_image(&registry.library(), &source).unwrap())
            .unwrap()
            .record;
        let path = registry.library().join(format!("{}.png", record.id));
        assert!(read_located(&path, &record).is_ok());
        // Bytes of another image type under a PNG record, with a matching hash and length.
        let other = gif_bytes(4, 3, 1);
        std::fs::write(&path, &other).unwrap();
        let mut wrong_type = record.clone();
        wrong_type.sha256 = hex(&Sha256::digest(&other));
        wrong_type.bytes = other.len() as u64;
        assert!(read_located(&path, &wrong_type).is_err());
        let mut gif = wrong_type.clone();
        gif.format = AssetFormat::Gif;
        assert!(read_located(&path, &gif).is_ok());
        gif.image = Some(AssetImage {
            width: 3,
            height: 4,
            frames: 1,
        });
        assert!(read_located(&path, &gif).is_err());
        // A changed file fails the hash check.
        assert!(read_located(&path, &record).is_err());
    }
    #[test]
    fn stages_a_video_deduplicates_and_reloads_it() {
        use super::super::video::tests::fixture;
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("Clip.webm");
        std::fs::write(&source, fixture("vp9-opus.webm")).unwrap();
        let mut registry = AssetRegistry::empty(&dir.path().join("app")).unwrap();
        let result = registry
            .commit(stage_video(&registry.library(), &source).unwrap())
            .unwrap();
        let record = &result.record;
        assert_eq!(record.id, format!("video_{}", record.sha256));
        assert_eq!(record.format, AssetFormat::Webm);
        assert_eq!(record.name, "Clip");
        assert_eq!(result.name, "Clip");
        assert_eq!(record.license_label, "User supplied");
        assert_eq!(record.source_url, None);
        assert_eq!(record.importer_version, 1);
        assert!(record.credits.is_none() && record.image.is_none());
        let video = record.video.clone().unwrap();
        assert_eq!((video.width, video.height, video.alpha), (64, 36, false));
        assert_eq!(video.video_codec, opensekai_contracts::VideoCodec::Vp9);
        assert_eq!(
            video.audio_codec,
            Some(opensekai_contracts::VideoAudioCodec::Opus)
        );
        assert!(registry
            .library()
            .join(format!("{}.webm", record.id))
            .is_file());
        assert_eq!(registry.read(&record.id).unwrap(), fixture("vp9-opus.webm"));
        // The same bytes under another name keep the existing record.
        let copy = dir.path().join("Other.webm");
        std::fs::write(&copy, fixture("vp9-opus.webm")).unwrap();
        let again = registry
            .commit(stage_video(&registry.library(), &copy).unwrap())
            .unwrap();
        assert_eq!(again.record, *record);
        // An empty stem gives the name Video.
        let mp4 = dir.path().join("   .mp4");
        std::fs::write(&mp4, fixture("h264-aac.mp4")).unwrap();
        let unnamed = registry
            .commit(stage_video(&registry.library(), &mp4).unwrap())
            .unwrap();
        assert_eq!(unnamed.record.name, "Video");
        assert_eq!(unnamed.record.format, AssetFormat::Mp4);
        assert!(registry
            .library()
            .join(format!("{}.mp4", unnamed.record.id))
            .is_file());
        assert!(registry.fixture_records().is_empty());
        // The library load finds the .mp4 and .webm files through the extension table.
        let reopened = AssetRegistry::empty(&dir.path().join("app")).unwrap();
        assert_eq!(reopened.records().len(), 2);
        assert!(reopened.records().contains(record));
        assert_eq!(reopened.read(&record.id).unwrap(), fixture("vp9-opus.webm"));
        assert_eq!(
            reopened.read(&unnamed.record.id).unwrap(),
            fixture("h264-aac.mp4")
        );
    }
    #[test]
    fn video_import_rejects_large_and_unknown_files() {
        let dir = tempfile::tempdir().unwrap();
        // A sparse file: the metadata check fails before a read.
        let large = dir.path().join("large.mp4");
        std::fs::File::create(&large)
            .unwrap()
            .set_len(MAX_VIDEO_BYTES + 1)
            .unwrap();
        let error = stage_video(dir.path(), &large).err().unwrap();
        assert_eq!(error.code, ErrorCode::InvalidInput);
        assert_eq!(error.message, "Video is larger than 256 MiB");
        let model = dir.path().join("model.mp4");
        std::fs::write(&model, glb()).unwrap();
        assert_eq!(
            stage_video(dir.path(), &model).err().unwrap().code,
            ErrorCode::InvalidInput
        );
        let leftovers = std::fs::read_dir(dir.path())
            .unwrap()
            .filter(|e| {
                let name = e.as_ref().unwrap().file_name();
                name != "large.mp4" && name != "model.mp4"
            })
            .count();
        assert_eq!(leftovers, 0, "a failed import leaves no temporary file");
    }
    #[test]
    fn the_video_copy_stops_when_it_passes_the_limit() {
        // A source that grows after the metadata check: the copy counts the bytes it reads.
        let mut sink = Vec::new();
        let error = copy_hashed(
            std::io::repeat(7).take(3 * 1024 * 1024),
            &mut sink,
            2 * 1024 * 1024,
            VIDEO_TOO_LARGE,
        )
        .unwrap_err();
        assert_eq!(error.code, ErrorCode::InvalidInput);
        assert_eq!(error.message, "Video is larger than 256 MiB");
        assert!(sink.len() <= 2 * 1024 * 1024);
        let mut sink = Vec::new();
        let (count, sha256) = copy_hashed(&b"abc"[..], &mut sink, 3, VIDEO_TOO_LARGE).unwrap();
        assert_eq!((count, sink.as_slice()), (3, &b"abc"[..]));
        assert_eq!(sha256, hex(&Sha256::digest(b"abc")));
    }
    #[test]
    fn serving_a_video_checks_the_container_against_the_record() {
        use super::super::video::tests::fixture;
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("a.mp4");
        std::fs::write(&source, fixture("h264-aac.mp4")).unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let record = registry
            .commit(stage_video(&registry.library(), &source).unwrap())
            .unwrap()
            .record;
        let path = registry.library().join(format!("{}.mp4", record.id));
        assert!(read_located(&path, &record).is_ok());
        assert_eq!(record.format.content_type(), "video/mp4");
        // A record with another codec, size, or audio codec, over the same bytes.
        let changes: [fn(&mut AssetRecord); 5] = [
            |r| r.video.as_mut().unwrap().video_codec = opensekai_contracts::VideoCodec::Hevc,
            |r| r.video.as_mut().unwrap().audio_codec = None,
            |r| r.video.as_mut().unwrap().width = 63,
            |r| r.video.as_mut().unwrap().duration_ms += 1,
            |r| r.video = None,
        ];
        for change in changes {
            let mut other = record.clone();
            change(&mut other);
            assert!(read_located(&path, &other).is_err());
        }
        // WebM bytes under an MP4 record, with a matching hash and length.
        let webm = fixture("vp9-opus.webm");
        std::fs::write(&path, &webm).unwrap();
        let mut wrong_type = record.clone();
        wrong_type.sha256 = hex(&Sha256::digest(&webm));
        wrong_type.bytes = webm.len() as u64;
        assert!(read_located(&path, &wrong_type).is_err());
        let mut as_webm = wrong_type.clone();
        as_webm.format = AssetFormat::Webm;
        as_webm.video = Some(super::super::parse_video(&webm).unwrap().video());
        assert!(read_located(&path, &as_webm).is_ok());
        assert_eq!(as_webm.format.content_type(), "video/webm");
        // A changed file fails the hash check.
        assert!(read_located(&path, &record).is_err());
    }
    #[test]
    fn same_scene_returns_the_existing_record() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let first = registry.store_scene(packed(Some("Room"), glb())).unwrap();
        let second = registry.store_scene(packed(Some("Other"), glb())).unwrap();
        assert_eq!(first.record, second.record);
        assert_eq!(registry.records().len(), 1);
    }
    #[test]
    fn storing_again_repairs_a_missing_scene_file() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let id = registry
            .store_scene(packed(Some("Room"), glb()))
            .unwrap()
            .record
            .id;
        let file = registry.entries.get(&id).unwrap().path.clone();
        std::fs::remove_file(&file).unwrap();
        assert!(registry.read(&id).is_err());
        registry.store_scene(packed(Some("Room"), glb())).unwrap();
        assert!(file.is_file());
        assert_eq!(registry.read(&id).unwrap(), glb());
        assert_eq!(registry.records().len(), 1);
    }
    #[test]
    fn storing_again_repairs_a_scene_file_of_the_wrong_length() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let id = registry
            .store_scene(packed(Some("Room"), glb()))
            .unwrap()
            .record
            .id;
        let file = registry.entries.get(&id).unwrap().path.clone();
        std::fs::write(&file, &glb()[..8]).unwrap();
        registry.store_scene(packed(Some("Room"), glb())).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), glb());
        assert_eq!(registry.records().len(), 1);
    }
    #[test]
    fn scene_name_keeps_a_title_of_128_code_units() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let title = "x".repeat(128);
        assert_eq!(
            registry
                .store_scene(packed(Some(&title), glb()))
                .unwrap()
                .record
                .name,
            title
        );
    }
    #[test]
    fn scene_name_falls_back_to_stem_then_scene() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let long = "x".repeat(129);
        assert_eq!(
            registry
                .store_scene(packed(Some(&long), glb()))
                .unwrap()
                .record
                .name,
            "scene"
        );
        let mut other = glb();
        other.extend([b' '; 4]);
        let len = other.len() as u32;
        other[8..12].copy_from_slice(&len.to_le_bytes());
        other[12..16].copy_from_slice(&(len - 20).to_le_bytes());
        let mut nameless = packed(None, other);
        nameless.stem = "   ".into();
        let record = registry.store_scene(nameless).unwrap().record;
        assert_eq!(record.name, "Scene");
        assert!(record.credits.is_none());
        assert_eq!(record.license_label, "");
    }
    #[test]
    fn scene_with_external_uri_is_not_stored() {
        let dir = tempfile::tempdir().unwrap();
        let mut registry = AssetRegistry::empty(dir.path()).unwrap();
        let mut json = br#"{"images":[{"uri":"secret.png"}]}"#.to_vec();
        while !json.len().is_multiple_of(4) {
            json.push(b' ');
        }
        let mut bytes = b"glTF".to_vec();
        bytes.extend(2u32.to_le_bytes());
        bytes.extend((20 + json.len() as u32).to_le_bytes());
        bytes.extend((json.len() as u32).to_le_bytes());
        bytes.extend(0x4e4f534au32.to_le_bytes());
        bytes.extend(json);
        assert!(registry.store_scene(packed(Some("Room"), bytes)).is_err());
        assert!(registry.records().is_empty());
    }
    fn registry(root: &Path, path: &Path, bytes: &[u8]) -> AssetRegistry {
        let hash = Sha256::digest(bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>();
        let manifest = root.join("manifest.json");
        std::fs::write(&manifest,serde_json::to_vec(&serde_json::json!({"schemaVersion":1,"fixtureId":"smoke_v1","assets":[{"record":{"id":"fixture_asset","format":"glb","sha256":hash,"bytes":bytes.len(),"sourceUrl":null,"licenseLabel":"test","importerVersion":1,"name":"Test"},"path":path}]})).unwrap()).unwrap();
        AssetRegistry::load(&manifest).unwrap()
    }
    #[test]
    fn manifest_record_without_name_uses_its_id() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("asset.glb");
        let bytes = glb();
        std::fs::write(&path, &bytes).unwrap();
        let hash = Sha256::digest(&bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>();
        let manifest = root.path().join("manifest.json");
        std::fs::write(&manifest,serde_json::to_vec(&serde_json::json!({"schemaVersion":1,"fixtureId":"smoke_v1","assets":[{"record":{"id":"fixture_asset","format":"glb","sha256":hash,"bytes":bytes.len(),"sourceUrl":null,"licenseLabel":"test","importerVersion":1},"path":path}]})).unwrap()).unwrap();
        let registry = AssetRegistry::load(&manifest).unwrap();
        let record = registry
            .records()
            .into_iter()
            .find(|r| r.id == "fixture_asset")
            .unwrap();
        assert_eq!(record.name, "fixture_asset");
    }
    #[test]
    fn service_asset_bytes_hash_and_missing_are_checked() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("asset.glb");
        let bytes = glb();
        std::fs::write(&path, &bytes).unwrap();
        let registry = registry(root.path(), &path, &bytes);
        assert_eq!(registry.read("fixture_asset").unwrap(), bytes);
        std::fs::write(&path, b"corrupt").unwrap();
        assert_eq!(
            registry.read("fixture_asset").unwrap_err().code,
            ErrorCode::InvalidInput
        );
        std::fs::remove_file(path).unwrap();
        assert_eq!(
            registry.read("fixture_asset").unwrap_err().code,
            ErrorCode::NotFound
        );
    }
    #[cfg(unix)]
    #[test]
    fn service_asset_symlink_cannot_escape_root() {
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let target = outside.path().join("asset.glb");
        let bytes = glb();
        std::fs::write(&target, &bytes).unwrap();
        let path = root.path().join("asset.glb");
        std::os::unix::fs::symlink(target, &path).unwrap();
        let registry = registry(root.path(), &path, &bytes);
        assert_eq!(
            registry.read("fixture_asset").unwrap_err().code,
            ErrorCode::InvalidInput
        );
    }
}

#[cfg(test)]
mod import_tests {
    use super::*;
    pub(super) fn vrm(json: &str) -> Vec<u8> {
        let mut j = json.as_bytes().to_vec();
        while !j.len().is_multiple_of(4) {
            j.push(b' ');
        }
        let mut b = b"glTF".to_vec();
        b.extend(2u32.to_le_bytes());
        b.extend((20 + j.len() as u32).to_le_bytes());
        b.extend((j.len() as u32).to_le_bytes());
        b.extend(0x4e4f534au32.to_le_bytes());
        b.extend(j);
        b
    }
    #[test]
    fn the_model_of_a_guest_is_checked_and_stays_in_memory() {
        let dir = tempfile::tempdir().unwrap();
        let bytes = vrm(include_str!("../../tests/fixtures/minimal-vrm1.json"));
        let record = guest_avatar_record(&bytes, "guest-a").unwrap();
        assert!(record.id.starts_with(GUEST_ASSET_PREFIX));
        assert!(opaque(&record.id));
        assert_eq!(record.sha256, hex(&Sha256::digest(&bytes)));
        assert_eq!(record.bytes, bytes.len() as u64);
        assert_eq!(record.name, "Test avatar");
        assert_eq!(record.license_label, "Guest");
        assert!(record.rig.is_some());
        // Two guests with the same file have two assets, so one guest that leaves does not take the model of the other.
        let other = guest_avatar_record(&bytes, "guest-b").unwrap();
        assert_ne!(other.id, record.id);
        assert_eq!(guest_avatar_record(&bytes, "guest-a").unwrap().id, record.id);

        let mut r = AssetRegistry::empty(dir.path()).unwrap();
        r.put_memory(record.clone(), bytes.clone());
        r.put_memory(other.clone(), bytes.clone());
        assert_eq!(r.memory(&record.id).unwrap().0.as_ref(), &bytes);
        assert_eq!(r.records().len(), 2);
        // It has no file, and the stored lists do not have it.
        assert!(r.stored_records().is_empty());
        assert!(r.fixture_records().is_empty());
        assert!(r.locate(&record.id).is_err());
        assert_eq!(std::fs::read_dir(r.library()).unwrap().count(), 0);
        assert_eq!(r.remove_memory(&[record.id.clone(), "guest_missing".into()]), vec![record.id.clone()]);
        assert!(r.memory(&record.id).is_none());
        assert_eq!(r.clear_memory(), vec![other.id]);
        assert!(r.records().is_empty());
    }
    #[test]
    fn the_model_of_a_guest_passes_the_checks_of_an_import() {
        let good = include_str!("../../tests/fixtures/minimal-vrm1.json");
        // Not a GLB container, a GLB that is not a VRM, an external URI, and a required extension that the renderer cannot read.
        assert!(guest_avatar_record(b"not a model", "guest").is_err());
        assert!(guest_avatar_record(&vrm(r#"{"asset":{"version":"2.0"}}"#), "guest").is_err());
        let external = good.replacen("\"asset\"", "\"images\":[{\"uri\":\"https://example.com/a.png\"}],\"asset\"", 1);
        assert_ne!(external, good);
        assert!(guest_avatar_record(&vrm(&external), "guest").is_err());
        let required = good.replacen("\"asset\"", "\"extensionsRequired\":[\"KHR_draco_mesh_compression\"],\"asset\"", 1);
        assert!(guest_avatar_record(&vrm(&required), "guest").is_err());
        let mut cut = vrm(good);
        cut.truncate(cut.len() - 4);
        assert!(guest_avatar_record(&cut, "guest").is_err());
    }
    #[test]
    fn the_meta_of_a_stored_avatar_gives_the_license_facts() {
        let dir = tempfile::tempdir().unwrap();
        let one = dir.path().join("one.vrm");
        std::fs::write(&one, vrm(include_str!("../../tests/fixtures/minimal-vrm1.json"))).unwrap();
        let (version, meta) = avatar_meta(&one).unwrap();
        assert_eq!(version, 1);
        assert_eq!(meta["name"], "Test avatar");
        let zero = dir.path().join("zero.vrm");
        std::fs::write(&zero, vrm(include_str!("../../tests/fixtures/minimal-vrm0.json"))).unwrap();
        assert_eq!(avatar_meta(&zero).unwrap().0, 0);
        assert!(avatar_meta(&dir.path().join("missing.vrm")).is_none());
    }
    #[test]
    fn managed_import_copies_content_and_deduplicates() {
        let source = tempfile::tempdir().unwrap();
        let managed = tempfile::tempdir().unwrap();
        let path = source.path().join("avatar.vrm");
        let bytes = vrm(include_str!("../../tests/fixtures/minimal-vrm1.json"));
        std::fs::write(&path, &bytes).unwrap();
        let mut r = AssetRegistry::empty(managed.path()).unwrap();
        let a = r.import_avatar(&path).unwrap();
        assert_eq!(a.record.bytes, bytes.len() as u64);
        assert_eq!(r.read(&a.record.id).unwrap(), bytes);
        assert_eq!(r.import_avatar(&path).unwrap().record.id, a.record.id);
        std::fs::remove_file(path).unwrap();
        assert!(r.read(&a.record.id).is_ok());
        let reopened = AssetRegistry::empty(managed.path()).unwrap();
        assert_eq!(reopened.read(&a.record.id).unwrap(), bytes);
    }
    fn with_expressions() -> String {
        include_str!("../../tests/fixtures/minimal-vrm1.json").replacen(
            r#""VRMC_vrm": {"#,
            r#""VRMC_vrm": {"expressions":{"preset":{"happy":{},"aa":{}},"custom":{"Wink":{}}},"#,
            1,
        )
    }
    #[test]
    fn import_and_library_load_fill_the_rig() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("rig.vrm");
        std::fs::write(
            &path,
            vrm(include_str!("../../tests/fixtures/minimal-vrm0.json")),
        )
        .unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        let rig = imported.rig.clone().unwrap();
        assert_eq!(rig.meta_version, opensekai_contracts::RigMetaVersion::V0);
        assert_eq!(rig.rest_positions["hips"], [0., 1., 0.]);
        assert!(rig.identity_rest);
        // A record from before B21 gets the rig from its stored file, and the library writes it again.
        let json_path = r.library().join(format!("{}.json", imported.id));
        let mut old: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        old.as_object_mut().unwrap().remove("rig");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(reopened.records()[0].rig, Some(rig));
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written["rig"]["metaVersion"], "0");
        // A stored file that does not parse leaves the record without a rig.
        std::fs::write(&json_path, old.to_string()).unwrap();
        std::fs::write(r.library().join(format!("{}.vrm", imported.id)), b"broken").unwrap();
        let broken = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].rig.is_none());
    }
    /// The minimal VRM 1 document with three mesh nodes; `rigless` makes the hips translation unreadable.
    fn with_meshes(rigless: bool) -> String {
        let mut json: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm1.json")).unwrap();
        let nodes = json["nodes"].as_array_mut().unwrap();
        for (mesh, name) in ["Body", "Hair", "Hair"].iter().enumerate() {
            nodes.push(serde_json::json!({"name": name, "mesh": mesh}));
        }
        if rigless {
            nodes[0]["translation"] = Value::String("bad".into());
        }
        json.to_string()
    }
    fn mesh_names(record: &AssetRecord) -> Option<Vec<(u32, String)>> {
        record
            .meshes
            .as_ref()
            .map(|list| list.iter().map(|m| (m.node, m.name.clone())).collect())
    }
    #[test]
    fn import_and_library_load_fill_the_mesh_list() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("meshes.vrm");
        std::fs::write(&path, vrm(&with_meshes(false))).unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        let expected = vec![
            (16, "Body".to_string()),
            (17, "Hair".to_string()),
            (18, "Hair (2)".to_string()),
        ];
        assert_eq!(mesh_names(&imported), Some(expected.clone()));
        // A record from before B26 gets the mesh list from its stored file, and the library writes it again.
        let json_path = r.library().join(format!("{}.json", imported.id));
        let mut old: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        old.as_object_mut().unwrap().remove("meshes");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(mesh_names(&reopened.records()[0]), Some(expected.clone()));
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written["meshes"][2]["name"], "Hair (2)");
        // A stored file that cannot be read leaves the record without a mesh list and does not write it again.
        std::fs::write(&json_path, old.to_string()).unwrap();
        let stored = r.library().join(format!("{}.vrm", imported.id));
        std::fs::write(&stored, b"broken").unwrap();
        let broken = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].meshes.is_none());
        assert_eq!(
            std::fs::read_to_string(&json_path).unwrap(),
            old.to_string()
        );
    }
    #[test]
    fn a_record_whose_rig_cannot_be_read_still_gets_the_mesh_list() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("meshes.vrm");
        std::fs::write(&path, vrm(&with_meshes(false))).unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        // An old record without a rig and without meshes, beside a stored file whose rig cannot be read.
        let json_path = r.library().join(format!("{}.json", imported.id));
        let mut old: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        old.as_object_mut().unwrap().remove("meshes");
        old.as_object_mut().unwrap().remove("rig");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let stored = r.library().join(format!("{}.vrm", imported.id));
        std::fs::write(&stored, vrm(&with_meshes(true))).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        let record = &reopened.records()[0];
        assert!(record.rig.is_none());
        assert_eq!(mesh_names(record).map(|m| m.len()), Some(3));
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written["meshes"].as_array().map(Vec::len), Some(3));
        assert!(written.get("rig").is_none());
    }
    #[test]
    fn fixture_manifest_records_get_the_mesh_list_in_memory() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fixture.vrm");
        let bytes = vrm(&with_meshes(false));
        std::fs::write(&path, &bytes).unwrap();
        let sha256 = hex(&Sha256::digest(&bytes));
        let manifest = dir.path().join("manifest.json");
        let text = serde_json::json!({"schemaVersion": 1, "fixtureId": "smoke_v1", "assets": [{"path": path, "record": {
            "id": "fixture_meshes", "format": "vrm", "sha256": sha256, "bytes": bytes.len(), "sourceUrl": null,
            "licenseLabel": "Test", "importerVersion": 1, "name": "Meshes", "expressions": []}}]})
        .to_string();
        std::fs::write(&manifest, &text).unwrap();
        let registry = AssetRegistry::load(&manifest).unwrap();
        let record = registry
            .fixture_records()
            .into_iter()
            .find(|r| r.id == "fixture_meshes")
            .unwrap();
        assert_eq!(mesh_names(&record).map(|m| m.len()), Some(3));
        assert_eq!(std::fs::read_to_string(&manifest).unwrap(), text);
    }
    /// The minimal VRM 1 document with a skinned body mesh. Its limits are x -0.75..0.75, y 0..1.75, z -0.25..0.25.
    fn with_geometry() -> String {
        let mut json: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm1.json")).unwrap();
        json["nodes"].as_array_mut().unwrap().push(
            serde_json::json!({"name": "Body", "mesh": 0, "skin": 0, "translation": [9., 9., 9.]}),
        );
        json["scenes"][0]["nodes"] = serde_json::json!([0, 16]);
        json["meshes"] = serde_json::json!([{"primitives": [{"attributes": {"POSITION": 0}}]}]);
        json["accessors"] =
            serde_json::json!([{"min": [-0.75, 0., -0.25], "max": [0.75, 1.75, 0.25]}]);
        json.to_string()
    }
    // Physics slice 1 R7, at the file boundary: the import writes the two fields, and a library load fills them
    // in a record from before the slice.
    #[test]
    fn import_and_library_load_fill_the_bounds_and_the_model_positions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("geometry.vrm");
        std::fs::write(&path, vrm(&with_geometry())).unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        assert_eq!(
            imported.bounds,
            Some(opensekai_contracts::AssetBounds {
                min: [-0.75, 0., -0.25],
                max: [0.75, 1.75, 0.25]
            })
        );
        let positions = imported.rig.as_ref().unwrap().model_positions.as_ref();
        assert_eq!(positions.map(|p| p.len()), Some(16));
        assert_eq!(positions.unwrap()["hips"], [0., 1., 0.]);
        let json_path = r.library().join(format!("{}.json", imported.id));
        let stored_record =
            || serde_json::from_slice::<Value>(&std::fs::read(&json_path).unwrap()).unwrap();
        let new = stored_record();
        assert_eq!(new["bounds"]["max"][1], 1.75);
        assert_eq!(new["rig"]["modelPositions"]["hips"][1], 1.0);
        // Each field has its own flag: a record without one field, or without the two, gets what it lacks
        // from its stored file, and the library writes it.
        let without = |fields: &[&str]| {
            let mut old = new.clone();
            if fields.contains(&"bounds") {
                old.as_object_mut().unwrap().remove("bounds");
            }
            if fields.contains(&"modelPositions") {
                old["rig"].as_object_mut().unwrap().remove("modelPositions");
            }
            old
        };
        for fields in [
            &["bounds", "modelPositions"][..],
            &["bounds"][..],
            &["modelPositions"][..],
        ] {
            std::fs::write(&json_path, without(fields).to_string()).unwrap();
            let reopened = AssetRegistry::empty(&managed).unwrap();
            assert_eq!(reopened.records(), vec![imported.clone()], "{fields:?}");
            assert_eq!(stored_record(), new, "{fields:?}");
        }
        // A second load writes nothing. A copy of the record with other white space keeps its bytes.
        let pretty = serde_json::to_string_pretty(&new).unwrap();
        std::fs::write(&json_path, &pretty).unwrap();
        let again = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(again.records(), vec![imported.clone()]);
        assert_eq!(std::fs::read_to_string(&json_path).unwrap(), pretty);
        // A stored file that cannot be read changes nothing.
        let old = without(&["bounds", "modelPositions"]);
        std::fs::write(&json_path, old.to_string()).unwrap();
        std::fs::write(
            r.library().join(format!("{}.vrm", imported.id)),
            b"broken",
        )
        .unwrap();
        let broken = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].bounds.is_none());
        let rig = broken.records()[0].rig.clone().unwrap();
        assert!(rig.model_positions.is_none());
        assert_eq!(rig.rest_positions, imported.rig.as_ref().unwrap().rest_positions);
        assert_eq!(
            std::fs::read_to_string(&json_path).unwrap(),
            old.to_string()
        );
    }
    /// Evidence helper for physics slice 1 R17. It prints the bounds and some model positions that the host
    /// gives for each model file of `OPENSEKAI_GEOMETRY_FILES` (paths with `:` between them). It proves nothing.
    #[test]
    #[ignore = "reads local model files for the evidence document"]
    fn prints_the_geometry_of_local_model_files() {
        let files = std::env::var("OPENSEKAI_GEOMETRY_FILES").unwrap_or_default();
        for path in files.split(':').filter(|p| !p.is_empty()).map(Path::new) {
            let bytes = std::fs::read(path).unwrap();
            let json = if path.extension().is_some_and(|e| e == "vrm") {
                stored_vrm(path).map(|(json, _)| json)
            } else {
                stored_glb(path)
            }
            .unwrap();
            println!(
                "{} sha256 {} bytes {}",
                path.file_name().unwrap().to_string_lossy(),
                hex(&Sha256::digest(&bytes)),
                bytes.len()
            );
            println!("  bounds {:?}", super::super::bounds::model_bounds(&json));
            let positions = super::super::vrm::vrm_rig(&json).and_then(|rig| rig.model_positions);
            if let Some(positions) = positions {
                for bone in ["hips", "head", "leftFoot", "rightFoot", "leftHand"] {
                    println!("  {bone} {:?}", positions.get(bone));
                }
                println!("  model positions: {}", positions.len());
            }
        }
    }
    #[test]
    fn a_model_without_mesh_limits_gets_no_bounds_and_is_not_written_again() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("meshes.vrm");
        std::fs::write(&path, vrm(&with_meshes(false))).unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        assert!(imported.bounds.is_none());
        assert!(imported.rig.as_ref().unwrap().model_positions.is_some());
        let json_path = r.library().join(format!("{}.json", imported.id));
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert!(written.get("bounds").is_none());
        let pretty = serde_json::to_string_pretty(&written).unwrap();
        std::fs::write(&json_path, &pretty).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(reopened.records(), vec![imported]);
        assert_eq!(std::fs::read_to_string(&json_path).unwrap(), pretty);
    }
    #[test]
    fn fixture_manifest_records_get_the_bounds_and_the_model_positions_in_memory() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fixture.vrm");
        let bytes = vrm(&with_geometry());
        std::fs::write(&path, &bytes).unwrap();
        let sha256 = hex(&Sha256::digest(&bytes));
        let manifest = dir.path().join("manifest.json");
        // The second record has a rig from before the slice: it gets the model positions also.
        let old_rig = serde_json::json!({"metaVersion": "1", "restPositions": {"hips": [0., 1., 0.]}, "identityRest": true});
        let text = serde_json::json!({"schemaVersion": 1, "fixtureId": "smoke_v1", "assets": [
            {"path": path, "record": {
                "id": "fixture_geometry", "format": "vrm", "sha256": sha256, "bytes": bytes.len(), "sourceUrl": null,
                "licenseLabel": "Test", "importerVersion": 1, "name": "Geometry", "expressions": []}},
            {"path": path, "record": {
                "id": "fixture_old_rig", "format": "vrm", "sha256": sha256, "bytes": bytes.len(), "sourceUrl": null,
                "licenseLabel": "Test", "importerVersion": 1, "name": "Old rig", "expressions": [], "rig": old_rig}}]})
        .to_string();
        std::fs::write(&manifest, &text).unwrap();
        let registry = AssetRegistry::load(&manifest).unwrap();
        for id in ["fixture_geometry", "fixture_old_rig"] {
            let record = registry
                .fixture_records()
                .into_iter()
                .find(|r| r.id == id)
                .unwrap();
            assert_eq!(record.bounds.as_ref().map(|b| b.max), Some([0.75, 1.75, 0.25]), "{id}");
            let rig = record.rig.as_ref().unwrap();
            assert_eq!(rig.model_positions.as_ref().map(|p| p["hips"]), Some([0., 1., 0.]), "{id}");
            assert_eq!(rig.model_positions.as_ref().map(|p| p.len()), Some(16), "{id}");
        }
        assert_eq!(std::fs::read_to_string(&manifest).unwrap(), text);
    }
    /// The minimal VRM 1 document with an MToon material that has an outline and a blended glTF material.
    fn with_materials() -> String {
        let mut json: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm1.json")).unwrap();
        json["materials"] = serde_json::json!([
            {"name": "Skin", "extensions": {"VRMC_materials_mtoon": {"specVersion": "1.0",
                "shadeColorFactor": [1, 0, 0], "outlineWidthMode": "worldCoordinates", "outlineWidthFactor": 0.01}}},
            {"name": "Skin", "alphaMode": "BLEND"}
        ]);
        json.to_string()
    }
    fn material_names(record: &AssetRecord) -> Option<Vec<String>> {
        record
            .materials
            .as_ref()
            .map(|list| list.iter().map(|m| m.name.clone()).collect())
    }
    #[test]
    fn import_and_library_load_fill_the_material_list() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("materials.vrm");
        std::fs::write(&path, vrm(&with_materials())).unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        assert_eq!(
            material_names(&imported),
            Some(vec!["Skin".to_string(), "Skin (2)".to_string()])
        );
        let skin = &imported.materials.as_ref().unwrap()[0];
        assert_eq!(skin.profile, opensekai_contracts::MaterialProfile::Mtoon);
        assert!(skin.outline);
        assert_eq!(skin.model.shade_color.as_deref(), Some("#ff0000"));
        assert_eq!(skin.model.outline_width, Some(0.01));
        // A record from before B38 gets the list from its stored file, and the library writes it again.
        let json_path = r.library().join(format!("{}.json", imported.id));
        let mut old: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        old.as_object_mut().unwrap().remove("materials");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(reopened.records()[0].materials, imported.materials);
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written["materials"][1]["name"], "Skin (2)");
        // A stored file that cannot be read leaves the record without a list and does not write it again.
        std::fs::write(&json_path, old.to_string()).unwrap();
        std::fs::write(r.library().join(format!("{}.vrm", imported.id)), b"broken").unwrap();
        let broken = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].materials.is_none());
        assert_eq!(
            std::fs::read_to_string(&json_path).unwrap(),
            old.to_string()
        );
    }
    #[test]
    fn fixture_manifest_records_get_the_material_list_in_memory() {
        let dir = tempfile::tempdir().unwrap();
        let avatar = dir.path().join("fixture.vrm");
        let avatar_bytes = vrm(&with_materials());
        std::fs::write(&avatar, &avatar_bytes).unwrap();
        let stage = dir.path().join("fixture.glb");
        let stage_bytes = vrm(r#"{"asset":{"version":"2.0"},"materials":[{"name":"Floor"}]}"#);
        std::fs::write(&stage, &stage_bytes).unwrap();
        let record = |id: &str, format: &str, bytes: &[u8]| {
            serde_json::json!({"id": id, "format": format, "sha256": hex(&Sha256::digest(bytes)),
                "bytes": bytes.len(), "sourceUrl": null, "licenseLabel": "Test", "importerVersion": 1,
                "name": id, "expressions": []})
        };
        let manifest = dir.path().join("manifest.json");
        let text = serde_json::json!({"schemaVersion": 1, "fixtureId": "smoke_v1", "assets": [
            {"path": avatar, "record": record("fixture_avatar", "vrm", &avatar_bytes)},
            {"path": stage, "record": record("fixture_stage", "glb", &stage_bytes)}]})
        .to_string();
        std::fs::write(&manifest, &text).unwrap();
        let registry = AssetRegistry::load(&manifest).unwrap();
        let records = registry.fixture_records();
        let names = |id: &str| material_names(records.iter().find(|r| r.id == id).unwrap());
        assert_eq!(names("fixture_avatar").map(|m| m.len()), Some(2));
        assert_eq!(names("fixture_stage"), Some(vec!["Floor".to_string()]));
        assert_eq!(std::fs::read_to_string(&manifest).unwrap(), text);
    }
    #[test]
    fn import_and_library_load_record_expression_names() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("expressive.vrm");
        std::fs::write(&path, vrm(&with_expressions())).unwrap();
        let managed = dir.path().join("managed");
        let mut r = AssetRegistry::empty(&managed).unwrap();
        let imported = r.import_avatar(&path).unwrap().record;
        let names: Vec<_> = imported
            .expressions
            .iter()
            .map(|e| (e.name.as_str(), e.preset))
            .collect();
        assert_eq!(names, [("happy", true), ("Wink", false)]);
        // A record written before expression lists existed gets the list from its stored file.
        let json_path = r.library().join(format!("{}.json", imported.id));
        let mut old: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        old.as_object_mut().unwrap().remove("expressions");
        std::fs::write(&json_path, old.to_string()).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(reopened.records()[0].expressions, imported.expressions);
        let written: Value = serde_json::from_slice(&std::fs::read(&json_path).unwrap()).unwrap();
        assert_eq!(written["expressions"][1]["name"], "Wink");
        // A list from the first importer still has tracked names: the library reads it again.
        old["expressions"] =
            serde_json::json!([{"name":"happy","preset":true},{"name":"aa","preset":true}]);
        std::fs::write(&json_path, old.to_string()).unwrap();
        let rebuilt = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(rebuilt.records()[0].expressions, imported.expressions);
        // A stored file that does not parse gives an empty list and keeps the record.
        old.as_object_mut().unwrap().remove("expressions");
        std::fs::write(&json_path, old.to_string()).unwrap();
        std::fs::write(r.library().join(format!("{}.vrm", imported.id)), b"broken").unwrap();
        let broken = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(broken.records().len(), 1);
        assert!(broken.records()[0].expressions.is_empty());
    }
    fn with_required(names: &str) -> String {
        include_str!("../../tests/fixtures/minimal-vrm1.json").replacen(
            r#""asset": {"#,
            &format!(r#""extensionsRequired": [{names}], "asset": {{"#),
            1,
        )
    }
    #[test]
    fn import_checks_required_extensions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("required.vrm");
        let mut r = AssetRegistry::empty(&dir.path().join("managed")).unwrap();
        std::fs::write(
            &path,
            vrm(&with_required(r#""KHR_draco_mesh_compression""#)),
        )
        .unwrap();
        assert_eq!(
            r.import_avatar(&path).unwrap_err().message,
            "Unsupported required extension: KHR_draco_mesh_compression"
        );
        assert!(r.records().is_empty());
        std::fs::write(
            &path,
            vrm(&with_required(
                r#""KHR_texture_transform", "VRMC_materials_mtoon""#,
            )),
        )
        .unwrap();
        assert!(r.import_avatar(&path).is_ok());
    }
    #[test]
    fn import_accepts_the_liltoon_extension_as_required() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("liltoon.vrm");
        let mut r = AssetRegistry::empty(&dir.path().join("managed")).unwrap();
        std::fs::write(
            &path,
            vrm(&with_required(
                r#""VRMC_materials_mtoon", "MOCHIYA_materials_liltoon""#,
            )),
        )
        .unwrap();
        assert!(r.import_avatar(&path).is_ok());
    }
    #[test]
    fn stored_avatar_is_not_checked_for_required_extensions_again() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("stored.vrm");
        std::fs::write(
            &path,
            vrm(&with_required(r#""KHR_draco_mesh_compression""#)),
        )
        .unwrap();
        assert!(stored_vrm(&path).is_some());
    }
    #[test]
    fn imports_vrm0_thumb_metadata() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("thumb.vrm");
        let bytes = vrm(include_str!("../../tests/fixtures/minimal-vrm0.json"));
        std::fs::write(&path, bytes).unwrap();
        assert!(AssetRegistry::empty(dir.path())
            .unwrap()
            .import_avatar(&path)
            .is_ok());
    }
    #[test]
    fn managed_import_rejects_non_vrm_and_external_resources() {
        let dir = tempfile::tempdir().unwrap();
        let mut r = AssetRegistry::empty(dir.path()).unwrap();
        for json in [
            r#"{"asset":{"version":"2.0"}}"#,
            r#"{"extensions":{"VRM":{"humanoid":{"humanBones":[{"bone":"hips","node":0}]}}},"images":[{"uri":"secret.png"}]}"#,
        ] {
            let p = dir.path().join("bad.vrm");
            std::fs::write(&p, vrm(json)).unwrap();
            assert!(r.import_avatar(&p).is_err());
        }
        assert!(r.records().is_empty());
    }
    fn without_meta_name() -> String {
        let mut v: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm1.json")).unwrap();
        v["extensions"]["VRMC_vrm"]["meta"]
            .as_object_mut()
            .unwrap()
            .remove("name");
        v.to_string()
    }
    #[test]
    fn import_stores_meta_name_or_file_stem() {
        let dir = tempfile::tempdir().unwrap();
        let mut r = AssetRegistry::empty(&dir.path().join("managed")).unwrap();
        let named = dir.path().join("named.vrm");
        std::fs::write(
            &named,
            vrm(include_str!("../../tests/fixtures/minimal-vrm1.json")),
        )
        .unwrap();
        let a = r.import_avatar(&named).unwrap();
        assert_eq!(a.record.name, "Test avatar");
        assert_eq!(a.name, a.record.name);
        let stem = dir.path().join("Rem Model.vrm");
        std::fs::write(&stem, vrm(&without_meta_name())).unwrap();
        assert_eq!(r.import_avatar(&stem).unwrap().record.name, "Rem Model");
    }
    #[test]
    fn fills_a_missing_name_from_stored_vrm_meta() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("a.vrm");
        std::fs::write(
            &source,
            vrm(include_str!("../../tests/fixtures/minimal-vrm1.json")),
        )
        .unwrap();
        let managed = dir.path().join("managed");
        let id = AssetRegistry::empty(&managed)
            .unwrap()
            .import_avatar(&source)
            .unwrap()
            .record
            .id;
        let json = managed.join("library").join(format!("{id}.json"));
        let mut legacy: Value = serde_json::from_slice(&std::fs::read(&json).unwrap()).unwrap();
        legacy.as_object_mut().unwrap().remove("name");
        std::fs::write(&json, serde_json::to_vec(&legacy).unwrap()).unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(reopened.records()[0].name, "Test avatar");
        let rewritten: Value = serde_json::from_slice(&std::fs::read(&json).unwrap()).unwrap();
        assert_eq!(rewritten["name"], "Test avatar");
    }
    #[test]
    fn legacy_record_with_unreadable_file_falls_back_to_avatar() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("a.vrm");
        std::fs::write(
            &source,
            vrm(include_str!("../../tests/fixtures/minimal-vrm1.json")),
        )
        .unwrap();
        let managed = dir.path().join("managed");
        let id = AssetRegistry::empty(&managed)
            .unwrap()
            .import_avatar(&source)
            .unwrap()
            .record
            .id;
        let library = managed.join("library");
        let json = library.join(format!("{id}.json"));
        let mut legacy: Value = serde_json::from_slice(&std::fs::read(&json).unwrap()).unwrap();
        legacy.as_object_mut().unwrap().remove("name");
        std::fs::write(&json, serde_json::to_vec(&legacy).unwrap()).unwrap();
        std::fs::write(library.join(format!("{id}.vrm")), b"not a glb").unwrap();
        let reopened = AssetRegistry::empty(&managed).unwrap();
        assert_eq!(reopened.records()[0].name, "Avatar");
    }
}
fn bounded_name(name: &str) -> Option<String> {
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    let mut units = 0;
    Some(
        name.chars()
            .take_while(|c| {
                units += c.len_utf16();
                units <= 128
            })
            .collect(),
    )
}
fn meta_name(json: &Value) -> Option<String> {
    json.pointer("/extensions/VRMC_vrm/meta/name")
        .or_else(|| json.pointer("/extensions/VRM/meta/title"))
        .and_then(Value::as_str)
        .and_then(bounded_name)
}
/// The JSON chunk of a stored VRM, or None when the file does not open or validate.
fn stored_vrm(path: &Path) -> Option<(Value, Vec<u8>)> {
    let mut file = std::fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    validate_import_file(&mut file, len).ok()
}
/// The JSON chunk of a stored scene, or `None` when the file cannot be read (B38 R16).
fn stored_glb(path: &Path) -> Option<Value> {
    let mut file = std::fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    read_glb_json(&mut file, len).ok().map(|(json, _)| json)
}
/// Validates a stored or imported VRM and returns its JSON chunk, parsed and raw.
fn validate_import_file(file: &mut std::fs::File, len: u64) -> Result<(Value, Vec<u8>), AppError> {
    let (json, raw) = read_glb_json(file, len)?;
    validate_vrm_json(&json)?;
    Ok((json, raw))
}
/// The VRM rules of an import: no external URI, one VRM extension of a known version, and a humanoid.
fn validate_vrm_json(json: &Value) -> Result<(), AppError> {
    fn external(v: &Value) -> bool {
        match v {
            Value::Object(o) => o.iter().any(|(k, v)| k == "uri" || external(v)),
            Value::Array(a) => a.iter().any(external),
            _ => false,
        }
    }
    if external(json) {
        return Err(invalid("External GLB URI"));
    }
    let vrm1 = json.pointer("/extensions/VRMC_vrm");
    let vrm0 = json.pointer("/extensions/VRM");
    if json.pointer("/asset/version").and_then(Value::as_str) != Some("2.0")
        || vrm1.is_some() == vrm0.is_some()
        || vrm1.is_some_and(|v| v.get("specVersion").and_then(Value::as_str) != Some("1.0"))
        || vrm0.is_some_and(|v| v.get("specVersion").and_then(Value::as_str) != Some("0.0"))
    {
        return Err(invalid("Unsupported VRM version"));
    }
    super::vrm::validate_humanoid(json, vrm0.is_some())
}
/// Reads the GLB container of a file and returns its JSON chunk, parsed and raw. It skips the binary chunk.
fn read_glb_json(file: &mut std::fs::File, len: u64) -> Result<(Value, Vec<u8>), AppError> {
    file.seek(SeekFrom::Start(0))
        .map_err(|_| invalid("Invalid avatar file"))?;
    let mut header = [0u8; 12];
    file.read_exact(&mut header)
        .map_err(|_| invalid("Truncated GLB"))?;
    if &header[..4] != b"glTF"
        || u32::from_le_bytes(header[4..8].try_into().unwrap()) != 2
        || u32::from_le_bytes(header[8..].try_into().unwrap()) as u64 != len
    {
        return Err(invalid("Invalid GLB header"));
    }
    let mut offset = 12u64;
    let mut json = None;
    let mut raw = Vec::new();
    let mut binary = false;
    while offset < len {
        let mut h = [0u8; 8];
        file.read_exact(&mut h)
            .map_err(|_| invalid("Truncated GLB chunk"))?;
        let size = u32::from_le_bytes(h[..4].try_into().unwrap()) as usize;
        let kind = u32::from_le_bytes(h[4..].try_into().unwrap());
        offset += 8;
        if !size.is_multiple_of(4) || offset + size as u64 > len {
            return Err(invalid("Invalid GLB chunk"));
        }
        match kind {
            0x4e4f534a if json.is_none() && offset == 20 => {
                if size > MAX_GLB_JSON_BYTES {
                    return Err(invalid("GLB JSON exceeds budget"));
                }
                let mut data = vec![0; size];
                file.read_exact(&mut data)
                    .map_err(|_| invalid("Truncated GLB JSON"))?;
                json = Some(
                    serde_json::from_slice::<Value>(&data)
                        .map_err(|_| invalid("Invalid GLB JSON"))?,
                );
                raw = data;
            }
            0x004e4942 if json.is_some() && !binary => {
                binary = true;
                file.seek(SeekFrom::Current(size as i64))
                    .map_err(|_| invalid("Invalid GLB binary"))?;
            }
            _ => return Err(invalid("Invalid GLB chunks")),
        }
        offset += size as u64;
    }
    let json = json.ok_or_else(|| invalid("Missing GLB JSON"))?;
    Ok((json, raw))
}
#[cfg(test)]
mod budget_tests {
    use super::*;
    #[test]
    fn import_rejects_sparse_oversized_file_without_reading_it() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("oversized.vrm");
        std::fs::File::create(&p)
            .unwrap()
            .set_len(MAX_IMPORT_BYTES + 1)
            .unwrap();
        let mut r = AssetRegistry::empty(dir.path()).unwrap();
        assert!(r.import_avatar(&p).is_err());
        assert!(r.records().is_empty());
    }
    #[test]
    fn json_budget_rejects_before_allocation() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("json.vrm");
        let size = MAX_GLB_JSON_BYTES as u32 + 4;
        let mut f = std::fs::File::create(&p).unwrap();
        f.write_all(b"glTF").unwrap();
        f.write_all(&2u32.to_le_bytes()).unwrap();
        f.write_all(&(size + 20).to_le_bytes()).unwrap();
        f.write_all(&size.to_le_bytes()).unwrap();
        f.write_all(&0x4e4f534au32.to_le_bytes()).unwrap();
        f.set_len((size + 20) as u64).unwrap();
        drop(f);
        let mut f = std::fs::File::open(p).unwrap();
        assert!(validate_import_file(&mut f, (size + 20) as u64).is_err());
    }
}
#[cfg(test)]
mod rig_validation_tests {
    use super::*;
    #[test]
    fn rejects_incomplete_version_duplicate_and_data_uri() {
        let valid: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm1.json")).unwrap();
        let mut cases = Vec::new();
        let mut incomplete = valid.clone();
        incomplete["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
            .as_object_mut()
            .unwrap()
            .remove("head");
        cases.push(incomplete);
        let mut version = valid.clone();
        version["extensions"]["VRMC_vrm"]["specVersion"] = serde_json::json!("9.0");
        cases.push(version);
        let mut data = valid.clone();
        data["images"] = serde_json::json!([{"uri":"data:image/png;base64,AA=="}]);
        cases.push(data);
        let mut duplicate = valid.clone();
        duplicate["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]["head"]["node"] =
            serde_json::json!(0);
        cases.push(duplicate);
        let mut duplicate_name: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/minimal-vrm0.json")).unwrap();
        let bones = duplicate_name["extensions"]["VRM"]["humanoid"]["humanBones"]
            .as_array_mut()
            .unwrap();
        bones.push(bones[0].clone());
        cases.push(duplicate_name);
        let dir = tempfile::tempdir().unwrap();
        for json in cases {
            let p = dir.path().join("invalid.vrm");
            std::fs::write(&p, super::import_tests::vrm(&json.to_string())).unwrap();
            let mut registry = AssetRegistry::empty(dir.path()).unwrap();
            assert!(registry.import_avatar(&p).is_err());
            assert!(registry.records().is_empty());
        }
    }
}
