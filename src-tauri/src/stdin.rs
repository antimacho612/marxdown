//! シムがフォアグラウンドで待つため、読んだ内容を一時ファイルに置いて起動し直す。
//! NOTE: ファイルは読んだ後に消すため、一時ディレクトリ直下のものしか受け付けない（ADR-0006）。

use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use crate::document::{self, MAX_READ_BYTES};
use crate::error::{CoreError, CoreResult};

const STALE_AFTER: Duration = Duration::from_secs(24 * 60 * 60);

#[cfg(not(all(unix, not(target_os = "macos"))))]
fn spool_dir() -> PathBuf {
    std::env::temp_dir().join("marxdown-stdin")
}

/// NOTE: `/tmp` は全利用者に見え、他の利用者が先に同じ名前のディレクトリを作れるため使わない。
#[cfg(all(unix, not(target_os = "macos")))]
fn spool_dir() -> PathBuf {
    let absolute = |key: &str| {
        std::env::var_os(key)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
    };
    if let Some(runtime) = absolute("XDG_RUNTIME_DIR") {
        return runtime.join("marxdown-stdin");
    }
    absolute("XDG_CACHE_HOME")
        .or_else(|| absolute("HOME").map(|home| home.join(".cache")))
        .unwrap_or_else(std::env::temp_dir)
        .join("marxdown-stdin")
}

fn prepare_spool(dir: &Path) -> CoreResult<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, MetadataExt};

        match std::fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(dir)
        {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e.into()),
        }
        let meta = std::fs::symlink_metadata(dir)?;
        // SAFETY: 引数を取らず、失敗しない。
        let uid = unsafe { libc::getuid() };
        if !meta.is_dir() || meta.uid() != uid || meta.mode() & 0o077 != 0 {
            return Err(CoreError::OutOfScope(dir.display().to_string()));
        }
        Ok(())
    }
    #[cfg(not(unix))]
    {
        std::fs::create_dir_all(dir)?;
        Ok(())
    }
}

pub fn run(argv: &[String]) -> i32 {
    use std::io::IsTerminal;

    let stdin = std::io::stdin();
    if stdin.is_terminal() {
        eprintln!("marxdown: {}", crate::i18n::text().stdin_needs_pipe);
        return 2;
    }

    let file = match spool(stdin.lock()) {
        Ok(file) => file,
        Err(e) => {
            eprintln!("marxdown: {}: {e}", crate::i18n::text().stdin_read_failed);
            return 1;
        }
    };

    match crate::detach::spawn_self(&relaunch_args(argv, &file)) {
        Ok(_) => 0,
        Err(e) => {
            eprintln!("marxdown: {}: {e}", crate::i18n::text().launch_failed);
            let _ = std::fs::remove_file(&file);
            1
        }
    }
}

/// NOTE: `--` より後ろはパスとして解釈されるため、前に挿入する。
fn relaunch_args(argv: &[String], file: &Path) -> Vec<String> {
    let mut out = vec!["--stdin-file".to_owned(), file.display().to_string()];
    let mut only_paths = false;
    for arg in argv {
        if !only_paths && arg == "-" {
            continue;
        }
        if arg == "--" {
            only_paths = true;
        }
        out.push(arg.clone());
    }
    out
}

