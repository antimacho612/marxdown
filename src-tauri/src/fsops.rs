//! NOTE: 項目自体を `canonicalize` すると、リンクではなくリンク先を操作してしまうため、親だけを解決する（ADR-0020）。

use std::path::{Component, Path, PathBuf};

use serde::Serialize;

use crate::error::{CoreError, CoreResult};
use crate::scope;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Moved {
    pub from: String,
    pub to: String,
}

const WINDOWS_FORBIDDEN: [char; 9] = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];

const WINDOWS_RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Windows の利用者とファイルを交換できるよう、Windows の規則を全 OS で適用する。
pub fn validate_name(name: &str) -> CoreResult<()> {
    let invalid = |reason: &str| Err(CoreError::InvalidArgument(format!("{reason}: {name}")));

    if name.is_empty() || name == "." || name == ".." {
        return invalid("使えない名前");
    }
    if name.encode_utf16().count() > 255 {
        return invalid("名前が長すぎる");
    }
    if name
        .chars()
        .any(|c| c == '/' || c == '\0' || c.is_control())
    {
        return invalid("使えない文字を含む");
    }
    if name.chars().any(|c| WINDOWS_FORBIDDEN.contains(&c)) {
        return invalid("使えない文字を含む");
    }
    // NOTE: 末尾の `.` と空白は、Windows が通知せずに除去する。
    if name.ends_with('.') || name.ends_with(' ') {
        return invalid("末尾に . または空白がある");
    }
    let stem = name.split('.').next().unwrap_or(name).trim_end();
    if WINDOWS_RESERVED
        .iter()
        .any(|reserved| stem.eq_ignore_ascii_case(reserved))
    {
        return invalid("予約された名前");
    }
    Ok(())
}

fn is_root(roots: &[PathBuf], path: &Path) -> bool {
    roots.iter().any(|root| {
        dunce::canonicalize(root)
            .is_ok_and(|root| scope::is_within(&root, path) && scope::is_within(path, &root))
    })
}

pub fn resolve_entry(roots: &[PathBuf], path: &Path) -> CoreResult<PathBuf> {
    let not_found = || CoreError::NotFound(path.display().to_string());
    let Some(Component::Normal(name)) = path.components().next_back() else {
        return Err(CoreError::InvalidArgument(path.display().to_string()));
    };
    let parent = path.parent().ok_or_else(not_found)?;
    let parent = scope::resolve_within(roots, parent)?;
    let full = parent.join(name);

    if std::fs::symlink_metadata(&full).is_err() {
        return Err(not_found());
    }
    if is_root(roots, &full) {
        return Err(CoreError::InvalidArgument(format!(
            "基点は操作できない: {}",
            full.display()
        )));
    }
    Ok(full)
}

pub fn resolve_dir(roots: &[PathBuf], path: &Path) -> CoreResult<PathBuf> {
    let resolved = scope::resolve_within(roots, path)?;
    if !resolved.is_dir() {
        return Err(CoreError::InvalidArgument(format!(
            "フォルダではない: {}",
            resolved.display()
        )));
    }
    Ok(resolved)
}

fn exists(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok()
}

fn already_exists(path: &Path) -> CoreError {
    CoreError::AlreadyExists(path.display().to_string())
}

fn io_error(e: std::io::Error, path: &Path) -> CoreError {
    if e.kind() == std::io::ErrorKind::AlreadyExists {
        return already_exists(path);
    }
    CoreError::from(e)
}

/// 親を移した後に子を移そうとして失敗しないよう、配下の項目を外す。
fn prune_nested(mut paths: Vec<PathBuf>) -> Vec<PathBuf> {
    paths.sort();
    paths.dedup();
    let snapshot = paths.clone();
    paths.retain(|path| {
        !snapshot
            .iter()
            .any(|other| other != path && scope::is_within(other, path))
    });
    paths
}

