use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{CoreError, CoreResult};
use crate::glob::PatternSet;
use crate::scope;

const EXCLUDED: [&str; 1] = ["node_modules"];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub dir: bool,
}

fn is_visible(name: &str) -> bool {
    !name.starts_with('.') && !EXCLUDED.contains(&name)
}

/// 隠しファイルと `node_modules` は、設定を空にしても除外する。
#[derive(Debug, Clone, Default)]
pub struct Exclude {
    patterns: PatternSet,
    base: Option<PathBuf>,
}

impl Exclude {
    pub fn new(patterns: &[String], base: Option<&Path>) -> Self {
        Self {
            patterns: PatternSet::new(patterns),
            base: base.map(Path::to_path_buf),
        }
    }

    fn hides(&self, dir: &Path, name: &str) -> bool {
        if self.patterns.is_empty() {
            return false;
        }
        let relative = match self
            .base
            .as_deref()
            .and_then(|base| dir.strip_prefix(base).ok())
        {
            Some(prefix) => prefix.join(name),
            None => PathBuf::from(name),
        };
        self.patterns.matches(&relative)
    }
}

fn by_kind_then_name(a: (bool, &str), b: (bool, &str)) -> std::cmp::Ordering {
    b.0.cmp(&a.0)
        .then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase()))
}

fn sort_entries(entries: &mut [DirEntry]) {
    entries.sort_by(|a, b| by_kind_then_name((a.dir, a.name.as_str()), (b.dir, b.name.as_str())));
}

pub fn list(roots: &[PathBuf], path: &Path, exclude: &Exclude) -> CoreResult<Vec<DirEntry>> {
    let resolved = scope::resolve_within(roots, path)?;
    if !resolved.is_dir() {
        return Err(CoreError::NotFound(resolved.display().to_string()));
    }

    let read = std::fs::read_dir(&resolved).map_err(CoreError::from)?;

    let mut entries = Vec::new();
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if !is_visible(&name) || exclude.hides(&resolved, &name) {
            continue;
        }
        let Ok(kind) = item.file_type() else {
            continue;
        };
        entries.push(DirEntry {
            name,
            path: item.path().display().to_string(),
            dir: kind.is_dir(),
        });
    }

    sort_entries(&mut entries);
    Ok(entries)
}

/// あいまい検索が扱いきれる件数に抑える。
const MAX_FILES: usize = 5000;

const MAX_DEPTH: usize = 16;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FileList {
    pub files: Vec<String>,
    pub truncated: bool,
}

/// Markdown の判定を 1 か所に保つため、拡張子はフロントから受け取る（`lib/path.ts`）。
pub fn list_files(
    roots: &[PathBuf],
    root: &Path,
    extensions: &[String],
    exclude: &Exclude,
) -> CoreResult<FileList> {
    let resolved = scope::resolve_within(roots, root)?;
    if !resolved.is_dir() {
        return Err(CoreError::NotFound(resolved.display().to_string()));
    }

    let wanted: Vec<String> = extensions
        .iter()
        .map(|ext| ext.trim_start_matches('.').to_lowercase())
        .filter(|ext| !ext.is_empty())
        .collect();

    let mut files = Vec::new();
    let mut truncated = false;
    collect(&resolved, &wanted, exclude, 0, &mut files, &mut truncated);

    files.sort();
    Ok(FileList { files, truncated })
}

fn collect(
    dir: &Path,
    extensions: &[String],
    exclude: &Exclude,
    depth: usize,
    files: &mut Vec<String>,
    truncated: &mut bool,
) {
    if depth > MAX_DEPTH {
        *truncated = true;
        return;
    }
    let Ok(read) = std::fs::read_dir(dir) else {
        return;
    };

    let mut dirs = Vec::new();
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if !is_visible(&name) || exclude.hides(dir, &name) {
            continue;
        }
        let Ok(kind) = item.file_type() else {
            continue;
        };
        if kind.is_symlink() {
            continue;
        }

        if kind.is_dir() {
            dirs.push(item.path());
        } else if has_extension(&name, extensions) {
            if files.len() >= MAX_FILES {
                *truncated = true;
                return;
            }
            files.push(item.path().display().to_string());
        }
    }

    for child in dirs {
        if files.len() >= MAX_FILES {
            *truncated = true;
            return;
        }
        collect(&child, extensions, exclude, depth + 1, files, truncated);
    }
}

