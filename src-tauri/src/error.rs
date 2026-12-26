use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum ErrorKind {
    NotFound,
    PermissionDenied,
    OutOfScope,
    TooLarge,
    Binary,
    Conflict,
    AlreadyExists,
    InvalidArgument,
    SettingsBroken,
    Io,
}

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("ファイルが見つからない: {0}")]
    NotFound(String),

    #[error("アクセスが拒否された: {0}")]
    PermissionDenied(String),

    #[error("許可されたディレクトリの外を参照している: {0}")]
    OutOfScope(String),

    #[error("ファイルが大きすぎる: {path} ({size} bytes)")]
    TooLarge { path: String, size: u64 },

    #[error("テキストとして読めない: {0}")]
    Binary(String),

    #[error("外部で変更されている（保存の衝突）")]
    Conflict,

    #[error("同じ名前が既にある: {0}")]
    AlreadyExists(String),

    #[error("不正な引数: {0}")]
    InvalidArgument(String),

    #[error("settings.json を読めていないため書き戻せない: {0}")]
    SettingsBroken(String),

    #[error("入出力エラー: {0}")]
    Io(String),
}

impl CoreError {
    /// NOTE: 文書に書かれた文字列ではなく、symlink を解決した後のパスである。
    pub fn path(&self) -> Option<&str> {
        match self {
            Self::OutOfScope(path) => Some(path),
            _ => None,
        }
    }

    pub fn kind(&self) -> ErrorKind {
        match self {
            Self::NotFound(_) => ErrorKind::NotFound,
            Self::PermissionDenied(_) => ErrorKind::PermissionDenied,
            Self::OutOfScope(_) => ErrorKind::OutOfScope,
            Self::TooLarge { .. } => ErrorKind::TooLarge,
            Self::Binary(_) => ErrorKind::Binary,
            Self::Conflict => ErrorKind::Conflict,
            Self::AlreadyExists(_) => ErrorKind::AlreadyExists,
            Self::InvalidArgument(_) => ErrorKind::InvalidArgument,
            Self::SettingsBroken(_) => ErrorKind::SettingsBroken,
            Self::Io(_) => ErrorKind::Io,
        }
    }
}

impl From<std::io::Error> for CoreError {
    fn from(e: std::io::Error) -> Self {
        match e.kind() {
            std::io::ErrorKind::NotFound => Self::NotFound(e.to_string()),
            std::io::ErrorKind::PermissionDenied => Self::PermissionDenied(e.to_string()),
            _ => Self::Io(e.to_string()),
        }
    }
}

#[derive(Serialize)]
#[cfg_attr(test, derive(ts_rs::TS), ts(rename = "CoreError"))]
pub struct ErrorPayload<'a> {
    kind: ErrorKind,
    message: String,
    /// symlink を解決した後のパス。
    path: Option<&'a str>,
}

impl Serialize for CoreError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        ErrorPayload {
            kind: self.kind(),
            message: self.to_string(),
            path: self.path(),
        }
        .serialize(serializer)
    }
}

pub type CoreResult<T> = Result<T, CoreError>;
