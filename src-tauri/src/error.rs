use serde::Serialize;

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

    pub fn kind(&self) -> &'static str {
        match self {
            Self::NotFound(_) => "not-found",
            Self::PermissionDenied(_) => "permission-denied",
            Self::OutOfScope(_) => "out-of-scope",
            Self::TooLarge { .. } => "too-large",
            Self::Binary(_) => "binary",
            Self::Conflict => "conflict",
            Self::AlreadyExists(_) => "already-exists",
            Self::InvalidArgument(_) => "invalid-argument",
            Self::SettingsBroken(_) => "settings-broken",
            Self::Io(_) => "io",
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

impl Serialize for CoreError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = serializer.serialize_struct("CoreError", 3)?;
        s.serialize_field("kind", self.kind())?;
        s.serialize_field("message", &self.to_string())?;
        s.serialize_field("path", &self.path())?;
        s.end()
    }
}

pub type CoreResult<T> = Result<T, CoreError>;