/// メモリを使い切らないよう、上限 + 1 バイトで読むのをやめる。
fn spool(reader: impl Read) -> CoreResult<PathBuf> {
    let mut bytes = Vec::new();
    reader.take(MAX_READ_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_READ_BYTES {
        return Err(CoreError::TooLarge {
            path: "-".to_owned(),
            size: bytes.len() as u64,
        });
    }

    let dir = spool_dir();
    prepare_spool(&dir)?;
    sweep(&dir, SystemTime::now());

    let nanos = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let file = dir.join(format!("{}-{nanos}.md", std::process::id()));
    std::fs::write(&file, bytes)?;
    Ok(file)
}

fn sweep(dir: &Path, now: SystemTime) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let stale = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|modified| now.duration_since(modified).ok())
            .is_some_and(|age| age > STALE_AFTER);
        if stale {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

pub fn take(file: &Path) -> CoreResult<String> {
    take_in(file, &spool_dir())
}

fn take_in(file: &Path, dir: &Path) -> CoreResult<String> {
    let canonical = dunce::canonicalize(file)?;
    let spool = dunce::canonicalize(dir)?;
    if canonical.parent() != Some(spool.as_path()) {
        return Err(CoreError::OutOfScope(file.display().to_string()));
    }

    let read = document::read(&canonical, None);
    let _ = std::fs::remove_file(&canonical);
    let payload = read?;

    let mut meta = serde_json::to_value(&payload.meta).map_err(|e| CoreError::Io(e.to_string()))?;
    meta["path"] = serde_json::Value::Null;
    meta["mtimeMs"] = 0.into();
    meta["readonly"] = false.into();

    Ok(serde_json::json!({
        "meta": meta,
        "text": payload.content,
        "dirty": false,
        "eolOverride": null,
        "scrollTop": 0,
    })
    .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "marxdown-stdin-test-{}-{}",
            tag,
            std::process::id()
        ));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn strings(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn relaunch_replaces_the_dash_and_puts_the_file_first() {
        let file = Path::new("t.md");
        assert_eq!(
            relaunch_args(&strings(&["-m", "edit", "-"]), file),
            strings(&["--stdin-file", "t.md", "-m", "edit"])
        );
    }

    #[test]
    fn relaunch_keeps_a_dash_after_double_dash() {
        let file = Path::new("t.md");
        assert_eq!(
            relaunch_args(&strings(&["-", "--", "-"]), file),
            strings(&["--stdin-file", "t.md", "--", "-"])
        );
    }

    #[test]
    fn take_reads_as_an_untitled_document_and_removes_the_file() {
        let dir = temp_dir("take");
        let file = dir.join("a.md");
        std::fs::write(&file, "# hi\r\n").unwrap();

        let json: serde_json::Value = serde_json::from_str(&take_in(&file, &dir).unwrap()).unwrap();
        assert_eq!(json["meta"]["path"], serde_json::Value::Null);
        assert_eq!(json["meta"]["eol"], "crlf");
        assert_eq!(json["text"], "# hi\n");
        assert_eq!(json["dirty"], false);
        assert!(!file.exists(), "読んだ後に消す");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn take_refuses_files_outside_the_spool() {
        let dir = temp_dir("scope");
        let spool = dir.join("spool");
        std::fs::create_dir_all(&spool).unwrap();
        let outside = dir.join("secret.md");
        std::fs::write(&outside, "x").unwrap();

        assert!(matches!(
            take_in(&outside, &spool),
            Err(CoreError::OutOfScope(_))
        ));
        assert!(outside.exists(), "置き場所の外のファイルは消さない");

        let sneaky = spool.join("..").join("secret.md");
        assert!(matches!(
            take_in(&sneaky, &spool),
            Err(CoreError::OutOfScope(_))
        ));
        assert!(outside.exists());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn take_refuses_files_in_subdirectories() {
        let dir = temp_dir("nested");
        let nested = dir.join("sub");
        std::fs::create_dir_all(&nested).unwrap();
        let file = nested.join("a.md");
        std::fs::write(&file, "x").unwrap();

        assert!(matches!(
            take_in(&file, &dir),
            Err(CoreError::OutOfScope(_))
        ));
        assert!(file.exists());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[cfg(unix)]
    #[test]
    fn the_spool_must_be_private() {
        use std::os::unix::fs::PermissionsExt;

        let dir = temp_dir("private").join("spool");
        prepare_spool(&dir).unwrap();
        let mode = std::fs::metadata(&dir).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700, "自分だけが読み書きできる形で作る");

        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(matches!(prepare_spool(&dir), Err(CoreError::OutOfScope(_))));
        std::fs::remove_dir_all(dir.parent().unwrap()).ok();
    }

    #[test]
    fn spool_rejects_input_over_the_limit() {
        let reader = std::io::repeat(b'x').take(MAX_READ_BYTES + 10);
        assert!(matches!(spool(reader), Err(CoreError::TooLarge { .. })));
    }

    #[test]
    fn sweep_removes_only_stale_files() {
        let dir = temp_dir("sweep");
        let file = dir.join("old.md");
        std::fs::write(&file, "x").unwrap();

        sweep(&dir, SystemTime::now());
        assert!(file.exists(), "新しいものは残す");

        sweep(
            &dir,
            SystemTime::now() + STALE_AFTER + Duration::from_secs(60),
        );
        assert!(!file.exists(), "猶予を過ぎたものは消す");
        std::fs::remove_dir_all(&dir).ok();
    }
}
