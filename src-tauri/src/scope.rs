//! 文字列の前方一致では `C:\work\docs-secret` が `C:\work\docs` の配下と判定されるため、コンポーネント単位で比較する。
//! `..` と symlink による脱出を防ぐため、比較の前に必ず `dunce::canonicalize` を通す（N-SEC-05 / ADR-0006）。

use std::path::{Component, Path, PathBuf};

use crate::error::{CoreError, CoreResult};

/// NOTE: 両方とも canonicalize 済みであることを前提とする。
pub fn is_within(root: &Path, child: &Path) -> bool {
    let root_components: Vec<Component> = root.components().collect();
    let child_components: Vec<Component> = child.components().collect();

    if child_components.len() < root_components.len() {
        return false;
    }

    root_components
        .iter()
        .zip(child_components.iter())
        .all(|(a, b)| component_eq(a, b))
}

fn component_eq(a: &Component, b: &Component) -> bool {
    if cfg!(windows) {
        a.as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case(&b.as_os_str().to_string_lossy())
    } else {
        a == b
    }
}

pub fn resolve_within(roots: &[PathBuf], candidate: &Path) -> CoreResult<PathBuf> {
    let resolved = canonicalize_absolute(candidate)?;

    for root in roots {
        let Ok(root) = dunce::canonicalize(root) else {
            continue;
        };
        if is_within(&root, &resolved) {
            return Ok(resolved);
        }
    }

    Err(CoreError::OutOfScope(resolved.display().to_string()))
}

/// NOTE: 直下だけを許可し、配下へは広げない。
pub fn resolve_in_dirs(dirs: &[PathBuf], candidate: &Path) -> CoreResult<PathBuf> {
    let resolved = canonicalize_absolute(candidate)?;
    let Some(parent) = resolved.parent() else {
        return Err(CoreError::OutOfScope(resolved.display().to_string()));
    };

    for dir in dirs {
        let Ok(dir) = dunce::canonicalize(dir) else {
            continue;
        };
        if dir.components().count() == parent.components().count() && is_within(&dir, parent) {
            return Ok(resolved);
        }
    }

    Err(CoreError::OutOfScope(resolved.display().to_string()))
}

/// NOTE: Windows では `C:` と `\foo` も相対パスとして扱われるため、正規化の前に拒否する。
fn canonicalize_absolute(candidate: &Path) -> CoreResult<PathBuf> {
    if !candidate.is_absolute() {
        return Err(CoreError::InvalidArgument(format!(
            "絶対パスではない: {}",
            candidate.display()
        )));
    }
    dunce::canonicalize(candidate).map_err(|_| CoreError::NotFound(candidate.display().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorKind;

    fn p(s: &str) -> PathBuf {
        PathBuf::from(s)
    }

    #[cfg(windows)]
    mod windows {
        use super::*;

        #[test]
        fn a_child_is_within_its_root() {
            assert!(is_within(
                &p(r"C:\work\docs"),
                &p(r"C:\work\docs\img\a.png")
            ));
        }

        #[test]
        fn the_root_itself_is_within() {
            assert!(is_within(&p(r"C:\work\docs"), &p(r"C:\work\docs")));
        }

        #[test]
        fn a_sibling_with_a_shared_prefix_is_rejected() {
            assert!(!is_within(
                &p(r"C:\work\docs"),
                &p(r"C:\work\docs-secret\x.png")
            ));
        }

        #[test]
        fn a_parent_is_not_within() {
            assert!(!is_within(&p(r"C:\work\docs"), &p(r"C:\work")));
        }

        #[test]
        fn another_drive_is_rejected() {
            assert!(!is_within(&p(r"C:\work\docs"), &p(r"D:\work\docs\a.png")));
        }

        #[test]
        fn comparison_is_case_insensitive_on_windows() {
            assert!(is_within(&p(r"C:\Work\Docs"), &p(r"c:\work\docs\a.png")));
        }
    }

    #[cfg(not(windows))]
    mod unix {
        use super::*;

        #[test]
        fn a_child_is_within_its_root() {
            assert!(is_within(&p("/work/docs"), &p("/work/docs/img/a.png")));
        }

        #[test]
        fn a_sibling_with_a_shared_prefix_is_rejected() {
            assert!(!is_within(&p("/work/docs"), &p("/work/docs-secret/x.png")));
        }

        #[test]
        fn comparison_is_case_sensitive_on_unix() {
            assert!(!is_within(&p("/work/Docs"), &p("/work/docs/a.png")));
        }
    }

    #[test]
    fn dot_dot_escape_is_rejected_after_resolution() {
        let dir = std::env::temp_dir().join(format!("marxdown-scope-{}", std::process::id()));
        let inside = dir.join("docs");
        std::fs::create_dir_all(&inside).unwrap();
        let secret = dir.join("secret.txt");
        std::fs::write(&secret, "s").unwrap();

        let roots = vec![inside.clone()];
        let err = resolve_within(&roots, &inside.join("..").join("secret.txt")).unwrap_err();
        assert_eq!(err.kind(), ErrorKind::OutOfScope);

        let ok_file = inside.join("a.png");
        std::fs::write(&ok_file, "x").unwrap();
        assert!(resolve_within(&roots, &inside.join(".").join("a.png")).is_ok());

        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn allowing_one_directory_does_not_open_its_subdirectories() {
        let base = std::env::temp_dir().join(format!("marxdown-scope-flat-{}", std::process::id()));
        let sub = base.join("sub");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(base.join("a.png"), "x").unwrap();
        std::fs::write(sub.join("b.png"), "x").unwrap();

        let dirs = vec![base.clone()];
        assert!(resolve_in_dirs(&dirs, &base.join("a.png")).is_ok());

        let err = resolve_in_dirs(&dirs, &sub.join("b.png")).unwrap_err();
        assert_eq!(err.kind(), ErrorKind::OutOfScope);

        std::fs::write(base.join("..").join("marxdown-scope-flat-outside.png"), "x").ok();
        let err = resolve_in_dirs(
            &dirs,
            &base.join("..").join("marxdown-scope-flat-outside.png"),
        );
        assert!(err.is_err());

        std::fs::remove_dir_all(&base).ok();
        std::fs::remove_file(base.join("..").join("marxdown-scope-flat-outside.png")).ok();
    }

    #[test]
    fn a_relative_path_is_rejected_before_resolution() {
        let dir = std::env::temp_dir();
        let roots = vec![dir.clone()];
        for candidate in ["a.png", "."] {
            let err = resolve_within(&roots, Path::new(candidate)).unwrap_err();
            assert_eq!(err.kind(), ErrorKind::InvalidArgument);
            let err = resolve_in_dirs(&roots, Path::new(candidate)).unwrap_err();
            assert_eq!(err.kind(), ErrorKind::InvalidArgument);
        }
    }

    #[cfg(windows)]
    #[test]
    fn a_drive_relative_path_is_rejected() {
        let roots = vec![PathBuf::from(r"C:\")];
        for candidate in [r"C:", r"C:Windows", r"\Windows"] {
            let err = resolve_within(&roots, Path::new(candidate)).unwrap_err();
            assert_eq!(err.kind(), ErrorKind::InvalidArgument);
        }
    }

    #[test]
    fn a_missing_file_is_rejected() {
        let dir = std::env::temp_dir();
        let err = resolve_within(
            std::slice::from_ref(&dir),
            &dir.join("definitely-missing-9f8a.png"),
        )
        .unwrap_err();
        assert_eq!(err.kind(), ErrorKind::NotFound);
    }
}