pub fn create(roots: &[PathBuf], parent: &Path, name: &str, dir: bool) -> CoreResult<PathBuf> {
    validate_name(name)?;
    let parent = resolve_dir(roots, parent)?;
    let target = parent.join(name);
    if exists(&target) {
        return Err(already_exists(&target));
    }

    let result = if dir {
        std::fs::create_dir(&target)
    } else {
        std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)
            .map(|_| ())
    };
    result.map_err(|e| io_error(e, &target))?;
    Ok(target)
}

/// NOTE: `std::fs::rename` は既存のファイルを置き換えるため、先に存在を確かめる。
pub fn rename(roots: &[PathBuf], path: &Path, new_name: &str) -> CoreResult<Moved> {
    validate_name(new_name)?;
    let source = resolve_entry(roots, path)?;
    let parent = source
        .parent()
        .ok_or_else(|| CoreError::InvalidArgument(source.display().to_string()))?;
    let target = parent.join(new_name);

    let moved = Moved {
        from: source.display().to_string(),
        to: target.display().to_string(),
    };
    if source == target {
        return Ok(moved);
    }

    // NOTE: Windows と macOS は大文字小文字を区別しないため、変更後の名前が「既にある」と判定される。
    let case_only = cfg!(any(windows, target_os = "macos"))
        && source
            .file_name()
            .is_some_and(|old| old.to_string_lossy().eq_ignore_ascii_case(new_name));
    if exists(&target) && !case_only {
        return Err(already_exists(&target));
    }

    std::fs::rename(&source, &target).map_err(|e| io_error(e, &target))?;
    Ok(moved)
}

/// `ErrorKind::CrossesDevices` は MSRV（1.80）より新しいため、OS のエラー番号で判定する。
fn crosses_devices(e: &std::io::Error) -> bool {
    // Windows: ERROR_NOT_SAME_DEVICE / Unix: EXDEV
    let code = if cfg!(windows) { 17 } else { 18 };
    e.raw_os_error() == Some(code)
}

/// 一部だけが移った状態にしないため、すべてを検証してから移す。
pub fn move_into(
    roots: &[PathBuf],
    sources: &[PathBuf],
    dest: &Path,
    done: &mut Vec<Moved>,
) -> CoreResult<()> {
    let dest = resolve_dir(roots, dest)?;
    let sources = sources
        .iter()
        .map(|path| resolve_entry(roots, path))
        .collect::<CoreResult<Vec<_>>>()?;

    let mut plan = Vec::new();
    for source in prune_nested(sources) {
        if source.parent() == Some(dest.as_path()) {
            continue;
        }
        if scope::is_within(&source, &dest) {
            return Err(CoreError::InvalidArgument(format!(
                "自分自身の中へは移せない: {}",
                source.display()
            )));
        }
        let Some(name) = source.file_name() else {
            continue;
        };
        let target = dest.join(name);
        if exists(&target) {
            return Err(already_exists(&target));
        }
        plan.push((source, target));
    }

    for (source, target) in plan {
        match std::fs::rename(&source, &target) {
            Ok(()) => {}
            Err(e) if crosses_devices(&e) => {
                copy_recursive(&source, &target)?;
                remove(&source)?;
            }
            Err(e) => return Err(io_error(e, &target)),
        }
        done.push(Moved {
            from: source.display().to_string(),
            to: target.display().to_string(),
        });
    }
    Ok(())
}

fn remove(path: &Path) -> CoreResult<()> {
    let meta = std::fs::symlink_metadata(path).map_err(CoreError::from)?;
    let result = if meta.is_dir() {
        std::fs::remove_dir_all(path)
    } else {
        std::fs::remove_file(path)
    };
    result.map_err(CoreError::from)
}

fn unique_target(dest: &Path, name: &std::ffi::OsStr) -> PathBuf {
    let first = dest.join(name);
    if !exists(&first) {
        return first;
    }

    let as_path = Path::new(name);
    let stem = as_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let extension = as_path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    (1..)
        .map(|n| {
            let suffix = if n == 1 {
                " copy".to_owned()
            } else {
                format!(" copy {n}")
            };
            dest.join(format!("{stem}{suffix}{extension}"))
        })
        .find(|candidate| !exists(candidate))
        .unwrap_or(first)
}

