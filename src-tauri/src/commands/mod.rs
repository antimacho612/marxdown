//! フロントから呼ぶコマンド。分け方はフロントの `Platform` と揃える。
//! ここでは引数の変換だけを行い、処理は各モジュールに置く。

pub mod explorer;
pub mod files;
pub mod lifecycle;
pub mod settings;
pub mod shell;
pub mod windows;
