use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::state::AppState;

pub const EVENT_UPDATE_AVAILABLE: &str = "marxdown://update-available";

const CHECK_INTERVAL_SECS: u64 = 24 * 60 * 60;

const RELEASES_URL: &str = "https://github.com/antimacho612/marxdown/releases/tag";

/// NOTE: 安定版の `latest.json` に darwin / linux のキーが無く、確認すると `TargetsNotFound` で失敗する（ADR-0028 §3.8）。
pub const ENABLED: bool = cfg!(windows);

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub notes_url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum InstallRefusal {
    Dirty,
    UpToDate,
}

#[derive(Default)]
pub struct Updates {
    /// NOTE: ウィンドウの生成直後にもフォーカスが届くため、`ready` より前は確認しない。
    started: AtomicBool,
    checking: AtomicBool,
    pending: Mutex<Option<Update>>,
}

impl Updates {
    fn take_pending(&self) -> Option<Update> {
        self.pending.lock().ok().and_then(|mut p| p.take())
    }

    fn set_pending(&self, update: Option<Update>) {
        if let Ok(mut p) = self.pending.lock() {
            *p = update;
        }
    }
}

/// 時計が戻った場合も確認する。
pub fn is_due(last: Option<u64>, now: u64) -> bool {
    match last {
        None => true,
        Some(last) if last > now => true,
        Some(last) => now - last >= CHECK_INTERVAL_SECS,
    }
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn on_startup<R: Runtime>(app: &AppHandle<R>) {
    let Some(updates) = app.try_state::<Updates>() else {
        return;
    };
    if updates.started.swap(true, Ordering::SeqCst) {
        return;
    }
    check_if_due(app);
}

pub fn on_focus<R: Runtime>(app: &AppHandle<R>) {
    let started = app
        .try_state::<Updates>()
        .is_some_and(|u| u.started.load(Ordering::SeqCst));
    if started {
        check_if_due(app);
    }
}

fn check_if_due<R: Runtime>(app: &AppHandle<R>) {
    if cfg!(debug_assertions) || !ENABLED {
        return;
    }
    let (Some(state), Some(updates)) = (app.try_state::<AppState>(), app.try_state::<Updates>())
    else {
        return;
    };
    if !state.auto_checks_updates() {
        return;
    }
    let now = now_secs();
    if !is_due(state.last_update_check(), now) {
        return;
    }
    if updates.checking.swap(true, Ordering::SeqCst) {
        return;
    }

    // オフラインの環境でフォーカスのたびに失敗しないよう、失敗しても記録する。
    state.mark_update_checked(now);

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Ok(Some(info)) = check(&app).await {
            let _ = app.emit_to(
                crate::target_window(&app).as_str(),
                EVENT_UPDATE_AVAILABLE,
                &info,
            );
        }
        if let Some(updates) = app.try_state::<Updates>() {
            updates.checking.store(false, Ordering::SeqCst);
        }
    });
}

pub async fn check<R: Runtime>(
    app: &AppHandle<R>,
) -> Result<Option<UpdateInfo>, tauri_plugin_updater::Error> {
    if !ENABLED {
        return Err(tauri_plugin_updater::Error::UnsupportedOs);
    }
    // NOTE: updater は現在の引数を引き継ぐため、`/R` だけを渡して引数なしで起動し直す（ADR-0024 §3.6）。
    let update = app
        .updater_builder()
        .restart_after_install(false)
        .installer_arg("/R")
        .build()?
        .check()
        .await?;

    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        notes_url: format!("{RELEASES_URL}/v{}", u.version),
    });
    if let Some(updates) = app.try_state::<Updates>() {
        updates.set_pending(update);
    }
    Ok(info)
}

pub async fn install<R: Runtime>(app: &AppHandle<R>) -> Result<InstallRefusal, String> {
    let is_dirty = || app.try_state::<AppState>().is_some_and(|s| s.is_dirty());
    if is_dirty() {
        return Ok(InstallRefusal::Dirty);
    }

    let Some(updates) = app.try_state::<Updates>() else {
        return Err("更新の状態が初期化されていない".to_owned());
    };
    let update = match updates.take_pending() {
        Some(update) => update,
        None => {
            if check(app).await.map_err(|e| e.to_string())?.is_none() {
                return Ok(InstallRefusal::UpToDate);
            }
            updates.take_pending().ok_or("更新が見つからない")?
        }
    };

    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;

    if is_dirty() {
        updates.set_pending(Some(update));
        return Ok(InstallRefusal::Dirty);
    }

    // NOTE: updater は `std::process::exit(0)` で終わり、`close::quit` を通らない。
    crate::close::save_window_state(app);
    update.install(bytes).map_err(|e| e.to_string())?;

    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_first_launch_checks() {
        assert!(is_due(None, 1_000));
    }

    #[test]
    fn checks_at_most_once_a_day() {
        let day = CHECK_INTERVAL_SECS;
        assert!(!is_due(Some(1_000), 1_000 + day - 1));
        assert!(is_due(Some(1_000), 1_000 + day));
    }

    #[test]
    fn a_clock_set_back_does_not_stop_checking() {
        assert!(is_due(Some(10_000), 5_000));
    }

    #[test]
    fn refusals_are_named_for_the_frontend() {
        assert_eq!(
            serde_json::to_string(&InstallRefusal::UpToDate).unwrap(),
            r#""up-to-date""#
        );
    }
}
