use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub os: String,
    pub webview: Option<String>,
}

/// フロントからパスを受け取ると任意のファイルを開く経路になるため、列挙で渡す（ADR-0006）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum BundledFile {
    License,
    ThirdPartyNotices,
}

impl BundledFile {
    fn file_name(self) -> &'static str {
        match self {
            Self::License => "LICENSE.txt",
            Self::ThirdPartyNotices => "THIRD_PARTY_NOTICES.txt",
        }
    }
}

pub fn app_info(app: &tauri::AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        os: os_version(),
        webview: tauri::webview_version().ok(),
    }
}

pub fn open_bundled(app: &tauri::AppHandle, file: BundledFile) -> CoreResult<()> {
    let dir = app
        .path()
        .resource_dir()
        .map_err(|e| CoreError::Io(e.to_string()))?;
    let path = dir.join(file.file_name());
    if !path.is_file() {
        return Err(CoreError::NotFound(path.display().to_string()));
    }
    tauri_plugin_opener::OpenerExt::opener(app)
        .open_path(path.display().to_string(), None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[cfg(windows)]
fn os_version() -> String {
    windows_version::read().map_or_else(|| "Windows".to_string(), |v| v.describe())
}

#[cfg(target_os = "macos")]
fn os_version() -> String {
    crate::macos::os_version()
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_version() -> String {
    let name = std::fs::read_to_string("/etc/os-release")
        .ok()
        .and_then(|text| linux_pretty_name(&text))
        .unwrap_or_else(|| "Linux".to_owned());
    let session = ["XDG_CURRENT_DESKTOP", "XDG_SESSION_TYPE"]
        .iter()
        .filter_map(|key| std::env::var(key).ok().filter(|v| !v.is_empty()))
        .collect::<Vec<_>>();
    if session.is_empty() {
        name
    } else {
        format!("{name} ({})", session.join(" / "))
    }
}

#[cfg_attr(not(all(unix, not(target_os = "macos"))), allow(dead_code))]
fn linux_pretty_name(text: &str) -> Option<String> {
    let value = text
        .lines()
        .find_map(|line| line.strip_prefix("PRETTY_NAME="))?
        .trim();
    let unquoted = value
        .strip_prefix('"')
        .and_then(|v| v.strip_suffix('"'))
        .or_else(|| value.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
        .unwrap_or(value);
    (!unquoted.is_empty()).then(|| unquoted.to_owned())
}

#[cfg(any(windows, test))]
mod windows_version {
    pub struct Version {
        pub build: u32,
        pub display: Option<String>,
        pub ubr: Option<u32>,
    }

    /// NOTE: Windows 11 でもレジストリの `ProductName` は `Windows 10` のまま返るため、ビルド番号で判定する。
    const WINDOWS_11_BUILD: u32 = 22000;

    impl Version {
        pub fn describe(&self) -> String {
            let name = if self.build >= WINDOWS_11_BUILD {
                "Windows 11"
            } else {
                "Windows 10"
            };
            let build = match self.ubr {
                Some(ubr) => format!("{}.{ubr}", self.build),
                None => self.build.to_string(),
            };
            match &self.display {
                Some(display) => format!("{name} {display} ({build})"),
                None => format!("{name} ({build})"),
            }
        }
    }

    #[cfg(windows)]
    pub fn read() -> Option<Version> {
        use windows::core::{w, PCWSTR};
        use windows::Win32::Foundation::ERROR_SUCCESS;
        use windows::Win32::System::Registry::{
            RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
        };

        const SUBKEY: PCWSTR = w!(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion");

        fn read_string(name: PCWSTR) -> Option<String> {
            let mut buffer = [0u16; 64];
            let mut size = std::mem::size_of_val(&buffer) as u32;
            let status = unsafe {
                RegGetValueW(
                    HKEY_LOCAL_MACHINE,
                    SUBKEY,
                    name,
                    RRF_RT_REG_SZ,
                    None,
                    Some(buffer.as_mut_ptr().cast()),
                    Some(&mut size),
                )
            };
            if status != ERROR_SUCCESS {
                return None;
            }
            let len = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
            String::from_utf16(&buffer[..len]).ok()
        }

        fn read_dword(name: PCWSTR) -> Option<u32> {
            let mut value = 0u32;
            let mut size = std::mem::size_of::<u32>() as u32;
            let status = unsafe {
                RegGetValueW(
                    HKEY_LOCAL_MACHINE,
                    SUBKEY,
                    name,
                    RRF_RT_REG_DWORD,
                    None,
                    Some(std::ptr::addr_of_mut!(value).cast()),
                    Some(&mut size),
                )
            };
            (status == ERROR_SUCCESS).then_some(value)
        }

        let build = read_string(w!("CurrentBuildNumber"))?.parse().ok()?;
        Some(Version {
            build,
            display: read_string(w!("DisplayVersion")).filter(|s| !s.is_empty()),
            ubr: read_dword(w!("UBR")),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::linux_pretty_name;
    use super::windows_version::Version;

    #[test]
    fn reads_the_pretty_name_of_the_distribution() {
        let text = "NAME=\"Ubuntu\"\nPRETTY_NAME=\"Ubuntu 24.04.4 LTS\"\nID=ubuntu\n";
        assert_eq!(
            linux_pretty_name(text).as_deref(),
            Some("Ubuntu 24.04.4 LTS")
        );
        assert_eq!(
            linux_pretty_name("PRETTY_NAME=Arch\n").as_deref(),
            Some("Arch")
        );
        assert_eq!(linux_pretty_name("ID=x\n"), None);
    }

    #[test]
    fn names_windows_11_by_build_number() {
        let version = Version {
            build: 26100,
            display: Some("24H2".to_string()),
            ubr: Some(4061),
        };
        assert_eq!(version.describe(), "Windows 11 24H2 (26100.4061)");
    }

    #[test]
    fn names_windows_10_below_the_first_windows_11_build() {
        let version = Version {
            build: 19045,
            display: Some("22H2".to_string()),
            ubr: None,
        };
        assert_eq!(version.describe(), "Windows 10 22H2 (19045)");
    }

    #[test]
    fn omits_the_display_version_when_missing() {
        let version = Version {
            build: 17763,
            display: None,
            ubr: Some(1),
        };
        assert_eq!(version.describe(), "Windows 10 (17763.1)");
    }
}
