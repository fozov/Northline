#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod language;
mod audio;
mod capture;
mod clip;
mod controls;
mod db;
mod media;
mod net;
mod phone;
mod recorder;
mod remote;
mod scrcpy;
mod shell;
mod sys;
mod vpn;
mod webai;

use serde_json::{json, Value};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[tauri::command]
fn settings_get() -> Value {
    db::settings()
}

#[tauri::command]
fn settings_set(app: AppHandle, patch: Value) -> Value {
    let mut s = db::settings();
    if let (Value::Object(m), Value::Object(p)) = (&mut s, patch) {
        for (k, v) in p {
            m.insert(k, v);
        }
    }
    db::kv_set("settings", &s);
    language::set(&s);
    if let Some(labels) = app.try_state::<TrayLabels>() {
        for (item, (ru,en)) in labels.0.iter().zip(TRAY_LABELS) {
            let _ = item.set_text(language::text(ru,en));
        }
    }
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.set_title(language::text("Northline — настройки","Northline — Settings"));
    }
    let _ = app.emit("settings:changed", &s);
    sys::island_place(app.clone());
    s
}

fn show_settings_window(app: &AppHandle, page: Option<String>) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        if let Some(p) = page {
            let _ = w.emit("settings:page", p);
        }
        return;
    }
    let url = match page {
        Some(p) => format!("settings.html#{}", p),
        None => "settings.html".into(),
    };
    let _ = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App(url.into()))
        .title(language::text("Northline — настройки","Northline — Settings"))
        .inner_size(880.0, 660.0)
        .min_inner_size(720.0, 520.0)
        .center()
        .focused(true)
        .build();
}

// MUST be async on Windows to avoid deadlocking WebView2 when creating a new window from IPC!
#[tauri::command]
async fn open_settings(app: AppHandle, page: Option<String>) {
    show_settings_window(&app, page);
}

fn toggle_chat_mini_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("chatmini") {
        let visible = w.is_visible().unwrap_or(false);
        if visible && w.is_focused().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "chatmini", WebviewUrl::App("chat.html".into()))
        .title("Northline AI")
        .inner_size(720.0, 480.0)
        .min_inner_size(520.0, 360.0)
        .decorations(false)
        .always_on_top(true)
        .center()
        .focused(true)
        .build();
}

#[tauri::command]
async fn open_chat_mini(app: AppHandle) {
    toggle_chat_mini_window(&app);
}

#[tauri::command]
fn close_chat_mini(app: AppHandle) {
    if let Some(w) = app.get_webview_window("chatmini") {
        let _ = w.hide();
    }
}

/// Register all global hotkeys from settings: `{ action: "Alt+Space", ... }`.
#[tauri::command]
fn hotkeys_apply(app: AppHandle, map: Value) -> Vec<String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut failed = vec![];
    if let Value::Object(m) = map {
        for (action, combo) in m {
            let Some(c) = combo.as_str().filter(|s| !s.is_empty()) else { continue };
            let act = action.clone();
            let r = gs.on_shortcut(c, move |app, _sc, ev| {
                if ev.state() == ShortcutState::Pressed {
                    if act == "hotkeyWake" {
                        sys::wake_island(app);
                    } else {
                        let _ = app.emit_to("main", "hotkey", &act);
                    }
                }
            });
            if r.is_err() {
                failed.push(action);
            }
        }
    }
    failed
}

#[tauri::command]
fn autostart_set(app: AppHandle, on: bool) {
    let m = app.autolaunch();
    let _ = if on { m.enable() } else { m.disable() };
}

