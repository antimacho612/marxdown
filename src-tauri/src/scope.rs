//! 文字列の前方一致では `C:\work\docs-secret` が `C:\work\docs` の配下と判定されるため、コンポーネント単位で比較する。
//! `..` と symlink による脱出を防ぐため、比較の前に必ず `dunce::canonicalize` を通す（N-SEC-05 / ADR-0006）。

use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Manager, Runtime};

use crate::error::{CoreError, CoreResult};

/// ファイルツリーで辿れる範囲と、本文の画像を読める範囲。
/// NOTE: Tauri の asset プロトコルは別に許可の一覧を持ち、そちらにも加えないと配信が 403 になる。
#[derive(Default)]
pub struct AssetScope {
    roots: Mutex<Vec<PathBuf>>,
    /// 直下の画像だけを許可し、ファイルツリーからは辿れないようにする（ADR-0006）。
    image_dirs: Mutex<Vec<PathBuf>>,
}

impl AssetScope {
    pub fn allow<R: Runtime>(&self, app: &AppHandle<R>, dir: &Path) {
        remember(&self.roots, dir);
        let _ = app.asset_protocol_scope().allow_directory(dir, true);
    }

    pub fn roots(&self) -> Vec<PathBuf> {
        self.roots.lock().unwrap().clone()
    }

    pub fn resolve(&self, path: &Path) -> CoreResult<PathBuf> {
        resolve_within(&self.roots(), path)
    }

    pub fn resolve_image<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        href: &str,
        base_dir: &str,
    ) -> CoreResult<PathBuf> {
        let image = self.find_image(href, base_dir)?;
        if let Some(dir) = image.path.parent() {
            let _ = app
                .asset_protocol_scope()
                .allow_directory(dir, image.in_root);
        }
        Ok(image.path)
    }

    fn find_image(&self, href: &str, base_dir: &str) -> CoreResult<Image> {
        let candidate = join(href, base_dir)?;
        let mut roots = self.roots();
        roots.push(PathBuf::from(base_dir));

        match resolve_within(&roots, &candidate) {
            Ok(path) => Ok(Image {
                path,
                in_root: true,
            }),
            Err(out) => resolve_in_dirs(&self.image_dirs.lock().unwrap(), &candidate)
                .map(|path| Image {
                    path,
                    in_root: false,
                })
                .map_err(|_| out),
        }
    }

    /// 利用者が明示的に許可する操作のため、スコープ検証を行わない（ADR-0006）。
    /// symlink の解決先を許可するため、canonicalize は必ず通す。
    pub fn allow_image<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        href: &str,
        base_dir: &str,
    ) -> CoreResult<PathBuf> {
        let candidate = join(href, base_dir)?;
        let resolved = dunce::canonicalize(&candidate)
            .map_err(|_| CoreError::NotFound(candidate.display().to_string()))?;
        let dir = resolved
            .parent()
            .filter(|_| resolved.is_file())
            .ok_or_else(|| CoreError::InvalidArgument(resolved.display().to_string()))?;

        remember(&self.image_dirs, dir);
        let _ = app.asset_protocol_scope().allow_directory(dir, false);
        Ok(resolved)
    }
}

struct Image {
    path: PathBuf,
    in_root: bool,
}

fn remember(dirs: &Mutex<Vec<PathBuf>>, dir: &Path) {
    let mut dirs = dirs.lock().unwrap();
    if !dirs.iter().any(|known| known == dir) {
        dirs.push(dir.to_path_buf());
    }
}

/// NOTE: `href` が絶対パスのとき、`join` は `base_dir` を捨てる。
fn join(href: &str, base_dir: &str) -> CoreResult<PathBuf> {
    reject_nul([href])?;
    Ok(Path::new(base_dir).join(href))
}

pub fn reject_nul<S: AsRef<str>>(paths: impl IntoIterator<Item = S>) -> CoreResult<()> {
    if paths.into_iter().any(|p| p.as_ref().contains('\0')) {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    Ok(())
}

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

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-asset-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        dunce::canonicalize(d).unwrap()
    }

    #[test]
    fn an_image_next_to_the_document_is_found_without_being_allowed() {
        let d = temp_dir("base");
        std::fs::write(d.join("a.png"), "").unwrap();

        let image = AssetScope::default()
            .find_image("a.png", &d.to_string_lossy())
            .unwrap();

        assert_eq!(image.path, d.join("a.png"));
        assert!(image.in_root);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn an_image_dir_allows_its_direct_children_only() {
        let d = temp_dir("image-dir");
        let (docs, shared) = (d.join("docs"), d.join("shared"));
        std::fs::create_dir_all(&docs).unwrap();
        std::fs::create_dir_all(shared.join("deep")).unwrap();
        std::fs::write(shared.join("a.png"), "").unwrap();
        std::fs::write(shared.join("deep/b.png"), "").unwrap();
        let scope = AssetScope::default();
        let find = |href: &str| scope.find_image(href, &docs.to_string_lossy());

        assert_eq!(
            find("../shared/a.png").err().map(|e| e.kind()),
            Some(ErrorKind::OutOfScope)
        );

        remember(&scope.image_dirs, &shared);

        assert!(!find("../shared/a.png").unwrap().in_root);
        assert!(find("../shared/deep/b.png").is_err());
        assert!(scope.resolve(&shared.join("a.png")).is_err());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_path_with_nul_is_refused() {
        assert!(AssetScope::default().find_image("a\0.png", "/").is_err());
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
