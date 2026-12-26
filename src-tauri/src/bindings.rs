//! コマンドとイベントで WebView と受け渡す型と、設定の表を、TypeScript として書き出す。

use std::{collections::BTreeMap, path::Path};

use ts_rs::{Config, TypeVisitor, TS};

const HEADER: &str = "// `cargo test` が Rust の定義から生成する。手で変更しない。\n";

struct Declarations {
    config: Config,
    found: BTreeMap<String, String>,
}

impl TypeVisitor for Declarations {
    fn visit<T: TS + 'static + ?Sized>(&mut self) {
        if T::output_path().is_none() {
            return;
        }
        let name = T::ident(&self.config);
        if self.found.contains_key(&name) {
            return;
        }
        let docs = T::docs().unwrap_or_default();
        // 設定を 1 つ増やしたときの差分が 1 行になるよう、引用符の付くキーの前で改行する。
        let body = T::decl(&self.config)
            .replace(", \"", ",\n\"")
            .replace(", \n", ",\n");
        let declaration = format!("{docs}export {body}\n");
        self.found.insert(name, declaration);
        T::visit_dependencies(self);
    }
}

macro_rules! declarations {
    ($($root:ty),+ $(,)?) => {{
        let mut all = Declarations {
            config: Config::new().with_large_int("number"),
            found: BTreeMap::new(),
        };
        $(all.visit::<$root>();)+
        all.found
    }};
}

/// ここから辿れる型も書き出すため、コマンドとイベントが直接受け渡す型だけを並べる。
fn types() -> String {
    let declarations = declarations![
        crate::about::AppInfo,
        crate::about::BundledFile,
        crate::bootstrap::Bootstrap,
        crate::dialog::DiscardChoice,
        crate::commands::explorer::EntriesMoved,
        crate::commands::explorer::EntriesRemoved,
        crate::commands::windows::Position,
        crate::dir::DirEntry,
        crate::dir::DirTree,
        crate::dir::FileList,
        crate::document::DocumentMeta,
        crate::document::DocumentPayload,
        crate::document::SaveResult,
        crate::document::WriteRequest,
        crate::error::ErrorPayload<'static>,
        crate::marp_themes::MarpThemes,
        crate::settings::SettingsLoad,
        crate::tab_drag::GhostColors,
        crate::trace::Mark,
        crate::update::InstallRefusal,
        crate::update::UpdateInfo,
        crate::watch::FileChange,
        crate::launch::OpenRequest,
        crate::transfer::TabArrival,
    ];
    declarations.into_values().collect::<Vec<_>>().join("\n")
}

fn assert_up_to_date(path: &Path, generated: &str) {
    let expected = format!("{HEADER}\n{generated}");
    let current = std::fs::read_to_string(path).unwrap_or_default();
    if current.replace("\r\n", "\n") == expected {
        return;
    }
    std::fs::write(path, expected).unwrap();
    panic!("{} を生成し直した。差分をコミットする。", path.display());
}

#[test]
fn typescript_types_are_up_to_date() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    assert_up_to_date(&root.join("../src/platform/bindings.ts"), &types());
}

#[test]
fn settings_table_is_up_to_date() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let table = crate::settings::table::typescript();
    assert_up_to_date(&root.join("../src/platform/settings-table.ts"), &table);
}
