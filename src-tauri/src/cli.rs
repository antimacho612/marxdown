//! ウィンドウ生成より前にパスを確定させる必要があるため、Tauri の CLI プラグインを使わない。

use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum ViewMode {
    Preview,
    Edit,
    Split,
    Wysiwyg,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PathOp {
    Add,
    Remove,
}

#[derive(Debug, Clone, Default)]
pub struct CliArgs {
    pub paths: Vec<PathBuf>,
    pub mode: Option<ViewMode>,
    /// `nul` / `/dev/null` は「計測するが書き出さない」を表す。
    pub trace_startup: Option<PathBuf>,
    pub exit_after_trace: bool,
    pub bench_input: Option<PathBuf>,
    pub gc_probe: bool,
    pub path_op: Option<PathOp>,
    pub stdin: bool,
    /// NOTE: 読んだ後に消すため、一時ディレクトリ直下以外は `stdin::take` が拒否する。
    pub stdin_file: Option<PathBuf>,
    pub foreground: bool,
    pub background: bool,
    pub show_help: bool,
    pub show_version: bool,
    pub unknown: Vec<String>,
}

/// 計測用とインストーラ用の引数は、解析するがヘルプには載せない。
pub const HELP_JA: &str = "\
marxdown — Markdown ビューアー＆エディター

使い方:
    marxdown [オプション] [ファイル|フォルダー]...
    <コマンド> | marxdown [オプション] -

引数:
    -                      標準入力の内容を無題の文書として開く

オプション:
    -m, --mode <モード>    表示モードを指定して開く: preview | edit | split | wysiwyg
        --background       ウィンドウを表示せず、タスクトレイで起動する
    -h, --help             このヘルプを表示する
    -V, --version          バージョンを表示する
";

pub const HELP_EN: &str = "\
marxdown — Markdown viewer & editor

Usage:
    marxdown [options] [file|folder]...
    <command> | marxdown [options] -

Arguments:
    -                      Open standard input as an untitled document

Options:
    -m, --mode <mode>      Open in the given view mode: preview | edit | split | wysiwyg
        --background       Start in the system tray without showing a window
    -h, --help             Show this help
    -V, --version          Show the version
";

/// 単一インスタンスの argv 転送では、`cwd` に 2 番目のプロセスのものを渡す（ADR-0004）。
pub fn parse(argv: &[String], cwd: &Path) -> CliArgs {
    let mut args = CliArgs::default();
    let mut i = 0;
    let mut only_paths = false;

    while i < argv.len() {
        let arg = argv[i].as_str();
        i += 1;

        if only_paths {
            args.paths.push(resolve(cwd, arg));
            continue;
        }

        let (key, inline) = match arg.split_once('=') {
            Some((k, v)) if k.starts_with("--") => (k, Some(v.to_string())),
            _ => (arg, None),
        };

        macro_rules! take_value {
            ($name:literal) => {{
                if let Some(v) = inline.clone() {
                    Some(v)
                } else if i < argv.len() {
                    let v = argv[i].clone();
                    i += 1;
                    Some(v)
                } else {
                    args.unknown.push($name.to_string());
                    None
                }
            }};
        }

        match key {
            "--" => only_paths = true,
            "-" => args.stdin = true,
            "-h" | "--help" => args.show_help = true,
            "-V" | "--version" => args.show_version = true,
            "--exit-after-trace" => args.exit_after_trace = true,
            "--gc-probe" => args.gc_probe = true,
            "--background" => args.background = true,
            "--foreground" => args.foreground = true,
            "--add-to-path" => args.path_op = Some(PathOp::Add),
            "--remove-from-path" => args.path_op = Some(PathOp::Remove),
            "-m" | "--mode" => {
                if let Some(v) = take_value!("--mode") {
                    match v.as_str() {
                        "preview" => args.mode = Some(ViewMode::Preview),
                        "edit" => args.mode = Some(ViewMode::Edit),
                        "split" => args.mode = Some(ViewMode::Split),
                        "wysiwyg" => args.mode = Some(ViewMode::Wysiwyg),
                        other => args.unknown.push(format!("--mode {other}")),
                    }
                }
            }
            "--trace-startup" => {
                if let Some(v) = take_value!("--trace-startup") {
                    args.trace_startup = Some(resolve(cwd, &v));
                }
            }
            "--stdin-file" => {
                if let Some(v) = take_value!("--stdin-file") {
                    args.stdin_file = Some(resolve(cwd, &v));
                }
            }
            "--bench-input" => {
                if let Some(v) = take_value!("--bench-input") {
                    args.bench_input = Some(resolve(cwd, &v));
                }
            }
            // `-psn_<番号>` は古い macOS が Finder からの起動で付ける。
            other
                if other.starts_with("--webview")
                    || other.starts_with("--wv2")
                    || other.starts_with("-psn_") => {}
            other if other.starts_with('-') && other.len() > 1 => {
                args.unknown.push(other.to_string());
            }
            path => args.paths.push(resolve(cwd, path)),
        }
    }

    args
}

pub fn parse_process_args() -> CliArgs {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    parse(&argv, &cwd)
}

/// 存在しないパス（新規作成）も受け付け、I/O を避けるため、ここでは `canonicalize` しない。
fn resolve(cwd: &Path, raw: &str) -> PathBuf {
    let p = Path::new(raw);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        cwd.join(p)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cwd() -> PathBuf {
        if cfg!(windows) {
            PathBuf::from(r"C:\work")
        } else {
            PathBuf::from("/work")
        }
    }

    fn args(list: &[&str]) -> CliArgs {
        let v: Vec<String> = list.iter().map(|s| (*s).to_string()).collect();
        parse(&v, &cwd())
    }

    #[test]
    fn the_gc_probe_is_opt_in() {
        assert!(!args(&["a.md"]).gc_probe, "既定では expose-gc を渡さない");
        assert!(args(&["--gc-probe", "a.md"]).gc_probe);
    }

    #[test]
    fn a_lone_dash_reads_stdin() {
        let a = args(&["-m", "edit", "-"]);
        assert!(a.stdin);
        assert!(a.paths.is_empty(), "`-` はパスとして扱わない");
        assert!(a.unknown.is_empty());
    }

    #[test]
    fn a_dash_after_double_dash_is_a_file_name() {
        let a = args(&["--", "-"]);
        assert!(!a.stdin);
        assert_eq!(a.paths, vec![cwd().join("-")]);
    }

    #[test]
    fn parses_stdin_file() {
        let a = args(&["--stdin-file", "x.md"]);
        assert_eq!(a.stdin_file, Some(cwd().join("x.md")));
        assert!(a.paths.is_empty());
    }

    #[test]
    fn resolves_relative_path_against_cwd() {
        let a = args(&["README.md"]);
        assert_eq!(a.paths, vec![cwd().join("README.md")]);
    }

    #[test]
    fn keeps_absolute_path_as_is() {
        let abs = if cfg!(windows) {
            r"C:\other\a.md"
        } else {
            "/other/a.md"
        };
        let a = args(&[abs]);
        assert_eq!(a.paths, vec![PathBuf::from(abs)]);
    }

    #[test]
    fn accepts_multiple_paths() {
        let a = args(&["a.md", "b.md", "c.md"]);
        assert_eq!(a.paths.len(), 3);
    }

    #[test]
    fn parses_mode() {
        assert_eq!(args(&["--mode", "split"]).mode, Some(ViewMode::Split));
        assert_eq!(args(&["--mode", "wysiwyg"]).mode, Some(ViewMode::Wysiwyg));
        assert_eq!(args(&["--mode=edit"]).mode, Some(ViewMode::Edit));
        assert_eq!(args(&["-m", "preview"]).mode, Some(ViewMode::Preview));
    }

    #[test]
    fn invalid_mode_goes_to_unknown() {
        let a = args(&["--mode", "slides"]);
        assert_eq!(a.mode, None);
        assert_eq!(a.unknown.len(), 1);
    }

    #[test]
    fn retired_new_window_flag_is_unknown() {
        let a = args(&["-n", "--new-window", "a.md"]);
        assert_eq!(
            a.unknown,
            vec!["-n".to_string(), "--new-window".to_string()]
        );
        assert_eq!(a.paths, vec![cwd().join("a.md")]);
    }

    #[test]
    fn resolves_trace_output_against_cwd() {
        let a = args(&["--trace-startup", "out.json", "a.md"]);
        assert_eq!(a.trace_startup, Some(cwd().join("out.json")));
        assert_eq!(a.paths, vec![cwd().join("a.md")]);
    }

    #[test]
    fn the_input_bench_is_opt_in_and_resolves_its_output() {
        assert!(args(&["a.md"]).bench_input.is_none());

        let a = args(&["--bench-input", "out.json", "a.md"]);
        assert_eq!(a.bench_input, Some(cwd().join("out.json")));
        assert_eq!(a.paths, vec![cwd().join("a.md")]);
        assert!(a.unknown.is_empty());
    }

    #[test]
    fn retired_spike_flags_are_no_longer_recognized() {
        let a = args(&[
            "--spike-bootstrap=invoke",
            "--spike-paint=bulk",
            "--spike-render=dom",
            "--spike-parse=main",
        ]);
        assert_eq!(a.unknown.len(), 4, "撤去したフラグは未知の引数として扱う");
        assert!(a.paths.is_empty());
    }

    #[test]
    fn parses_path_operations_for_the_installer() {
        assert_eq!(args(&["a.md"]).path_op, None);

        let a = args(&["--add-to-path"]);
        assert_eq!(a.path_op, Some(PathOp::Add));
        assert!(a.paths.is_empty());
        assert!(a.unknown.is_empty());

        assert_eq!(args(&["--remove-from-path"]).path_op, Some(PathOp::Remove));
    }

    #[test]
    fn the_foreground_flag_is_opt_in() {
        assert!(!args(&["a.md"]).foreground);
        let a = args(&["--foreground", "a.md"]);
        assert!(a.foreground);
        assert_eq!(a.paths, vec![cwd().join("a.md")]);
        assert!(a.unknown.is_empty());
    }

    #[test]
    fn the_process_serial_number_is_ignored() {
        let a = args(&["-psn_0_12345", "a.md"]);
        assert!(a.unknown.is_empty());
        assert_eq!(a.paths, vec![cwd().join("a.md")]);
    }

    #[test]
    fn double_dash_makes_everything_a_path() {
        let a = args(&["--", "--mode", "-n"]);
        assert_eq!(a.paths.len(), 2);
        assert_eq!(a.mode, None);
        assert!(a.unknown.is_empty());
    }

    #[test]
    fn unknown_flag_is_not_a_path() {
        let a = args(&["--nope", "a.md"]);
        assert_eq!(a.paths, vec![cwd().join("a.md")]);
        assert_eq!(a.unknown, vec!["--nope".to_string()]);
    }
}
