use std::path::PathBuf;

use serde::Serialize;
use tauri::async_runtime::{channel, Sender};
use tauri::Runtime;
use tauri_plugin_dialog::{
    FilePath, MessageDialogBuilder, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum DiscardChoice {
    Save,
    Discard,
    Cancel,
}

pub fn ask_unsaved<R: Runtime>(
    dialog: MessageDialogBuilder<R>,
    save: &'static str,
    discard: &'static str,
    answer: impl FnOnce(DiscardChoice) + Send + 'static,
) {
    dialog
        .title("Marxdown")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            save.to_owned(),
            discard.to_owned(),
            crate::i18n::text().cancel.to_owned(),
        ))
        // NOTE: `YesNoCancelCustom` の結果は常に `Custom(ラベル文字列)` で返るため、ラベルで判定する（tauri-plugin-dialog の仕様）。
        .show_with_result(move |result| {
            answer(match result {
                MessageDialogResult::Custom(label) if label == save => DiscardChoice::Save,
                MessageDialogResult::Custom(label) if label == discard => DiscardChoice::Discard,
                _ => DiscardChoice::Cancel,
            });
        });
}

/// ダイアログの答えを待つ。答えずに閉じられたときは `None` を返す。
/// NOTE: コールバックは UI スレッドで実行されるため、ブロックしない `try_send` で送る。
pub async fn answer<T>(ask: impl FnOnce(Sender<T>)) -> Option<T> {
    let (tx, mut rx) = channel(1);
    ask(tx);
    rx.recv().await
}

/// 選ばずに閉じられたときは `None` を返す。
pub async fn pick(ask: impl FnOnce(Sender<Option<FilePath>>)) -> CoreResult<Option<PathBuf>> {
    answer(ask)
        .await
        .flatten()
        .map(FilePath::into_path)
        .transpose()
        .map_err(|e| CoreError::InvalidArgument(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discard_choice_serializes_in_camel_case() {
        assert_eq!(
            serde_json::to_string(&DiscardChoice::Save).unwrap(),
            "\"save\""
        );
        assert_eq!(
            serde_json::to_string(&DiscardChoice::Discard).unwrap(),
            "\"discard\""
        );
        assert_eq!(
            serde_json::to_string(&DiscardChoice::Cancel).unwrap(),
            "\"cancel\""
        );
    }
}
