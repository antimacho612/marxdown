use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Map, Value};

use super::{Settings, SettingsLoad};
use crate::error::{CoreError, CoreResult};

pub struct SettingsService {
    current: Mutex<SettingsLoad>,
    path: Option<PathBuf>,
}

impl SettingsService {
    pub fn new(loaded: SettingsLoad, path: Option<PathBuf>) -> Self {
        Self {
            current: Mutex::new(loaded),
            path,
        }
    }

    pub fn path(&self) -> CoreResult<&Path> {
        self.path
            .as_deref()
            .ok_or_else(|| CoreError::Io("設定の保存先が決まらない".into()))
    }

    pub fn snapshot(&self) -> SettingsLoad {
        self.current.lock().unwrap().clone()
    }

    pub fn values(&self) -> Settings {
        self.current.lock().unwrap().values.clone()
    }

    /// 編集中の壊れた状態を反映しないよう、読めないときは前の値を保つ。
    pub fn reload(&self) -> SettingsLoad {
        let fresh = super::load(self.path.as_deref());

        let mut current = self.current.lock().unwrap();
        if fresh.broken.is_some() {
            current.broken = fresh.broken;
        } else {
            *current = fresh;
        }
        current.clone()
    }

    pub fn patch(&self, patch: Map<String, Value>) -> CoreResult<Settings> {
        let path = self.path()?;

        // 起動後に利用者が編集して壊している可能性があるため、書く前に読み直す。
        let latest = self.reload();
        if let Some(problem) = latest.broken {
            return Err(CoreError::SettingsBroken(problem.message));
        }

        let next = latest.values.patched(patch);
        super::save(path, &next)?;

        *self.current.lock().unwrap() = SettingsLoad {
            values: next.clone(),
            broken: None,
        };
        Ok(next)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorKind;
    use crate::settings::Theme;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "marxdown-settings-service-{}-{}",
            tag,
            std::process::id()
        ));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn service(path: &Path) -> SettingsService {
        SettingsService::new(crate::settings::load(Some(path)), Some(path.to_path_buf()))
    }

    #[test]
    fn writing_is_refused_while_the_settings_file_is_broken() {
        let d = temp_dir("refuse");
        let p = d.join("settings.json");
        let body = "{ \"theme\": \"dark\" 直している途中";
        std::fs::write(&p, body).unwrap();

        let settings = service(&p);
        let patch = Map::from_iter([("theme".to_string(), Value::from("light"))]);

        let err = settings.patch(patch).expect_err("拒否されるべき");

        assert_eq!(err.kind(), ErrorKind::SettingsBroken);
        assert_eq!(
            std::fs::read_to_string(&p).unwrap(),
            body,
            "拒否したのだからファイルは 1 バイトも変わらない"
        );
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn writing_succeeds_once_the_file_is_readable() {
        let d = temp_dir("write");
        let p = d.join("settings.json");
        std::fs::write(&p, r#"{"my.experiment":1}"#).unwrap();

        let settings = service(&p);
        let patch = Map::from_iter([("theme".to_string(), Value::from("dark"))]);

        let next = settings.patch(patch).unwrap();

        assert_eq!(next.theme, Theme::Dark);
        assert_eq!(settings.reload().values.extra.len(), 1, "未知のキーが残る");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_reload_of_a_broken_file_keeps_the_last_readable_values() {
        let d = temp_dir("reload");
        let p = d.join("settings.json");
        std::fs::write(&p, r#"{"theme":"dark"}"#).unwrap();

        let settings = service(&p);
        std::fs::write(&p, r#"{"theme": "#).unwrap();

        let reloaded = settings.reload();

        assert_eq!(reloaded.values.theme, Theme::Dark);
        assert!(reloaded.broken.is_some());
        std::fs::remove_dir_all(&d).ok();
    }
}
