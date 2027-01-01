mod activation;
mod backups;
mod cloud;
mod commands;
mod db;
mod error;
mod facts;
mod families;
mod font_names;
#[cfg(target_os = "macos")]
mod font_requests;
#[cfg(target_os = "macos")]
mod login_item;
mod model;
mod preview;
mod protocol;
mod removed;
mod scanner;
mod services;
mod settings;
mod sfnt;
mod sync;
mod tags;
mod translucency;
mod tray;
mod updater;
mod window;

use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{atomic::AtomicBool, Arc, Mutex, MutexGuard},
};

use rusqlite::Connection;
use tauri::{Emitter, Manager};

use error::{AppError, AppResult};

pub struct AppState {
    db: Mutex<Connection>,
    /// Long jobs (scans, reconcile) open their own connection; WAL mode lets them run alongside the UI's.
    db_path: PathBuf,
    /// The app's data folder (database, service downloads, caches).
    data_dir: PathBuf,
    /// Running scans by folder id.
    scans: Mutex<HashMap<i64, RunningScan>>,
    /// Active fonts whose files were unreachable when last re-applied (e.g. a cloud drive that
    /// hadn't mounted). Retried after their folder's next scan.
    deferred: Mutex<HashSet<String>>,
    /// Fonts Fontface wants on that the OS has been seen loading this session. If one later
    /// drops out while its file is still there, another app turned it off: that becomes the
    /// recorded choice, so the next launch doesn't silently turn it back on.
    seen_loaded: Mutex<HashSet<String>>,
    /// Service families (e.g. Google Fonts ids) with an install or removal in progress, and
    /// whether Stop was pressed on it.
    service_ops: Mutex<HashMap<String, Arc<AtomicBool>>>,
    /// The purchases folder watcher, while watching is on.
    purchase_watcher: Mutex<Option<notify::RecommendedWatcher>>,
    /// Watched folders the watcher couldn't watch, with the reason (retried on window focus).
    purchase_watch_failed: Mutex<HashMap<String, String>>,
    /// The app settings, mirrored from the database so window and quit handlers never wait on
    /// it. Take this lock first or alone, never while holding the activation lock or the DB mutex.
    settings: Mutex<settings::AppSettings>,
    /// "Ask" policy: font files that were on last time and aren't now, waiting for the user's answer.
    pending_restore: Mutex<Vec<String>>,
    /// Becomes true once launch has worked out what to ask about.
    launch_checked: tokio::sync::watch::Sender<bool>,
    /// Online previews of Google Fonts families, kept in the app's cache folder (never in the
    /// data folder's Services, which is scanned).
    google_previews: services::google::previews::Previews,
}

pub struct RunningScan {
    pub cancel: Arc<AtomicBool>,
    /// Becomes `Some` when the scan ends. A second request for the same folder waits on this,
    /// so it gets the same result (e.g. a reloaded window finds a scan that's still running).
    pub done: tokio::sync::watch::Receiver<Option<Result<model::ScanReport, String>>>,
}

impl AppState {
    pub fn conn(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.db.lock().map_err(|_| AppError::Other("database lock poisoned".into()))
    }

    pub fn scans(&self) -> AppResult<MutexGuard<'_, HashMap<i64, RunningScan>>> {
        self.scans.lock().map_err(|_| AppError::Other("scan registry lock poisoned".into()))
    }

    pub fn deferred(&self) -> MutexGuard<'_, HashSet<String>> {
        self.deferred.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn seen_loaded(&self) -> MutexGuard<'_, HashSet<String>> {
        self.seen_loaded.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn settings(&self) -> MutexGuard<'_, settings::AppSettings> {
        self.settings.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn pending_restore(&self) -> MutexGuard<'_, Vec<String>> {
        self.pending_restore.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// A UI-initiated write: takes the DB mutex first, then asks running scans to yield
    /// SQLite's write lock for exactly as long as this write needs it. Wakes sync afterwards,
    /// since local tags may have changed.
    pub fn write<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let out = self.write_cache(f);
        sync::note_local_write();
        out
    }

    /// `write`, for data Fontface works out by itself rather than a choice the user made
    /// (preview profiles). Sync shares none of it, so it isn't woken.
    pub fn write_cache<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let mut conn = self.conn()?;
        let _gate = db::UiWriteGate::raise();
        f(&mut conn)
    }

    /// `write`, for a choice the user made that sync doesn't share yet (family groups; see
    /// families.rs and docs/SYNC.md), so it isn't woken.
    pub fn write_local<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        self.write_cache(f)
    }
}

