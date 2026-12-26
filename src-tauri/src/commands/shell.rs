use std::path::Path;

use tauri::{AppHandle, State, Window};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use tauri_plugin_opener::OpenerExt;

use crate::about::{self, AppInfo, BundledFile};
use crate::dialog;
use crate::document;
use crate::error::{CoreError, CoreResult};
use crate::scope::AssetScope;
use crate::update::{self, InstallRefusal, UpdateInfo};

pub(super) fn open_path(app: &AppHandle, path: &Path) -> CoreResult<()> {
    app.opener()
        .open_path(path.display().to_string(), None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> CoreResult<()> {
    let allowed =
        url.starts_with("https://") || url.starts_with("http://") || url.starts_with("mailto:");
    if !allowed {
        return Err(CoreError::InvalidArgument(format!(
            "許可されないスキーム: {url}"
        )));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

/// 信頼できない文書のリンクから任意のファイルを開かせないため、許可ディレクトリの配下に限定する（ADR-0006）。
#[tauri::command]
pub fn open_local_file(
    app: AppHandle,
    assets: State<'_, AssetScope>,
    path: String,
) -> CoreResult<()> {
    open_path(&app, &assets.resolve(Path::new(&path))?)
}

#[tauri::command]
pub fn reveal_in_file_manager(app: AppHandle, path: String) -> CoreResult<()> {
    let resolved = document::canonicalize(Path::new(&path))?;
    app.opener()
        .reveal_item_in_dir(&resolved)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> AppInfo {
    about::app_info(&app)
}

#[tauri::command]
pub fn open_bundled_file(app: AppHandle, file: BundledFile) -> CoreResult<()> {
    about::open_bundled(&app, file)
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> CoreResult<Option<UpdateInfo>> {
    update::check(&app)
        .await
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> CoreResult<InstallRefusal> {
    update::install(&app).await.map_err(CoreError::Io)
}

#[tauri::command]
pub async fn confirm_action(window: Window, message: String, confirm: String) -> bool {
    let result = dialog::answer(|tx| {
        window
            .dialog()
            .message(message)
            .title("Marxdown")
            .kind(MessageDialogKind::Warning)
            .parent(&window)
            .buttons(MessageDialogButtons::OkCancelCustom(
                confirm.clone(),
                crate::i18n::text().cancel.to_owned(),
            ))
            .show_with_result(move |result| {
                let _ = tx.try_send(result);
            });
    })
    .await;
    matches!(result, Some(MessageDialogResult::Custom(label)) if label == confirm)
}
