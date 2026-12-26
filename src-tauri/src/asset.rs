//! 保存先はフロントから受け取らず、設定から読む（ADR-0006）。

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::{CoreError, CoreResult};
use crate::scope;

const ALLOWED: [&str; 5] = ["png", "jpg", "jpeg", "gif", "webp"];

const MAX_BYTES: usize = 20 * 1024 * 1024;

const VAR_FILE_NAME: &str = "${documentFileName}";
const VAR_BASE_NAME: &str = "${documentBaseName}";

pub struct SavedAsset {
    pub relative: String,
    pub absolute: PathBuf,
}

fn normalize_extension(extension: &str) -> CoreResult<String> {
    let lower = extension.trim_start_matches('.').to_ascii_lowercase();
    if ALLOWED.contains(&lower.as_str()) {
        Ok(lower)
    } else {
        Err(CoreError::InvalidArgument(format!(
            "保存できない拡張子: {extension}"
        )))
    }
}

fn unique_name(dir: &Path, stamp: &str, extension: &str) -> CoreResult<PathBuf> {
    let first = dir.join(format!("{stamp}.{extension}"));
    if !first.exists() {
        return Ok(first);
    }
    for n in 2..1000 {
        let candidate = dir.join(format!("{stamp}-{n}.{extension}"));
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err(CoreError::Io("保存先の名前を決められない".into()))
}

/// NOTE: 変数の値も `..` になりうるため、展開した後に検査する。
fn expand_directory(template: &str, file_name: &str, base_name: &str) -> CoreResult<String> {
    if template.contains('\0') {
        return Err(CoreError::InvalidArgument("保存先に NUL が含まれる".into()));
    }
    if template.starts_with(['/', '\\']) {
        return Err(CoreError::InvalidArgument(format!(
            "保存先は相対パスで指定する: {template}"
        )));
    }
    let expanded = template
        .replace(VAR_FILE_NAME, file_name)
        .replace(VAR_BASE_NAME, base_name);

    let mut parts = Vec::new();
    for part in expanded.split(['/', '\\']).map(str::trim) {
        match part {
            "" | "." => {}
            ".." => {
                return Err(CoreError::InvalidArgument(format!(
                    "保存先に .. は使えない: {template}"
                )))
            }
            _ if part.contains(':') => {
                return Err(CoreError::InvalidArgument(format!(
                    "保存先に : は使えない: {template}"
                )))
            }
            _ => parts.push(part),
        }
    }
    Ok(parts.join("/"))
}

fn timestamp() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("paste-{seconds}")
}

