mod about;
pub mod asset;
mod autostart;
#[cfg(test)]
mod bindings;
mod bootstrap;
pub mod cli;
pub mod close;
mod commands;
mod detach;
mod dialog;
pub mod dir;
mod document;
pub mod drag_ghost;
pub mod error;
mod export;
pub mod fsops;
pub mod glob;
pub mod i18n;
mod launch;
#[cfg(target_os = "macos")]
mod macos;
pub mod marp_themes;
pub mod path_env;
pub mod scope;
pub mod settings;
pub mod snap_layouts;
mod stdin;
pub mod store;
pub mod tab_drag;
pub mod themes;
pub mod trace;
mod transfer;
pub mod tray;
pub mod update;
pub mod watch;
pub mod webview;
pub mod window;
mod windows;

use std::time::Instant;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // NOTE: T0 の計測点のため、これより前に処理を置かない。
    let t0 = Instant::now();

    let args = cli::parse_process_args();

    if args.show_help {
        println!("{}", i18n::text().help);
        return;
    }
    if args.show_version {
        println!("marxdown {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    if let Some(op) = args.path_op {
        std::process::exit(path_env::run(op));
    }
    if args.stdin {
        let argv: Vec<String> = std::env::args().skip(1).collect();
        std::process::exit(stdin::run(&argv));
    }
    #[cfg(unix)]
    if detach::should_detach(&args) {
        std::process::exit(detach::run());
    }

    // NOTE: WebView2 は環境変数を初期化時に読むため、ウィンドウ生成より前に設定する。
    if args.gc_probe {
        std::env::set_var(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--js-flags=--expose-gc",
        );
        eprintln!("[marxdown] --gc-probe: DevTools のコンソールで gc() を呼べます");
    }

    let mut trace = trace::Trace::start(t0);
    trace.configure(args.trace_startup.clone(), args.exit_after_trace);
    trace.mark("T1", Some(format!("{} path(s)", args.paths.len())));

    // `tauri::Manager::path()` は AppHandle の構築後にしか使えないため、`identifier` から保存先を決める。
    let context = tauri::generate_context!();
    store::migrate_legacy_dir(&context.config().identifier);
    let store_path = store::store_path(&context.config().identifier);
    let store_data = store::load(store_path.as_deref());
    let restore_window = store_data.window;

    // 設定を読むより前に実行する。
    let migrated = themes::migrate_legacy_css(&context.config().identifier);

    let settings_path = settings::settings_path(&context.config().identifier);
    let mut settings_data = settings::load(settings_path.as_deref());
    i18n::init(settings_data.values.ui_language);

    // 戻す手段が無いと、見えないプロセスが残る（ADR-0022）。
    if args.background && !settings_data.values.window_close_to_tray {
        return;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    if args.background && !tray::detect() {
        return;
    }

    if settings_data.broken.is_none() {
        let mut changed = false;
        if migrated.preview && settings_data.values.preview_theme == settings::DEFAULT_THEME_ID {
            settings_data.values.preview_theme = themes::MIGRATED_PREVIEW_ID.to_owned();
            changed = true;
        }
        if migrated.editor && settings_data.values.editor_theme == settings::DEFAULT_THEME_ID {
            settings_data.values.editor_theme = themes::MIGRATED_EDITOR_ID.to_owned();
            changed = true;
        }
        if let (true, Some(path)) = (changed, settings_path.as_deref()) {
            let _ = settings::save(path, &settings_data.values);
        }
    }

    // NOTE: ディレクトリが存在しないと、後から置かれたファイルを監視で検出できない。
    let themes_dir = themes::themes_dir(&context.config().identifier);
    if let Some(dir) = themes_dir.as_deref() {
        let _ = std::fs::create_dir_all(dir);
    }

    let preview_theme = themes::find(themes_dir.as_deref(), &settings_data.values.preview_theme);

    let mut payload = bootstrap::build(&args, &trace, &store_data, &settings_data, preview_theme);
    trace.mark(
        "T2",
        payload
            .document
            .as_ref()
            .map(|d| format!("{} bytes, inlined={}", d.meta.size, d.content.is_some())),
    );

    let stdin_file = args.stdin_file.clone();
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(
            launch::on_second_instance,
        ));
    }

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .menu(macos::menu)
            .on_menu_event(macos::on_menu_event);
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(args)
        .manage(trace)
        .manage(trace::WarmStarts::default())
        .manage(store::Store::new(store_data, store_path))
        .manage(settings::SettingsService::new(settings_data, settings_path))
        .manage(themes::ThemesDir(themes_dir))
        .manage(scope::AssetScope::default())
        .manage(launch::LaunchQueue::default())
        .manage(transfer::Transfers::default())
        .manage(windows::Windows::default())
        .manage(tray::Residency::default())
        .manage(close::QuitPrompt::default())
        .manage(update::Updates::default())
        .manage(tab_drag::TabDrag::default())
        .invoke_handler(tauri::generate_handler![
            commands::files::read_document,
            commands::files::write_document,
            commands::files::resolve_asset,
            commands::files::write_asset,
            commands::files::allow_image_dir,
            commands::files::pick_file,
            commands::files::pick_save_path,
            commands::files::store_push_recent,
            commands::files::store_remove_recent,
            commands::files::watch_path,
            commands::files::unwatch_path,
            commands::files::inline_image,
            commands::explorer::list_dir,
            commands::explorer::list_files,
            commands::explorer::list_tree,
            commands::explorer::pick_folder,
            commands::explorer::create_entry,
            commands::explorer::rename_entry,
            commands::explorer::move_entries,
            commands::explorer::copy_entries,
            commands::explorer::trash_entries,
            commands::explorer::import_dropped,
            commands::explorer::open_dropped_folder,
            commands::explorer::watch_tree,
            commands::windows::window_minimize,
            commands::windows::window_toggle_maximize,
            commands::windows::window_close,
            commands::windows::window_is_maximized,
            commands::windows::set_snap_layouts_target,
            commands::windows::open_satellite,
            commands::windows::stash_transfer,
            commands::windows::take_transfer,
            commands::windows::move_tab_to_window,
            commands::windows::tab_drag_begin,
            commands::windows::tab_drag_move,
            commands::windows::tab_drag_end,
            commands::windows::take_deferred_tabs,
            commands::settings::store_set_zoom,
            commands::settings::store_set_panes,
            commands::settings::store_set_split,
            commands::settings::read_settings,
            commands::settings::write_settings,
            commands::settings::open_settings_file,
            commands::settings::list_user_themes,
            commands::settings::open_themes_dir,
            commands::settings::read_marp_themes,
            commands::lifecycle::set_dirty,
            commands::lifecycle::confirm_discard,
            commands::lifecycle::store_set_session,
            commands::lifecycle::report_trace,
            commands::lifecycle::ready,
            commands::lifecycle::take_deferred_opens,
            commands::lifecycle::warm_done,
            commands::lifecycle::bench_input_done,
            commands::lifecycle::app_quit,
            commands::shell::open_external,
            commands::shell::open_local_file,
            commands::shell::reveal_in_file_manager,
            commands::shell::confirm_action,
            commands::shell::check_update,
            commands::shell::install_update,
            commands::shell::app_info,
            commands::shell::open_bundled_file,
            export::export_html,
            export::export_pdf,
            export::print_dialog,
        ])
        .setup(move |app| {
            app.state::<trace::Trace>().mark("T2b", None);

            // NOTE: `setup` より前に読むと、単一インスタンスの 2 つ目が一時ファイルを消し、転送先が読めない。
            if let Some(file) = stdin_file {
                match stdin::take(&file) {
                    Ok(transfer) => {
                        payload.transfer = Some(app.state::<transfer::Transfers>().stash(transfer));
                    }
                    Err(e) => {
                        payload.document_error = Some(bootstrap::BootstrapError {
                            path: "-".to_owned(),
                            kind: e.kind(),
                            message: e.to_string(),
                        });
                    }
                }
            }

            // NOTE: Finder から開いたファイルは、argv ではなく `RunEvent::Opened` でこの `setup` より前に届く。
            #[cfg(target_os = "macos")]
            let payload = match app.state::<launch::LaunchQueue>().opens.take() {
                opened if opened.is_empty() => payload,
                opened => launch::payload_for_opened(app.handle(), opened),
            };
            #[cfg(target_os = "macos")]
            macos::guard_termination(app.handle());

            let assets = app.state::<scope::AssetScope>();
            for dir in payload.readable_dirs() {
                assets.allow(app.handle(), &dir);
            }

            // WebView が送る `watch_path` より前に登録する。
            app.manage(watch::FileWatcher::start(app.handle().clone()));

            let main = window::create(app.handle(), window::MAIN_LABEL, &payload, restore_window)?;
            app.state::<trace::Trace>().mark("T3", None);

            // NOTE: フロントは矩形を 1 度しか送らないことがあるため、受け皿を先に用意する。
            #[cfg(windows)]
            snap_layouts::prepare(app.handle(), &main);
            #[cfg(not(windows))]
            let _ = main;

            let watcher = app.state::<watch::FileWatcher>();
            if let Ok(path) = app.state::<settings::SettingsService>().path() {
                watcher.watch(path, watch::Role::Settings);
            }
            if let Some(path) = app.state::<themes::ThemesDir>().0.as_deref() {
                watcher.watch(path, watch::Role::Themes);
            }

            Ok(())
        })
        .on_window_event(windows::on_event)
        .build(context)
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            match _event {
                tauri::RunEvent::Opened { urls } => macos::on_opened(_app, urls),
                tauri::RunEvent::Reopen {
                    has_visible_windows,
                    ..
                } => macos::on_reopen(_app, has_visible_windows),
                _ => {}
            }
        });
}