fn has_extension(name: &str, extensions: &[String]) -> bool {
    let Some((_, ext)) = name.rsplit_once('.') else {
        return false;
    };
    let ext = ext.to_lowercase();
    extensions.contains(&ext)
}

/// 本文へ貼り付けて読める深さに抑える。
const MAX_TREE_DEPTH: usize = 8;

const MAX_TREE_ENTRIES: usize = 1000;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TreeNode {
    pub name: String,
    pub dir: bool,
    pub children: Vec<TreeNode>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DirTree {
    pub name: String,
    pub nodes: Vec<TreeNode>,
    pub truncated: bool,
}

pub fn tree(roots: &[PathBuf], root: &Path, exclude: &Exclude) -> CoreResult<DirTree> {
    let resolved = scope::resolve_within(roots, root)?;
    if !resolved.is_dir() {
        return Err(CoreError::NotFound(resolved.display().to_string()));
    }

    let name = resolved
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| resolved.display().to_string());

    let mut count = 0;
    let mut truncated = false;
    let nodes = walk(&resolved, exclude, 0, &mut count, &mut truncated);

    Ok(DirTree {
        name,
        nodes,
        truncated,
    })
}

fn walk(
    dir: &Path,
    exclude: &Exclude,
    depth: usize,
    count: &mut usize,
    truncated: &mut bool,
) -> Vec<TreeNode> {
    let Ok(read) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut items = Vec::new();
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if !is_visible(&name) || exclude.hides(dir, &name) {
            continue;
        }
        let Ok(kind) = item.file_type() else {
            continue;
        };
        // NOTE: `file_type` はリンク自体の種別を返す。
        // リンク先が親を指すと終わらないため、辿らない。
        items.push((name, kind.is_dir(), item.path()));
    }
    items.sort_by(|a, b| by_kind_then_name((a.1, a.0.as_str()), (b.1, b.0.as_str())));

    let mut nodes = Vec::new();
    for (name, dir, path) in items {
        if *count >= MAX_TREE_ENTRIES {
            *truncated = true;
            break;
        }
        *count += 1;

        let children = if !dir {
            Vec::new()
        } else if depth + 1 < MAX_TREE_DEPTH {
            walk(&path, exclude, depth + 1, count, truncated)
        } else {
            if has_visible_child(&path, exclude) {
                *truncated = true;
            }
            Vec::new()
        };

        nodes.push(TreeNode {
            name,
            dir,
            children,
        });
    }

    nodes
}