pub fn save(
    document_path: &str,
    directory: &str,
    extension: &str,
    data: &[u8],
) -> CoreResult<SavedAsset> {
    if data.is_empty() {
        return Err(CoreError::InvalidArgument("空の画像".into()));
    }
    if data.len() > MAX_BYTES {
        return Err(CoreError::TooLarge {
            path: document_path.to_string(),
            size: data.len() as u64,
        });
    }
    if document_path.contains('\0') {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }

    let extension = normalize_extension(extension)?;

    let document = dunce::canonicalize(document_path)
        .map_err(|_| CoreError::NotFound(document_path.to_string()))?;
    let parent = document
        .parent()
        .ok_or_else(|| CoreError::InvalidArgument("親ディレクトリが無い".into()))?;
    let name = document
        .file_name()
        .ok_or_else(|| CoreError::InvalidArgument("ファイル名が無い".into()))?
        .to_string_lossy()
        .to_string();
    let base_name = document
        .file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_else(|| name.clone());

    let dir_name = expand_directory(directory, &name, &base_name)?;
    let dir = parent.join(&dir_name);
    fs::create_dir_all(&dir).map_err(|e| CoreError::Io(e.to_string()))?;

    // 親が symlink の場合に別の場所へ書き込まないよう、作成後に解決し直して検証する。
    let resolved_dir =
        dunce::canonicalize(&dir).map_err(|_| CoreError::NotFound(dir.display().to_string()))?;
    if !scope::is_within(parent, &resolved_dir) {
        return Err(CoreError::OutOfScope(resolved_dir.display().to_string()));
    }

    let target = unique_name(&resolved_dir, &timestamp(), &extension)?;
    fs::write(&target, data).map_err(|e| CoreError::Io(e.to_string()))?;

    let file_name = target
        .file_name()
        .ok_or_else(|| CoreError::Io("保存先の名前を取得できない".into()))?
        .to_string_lossy()
        .to_string();

    Ok(SavedAsset {
        // NOTE: Windows の `\` は Markdown のエスケープと衝突する。
        relative: if dir_name.is_empty() {
            file_name
        } else {
            format!("{dir_name}/{file_name}")
        },
        absolute: target,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::DEFAULT_EDITOR_PASTE_IMAGE_DIRECTORY as DEFAULT;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("marxdown-asset-{}-{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("一時ディレクトリ");
        dir
    }

    fn temp_document(tag: &str) -> PathBuf {
        let path = temp_dir(tag).join("spec.md");
        fs::write(&path, "# 見出し\n").expect("書き込み");
        path
    }

    #[test]
    fn saves_next_to_the_document() {
        let document = temp_document("next-to");
        let saved = save(&document.to_string_lossy(), DEFAULT, "png", &[1, 2, 3]).expect("保存");

        assert!(saved.relative.starts_with("spec.md.assets/"));
        assert!(saved.relative.ends_with(".png"));
        assert_eq!(fs::read(&saved.absolute).expect("読み込み"), vec![1, 2, 3]);
    }

    #[test]
    fn the_relative_path_uses_forward_slashes() {
        let document = temp_document("slashes");
        let saved = save(&document.to_string_lossy(), DEFAULT, "png", &[1]).expect("保存");
        assert!(!saved.relative.contains('\\'));
    }

    #[test]
    fn does_not_overwrite_an_existing_file() {
        let document = temp_document("overwrite");
        let first = save(&document.to_string_lossy(), DEFAULT, "png", &[1]).expect("1 枚目");
        let second = save(&document.to_string_lossy(), DEFAULT, "png", &[2]).expect("2 枚目");

        assert_ne!(first.relative, second.relative);
        assert_eq!(fs::read(&first.absolute).expect("読み込み"), vec![1]);
        assert_eq!(fs::read(&second.absolute).expect("読み込み"), vec![2]);
    }

    #[test]
    fn rejects_an_extension_outside_the_list() {
        let document = temp_document("extension");
        // `svg` は実行可能なマークアップを含められるため通さない。
        assert!(save(&document.to_string_lossy(), DEFAULT, "svg", &[1]).is_err());
        assert!(save(&document.to_string_lossy(), DEFAULT, "exe", &[1]).is_err());
    }

    #[test]
    fn accepts_an_extension_with_a_dot_and_uppercase() {
        let document = temp_document("uppercase");
        assert!(save(&document.to_string_lossy(), DEFAULT, ".PNG", &[1]).is_ok());
    }

    #[test]
    fn rejects_an_empty_image() {
        let document = temp_document("empty");
        assert!(save(&document.to_string_lossy(), DEFAULT, "png", &[]).is_err());
    }

    #[test]
    fn rejects_an_image_over_the_limit() {
        let document = temp_document("too-large");
        let data = vec![0_u8; MAX_BYTES + 1];
        assert!(save(&document.to_string_lossy(), DEFAULT, "png", &data).is_err());
    }

    #[test]
    fn rejects_a_document_that_does_not_exist() {
        assert!(save("/does/not/exist.md", DEFAULT, "png", &[1]).is_err());
    }

    #[test]
    fn the_directory_keeps_the_full_file_name() {
        let dir = temp_dir("full-name");
        let md = dir.join("spec.md");
        let txt = dir.join("spec.txt");
        fs::write(&md, "a").expect("書き込み");
        fs::write(&txt, "a").expect("書き込み");

        let from_md = save(&md.to_string_lossy(), DEFAULT, "png", &[1]).expect("md");
        let from_txt = save(&txt.to_string_lossy(), DEFAULT, "png", &[2]).expect("txt");

        assert!(from_md.relative.starts_with("spec.md.assets/"));
        assert!(from_txt.relative.starts_with("spec.txt.assets/"));
    }

    #[test]
    fn the_directory_follows_the_setting() {
        let document = temp_document("custom");
        let saved = save(
            &document.to_string_lossy(),
            "images/${documentBaseName}",
            "png",
            &[1],
        )
        .expect("保存");

        assert!(saved.relative.starts_with("images/spec/"));
        assert!(saved
            .absolute
            .starts_with(dunce::canonicalize(document.parent().unwrap()).unwrap()));
    }

    #[test]
    fn an_empty_directory_saves_next_to_the_document() {
        let document = temp_document("same-dir");
        let saved = save(&document.to_string_lossy(), "", "png", &[1]).expect("保存");

        assert!(!saved.relative.contains('/'));
        assert_eq!(
            saved.absolute.parent(),
            dunce::canonicalize(document.parent().unwrap())
                .ok()
                .as_deref()
        );
    }

    #[test]
    fn backslashes_and_dots_are_normalized() {
        assert_eq!(
            expand_directory(r"./assets\${documentFileName}/", "a.md", "a").unwrap(),
            "assets/a.md"
        );
        assert_eq!(expand_directory(".", "a.md", "a").unwrap(), "");
    }

    #[test]
    fn a_directory_outside_the_document_is_rejected() {
        for template in [
            "../images",
            "a/../../b",
            "/tmp/images",
            r"\\server\share",
            "C:/images",
            "C:images",
        ] {
            assert!(
                expand_directory(template, "a.md", "a").is_err(),
                "{template}"
            );
        }
        let document = temp_document("escape");
        assert!(save(&document.to_string_lossy(), "../images", "png", &[1]).is_err());
    }

    #[test]
    fn a_variable_that_expands_to_dot_dot_is_rejected() {
        assert!(expand_directory("${documentBaseName}", "...", "..").is_err());
    }
}