fn copy_recursive(source: &Path, target: &Path) -> CoreResult<()> {
    let meta = std::fs::symlink_metadata(source).map_err(CoreError::from)?;
    if meta.file_type().is_symlink() {
        return Ok(());
    }
    if meta.is_file() {
        std::fs::copy(source, target).map_err(|e| io_error(e, target))?;
        return Ok(());
    }

    std::fs::create_dir(target).map_err(|e| io_error(e, target))?;
    for item in std::fs::read_dir(source)
        .map_err(CoreError::from)?
        .flatten()
    {
        copy_recursive(&item.path(), &target.join(item.file_name()))?;
    }
    Ok(())
}

pub fn copy_into(
    roots: &[PathBuf],
    sources: &[PathBuf],
    dest: &Path,
    done: &mut Vec<String>,
) -> CoreResult<()> {
    let dest = resolve_dir(roots, dest)?;

    for source in prune_nested(sources.to_vec()) {
        let meta = std::fs::symlink_metadata(&source)
            .map_err(|_| CoreError::NotFound(source.display().to_string()))?;
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() && scope::is_within(&source, &dest) {
            return Err(CoreError::InvalidArgument(format!(
                "自分自身の中へは複製できない: {}",
                source.display()
            )));
        }
        let Some(name) = source.file_name() else {
            continue;
        };
        let target = unique_target(&dest, name);
        copy_recursive(&source, &target)?;
        done.push(target.display().to_string());
    }
    Ok(())
}

pub fn trash(
    roots: &[PathBuf],
    paths: &[PathBuf],
    owner: Option<isize>,
    done: &mut Vec<String>,
) -> CoreResult<()> {
    let targets = paths
        .iter()
        .map(|path| resolve_entry(roots, path))
        .collect::<CoreResult<Vec<_>>>()?;
    let targets = prune_nested(targets);
    if targets.is_empty() {
        return Ok(());
    }

    let result = move_to_trash(&targets, owner);
    done.extend(
        targets
            .iter()
            .filter(|path| !exists(path))
            .map(|path| path.display().to_string()),
    );
    result
}

#[cfg(windows)]
fn move_to_trash(targets: &[PathBuf], owner: Option<isize>) -> CoreResult<()> {
    use std::os::windows::ffi::OsStrExt;

    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Shell::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT,
        FOF_WANTNUKEWARNING, FO_DELETE, SHFILEOPSTRUCTW,
    };

    let mut from: Vec<u16> = Vec::new();
    for target in targets {
        from.extend(target.as_os_str().encode_wide());
        from.push(0);
    }
    from.push(0);

    let flags = FOF_ALLOWUNDO.0
        | FOF_NOCONFIRMATION.0
        | FOF_WANTNUKEWARNING.0
        | FOF_NOERRORUI.0
        | FOF_SILENT.0;
    let mut operation = SHFILEOPSTRUCTW {
        hwnd: HWND(owner.unwrap_or(0) as *mut core::ffi::c_void),
        wFunc: FO_DELETE,
        pFrom: PCWSTR(from.as_ptr()),
        fFlags: flags as u16,
        ..Default::default()
    };

    // SAFETY: `from` は呼び出しの間生きており、NUL 2 つで終わっている。
    let code = unsafe { SHFileOperationW(&mut operation) };
    if code != 0 {
        return Err(CoreError::Io(format!("SHFileOperationW: 0x{code:x}")));
    }
    Ok(())
}

#[cfg(not(windows))]
fn move_to_trash(targets: &[PathBuf], _owner: Option<isize>) -> CoreResult<()> {
    #[allow(unused_mut)]
    let mut context = trash::TrashContext::default();
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        context.set_delete_method(DeleteMethod::NsFileManager);
    }
    context
        .delete_all(targets)
        .map_err(|e| CoreError::Io(e.to_string()))
}