#[cfg(test)]
impl AppState {
    /// The app's state over this library, without a window, settings from disk or threads.
    pub(crate) fn for_tests(db_path: &std::path::Path, data_dir: &std::path::Path) -> AppResult<AppState> {
        Ok(AppState {
            db: Mutex::new(db::open(db_path)?),
            db_path: db_path.to_path_buf(),
            data_dir: data_dir.to_path_buf(),
            scans: Mutex::default(),
            deferred: Mutex::default(),
            seen_loaded: Mutex::default(),
            service_ops: Mutex::default(),
            purchase_watcher: Mutex::default(),
            purchase_watch_failed: Mutex::default(),
            settings: Mutex::new(settings::AppSettings::default()),
            pending_restore: Mutex::default(),
            launch_checked: tokio::sync::watch::channel(false).0,
            google_previews: services::google::previews::Previews::new(
                data_dir.join("Caches").join(services::google::previews::DIR_NAME),
                data_dir.to_path_buf(),
            ),
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // macOS: the menu bar adds Settings… to the app menu, and the View and Font menus the page
    // drives. Windows and Linux: the window gets a File menu with Settings… and Exit (window.rs).
    let builder = builder.menu(window::app_menu);
    // One handler for every menu: the app menu's items and the menu bar icon's (tray.rs). Set
    // here once: a handler given to the icon itself could never be taken back.
    let builder = builder.on_menu_event(|app, event| {
        tray::on_menu_event(app, event.id().as_ref());
        window::on_menu_event(app, event);
    });
    #[cfg_attr(not(target_os = "macos"), allow(unused_mut))]
    let mut app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Automatic updates (updater.rs), driven from Rust: the page gets no updater permission.
        .plugin(updater::plugin())
        .register_asynchronous_uri_scheme_protocol("ff", |ctx, req, resp| protocol::handle(ctx, req, resp))
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db_path = dir.join("library.sqlite3");
            // ~/Library/Caches/design.snds.fontface on macOS: Google Fonts' online previews.
            let preview_cache = app.path().app_cache_dir()?.join(services::google::previews::DIR_NAME);
            let mut conn = db::open(&db_path)?;
            tags::ensure_schema(&conn)?;
            preview::ensure_schema(&conn)?;
            settings::ensure_schema(&conn)?;
            activation::ensure_schema(&conn)?;
            sync::ensure_schema(&conn)?;
            families::ensure_schema(&conn)?;
            removed::ensure_schema(&conn)?;
            // Before the window can change any tag: sync's saved state from an older build.
            if let Err(e) = sync::upgrade_saved_state(&conn) {
                eprintln!("fontface: sync couldn't update its saved state: {e}");
            }
            // The macOS font folders and the service folders are always in the library; the UI
            // scans them at launch.
            db::ensure_system_folders(&mut conn)?;
            db::purge_adobe_rows(&mut conn)?;
            services::ensure_service_folders(&mut conn, &dir)?;
            settings::refresh_launch_at_login();
            let mut app_settings = settings::load(&conn)?;
            app_settings.launch_at_login = settings::launch_at_login_enabled();
            // Windows and Linux: the window is made here, see-through only if it will be.
            #[cfg(not(target_os = "macos"))]
            translucency::create_main_window(app, app_settings.translucency)?;
            window::paint_background(app.handle(), app_settings.theme);
            #[cfg(target_os = "macos")]
            translucency::watch(app.handle());
            translucency::apply(app.handle(), app_settings.translucency, app_settings.theme);
            #[cfg(target_os = "macos")]
            if let Some(main) = app.get_webview_window("main") {
                window::full_screen::watch(&main);
            }
            app.manage(AppState {
                db: Mutex::new(conn),
                db_path: db_path.clone(),
                data_dir: dir.clone(),
                scans: Mutex::default(),
                deferred: Mutex::default(),
                seen_loaded: Mutex::default(),
                service_ops: Mutex::default(),
                purchase_watcher: Mutex::default(),
                purchase_watch_failed: Mutex::default(),
                settings: Mutex::new(app_settings.clone()),
                pending_restore: Mutex::default(),
                launch_checked: tokio::sync::watch::channel(false).0,
                google_previews: services::google::previews::Previews::new(preview_cache, dir.clone()),
            });
            // The menu bar icon, then the window: closed when opened at login with the icon
            // there (tray.rs), else opened (it's created hidden; see tauri.conf.json).
            app.manage(tray::TrayState::default());
            let icon = app_settings.show_in_menu_bar
                && match tray::show_icon(app.handle(), true) {
                    Ok(()) => true,
                    Err(e) => {
                        eprintln!("fontface: couldn't put Fontface in the menu bar: {e}");
                        false
                    }
                };
            if let Some(main) = app.get_webview_window("main") {
                if !tray::starts_hidden(tray::launched_at_login(), icon) {
                    window::show(&main);
                }
            }
            // Checks for updates at launch and every six hours while Settings › About's switch is
            // on, and adds "Check for Updates…" to the macOS app menu.
            updater::start(app.handle());
            commands::restart_purchase_watcher(app.handle());
            // The auto-activation test: logs other apps' font requests, only when asked for at
            // launch (docs/AUTO-ACTIVATION-TEST.md).
            #[cfg(target_os = "macos")]
            font_requests::start_if_asked(app.handle());
            sync::start(app.handle());
            // "Added" dates for fonts listed before Fontface recorded them (once; see
            // db::backfill_added_at). After the window's first list; it reloads when done.
            {
                let (handle, db_path) = (app.handle().clone(), db_path.clone());
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(800));
                    match db::backfill_added_at(&db_path) {
                        Ok(0) => {}
                        Ok(n) => {
                            eprintln!("fontface: dated {n} font files from before Fontface recorded when fonts were added");
                            let _ = handle.emit("added-dates", n);
                        }
                        Err(e) => eprintln!("fontface: dating older fonts failed: {e}"),
                    }
                });
            }
            // The names family grouping reads (name IDs 16, 1, 2) for fonts scanned before they
            // were stored (once; see families::backfill_names). The list reloads when it's done.
            {
                let (handle, db_path) = (app.handle().clone(), db_path.clone());
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(2500));
                    match families::backfill_names(&db_path) {
                        Ok(r) if r.written > 0 => {
                            eprintln!(
                                "fontface: read the names of {} faces in {} files ({} online-only and {} other files left for later)",
                                r.written, r.files, r.cloud, r.other
                            );
                            let _ = handle.emit("family-names", r.written);
                        }
                        Ok(_) => {}
                        Err(e) => eprintln!("fontface: reading older fonts' names failed: {e}"),
                    }
                });
            }
            // Preview profiles for fonts scanned before profiles existed (or after a PREVIEW_REV
            // bump). It waits a moment, so the window's first list and the launch scans go first.
            {
                let (handle, db_path) = (app.handle().clone(), db_path.clone());
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    let result = preview::backfill(&db_path, 2, |batch| {
                        let _ = handle.emit("preview-profiles", batch);
                    });
                    match result {
                        Ok(r) if r.files > 0 => eprintln!(
                            "fontface: preview profiles for {} faces in {} files ({} online-only and {} other files skipped)",
                            r.written, r.files, r.cloud, r.other
                        ),
                        Ok(_) => {}
                        Err(e) => eprintln!("fontface: preview backfill failed: {e}"),
                    }
                });
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || restore_at_launch(&handle, app_settings.restore_on_launch));
            if app_settings.tag_backups {
                let keep = app_settings.tag_backup_keep as usize;
                std::thread::spawn(move || {
                    let made = db::open(&db_path).and_then(|conn| backups::at_launch(&conn, &backups::dir(&dir), backups::now(), keep));
                    if let Err(e) = made {
                        eprintln!("fontface: tag backup failed: {e}");
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_folders,
            commands::add_folder,
            commands::remove_folder,
            commands::scan_folder,
            commands::cancel_scan,
            commands::list_fonts,
            commands::get_font,
            commands::preview_profiles,
            commands::font_characters,
            commands::character_name,
            commands::font_facts,
            commands::set_activation,
            commands::reveal_font,
            commands::reveal_folder,
            commands::list_services,
            commands::google_catalog,
            commands::google_install,
            commands::google_stop,
            commands::google_remove,
            commands::google_restore,
            commands::google_preview,
            commands::google_preview_cache,
            commands::clear_google_preview_cache,
            commands::adobe_status,
            commands::purchases_status,
            commands::purchases_set_watching,
            commands::purchases_add_folder,
            commands::purchases_remove_folder,
            commands::purchases_check_now,
            commands::purchases_import,
            commands::purchases_import_path,
            commands::purchases_dismiss,
            commands::purchases_remove,
            commands::purchases_replace,
            commands::purchases_confirm_license,
            commands::purchases_transferred,
            commands::purchases_subscription_ended,
            commands::purchases_reveal,
            commands::purchases_detect_store,
            commands::purchases_retry_watch,
            commands::settings_get,
            commands::settings_update,
            commands::settings_reset,
            commands::activation_pending_restore,
            commands::activation_restore_decide,
            commands::activation_turn_off_all,
            commands::backups_list,
            commands::backups_create,
            commands::backups_reveal,
            commands::app_data_reveal,
            window::title_bar_double_click,
            window::user_name,
            translucency::translucency_get,
            window::set_menu_state,
            removed::fonts_remove,
            removed::fonts_removed,
            removed::fonts_put_back,
            families::families_get,
            families::families_merge,
            families::families_keep_separate,
            families::families_move,
            families::families_reset,
            families::families_undo,
            families::families_apply,
            tags::commands::tags_list,
            tags::commands::tags_create,
            tags::commands::tags_rename,
            tags::commands::tags_recolor,
            tags::commands::tags_set_group,
            tags::commands::tags_delete,
            tags::commands::tags_assign,
            tags::commands::location_color_set,
            tags::commands::folder_relocate,
            tags::commands::tags_import_preview,
            tags::commands::tags_import_apply,
            tags::commands::tags_export,
            tags::commands::tags_export_finder,
            tags::commands::tags_export_font_book,
            sync::commands::sync_status,
            sync::commands::sync_set_folder,
            sync::commands::sync_turn_off,
            sync::commands::sync_set_device,
            sync::commands::sync_now,
            sync::commands::sync_poke,
            sync::commands::sync_exceptions,
            sync::commands::sync_set_exception,
            app_updates::shell::commands::update_status,
            app_updates::shell::commands::update_check,
            app_updates::shell::commands::update_restart,
            app_updates::shell::commands::update_auto_set,
            app_updates::shell::commands::app_reload,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Fontface");

    // Opened at login straight into the menu bar, with no Dock icon: the policy is set before
    // macOS finishes launching the app, so the Dock never shows one (window.rs, `dock`).
    #[cfg(target_os = "macos")]
    if tray::launched_at_login() {
        let saved = saved_settings(&app).unwrap_or_default();
        if tray::starts_hidden(true, saved.show_in_menu_bar) && tray::dock_hidden_while_closed(&saved, true) {
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            window::dock::started_in_menu_bar();
        }
    }

    app.run(|app, event| match event {
        // With the menu bar icon there, or "Keep running when the window is closed" (macOS):
        // hide instead of closing (tray.rs, `on_close`). Quitting (Cmd+Q, or Quit in the icon's
        // menu) doesn't go through the window's close request, so it still quits.
        tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::CloseRequested { api, .. }, .. } if label == "main" => {
            let mac = cfg!(target_os = "macos");
            let keep = app.try_state::<AppState>().is_some_and(|s| tray::on_close(&s.settings(), tray::icon_shown(), mac) == tray::OnClose::Hide);
            if keep {
                api.prevent_close();
                if let Some(main) = app.get_webview_window("main") {
                    window::hide(&main);
                }
            }
        }
        // With Appearance set to System, keep the window colour in step when macOS switches
        // between light and dark (the page follows by itself).
        tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::ThemeChanged(_), .. } if label == "main" => {
            if let Some(state) = app.try_state::<AppState>() {
                let theme = state.settings().theme;
                if theme == settings::Theme::System {
                    window::paint_background(app, theme);
                }
            }
        }
        // Windows' Transparency effects may have been switched while Fontface was in the back.
        tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Focused(true), .. } if label == "main" => {
            translucency::refresh(app);
        }
        // Clicking the Dock icon, or opening Fontface again (Spotlight, Finder), brings the
        // hidden window back, with the Dock icon if it had gone.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => {
            if let Some(main) = app.get_webview_window("main") {
                window::show(&main);
            }
        }
        tauri::RunEvent::Exit => {
            // A downloaded update not yet taken installs now, without relaunching.
            updater::on_exit(app);
            let Some(state) = app.try_state::<AppState>() else { return };
            // Google Fonts families removed this session were kept for Undo until now.
            services::google::purge_removed(&state.data_dir);
            let clear = state.settings().clear_temporary_on_quit;
            if clear {
                if let Err(e) = activation::clear_temporary(&state) {
                    eprintln!("fontface: couldn't turn off temporary fonts at quit: {e}");
                }
            }
        }
        _ => {}
    });
}