#[tauri::command]
fn autostart_get(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

/// Directly inspect Windows Registry Run key to verify autostart is truly registered.
#[tauri::command]
fn autostart_status() -> Value {
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    let val = hkcu
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
        .ok()
        .and_then(|k| {
            k.get_value::<String, _>("Northline")
                .or_else(|_| k.get_value::<String, _>("Island"))
                .ok()
        });
    json!({ "registered": val.is_some(), "command": val.unwrap_or_default() })
}

#[tauri::command]
fn island_visible(app: AppHandle, on: bool) {
    if !on { sys::cancel_island_wake(); }
    if let Some(w) = app.get_webview_window("main") {
        let _ = if on { w.show() } else { w.hide() };
    }
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[tauri::command]
fn monitors(app: AppHandle) -> Vec<Value> {
    app.get_webview_window("main")
        .and_then(|w| w.available_monitors().ok())
        .unwrap_or_default()
        .iter()
        .map(|m| json!({ "name": m.name(), "w": m.size().width, "h": m.size().height, "scale": m.scale_factor() }))
        .collect()
}

struct TrayLabels([MenuItem<tauri::Wry>;4]);
const TRAY_LABELS: [(&str,&str);4] = [("Открыть Northline","Open Northline"),("Скрыть Northline","Hide Northline"),("Настройки…","Settings…"),("Выход","Quit")];
fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", language::text(TRAY_LABELS[0].0, TRAY_LABELS[0].1), true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", language::text(TRAY_LABELS[1].0, TRAY_LABELS[1].1), true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", language::text(TRAY_LABELS[2].0, TRAY_LABELS[2].1), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", language::text(TRAY_LABELS[3].0, TRAY_LABELS[3].1), true, None::<&str>)?;
    app.manage(TrayLabels([open.clone(), hide.clone(), settings.clone(), quit.clone()]));
    let menu = Menu::with_items(app, &[&open, &hide, &PredefinedMenuItem::separator(app)?, &settings, &PredefinedMenuItem::separator(app)?, &quit])?;
    TrayIconBuilder::with_id("island")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip(concat!("Northline v",env!("CARGO_PKG_VERSION")))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => sys::wake_island(app),
            "hide" => island_visible(app.clone(), false),
            "settings" => {
                let a = app.clone();
                std::thread::spawn(move || show_settings_window(&a, None));
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                sys::wake_island(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    std::env::set_var(
        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required",
    );
    db::init();
    language::set(&db::settings());
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let a = app.clone();
            std::thread::spawn(move || show_settings_window(&a, None));
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .setup(|app| {
            let h = app.handle().clone();
            build_tray(&h)?;
            sys::island_place(h.clone());
            sys::exclude_from_capture(&h);
            sys::start(h.clone());
            clip::start(h.clone());
            vpn::start_watcher(h.clone());
            if let Some(w) = h.get_webview_window("main") {
                let _ = w.show();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            settings_get, settings_set, open_settings, open_chat_mini, close_chat_mini, hotkeys_apply, autostart_set, autostart_get, autostart_status, island_visible, quit,
            app_version, monitors,
            db::kv_read, db::kv_write,
            db::chat_list, db::chat_create, db::chat_rename, db::chat_pin, db::chat_delete, db::chat_messages, db::chat_save_msg,
            sys::report_island_rect, sys::report_page_scale, sys::island_place, sys::island_tall, sys::island_focus, sys::island_blur, sys::snow_sync, sys::take_island_wake, sys::island_wake,
            webai::webai_login, webai::webai_send, webai::webai_chunk, webai::webai_done, webai::webai_check_auth, webai::webai_auth_status, webai::webai_auth_report, webai::webai_reset_bridge,
            audio::volume_get, audio::volume_set, audio::volume_step, audio::volume_mute, audio::mic_status, audio::mic_toggle, audio::audio_outputs, audio::audio_set_output, audio::audio_sessions, audio::audio_session_set,
            recorder::record_stop, recorder::record_state,
            media::media_state, media::media_cmd, media::media_seek, media::lyrics_get,
            clip::clip_list, clip::clip_delete, clip::clip_clear, clip::clip_pin, clip::clip_copy, clip::clip_paste,
            clip::paste_plain, clip::clip_set_text, clip::clip_set_png, clip::clip_current_text,
            shell::file_icon, shell::open_path, shell::open_admin, shell::reveal_path, shell::file_info, shell::image_thumb,
            shell::palette_apps, shell::palette_recent, shell::run_shell, shell::open_url,
            capture::capture_start, capture::capture_frame, capture::capture_show, capture::color_patch,
            capture::capture_finish, capture::capture_cancel, capture::ocr_file,
            controls::system_load, controls::battery, controls::windows_dark, controls::set_windows_dark,
            controls::brightness_list, controls::brightness_set, controls::power_action, controls::open_task_manager,
            controls::wifi_list, controls::wifi_connect, controls::wifi_disconnect, controls::open_settings_uri,
            controls::bt_devices, controls::screen_off, controls::empty_recycle_bin, controls::awake_get, controls::awake_toggle, controls::window_pin_top,
            vpn::vpn_ip_info, vpn::vpn_core_status, vpn::vpn_state, vpn::vpn_import, vpn::vpn_ping, vpn::vpn_speed_test, vpn::vpn_connect, vpn::vpn_disconnect, vpn::vpn_happ_status, vpn::vpn_open_happ,
            net::weather_search, net::weather_get, net::weather_sun, net::currency_rates, net::ai_chat, net::ai_stop, net::ai_models,
            phone::phone_status, phone::phone_start, phone::phone_stop, phone::phone_offer, phone::phone_offer_text, phone::phone_unoffer, phone::phone_clear, phone::phone_firewall_allow,
            remote::remote_status, remote::remote_start, remote::remote_stop,
            scrcpy::scrcpy_status, scrcpy::scrcpy_launch,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Island");
}