fn has_visible_child(dir: &Path, exclude: &Exclude) -> bool {
    let Ok(read) = std::fs::read_dir(dir) else {
        return false;
    };
    read.flatten().any(|item| {
        let name = item.file_name().to_string_lossy().to_string();
        is_visible(&name) && !exclude.hides(dir, &name)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(name: &str, dir: bool) -> DirEntry {
        DirEntry {
            name: name.into(),
            path: name.into(),
            dir,
        }
    }

    #[test]
    fn hidden_and_noisy_directories_are_excluded() {
        assert!(is_visible("README.md"));
        assert!(!is_visible(".git"));
        assert!(!is_visible(".env"));
        assert!(!is_visible("node_modules"));
    }

    #[test]
    fn directories_come_first_then_names_ignoring_case() {
        let mut entries = vec![
            entry("readme.md", false),
            entry("Zebra", true),
            entry("api.md", false),
            entry("docs", true),
        ];
        sort_entries(&mut entries);

        let names: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["docs", "Zebra", "api.md", "readme.md"]);
    }

    #[test]
    fn listing_outside_the_roots_is_rejected() {
        let dir = std::env::temp_dir();
        let roots = vec![dir.join("marxdown-scope-test-root")];
        let error = list(&roots, &dir, &Exclude::default()).unwrap_err();

        assert!(matches!(error, CoreError::OutOfScope(_)));
    }

    #[test]
    fn listing_returns_the_entries_of_one_level() {
        let base = std::env::temp_dir().join("marxdown-dir-test");
        let nested = base.join("docs");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::write(base.join("a.md"), "# a").unwrap();
        std::fs::write(nested.join("b.md"), "# b").unwrap();

        let entries = list(std::slice::from_ref(&base), &base, &Exclude::default()).unwrap();
        let names: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();

        assert_eq!(names, vec!["docs", "a.md"]);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn extensions_are_matched_ignoring_case_and_leading_dot() {
        let wanted = vec!["md".to_string(), "markdown".to_string()];
        assert!(has_extension("README.MD", &wanted));
        assert!(has_extension("a.markdown", &wanted));
        assert!(!has_extension("a.txt", &wanted));
        assert!(!has_extension("Makefile", &wanted));
    }

    #[test]
    fn files_are_collected_recursively_and_filtered_by_extension() {
        let base = std::env::temp_dir().join("marxdown-files-test");
        let _ = std::fs::remove_dir_all(&base);
        let nested = base.join("docs").join("adr");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::create_dir_all(base.join("node_modules")).unwrap();
        std::fs::create_dir_all(base.join(".git")).unwrap();
        std::fs::write(base.join("a.md"), "").unwrap();
        std::fs::write(base.join("notes.txt"), "").unwrap();
        std::fs::write(nested.join("b.MD"), "").unwrap();
        std::fs::write(base.join("node_modules").join("c.md"), "").unwrap();
        std::fs::write(base.join(".git").join("d.md"), "").unwrap();

        let list = list_files(
            std::slice::from_ref(&base),
            &base,
            &["md".to_string()],
            &Exclude::default(),
        )
        .unwrap();
        let names: Vec<String> = list
            .files
            .iter()
            .map(|path| {
                Path::new(path)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .to_string()
            })
            .collect();

        assert_eq!(names, vec!["a.md", "b.MD"]);
        assert!(!list.truncated);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn user_patterns_hide_entries_relative_to_the_base() {
        let base = std::env::temp_dir().join("marxdown-dir-exclude-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("docs").join("generated")).unwrap();
        std::fs::create_dir_all(base.join("docs").join("dist")).unwrap();
        std::fs::create_dir_all(base.join("dist")).unwrap();
        std::fs::write(base.join("a.md"), "").unwrap();
        std::fs::write(base.join("scratch.tmp"), "").unwrap();

        let root = dunce::canonicalize(&base).unwrap();
        let exclude = Exclude::new(
            &["dist".to_string(), "docs/generated".into(), "*.tmp".into()],
            Some(&root),
        );

        let top = list(std::slice::from_ref(&base), &base, &exclude).unwrap();
        let names: Vec<&str> = top.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["docs", "a.md"]);

        let docs = list(std::slice::from_ref(&base), &base.join("docs"), &exclude).unwrap();
        let names: Vec<&str> = docs.iter().map(|e| e.name.as_str()).collect();
        assert!(
            names.is_empty(),
            "`dist` はどの階層でも、`docs/generated` は基点からの位置で落ちる: {names:?}"
        );

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn user_patterns_also_prune_the_recursive_walk() {
        let base = std::env::temp_dir().join("marxdown-files-exclude-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("dist")).unwrap();
        std::fs::create_dir_all(base.join("docs")).unwrap();
        std::fs::write(base.join("a.md"), "").unwrap();
        std::fs::write(base.join("dist").join("b.md"), "").unwrap();
        std::fs::write(base.join("docs").join("c.md"), "").unwrap();

        let root = dunce::canonicalize(&base).unwrap();
        let exclude = Exclude::new(&["dist".to_string()], Some(&root));

        let found = list_files(
            std::slice::from_ref(&base),
            &base,
            &["md".to_string()],
            &exclude,
        )
        .unwrap();
        let names: Vec<String> = found
            .files
            .iter()
            .map(|path| {
                Path::new(path)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .to_string()
            })
            .collect();

        assert_eq!(names, vec!["a.md", "c.md"]);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn without_a_base_only_the_name_is_matched() {
        let exclude = Exclude::new(&["dist".to_string(), "docs/generated".into()], None);

        assert!(exclude.hides(Path::new("/anywhere"), "dist"));
        assert!(!exclude.hides(Path::new("/anywhere/docs"), "generated"));
    }

    #[test]
    fn collecting_stops_at_the_limit() {
        let base = std::env::temp_dir().join("marxdown-files-limit-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();

        let mut files = Vec::new();
        let mut truncated = false;
        collect(
            &base,
            &["md".to_string()],
            &Exclude::default(),
            MAX_DEPTH + 1,
            &mut files,
            &mut truncated,
        );

        assert!(files.is_empty());
        assert!(truncated);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn collecting_outside_the_roots_is_rejected() {
        let dir = std::env::temp_dir();
        let roots = vec![dir.join("marxdown-scope-test-root")];
        let error = list_files(&roots, &dir, &["md".to_string()], &Exclude::default()).unwrap_err();

        assert!(matches!(error, CoreError::OutOfScope(_)));
    }

    #[test]
    fn tree_returns_children_in_display_order() {
        let base = std::env::temp_dir().join("marxdown-tree-test");
        let _ = std::fs::remove_dir_all(&base);
        let nested = base.join("docs");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::create_dir_all(base.join("node_modules")).unwrap();
        std::fs::create_dir_all(base.join(".git")).unwrap();
        std::fs::write(base.join("README.md"), "").unwrap();
        std::fs::write(nested.join("a.md"), "").unwrap();

        let result = tree(std::slice::from_ref(&base), &base, &Exclude::default()).unwrap();

        assert_eq!(result.name, "marxdown-tree-test");
        assert!(!result.truncated);

        let names: Vec<&str> = result.nodes.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, vec!["docs", "README.md"]);
        assert_eq!(result.nodes[0].children.len(), 1);
        assert_eq!(result.nodes[0].children[0].name, "a.md");
        assert!(result.nodes[1].children.is_empty());

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn tree_follows_the_user_exclude() {
        let base = std::env::temp_dir().join("marxdown-tree-exclude-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("dist")).unwrap();
        std::fs::create_dir_all(base.join("docs")).unwrap();
        std::fs::write(base.join("dist").join("a.md"), "").unwrap();
        std::fs::write(base.join("docs").join("b.md"), "").unwrap();
        let resolved = dunce::canonicalize(&base).unwrap();
        let exclude = Exclude::new(&["dist".to_string()], Some(&resolved));

        let result = tree(std::slice::from_ref(&base), &base, &exclude).unwrap();

        let names: Vec<&str> = result.nodes.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, vec!["docs"]);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn tree_stops_at_the_depth_limit() {
        let base = std::env::temp_dir().join("marxdown-tree-depth-test");
        let _ = std::fs::remove_dir_all(&base);
        let mut deep = base.clone();
        for _ in 0..=MAX_TREE_DEPTH {
            deep = deep.join("d");
        }
        std::fs::create_dir_all(&deep).unwrap();

        let result = tree(std::slice::from_ref(&base), &base, &Exclude::default()).unwrap();

        assert!(result.truncated);

        let mut node = &result.nodes[0];
        let mut depth = 1;
        while let Some(child) = node.children.first() {
            node = child;
            depth += 1;
        }
        assert_eq!(depth, MAX_TREE_DEPTH);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn walking_stops_at_the_entry_limit() {
        let base = std::env::temp_dir().join("marxdown-tree-limit-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("a.md"), "").unwrap();

        let mut count = MAX_TREE_ENTRIES;
        let mut truncated = false;
        let nodes = walk(&base, &Exclude::default(), 0, &mut count, &mut truncated);

        assert!(nodes.is_empty());
        assert!(truncated);

        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn walking_outside_the_roots_is_rejected() {
        let dir = std::env::temp_dir();
        let roots = vec![dir.join("marxdown-scope-test-root")];
        let error = tree(&roots, &dir, &Exclude::default()).unwrap_err();

        assert!(matches!(error, CoreError::OutOfScope(_)));
    }
}
