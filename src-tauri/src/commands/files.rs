use std::path::Path;

use tauri::{AppHandle, Manager, State, Window};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

use crate::asset;
use crate::dialog;
use crate::document::encoding::Encoding;
use crate::document::{self, DocumentPayload, SaveResult, WriteRequest};
use crate::error::CoreResult;
use crate::scope::AssetScope;
use crate::settings::SettingsService;
use crate::store::{self, RecentEntry, Store};
use crate::watch::FileWatcher;

#[tauri::command]
pub fn read_document(
    app: AppHandle,
    assets: State<'_, AssetScope>,
    path: String,
    encoding: Option<Encoding>,
) -> CoreResult<DocumentPayload> {
    let payload = document::read(Path::new(&path), encoding)?;
    if let Some(dir) = Path::new(&payload.meta.path).parent() {
        assets.allow(&app, dir);
    }
    Ok(payload)
}

#[tauri::command]
pub fn write_document(
    watcher: State<'_, FileWatcher>,
    req: WriteRequest,
) -> CoreResult<SaveResult> {
    let result = document::write(&req)?;
    // 記録しないと、自分の保存を外部変更として検出し再読み込みする。
    if matches!(result, SaveResult::Saved { .. }) {
        watcher.note_self_write(Path::new(&req.path));
    }
    Ok(result)
}

#[tauri::command]
pub fn write_asset(
    app: AppHandle,
    assets: State<'_, AssetScope>,
    settings: State<'_, SettingsService>,
    document_path: String,
    extension: String,
    data: Vec<u8>,
) -> CoreResult<String> {
    let directory = settings.values().editor_paste_image_directory;
    let saved = asset::save(&document_path, &directory, &extension, &data)?;

    if let Some(dir) = saved.absolute.parent() {
        assets.allow(&app, dir);
    }
    Ok(saved.relative)
}

#[tauri::command]
pub fn resolve_asset(
    app: AppHandle,
    assets: State<'_, AssetScope>,
    href: String,
    base_dir: String,
) -> CoreResult<String> {
    let image = assets.resolve_image(&app, &href, &base_dir)?;
    Ok(image.display().to_string())
}

#[tauri::command]
pub fn allow_image_dir(
    app: AppHandle,
    assets: State<'_, AssetScope>,
    href: String,
    base_dir: String,
) -> CoreResult<String> {
    let image = assets.allow_image(&app, &href, &base_dir)?;
    Ok(image.display().to_string())
}

/// `fetch` で読むには CSP の `connect-src` を広げる必要があるため、Rust 側で変換する（ADR-0006）。
#[tauri::command]
pub fn inline_image(assets: State<'_, AssetScope>, path: String) -> CoreResult<String> {
    crate::export::data_uri(&assets.resolve(Path::new(&path))?)
}

fn markdown_dialog(window: &Window) -> FileDialogBuilder<tauri::Wry> {
    window
        .dialog()
        .file()
        .set_parent(window)
        .add_filter("Markdown", &["md", "markdown"])
        .add_filter(crate::i18n::text().all_files, &["*"])
}

#[tauri::command]
pub async fn pick_file(window: Window) -> CoreResult<Option<String>> {
    let picked = dialog::pick(|tx| {
        markdown_dialog(&window).pick_file(move |picked| {
            let _ = tx.try_send(picked);
        });
    })
    .await?;

    let Some(path) = picked else {
        return Ok(None);
    };
    Ok(Some(document::canonicalize(&path)?.display().to_string()))
}

/// 保存先がまだ存在しないことがあるため、正規化せずに返す。
#[tauri::command]
pub async fn pick_save_path(
    window: Window,
    assets: State<'_, AssetScope>,
    suggested: Option<String>,
) -> CoreResult<Option<String>> {
    let mut dialog = markdown_dialog(&window);
    if let Some(hint) = suggested.as_deref().map(Path::new) {
        if let Some(dir) = hint.parent() {
            dialog = dialog.set_directory(dir);
        }
        if let Some(name) = hint.file_name().and_then(|n| n.to_str()) {
            dialog = dialog.set_file_name(name);
        }
    }

    let picked = dialog::pick(|tx| {
        dialog.save_file(move |picked| {
            let _ = tx.try_send(picked);
        });
    })
    .await?;

    let Some(path) = picked else {
        return Ok(None);
    };
    if let Some(dir) = path.parent() {
        assets.allow(window.app_handle(), dir);
    }
    Ok(Some(path.display().to_string()))
}

#[tauri::command]
pub fn watch_path(window: Window, watcher: State<'_, FileWatcher>, path: String) {
    watcher.watch_document(window.label(), Path::new(&path));
}

#[tauri::command]
pub fn unwatch_path(window: Window, watcher: State<'_, FileWatcher>, path: String) {
    watcher.release(window.label(), Path::new(&path));
}

#[tauri::command]
pub fn store_push_recent(
    app: AppHandle,
    store: State<'_, Store>,
    path: String,
) -> CoreResult<Vec<RecentEntry>> {
    let resolved = document::canonicalize(Path::new(&path))?;
    let recent = store.update(|s| {
        s.push_recent(resolved.display().to_string(), store::now_ms());
        s.recent.clone()
    });
    crate::tray::refresh(&app);
    Ok(recent)
}

#[tauri::command]
pub fn store_remove_recent(
    app: AppHandle,
    store: State<'_, Store>,
    path: String,
) -> Vec<RecentEntry> {
    let recent = store.update(|s| {
        s.remove_recent(&path);
        s.recent.clone()
    });
    crate::tray::refresh(&app);
    recent
}