pub fn relocate(path: &str, from: &str, to: &str) -> Option<String> {
    let path = Path::new(path);
    let from = Path::new(from);
    if !scope::is_within(from, path) {
        return None;
    }
    let rest = path.components().skip(from.components().count());
    let mut relocated = PathBuf::from(to);
    relocated.extend(rest);
    Some(relocated.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-fsops-{}-{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        dunce::canonicalize(&d).unwrap()
    }

    #[test]
    fn names_with_separators_are_rejected() {
        assert!(validate_name("a/b.md").is_err());
        assert!(validate_name("..").is_err());
        assert!(validate_name("").is_err());
        assert!(validate_name("a\0b").is_err());
        assert!(validate_name("note.md").is_ok());
        assert!(validate_name(".env").is_ok());
    }

    #[test]
    fn windows_specific_names_are_rejected() {
        assert!(validate_name(r"a\b").is_err());
        assert!(validate_name("a:b").is_err());
        assert!(validate_name("con").is_err());
        assert!(validate_name("CON.md").is_err());
        assert!(validate_name("com1 .txt").is_err());
        assert!(validate_name("trailing.").is_err());
        assert!(validate_name("trailing ").is_err());
        assert!(validate_name("console.md").is_ok());
    }

    #[test]
    fn create_makes_a_file_and_refuses_duplicates() {
        let d = temp_dir("create");
        let roots = vec![d.clone()];

        let file = create(&roots, &d, "a.md", false).unwrap();
        assert!(file.is_file());
        assert!(matches!(
            create(&roots, &d, "a.md", false),
            Err(CoreError::AlreadyExists(_))
        ));

        let dir = create(&roots, &d, "sub", true).unwrap();
        assert!(dir.is_dir());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn create_outside_the_roots_is_rejected() {
        let d = temp_dir("create-out");
        let inside = d.join("inside");
        std::fs::create_dir(&inside).unwrap();
        let roots = vec![inside];

        assert!(matches!(
            create(&roots, &d, "x.md", false),
            Err(CoreError::OutOfScope(_))
        ));
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_root_cannot_be_renamed_or_trashed() {
        let d = temp_dir("root");
        let root = d.join("root");
        std::fs::create_dir(&root).unwrap();
        let roots = vec![d.clone(), root.clone()];

        assert!(matches!(
            rename(&roots, &root, "other"),
            Err(CoreError::InvalidArgument(_))
        ));
        let mut done = Vec::new();
        assert!(trash(&roots, std::slice::from_ref(&root), None, &mut done).is_err());
        assert!(root.is_dir());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn rename_refuses_to_overwrite() {
        let d = temp_dir("rename");
        let roots = vec![d.clone()];
        std::fs::write(d.join("a.md"), "a").unwrap();
        std::fs::write(d.join("b.md"), "b").unwrap();

        assert!(matches!(
            rename(&roots, &d.join("a.md"), "b.md"),
            Err(CoreError::AlreadyExists(_))
        ));
        assert_eq!(std::fs::read_to_string(d.join("b.md")).unwrap(), "b");

        let moved = rename(&roots, &d.join("a.md"), "c.md").unwrap();
        assert_eq!(moved.to, d.join("c.md").display().to_string());
        assert!(d.join("c.md").is_file());
        std::fs::remove_dir_all(&d).ok();
    }

    #[cfg(windows)]
    #[test]
    fn a_case_only_rename_is_allowed_on_windows() {
        let d = temp_dir("case");
        let roots = vec![d.clone()];
        std::fs::write(d.join("readme.md"), "a").unwrap();

        rename(&roots, &d.join("readme.md"), "README.md").unwrap();
        let names = std::fs::read_dir(&d)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect::<Vec<_>>();
        assert_eq!(names, vec!["README.md".to_owned()]);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_folder_cannot_be_moved_into_itself() {
        let d = temp_dir("into-self");
        let roots = vec![d.clone()];
        let parent = d.join("parent");
        let child = parent.join("child");
        std::fs::create_dir_all(&child).unwrap();

        let mut done = Vec::new();
        assert!(matches!(
            move_into(&roots, std::slice::from_ref(&parent), &child, &mut done),
            Err(CoreError::InvalidArgument(_))
        ));
        assert!(done.is_empty());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn move_checks_every_item_before_moving_any() {
        let d = temp_dir("move-plan");
        let roots = vec![d.clone()];
        let dest = d.join("dest");
        std::fs::create_dir(&dest).unwrap();
        std::fs::write(d.join("a.md"), "a").unwrap();
        std::fs::write(d.join("b.md"), "b").unwrap();
        std::fs::write(dest.join("b.md"), "existing").unwrap();

        let mut done = Vec::new();
        let result = move_into(&roots, &[d.join("a.md"), d.join("b.md")], &dest, &mut done);
        assert!(matches!(result, Err(CoreError::AlreadyExists(_))));
        assert!(done.is_empty());
        assert!(d.join("a.md").is_file());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn move_skips_children_of_selected_folders() {
        let d = temp_dir("move-nested");
        let roots = vec![d.clone()];
        let dest = d.join("dest");
        let folder = d.join("folder");
        std::fs::create_dir_all(&dest).unwrap();
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("x.md"), "x").unwrap();

        let mut done = Vec::new();
        move_into(
            &roots,
            &[folder.clone(), folder.join("x.md")],
            &dest,
            &mut done,
        )
        .unwrap();
        assert_eq!(done.len(), 1);
        assert!(dest.join("folder").join("x.md").is_file());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn copies_get_numbered_names() {
        let d = temp_dir("copy");
        let roots = vec![d.clone()];
        std::fs::write(d.join("a.md"), "a").unwrap();

        let mut done = Vec::new();
        copy_into(&roots, &[d.join("a.md")], &d, &mut done).unwrap();
        copy_into(&roots, &[d.join("a.md")], &d, &mut done).unwrap();
        assert!(d.join("a copy.md").is_file());
        assert!(d.join("a copy 2.md").is_file());
        assert_eq!(done.len(), 2);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_folder_is_copied_recursively() {
        let d = temp_dir("copy-dir");
        let roots = vec![d.clone()];
        let src = d.join("src");
        let dest = d.join("dest");
        std::fs::create_dir_all(src.join("nested")).unwrap();
        std::fs::create_dir(&dest).unwrap();
        std::fs::write(src.join("nested").join("n.md"), "n").unwrap();

        let mut done = Vec::new();
        copy_into(&roots, std::slice::from_ref(&src), &dest, &mut done).unwrap();
        assert!(dest.join("src").join("nested").join("n.md").is_file());

        let mut again = Vec::new();
        assert!(copy_into(
            &roots,
            std::slice::from_ref(&src),
            &src.join("nested"),
            &mut again
        )
        .is_err());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn entries_outside_the_roots_are_rejected() {
        let d = temp_dir("entry-out");
        let inside = d.join("inside");
        std::fs::create_dir(&inside).unwrap();
        std::fs::write(d.join("secret.md"), "s").unwrap();
        let roots = vec![inside.clone()];

        assert!(matches!(
            resolve_entry(&roots, &inside.join("..").join("secret.md")),
            Err(CoreError::OutOfScope(_))
        ));
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn relocate_follows_moved_folders() {
        let sep = std::path::MAIN_SEPARATOR;
        let from = format!("{sep}w{sep}docs");
        let to = format!("{sep}w{sep}notes");
        assert_eq!(
            relocate(&format!("{from}{sep}a.md"), &from, &to),
            Some(format!("{to}{sep}a.md"))
        );
        assert_eq!(relocate(&from, &from, &to), Some(to.clone()));
        assert_eq!(
            relocate(&format!("{sep}w{sep}docs-old{sep}a.md"), &from, &to),
            None
        );
    }
}
