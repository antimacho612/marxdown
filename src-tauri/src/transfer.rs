use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

pub const EVENT_TAB_ARRIVE: &str = "marxdown://tab-arrive";

/// ウィンドウの間で受け渡す未保存の本文。
/// 続けて届いた分が受け取りの前に上書きされないよう、ID ごとに持つ。
#[derive(Default)]
pub struct Transfers {
    waiting: Mutex<HashMap<u64, String>>,
    issued: AtomicU64,
}

impl Transfers {
    pub fn stash(&self, payload: String) -> u64 {
        let id = self.issued.fetch_add(1, Ordering::Relaxed) + 1;
        self.waiting.lock().unwrap().insert(id, payload);
        id
    }

    pub fn take(&self, id: u64) -> Option<String> {
        self.waiting.lock().unwrap().remove(&id)
    }
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TabArrival {
    pub paths: Vec<String>,
    pub transfer: Option<u64>,
}

impl TabArrival {
    pub fn of_transfer(id: u64) -> Self {
        Self {
            paths: Vec::new(),
            transfer: Some(id),
        }
    }
}

pub fn send_tab<R: Runtime>(app: &AppHandle<R>, target: &str, arrival: &TabArrival) -> bool {
    if app.get_webview_window(target).is_none() {
        return false;
    }
    // NOTE: サスペンド中の WebView はイベントを受け取ってもスクリプトが動かないため、先に復帰させる。
    crate::close::bring_forward(app, target);
    app.emit_to(target, EVENT_TAB_ARRIVE, arrival).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_transfer_can_only_be_taken_once() {
        let transfers = Transfers::default();
        let id = transfers.stash("{\"text\":\"hello\"}".to_owned());

        assert_eq!(transfers.take(id).as_deref(), Some("{\"text\":\"hello\"}"));
        assert_eq!(transfers.take(id), None, "2 回目は空");
    }

    #[test]
    fn transfers_waiting_at_the_same_time_are_all_kept() {
        let transfers = Transfers::default();
        let first = transfers.stash("最初".to_owned());
        let second = transfers.stash("次".to_owned());

        assert_eq!(transfers.take(second).as_deref(), Some("次"));
        assert_eq!(transfers.take(first).as_deref(), Some("最初"));
    }
}
