//! NOTE: `rename` の原子性はボリューム内でしか保証されないため、一時ファイルを同じディレクトリに作る。

use std::fs;
use std::io::Write;
use std::path::Path;

use crate::error::{CoreError, CoreResult};

pub fn write(path: &Path, bytes: &[u8]) -> CoreResult<()> {
    let dir = path.parent().ok_or_else(|| {
        CoreError::InvalidArgument(format!("親ディレクトリがない: {}", path.display()))
    })?;

    let file_name = path.file_name().and_then(|s| s.to_str()).ok_or_else(|| {
        CoreError::InvalidArgument(format!("ファイル名が不正: {}", path.display()))
    })?;

    let original_permissions = fs::metadata(path).ok().map(|m| m.permissions());

    let tmp = unique_temp_path(dir, file_name);

    // Windows では、`rename` の前にハンドルを閉じる必要がある。
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.flush()?;
        f.sync_all()?;
    }

    if let Some(perms) = original_permissions {
        let _ = fs::set_permissions(&tmp, perms);
    }
    #[cfg(target_os = "macos")]
    copy_extended_attributes(path, &tmp);

    match fs::rename(&tmp, path) {
        Ok(()) => Ok(()),
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            Err(e.into())
        }
    }
}

/// NOTE: `rename` で置き換えると、拡張属性（Finder のタグなど）が一時ファイルのもの（空）になる。
#[cfg(target_os = "macos")]
fn copy_extended_attributes(from: &Path, to: &Path) {
    use std::os::unix::ffi::OsStrExt;

    let (Ok(from), Ok(to)) = (
        std::ffi::CString::new(from.as_os_str().as_bytes()),
        std::ffi::CString::new(to.as_os_str().as_bytes()),
    ) else {
        return;
    };
    // SAFETY: 2 つのパスは NUL 終端の文字列で、呼び出しの間生きている。
    let _ = unsafe {
        libc::copyfile(
            from.as_ptr(),
            to.as_ptr(),
            std::ptr::null_mut(),
            libc::COPYFILE_XATTR,
        )
    };
}

fn unique_temp_path(dir: &Path, file_name: &str) -> std::path::PathBuf {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    dir.join(format!(".{file_name}.marxdown-{pid}-{n}.tmp"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let d =
            std::env::temp_dir().join(format!("marxdown-atomic-{}-{}", tag, std::process::id()));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn writes_a_new_file() {
        let dir = temp_dir("new");
        let path = dir.join("a.md");
        write(&path, b"hello").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"hello");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn replaces_an_existing_file() {
        let dir = temp_dir("replace");
        let path = dir.join("b.md");
        fs::write(&path, b"before").unwrap();
        write(&path, b"after").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"after");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn leaves_no_temp_file_behind() {
        let dir = temp_dir("cleanup");
        let path = dir.join("c.md");
        write(&path, b"x").unwrap();
        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().contains("marxdown-"))
            .collect();
        assert!(
            leftovers.is_empty(),
            "一時ファイルが残っている: {leftovers:?}"
        );
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn writes_bytes_verbatim_including_crlf_and_bom() {
        let dir = temp_dir("verbatim");
        let path = dir.join("d.md");
        let bytes = [0xEFu8, 0xBB, 0xBF, b'a', b'\r', b'\n', b'b'];
        write(&path, &bytes).unwrap();
        assert_eq!(fs::read(&path).unwrap(), bytes);
        fs::remove_dir_all(&dir).ok();
    }
}
