pub mod collab {
    pub use opensekai_transport_spike::run;
}
mod guest_avatar;
mod pose;
pub mod assets;
pub mod blueprint_file;
mod bootstrap;
pub mod capture;
pub mod evaluation;
mod help;
pub mod input;
pub mod link;
mod local_file;
mod recent_shows;
pub mod screenshots;
pub mod service;
mod show;
mod templates;
pub mod tracking;
pub mod vmc_sender;
pub mod youtube;
use bootstrap::{DesktopState, NativeBootstrap};
use opensekai_contracts::{AppError, ErrorCode};
use std::{path::PathBuf, sync::Arc};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn output_resource_dir(app: &tauri::AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().resource_dir()?.join("output"))
}

#[tauri::command]
async fn bootstrap_session(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
    inbox: tauri::State<'_, link::inbox::LinkInbox>,
) -> Result<NativeBootstrap, AppError> {
    require_window_label(window.label(), "main")?;
    inbox.reset();
    state.session_bootstrap().await
}
#[tauri::command]
async fn shutdown_session(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    state.shutdown().await
}
/// Sends a new or replaced record to the session worker, so the session sees the expressions of a new model.
fn announce_record(window: &tauri::WebviewWindow, record: &opensekai_contracts::AssetRecord) {
    use tauri::Emitter;
    let _ = window.app_handle().emit_to("main", "asset-record", record);
}
fn require_window_label(actual: &str, expected: &str) -> Result<(), AppError> {
    if actual == expected {
        Ok(())
    } else {
        Err(AppError {
            code: ErrorCode::Forbidden,
            message: "Command is unavailable in this window".into(),
            ids: vec![],
        })
    }
}
#[tauri::command]
async fn import_avatar(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Option<crate::assets::ImportResult>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Import VRM avatar");
        // macOS can disable custom extensions through rfd's deprecated file-type filter.
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("VRM avatar", &["vrm"]);
        dialog.blocking_pick_file()
    })
    .await
    .map_err(|_| AppError {
        code: ErrorCode::Unavailable,
        message: "File chooser unavailable".into(),
        ids: vec![],
    })?;
    let Some(path) = path else { return Ok(None) };
    let path = path.into_path().map_err(|_| AppError {
        code: ErrorCode::InvalidInput,
        message: "Local file required".into(),
        ids: vec![],
    })?;
    let result = state.import_avatar(path).await?;
    announce_record(&window, &result.record);
    Ok(Some(result))
}
#[tauri::command]
async fn import_scene(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Option<crate::assets::ImportResult>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Import model");
        // macOS can disable custom extensions through rfd's deprecated file-type filter.
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("Model", &["glb", "gltf", "zip"]);
        dialog.blocking_pick_file()
    })
    .await
    .map_err(|_| AppError {
        code: ErrorCode::Unavailable,
        message: "File chooser unavailable".into(),
        ids: vec![],
    })?;
    let Some(path) = path else { return Ok(None) };
    let path = path.into_path().map_err(|_| AppError {
        code: ErrorCode::InvalidInput,
        message: "Local file required".into(),
        ids: vec![],
    })?;
    let result = state.import_scene(path).await?;
    announce_record(&window, &result.record);
    Ok(Some(result))
}
#[tauri::command]
async fn import_image(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Option<crate::assets::ImportResult>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Import image");
        // macOS can disable custom extensions through rfd's deprecated file-type filter.
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("Image", &["png", "jpg", "jpeg", "webp", "gif"]);
        dialog.blocking_pick_file()
    })
    .await
    .map_err(|_| AppError {
        code: ErrorCode::Unavailable,
        message: "File chooser unavailable".into(),
        ids: vec![],
    })?;
    let Some(path) = path else { return Ok(None) };
    let result = state.import_image(local_path(path)?).await?;
    announce_record(&window, &result.record);
    Ok(Some(result))
}
#[tauri::command]
async fn import_video(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Option<crate::assets::ImportResult>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Import video");
        // macOS can disable custom extensions through rfd's deprecated file-type filter.
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("Video", &["mp4", "m4v", "webm"]);
        dialog.blocking_pick_file()
    })
    .await
    .map_err(chooser_unavailable)?;
    let Some(path) = path else { return Ok(None) };
    let result = state.import_video(local_path(path)?).await?;
    announce_record(&window, &result.record);
    Ok(Some(result))
}
#[tauri::command]
async fn import_hdr(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Option<crate::assets::ImportResult>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Import HDR");
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("HDR", &["hdr"]);
        dialog.blocking_pick_file()
    })
    .await
    .map_err(chooser_unavailable)?;
    let Some(path) = path else { return Ok(None) };
    let result = state.import_hdr(local_path(path)?).await?;
    announce_record(&window, &result.record);
    Ok(Some(result))
}
#[tauri::command]
async fn import_animation(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Option<crate::assets::ImportResult>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Import animation");
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog
            .add_filter("Animation", &["vrma", "fbx"])
            .add_filter("VRMA", &["vrma"])
            .add_filter("FBX", &["fbx"]);
        dialog.blocking_pick_file()
    })
    .await
    .map_err(chooser_unavailable)?;
    let Some(path) = path else { return Ok(None) };
    let result = state.import_animation(local_path(path)?).await?;
    announce_record(&window, &result.record);
    Ok(Some(result))
}
/// The displays and windows that the operator can choose (B31 R6). Only the Editor window gets the
/// list; window titles and display names never go to MCP or a log.
#[tauri::command]
async fn capture_source_list(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<crate::capture::SourceList, AppError> {
    require_window_label(window.label(), "main")?;
    state.capture_source_list().await
}
/// Allows a capture source for this app run (B31 R5): the operator chose it in the Inspector or
/// clicked Allow on a saved source.
#[tauri::command]
async fn capture_source_allow(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
    source: opensekai_contracts::CaptureSource,
) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    state.capture_source_allow(source).await
}
/// The cameras that a FaceKit tracker can use (B33). Only the Editor window gets the list; MCP
/// has no camera list.
#[tauri::command]
async fn facekit_camera_list(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
) -> Result<Vec<crate::tracking::facekit::adapter::CameraInfo>, AppError> {
    require_window_label(window.label(), "main")?;
    state.facekit_camera_list().await
}
/// Opens the Screen Recording page of System Settings (B31 R17).
#[tauri::command]
fn open_capture_settings(window: tauri::WebviewWindow) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    open_privacy_settings(
        &window,
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    )
}
/// Opens the Camera page of System Settings (B33).
#[tauri::command]
fn open_camera_settings(window: tauri::WebviewWindow) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    open_privacy_settings(
        &window,
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Camera",
    )
}
/// Opens the handbook page of a topic in the default browser (B40a). The window sends only the
/// topic name; the URL comes from the fixed table in `help.rs`.
#[tauri::command]
fn open_help(window: tauri::WebviewWindow, topic: String) -> Result<(), AppError> {
    use tauri_plugin_opener::OpenerExt;
    require_window_label(window.label(), "main")?;
    let url = help::help_url(help::parse_topic(&topic)?);
    window
        .app_handle()
        .opener()
        .open_url(url, None::<&str>)
        .map_err(|_| AppError {
            code: ErrorCode::Unavailable,
            message: "Help unavailable".into(),
            ids: vec![],
        })
}
fn open_privacy_settings(window: &tauri::WebviewWindow, url: &str) -> Result<(), AppError> {
    let unavailable = || AppError {
        code: ErrorCode::Unavailable,
        message: "Settings unavailable".into(),
        ids: vec![],
    };
    #[cfg(target_os = "macos")]
    {
        use tauri_plugin_opener::OpenerExt;
        window
            .app_handle()
            .opener()
            .open_url(url, None::<&str>)
            .map_err(|_| unavailable())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, url);
        Err(unavailable())
    }
}
fn local_path(path: tauri_plugin_dialog::FilePath) -> Result<PathBuf, AppError> {
    path.into_path().map_err(|_| AppError {
        code: ErrorCode::InvalidInput,
        message: "Local file required".into(),
        ids: vec![],
    })
}
fn chooser_unavailable<E>(_: E) -> AppError {
    AppError {
        code: ErrorCode::Unavailable,
        message: "File chooser unavailable".into(),
        ids: vec![],
    }
}
#[tauri::command]
async fn save_show_as(
    window: tauri::WebviewWindow,
    document: serde_json::Value,
) -> Result<Option<String>, AppError> {
    require_window_label(window.label(), "main")?;
    show::validate_show(&document)?;
    let name = document["name"].as_str().unwrap_or("OpenSekai Show");
    let filename = format!("{}.osekai", name.replace(['/', '\\', ':'], "-"));
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = app
            .dialog()
            .file()
            .set_title("Save OpenSekai show")
            .set_parent(&window)
            .set_file_name(&filename);
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("OpenSekai show", &["osekai"]);
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path = local_path(path)?;
        show::write_show(&path, &document)?;
        app.state::<show::ShowFile>().set_path(path.clone());
        app.state::<recent_shows::RecentShows>().touch(path.clone());
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(chooser_unavailable)?
}
/// Saves to the file from the last Open or Save As. Without one, it asks like Save As.
#[tauri::command]
async fn save_show(
    window: tauri::WebviewWindow,
    show_file: tauri::State<'_, show::ShowFile>,
    document: serde_json::Value,
) -> Result<Option<String>, AppError> {
    require_window_label(window.label(), "main")?;
    let Some(path) = show_file.path() else {
        return save_show_as(window, document).await;
    };
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        show::write_show(&path, &document)?;
        app.state::<recent_shows::RecentShows>().touch(path.clone());
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(chooser_unavailable)?
}
#[tauri::command]
async fn open_show(window: tauri::WebviewWindow) -> Result<Option<serde_json::Value>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file().set_title("Open OpenSekai show");
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("OpenSekai show", &["osekai"]);
        let Some(path) = dialog.blocking_pick_file() else {
            return Ok(None);
        };
        let path = local_path(path)?;
        let document = show::read_show(&path)?;
        app.state::<show::ShowFile>().stage_open(Some(path));
        Ok(Some(document))
    })
    .await
    .map_err(chooser_unavailable)?
}
/// The editor calls this after it replaced the scene with the last opened show. Only then does
/// that file become the Save target and move to the top of the recent list.
#[tauri::command]
fn commit_show_open(
    window: tauri::WebviewWindow,
    file: tauri::State<'_, show::ShowFile>,
    recent: tauri::State<'_, recent_shows::RecentShows>,
) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    if let Some(path) = file.commit_open() {
        recent.touch(path);
    }
    Ok(())
}
#[tauri::command]
fn show_template_list(
    window: tauri::WebviewWindow,
) -> Result<Vec<templates::ShowTemplate>, AppError> {
    require_window_label(window.label(), "main")?;
    Ok(templates::TEMPLATES.to_vec())
}
/// Loads a bundled template as a new show. Its commit forgets the current file, so Save asks for one.
#[tauri::command]
async fn open_show_template(
    window: tauri::WebviewWindow,
    id: String,
) -> Result<serde_json::Value, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    let resources = app.path().resource_dir().map_err(|_| AppError {
        code: ErrorCode::Unavailable,
        message: "Show templates unavailable".into(),
        ids: vec![],
    })?;
    let path = templates::template_path(&resources, &id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let document = show::read_show(&path)?;
        app.state::<show::ShowFile>().stage_open(None);
        Ok(document)
    })
    .await
    .map_err(chooser_unavailable)?
}
#[tauri::command]
fn recent_show_list(
    window: tauri::WebviewWindow,
    recent: tauri::State<'_, recent_shows::RecentShows>,
) -> Result<Vec<recent_shows::RecentShow>, AppError> {
    require_window_label(window.label(), "main")?;
    Ok(recent.entries())
}
/// Opens a recent show by its index in the list, so the window never sends a path.
#[tauri::command]
async fn open_recent_show(
    window: tauri::WebviewWindow,
    index: usize,
) -> Result<serde_json::Value, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (path, document) =
            recent_shows::open_entry(&app.state::<recent_shows::RecentShows>(), index)?;
        app.state::<show::ShowFile>().stage_open(Some(path));
        Ok(document)
    })
    .await
    .map_err(chooser_unavailable)?
}
#[tauri::command]
fn set_show_dirty(
    window: tauri::WebviewWindow,
    show_file: tauri::State<'_, show::ShowFile>,
    dirty: bool,
) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    show_file.set_dirty(dirty);
    Ok(())
}
const QUIT_MENU_ID: &str = "opensekai-quit";
/// Menu item ID, `show-command` payload, label, and accelerator for each File menu show action.
const SHOW_MENU: [(&str, &str, &str); 3] = [
    ("open", "Open Show…", "CmdOrCtrl+O"),
    ("save", "Save Show", "CmdOrCtrl+S"),
    ("saveAs", "Save Show As…", "CmdOrCtrl+Shift+S"),
];
fn install_menu(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    let menu = Menu::default(app)?;
    let submenus: Vec<_> = menu
        .items()?
        .into_iter()
        .filter_map(|item| item.as_submenu().cloned())
        .collect();
    if let Some(file) = submenus
        .iter()
        .find(|submenu| submenu.text().is_ok_and(|text| text == "File"))
    {
        for (position, (id, label, accelerator)) in SHOW_MENU.into_iter().enumerate() {
            file.insert(
                &MenuItem::with_id(app, id, label, true, Some(accelerator))?,
                position,
            )?;
        }
        file.insert(&PredefinedMenuItem::separator(app)?, SHOW_MENU.len())?;
    }
    // tao does not ask before the stock Quit item (`terminate:`) ends the app, so Command+Q
    // would skip `ExitRequested`. A custom item sends Quit through `request_quit`.
    #[cfg(target_os = "macos")]
    if let Some(app_menu) = submenus.first() {
        // The stock About item sets no icon, so a dev build shows a generic one.
        let about = app_menu
            .items()?
            .first()
            .and_then(|item| item.as_predefined_menuitem().cloned())
            .filter(|item| item.text().is_ok_and(|text| text.starts_with("About")));
        if let Some(about) = about {
            use tauri::menu::AboutMetadata;
            let info = app.package_info();
            let metadata = AboutMetadata {
                name: Some(info.name.clone()),
                version: Some(info.version.to_string()),
                copyright: app.config().bundle.copyright.clone(),
                icon: Some(tauri::include_image!("icons/icon.png")),
                ..Default::default()
            };
            let label = format!("About {}", info.name);
            app_menu.remove(&about)?;
            app_menu.insert(
                &PredefinedMenuItem::about(app, Some(&label), Some(metadata))?,
                0,
            )?;
        }
        let quit = app_menu
            .items()?
            .last()
            .and_then(|item| item.as_predefined_menuitem().cloned())
            .filter(|item| item.text().is_ok_and(|text| text.starts_with("Quit")));
        if let Some(quit) = quit {
            app_menu.remove(&quit)?;
        }
        let label = format!("Quit {}", app.package_info().name);
        app_menu.append(&MenuItem::with_id(
            app,
            QUIT_MENU_ID,
            label,
            true,
            Some("CmdOrCtrl+Q"),
        )?)?;
    }
    app.set_menu(menu)?;
    Ok(())
}
/// Brings the window forward and asks it to run a show command, so the editor builds the document.
fn send_show_command(app: &tauri::AppHandle, command: &str) {
    wake_main_window(app, "show-command", command);
}
/// Shows, unminimizes, and focuses the Editor window, then sends it the event.
fn wake_main_window<S: serde::Serialize + Clone>(app: &tauri::AppHandle, event: &str, payload: S) {
    use tauri::Emitter;
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    let _ = app.emit_to("main", event, payload);
}
/// Takes the link from the inbox (B39 R5). A link starts its download here; the window gets the
/// text and the host, or the error, or `null` when it cancelled during the download.
#[tauri::command]
async fn take_blueprint_link(
    window: tauri::WebviewWindow,
    inbox: tauri::State<'_, link::inbox::LinkInbox>,
) -> Result<Option<link::fetch::LinkDownload>, AppError> {
    require_window_label(window.label(), "main")?;
    let (ticket, url) = match inbox.take() {
        link::inbox::Take::Nothing => return Ok(None),
        link::inbox::Take::Failed(error) => return Err(error.into()),
        link::inbox::Take::Download { ticket, url } => (ticket, url),
        link::inbox::Take::Join { .. } => return Ok(None),
    };
    let config = link::fetch::LinkFetchConfig::default();
    let result = link::fetch::fetch_blueprint(&config, &url).await;
    inbox.complete(ticket, result).transpose()
}
#[tauri::command]
fn take_join_link(
    window: tauri::WebviewWindow,
    inbox: tauri::State<'_, link::inbox::LinkInbox>,
) -> Result<Option<serde_json::Value>, AppError> {
    require_window_label(window.label(), "main")?;
    Ok(inbox.take_join().map(|(room_id, secret)| {
        serde_json::json!({ "roomId": room_id, "secret": secret })
    }))
}
#[tauri::command]
async fn pose(
    window: tauri::WebviewWindow,
    action: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, AppError> {
    require_window_label(window.label(), "main")?;
    pose::pose(&action, &payload).await
}
/// The avatar of a guest: the license facts, the send, the take, and the drop (guest rooms R44 to R51).
#[tauri::command]
async fn guest_avatar(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
    action: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, AppError> {
    use tauri::Emitter;
    require_window_label(window.label(), "main")?;
    let ports = state.ports().await?;
    let reply = guest_avatar::guest_avatar(&ports, &action, &payload).await?;
    // The session worker keeps the record list, so it learns each record that comes and goes.
    if let Some(record) = &reply.added {
        announce_record(&window, record);
    }
    for id in &reply.removed {
        let _ = window.app_handle().emit_to("main", "asset-removed", id);
    }
    Ok(reply.body)
}
#[tauri::command]
async fn relay_call(
    window: tauri::WebviewWindow,
    url: String,
    body: serde_json::Value,
) -> Result<serde_json::Value, AppError> {
    require_window_label(window.label(), "main")?;
    let target = relay_https_rooms(&url)?;
    let bytes = serde_json::to_vec(&body).map_err(|_| AppError {
        code: ErrorCode::InvalidInput,
        message: "Invalid relay call".into(),
        ids: vec![],
    })?;
    if bytes.len() > 32 * 1024 * 1024 {
        return Err(AppError {
            code: ErrorCode::InvalidInput,
            message: "Relay call is too large".into(),
            ids: vec![],
        });
    }
    let response = relay_client()
        .post(target)
        .timeout(std::time::Duration::from_secs(20))
        .header("content-type", "application/json")
        .body(bytes)
        .send()
        .await
        .map_err(|_| AppError {
            code: ErrorCode::Unavailable,
            message: "Relay call failed".into(),
            ids: vec![],
        })?;
    let status = response.status().as_u16();
    let body = response
        .json::<serde_json::Value>()
        .await
        .unwrap_or(serde_json::Value::Null);
    Ok(serde_json::json!({ "status": status, "body": body }))
}
/// The one HTTP client for the relay. A room reads its state each 1 s to 2 s. One client keeps one
/// connection open for these reads; a client for each call opened a TCP and TLS connection each time.
pub(crate) fn relay_client() -> &'static reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(reqwest::Client::new)
}
pub(crate) fn relay_https_rooms(raw: &str) -> Result<reqwest::Url, AppError> {
    let url = reqwest::Url::parse(raw).map_err(|_| AppError {
        code: ErrorCode::InvalidInput,
        message: "Invalid relay URL".into(),
        ids: vec![],
    })?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || !url.path().starts_with("/api/rooms")
    {
        return Err(AppError {
            code: ErrorCode::InvalidInput,
            message: "Invalid relay URL".into(),
            ids: vec![],
        });
    }
    Ok(url)
}
/// The window closed the link dialog (B39 R5).
#[tauri::command]
fn finish_blueprint_link(
    window: tauri::WebviewWindow,
    inbox: tauri::State<'_, link::inbox::LinkInbox>,
) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    inbox.finish();
    Ok(())
}
/// Quits now, or first asks when the show has unsaved changes.
fn request_quit(app: &tauri::AppHandle) {
    let show_file = app.state::<show::ShowFile>();
    if !show_file.quit_needs_confirmation() {
        show_file.confirm_quit();
        app.exit(0);
        return;
    }
    let app = app.clone();
    app.dialog()
        .message("Quit without saving the show?")
        .title("Unsaved changes")
        .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancelCustom(
            "Quit".into(),
            "Cancel".into(),
        ))
        .show(move |quit| {
            if quit {
                app.state::<show::ShowFile>().confirm_quit();
                app.exit(0);
            }
        });
}
#[tauri::command]
async fn import_blueprint_file(window: tauri::WebviewWindow) -> Result<Option<String>, AppError> {
    require_window_label(window.label(), "main")?;
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = app
            .dialog()
            .file()
            .set_title("Import Blueprint")
            .set_parent(&window);
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("OpenSekai Blueprint", &["json"]);
        let Some(path) = dialog.blocking_pick_file() else {
            return Ok(None);
        };
        let path = path.into_path().map_err(|_| AppError {
            code: ErrorCode::InvalidInput,
            message: "Local file required".into(),
            ids: vec![],
        })?;
        blueprint_file::read_blueprint_file(&path).map(Some)
    })
    .await
    .map_err(|_| AppError {
        code: ErrorCode::Unavailable,
        message: "File chooser unavailable".into(),
        ids: vec![],
    })?
}
#[tauri::command]
async fn export_blueprint_file(
    window: tauri::WebviewWindow,
    name: String,
    text: String,
) -> Result<Option<String>, AppError> {
    require_window_label(window.label(), "main")?;
    if text.len() as u64 > blueprint_file::MAX_BLUEPRINT_FILE_BYTES {
        return Err(AppError {
            code: ErrorCode::InvalidInput,
            message: "Blueprint file is too large".into(),
            ids: vec![],
        });
    }
    let filename = blueprint_file::blueprint_file_name(&name);
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = app
            .dialog()
            .file()
            .set_title("Export Blueprint")
            .set_parent(&window)
            .set_file_name(&filename);
        #[cfg(not(target_os = "macos"))]
        let dialog = dialog.add_filter("OpenSekai Blueprint", &["json"]);
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path = path.into_path().map_err(|_| AppError {
            code: ErrorCode::InvalidInput,
            message: "Local file required".into(),
            ids: vec![],
        })?;
        blueprint_file::write_blueprint_file(&path, &text)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|_| AppError {
        code: ErrorCode::Unavailable,
        message: "File chooser unavailable".into(),
        ids: vec![],
    })?
}
#[tauri::command]
async fn set_keystroke_capture(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<DesktopState>>,
    active: bool,
) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    state.set_keystroke_capture(active).await;
    Ok(())
}
/// Opens the macOS Input Monitoring pane, where the operator allows held-key input.
#[tauri::command]
fn open_input_monitoring_settings(window: tauri::WebviewWindow) -> Result<(), AppError> {
    require_window_label(window.label(), "main")?;
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent")
        .spawn()
        .map_err(|_| AppError {
            code: ErrorCode::Unavailable,
            message: "Settings unavailable".into(),
            ids: vec![],
        })?;
    Ok(())
}
/// Creates the screenshot folder and opens it in the file manager. It takes no path.
#[tauri::command]
fn open_screenshots_folder(window: tauri::WebviewWindow) -> Result<(), AppError> {
    use tauri_plugin_opener::OpenerExt;
    require_window_label(window.label(), "main")?;
    let unavailable = || AppError {
        code: ErrorCode::Unavailable,
        message: "Screenshots folder unavailable".into(),
        ids: vec![],
    };
    let data = window
        .app_handle()
        .path()
        .app_local_data_dir()
        .map_err(|_| unavailable())?;
    let folder = screenshots::folder(&data);
    std::fs::create_dir_all(&folder).map_err(|_| unavailable())?;
    window
        .app_handle()
        .opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|_| unavailable())
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = DesktopState::new();
    let startup = state.clone();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    app.state::<Arc<DesktopState>>().keystroke(
                        shortcut.id(),
                        event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed,
                    );
                })
                .build(),
        )
        .manage(state.clone())
        .manage(show::ShowFile::default())
        .manage(link::inbox::LinkInbox::default())
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == QUIT_MENU_ID {
                request_quit(app);
            } else if let Some((command, ..)) =
                SHOW_MENU.iter().find(|(command, ..)| *command == id)
            {
                send_show_command(app, command);
            }
        })
        .setup(move |app| {
            install_menu(app.handle())?;
            link::source::install(app.handle());
            let data = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&data)?;
            app.manage(recent_shows::RecentShows::load(
                recent_shows::settings_path(&data),
            ));
            let output_root = output_resource_dir(app.handle())?;
            let asset_manifest = std::env::var_os("OPENSEKAI_FIXTURE_MANIFEST").map(PathBuf::from);
            startup.set_keystrokes(Arc::new(input::GlobalKeystrokes::new(app.handle().clone())));
            let runtime = startup.clone();
            tauri::async_runtime::spawn(async move {
                let asset_manifest = asset_manifest.unwrap_or_default();
                runtime
                    .initialize(
                        service::ServiceConfig {
                            output_root,
                            asset_manifest,
                            evidence_root: data.join("evidence"),
                            evaluation_enabled: std::env::var("OPENSEKAI_EVALUATION")
                                .is_ok_and(|value| value == "1"),
                        },
                        data,
                    )
                    .await;
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Focused(false)) {
                let state = window
                    .app_handle()
                    .state::<Arc<DesktopState>>()
                    .inner()
                    .clone();
                tauri::async_runtime::spawn(async move { state.end_keystroke_capture().await });
            }
            if let ("main", tauri::WindowEvent::CloseRequested { api, .. }) =
                (window.label(), event)
            {
                api.prevent_close();
                request_quit(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_version,
            bootstrap_session,
            shutdown_session,
            set_keystroke_capture,
            open_input_monitoring_settings,
            open_screenshots_folder,
            import_avatar,
            import_scene,
            import_image,
            import_video,
            import_hdr,
            import_animation,
            capture_source_list,
            capture_source_allow,
            open_capture_settings,
            facekit_camera_list,
            open_camera_settings,
            save_show,
            save_show_as,
            open_show,
            recent_show_list,
            open_recent_show,
            commit_show_open,
            show_template_list,
            open_show_template,
            set_show_dirty,
            import_blueprint_file,
            export_blueprint_file,
            take_blueprint_link,
            take_join_link,
            relay_call,
            pose,
            guest_avatar,
            finish_blueprint_link,
            open_help
        ])
        .build(tauri::generate_context!())
        .expect("OpenSekai failed to start");
    app.run(move |app, event| {
        if let tauri::RunEvent::ExitRequested { api, .. } = &event {
            if app.state::<show::ShowFile>().quit_needs_confirmation() {
                api.prevent_exit();
                request_quit(app);
            }
        }
        if let tauri::RunEvent::Exit = event {
            let _ = tauri::async_runtime::block_on(state.shutdown());
        }
    });
}

#[cfg(test)]
mod command_boundary_tests {
    use super::*;
    #[test]
    fn relay_call_accepts_only_https_room_paths() {
        assert!(relay_https_rooms("https://opensekai-relay.fly.dev/api/rooms").is_ok());
        assert!(relay_https_rooms("http://opensekai-relay.fly.dev/api/rooms").is_err());
        assert!(relay_https_rooms("https://user:pass@opensekai-relay.fly.dev/api/rooms").is_err());
        assert!(relay_https_rooms("https://opensekai-relay.fly.dev/api/runtime").is_err());
    }
    #[test]
    fn the_only_window_is_main() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let windows = config["app"]["windows"].as_array().unwrap();
        assert_eq!(windows.len(), 1);
        let window = &windows[0];
        assert_eq!(window["label"], "main");
        assert_eq!(window["title"], "OpenSekai");
        assert_eq!(window["width"], 1440);
        assert_eq!(window["height"], 900);
        assert_eq!(window["minWidth"], 960);
        assert_eq!(window["minHeight"], 600);
        assert_eq!(window["backgroundThrottling"], "disabled");
        assert!(window.get("url").is_none());
        assert_eq!(
            config["app"]["security"]["capabilities"],
            serde_json::json!(["main"])
        );
    }
    #[test]
    fn main_capability_has_the_exact_permission_list() {
        let main: serde_json::Value =
            serde_json::from_str(include_str!("../capabilities/main.json")).unwrap();
        assert_eq!(main["windows"], serde_json::json!(["main"]));
        let permissions: std::collections::BTreeSet<&str> = main["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p.as_str().unwrap())
            .collect();
        let expected: std::collections::BTreeSet<&str> = [
            "allow-app-version",
            "allow-bootstrap-session",
            "allow-shutdown-session",
            "allow-set-keystroke-capture",
            "allow-open-input-monitoring-settings",
            "allow-open-screenshots-folder",
            "allow-guest-avatar",
            "allow-import-avatar",
            "allow-import-scene",
            "allow-import-image",
            "allow-import-video",
            "allow-import-hdr",
            "allow-capture-source-list",
            "allow-capture-source-allow",
            "allow-open-capture-settings",
            "allow-facekit-camera-list",
            "allow-open-camera-settings",
            "allow-save-show",
            "allow-save-show-as",
            "allow-open-show",
            "allow-recent-show-list",
            "allow-open-recent-show",
            "allow-commit-show-open",
            "allow-show-template-list",
            "allow-open-show-template",
            "allow-set-show-dirty",
            "allow-import-blueprint-file",
            "allow-export-blueprint-file",
            "allow-take-blueprint-link",
            "allow-take-join-link",
            "allow-relay-call",
            "allow-pose",
            "allow-finish-blueprint-link",
            "allow-open-help",
            "core:event:allow-listen",
            "core:event:allow-unlisten",
            "core:window:allow-set-theme",
        ]
        .into_iter()
        .collect();
        assert_eq!(permissions, expected);
        // The window opens the screenshot folder and help pages only through commands; it gets no `opener:` permission.
        assert!(!permissions.iter().any(|p| p.starts_with("opener:")));
        // B39: the window gets a link only through the two link commands, not the plugin API.
        assert!(!permissions.iter().any(|p| p.starts_with("deep-link:")));
        assert!(!permissions.contains("core:window:allow-minimize"));
        assert!(!permissions.contains("core:window:allow-unminimize"));
    }
    #[test]
    fn editor_commands_and_owner_commands_reject_other_window_labels() {
        assert!(require_window_label("main", "main").is_ok());
        for (actual, expected) in [("editor", "main"), ("remote", "main"), ("", "main")] {
            assert_eq!(
                require_window_label(actual, expected).unwrap_err().code,
                ErrorCode::Forbidden
            );
        }
    }
}
