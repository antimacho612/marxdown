//! コマンドとイベントで WebView と受け渡す型を、TypeScript として書き出す。

use std::{collections::BTreeMap, path::Path};

use ts_rs::{Config, TypeVisitor, TS};

const HEADER: &str = "// `cargo test` が Rust の型から生成する。手で変更しない。\n";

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
        let body = T::decl(&self.config).replace(", \"", ",\n\"");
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
fn generate() -> String {
    let declarations = declarations![
        crate::about::AppInfo,
        crate::about::BundledFile,
        crate::bootstrap::Bootstrap,
        crate::commands::DiscardChoice,
        crate::commands::EntriesMoved,
        crate::commands::EntriesRemoved,
        crate::commands::Position,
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
        crate::OpenRequest,
        crate::TabArrival,
    ];
    std::iter::once(HEADER.to_owned())
        .chain(declarations.into_values())
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn typescript_bindings_are_up_to_date() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/platform/bindings.ts");
    let expected = generate();
    let current = std::fs::read_to_string(&path).unwrap_or_default();
    if current.replace("\r\n", "\n") == expected {
        return;
    }
    std::fs::write(&path, expected).unwrap();
    panic!("src/platform/bindings.ts を生成し直した。差分をコミットする。");
}