/// At launch, on its own thread: temporary activations whose login ended are recorded as off,
/// then fonts that were on last time but aren't now are handled by the restore policy. For
/// "ask", the list is kept and "restore-pending" is sent, so the UI can ask.
fn restore_at_launch(handle: &tauri::AppHandle, policy: settings::RestorePolicy) {
    let state = handle.state::<AppState>();
    // However this ends, activation_pending_restore must stop waiting.
    struct Checked<'a>(&'a tokio::sync::watch::Sender<bool>);
    impl Drop for Checked<'_> {
        fn drop(&mut self) {
            self.0.send_replace(true);
        }
    }
    let mut checked = Some(Checked(&state.launch_checked));
    let plan = match activation::plan_launch(&state, policy) {
        Ok(Some(plan)) => plan,
        Ok(None) => return,
        Err(e) => return eprintln!("fontface: reconcile failed: {e}"),
    };
    if !plan.ask.is_empty() {
        *state.pending_restore() = plan.ask.clone();
        drop(checked.take());
        match commands::pending_restore(&state) {
            Ok(pending) => {
                let _ = handle.emit("restore-pending", pending);
            }
            Err(e) => eprintln!("fontface: couldn't list fonts to restore: {e}"),
        }
    }
    drop(checked);
    // Each missing path is recorded the moment it's found, so a scan that finishes while this
    // is still running can already retry it.
    if let Err(e) = activation::apply_launch(&state, &plan, |path| {
        state.deferred().insert(path);
    }) {
        eprintln!("fontface: reconcile failed: {e}");
    }
    // Temporary fonts whose login ended are off now.
    tray::refresh(handle);
}

/// The saved settings, read before the app has started (setup reads them properly). None if
/// there's no library yet or it can't be read. Never creates a library or changes one.
#[cfg(target_os = "macos")]
fn saved_settings(app: &tauri::App) -> Option<settings::AppSettings> {
    use rusqlite::OpenFlags;
    let path = app.path().app_data_dir().ok()?.join("library.sqlite3");
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()?;
    settings::load(&conn).ok()
}

#[cfg(test)]
mod settings_tests;
#[cfg(test)]
mod test_fonts;
#[cfg(test)]
mod tests;
