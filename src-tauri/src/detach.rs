use std::process::{Child, Command, Stdio};

#[cfg(unix)]
use crate::cli::CliArgs;

#[cfg(unix)]
const FOREGROUND_FLAG: &str = "--foreground";

#[cfg(unix)]
pub fn should_detach(args: &CliArgs) -> bool {
    if cfg!(debug_assertions) || args.foreground || args.background {
        return false;
    }
    if args.show_help || args.show_version || args.stdin || args.stdin_file.is_some() {
        return false;
    }
    if args.trace_startup.is_some()
        || args.bench_input.is_some()
        || args.exit_after_trace
        || args.gc_probe
    {
        return false;
    }
    !launched_by_launch_services()
}

/// NOTE: このとき開くファイルは argv ではなく `RunEvent::Opened` で届く（`macos.rs`）。
#[cfg(target_os = "macos")]
fn launched_by_launch_services() -> bool {
    // SAFETY: 引数を取らず、失敗しない。
    unsafe { libc::getppid() == 1 }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn launched_by_launch_services() -> bool {
    false
}

pub fn spawn_self(argv: &[String]) -> std::io::Result<Child> {
    let mut command = Command::new(self_path()?);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;

        command.arg(FOREGROUND_FLAG);
        // SAFETY: `setsid` は async-signal-safe であり、fork の後で呼んでよい。
        unsafe {
            command.pre_exec(|| {
                if libc::setsid() == -1 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
    }
    command
        .args(argv)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

fn self_path() -> std::io::Result<std::path::PathBuf> {
    #[cfg(all(unix, not(target_os = "macos")))]
    if let Some(image) = std::env::var_os("APPIMAGE").filter(|v| !v.is_empty()) {
        return Ok(image.into());
    }
    std::env::current_exe()
}

#[cfg(unix)]
pub fn run() -> i32 {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    match spawn_self(&argv) {
        Ok(_) => 0,
        Err(e) => {
            eprintln!("marxdown: {}: {e}", crate::i18n::text().launch_failed);
            1
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn parsed(list: &[&str]) -> CliArgs {
        let argv: Vec<String> = list.iter().map(|s| (*s).to_owned()).collect();
        crate::cli::parse(&argv, std::path::Path::new("/work"))
    }

    #[test]
    fn keeps_the_process_when_output_or_measurement_is_expected() {
        for list in [
            &["--help"][..],
            &["--version"],
            &["-"],
            &["--stdin-file", "x.md"],
            &["--trace-startup", "out.json", "a.md"],
            &["--bench-input", "out.json", "a.md"],
            &["--exit-after-trace", "a.md"],
            &["--gc-probe", "a.md"],
            &["--background"],
            &["--foreground", "a.md"],
        ] {
            assert!(!should_detach(&parsed(list)), "{list:?}");
        }
    }
}
