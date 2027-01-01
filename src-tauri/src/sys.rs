use once_cell::sync::Lazy;
use serde_json::json;
use std::sync::{atomic::{AtomicU64, Ordering}, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, GetKeyState, GetKeyboardLayout, VK_CAPITAL, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN};
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Clone, Copy, Default)]
pub struct IslandRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub through: bool,
    pub tucked: bool,
    pub grab: bool,
    pub open: bool,
}

const WIN_W: f64 = 820.0;
const WIN_H: f64 = 520.0;

#[derive(Clone, Copy)]
struct PageMetrics {
    dpr: f64,
    css_w: f64,
    css_h: f64,
}

fn registry_text_scale() -> f64 {
    winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Accessibility")
        .and_then(|k| k.get_value::<u32, _>("TextScaleFactor"))
        .map(|v| (v as f64 / 100.0).clamp(1.0, 2.5))
        .unwrap_or(1.0)
}

static PAGE: Lazy<Mutex<PageMetrics>> = Lazy::new(|| {
    Mutex::new(PageMetrics {
        dpr: registry_text_scale(),
        css_w: 0.0,
        css_h: 0.0,
    })
});

#[tauri::command]
pub fn report_page_scale(app: AppHandle, dpr: f64, inner_w: f64, inner_h: f64) {
    let mut need_place = false;
    {
        let mut g = PAGE.lock().unwrap();
        let clean_dpr = if dpr > 0.5 && dpr < 4.0 { dpr } else { g.dpr };
        if (g.dpr - clean_dpr).abs() > 0.01 {
            need_place = true;
        }
        g.dpr = clean_dpr;
        if inner_w > 50.0 {
            g.css_w = inner_w;
        }
        if inner_h > 50.0 {
            g.css_h = inner_h;
        }
    }
    if need_place {
        island_place(app);
    }
}

pub static RECT_STATE: Lazy<Mutex<IslandRect>> = Lazy::new(|| Mutex::new(IslandRect { x: (WIN_W - 150.0) / 2.0, y: 0.0, w: 150.0, h: 30.0, ..Default::default() }));
pub static LAST_FG: Lazy<Mutex<isize>> = Lazy::new(|| Mutex::new(0));

pub fn main_hwnd(app: &AppHandle) -> Option<HWND> {
    app.get_webview_window("main").and_then(|w| w.hwnd().ok()).map(|h| HWND(h.0 as _))
}

#[tauri::command]
pub fn report_island_rect(x: f64, y: f64, w: f64, h: f64, through: bool, tucked: bool, grab: bool, open: Option<bool>) {
    *RECT_STATE.lock().unwrap() = IslandRect { x, y, w, h, through, tucked, grab, open: open.unwrap_or(h > 90.0) };
}

/// Places the main window at the top edge of the selected monitor (SPEC §2.1.1).
#[tauri::command]
pub fn island_place(app: AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let s = crate::db::settings();
    let monitors = win.available_monitors().unwrap_or_default();
    let want = s.get("monitor").and_then(|v| v.as_str()).unwrap_or("auto").to_string();
    let mon = monitors
        .iter()
        .find(|m| m.name().map(|n| *n == want).unwrap_or(false))
        .cloned()
        .or_else(|| win.primary_monitor().ok().flatten())
        .or_else(|| monitors.first().cloned());
    let Some(m) = mon else { return };
    let scale = PAGE.lock().map(|p| p.dpr).unwrap_or(1.0).max(m.scale_factor());
    let pos = m.position();
    let size = m.size();
    let offset = s.get("offsetX").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(-50.0, 50.0);
    let tall = TALL.lock().map(|t| *t).unwrap_or(false);
    let win_h = if tall { (780.0f64).min(size.height as f64 / scale - 60.0) } else { WIN_H };
    let phys_w = ((WIN_W * scale).round() as u32).min(size.width);
    let phys_h = ((win_h * scale).round() as u32).min(size.height);
    let _ = win.set_size(tauri::PhysicalSize::new(phys_w, phys_h));
    let cx = pos.x as f64 + size.width as f64 / 2.0 + offset / 100.0 * (size.width as f64 / 2.0);
    let mut x = (cx - phys_w as f64 / 2.0).round();
    x = x.clamp(pos.x as f64, pos.x as f64 + size.width as f64 - phys_w as f64);
    let mut y = pos.y as f64;
    if s.get("underTaskbar").and_then(|v| v.as_bool()).unwrap_or(false) {
        unsafe {
            let mut wa = RECT::default();
            if SystemParametersInfoW(SPI_GETWORKAREA, 0, Some(&mut wa as *mut _ as _), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)).is_ok() {
                if wa.top > pos.y && wa.top < pos.y + 200 {
                    y = wa.top as f64;
                }
            }
        }
    }
    let _ = win.set_position(PhysicalPosition::new(x as i32, y as i32));
}

static TALL: Lazy<Mutex<bool>> = Lazy::new(|| Mutex::new(false));

#[tauri::command]
pub fn island_tall(app: AppHandle, on: bool) {
    *TALL.lock().unwrap() = on;
    island_place(app);
}

/// Show/hide fullscreen 100% click-through snow overlay window (/snow.html).
#[tauri::command]
pub async fn snow_sync(app: AppHandle, on: bool, amount: u32) {
    if !on {
        if let Some(w) = app.get_webview_window("snow") {
            let _ = w.hide();
            let _ = w.emit("snow:config", json!({ "on": false, "amount": amount }));
        }
        return;
    }
    if let Some(w) = app.get_webview_window("snow") {
        let _ = w.show();
        let _ = w.emit("snow:config", json!({ "on": true, "amount": amount }));
        return;
    }
    let mon = app.get_webview_window("main").and_then(|w| w.primary_monitor().ok().flatten());
    let (mx, my, mw, mh) = match mon {
        Some(m) => (m.position().x, m.position().y, m.size().width, m.size().height),
        None => (0, 0, 1920, 1080),
    };
    if let Ok(w) = tauri::WebviewWindowBuilder::new(&app, "snow", tauri::WebviewUrl::App("snow.html".into()))
        .title("Island snow")
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .build()
    {
        let _ = w.set_position(PhysicalPosition::new(mx, my));
        let _ = w.set_size(tauri::PhysicalSize::new(mw, mh));
        let _ = w.set_ignore_cursor_events(true);
        if let Ok(h) = w.hwnd() {
            unsafe {
                let hwnd = HWND(h.0 as _);
                let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_TRANSPARENT.0 as isize | WS_EX_LAYERED.0 as isize | WS_EX_TOOLWINDOW.0 as isize | WS_EX_NOACTIVATE.0 as isize);
                let _ = SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE);
            }
        }
        let _ = w.emit("snow:config", json!({ "on": true, "amount": amount }));
    }
}

static NEXT_WAKE: AtomicU64 = AtomicU64::new(1);
static PENDING_WAKE: AtomicU64 = AtomicU64::new(0);

#[tauri::command]
pub fn take_island_wake(window: tauri::WebviewWindow) -> bool {
    window.label() == "main" && PENDING_WAKE.swap(0, Ordering::SeqCst) != 0
}

pub fn cancel_island_wake() {
    PENDING_WAKE.store(0, Ordering::SeqCst);
}

/// Show the native window and request an explicit expansion, independent of fullscreen state.
pub fn wake_island(app: &AppHandle) {
    let request = NEXT_WAKE.fetch_add(1, Ordering::SeqCst);
    PENDING_WAKE.store(request, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
    }
    island_place(app.clone());
    if let Some(h) = main_hwnd(app) {
        unsafe {
            let _ = SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
    }
    {
        let mut r = RECT_STATE.lock().unwrap();
        r.tucked = false;
        r.through = false;
    }
    let _ = app.emit_to("main", "island:wake", ());

    // Keep the request pending through reload so the new page can open after hydration.
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        if PENDING_WAKE.load(Ordering::SeqCst) == request {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.reload();
            }
        }
    });
}

#[tauri::command]
pub fn island_wake(app: AppHandle) {
    wake_island(&app);
}

#[tauri::command]
pub fn island_focus(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_focus();
    }
}

/// Return focus to the window the user worked in before touching the island.
pub fn restore_foreground() {
    let h = *LAST_FG.lock().unwrap();
    if h != 0 {
        unsafe {
            let _ = SetForegroundWindow(HWND(h as _));
        }
    }
}

#[tauri::command]
pub fn island_blur() {
    restore_foreground();
}

fn layout_code() -> String {
    unsafe {
        let fg = GetForegroundWindow();
        let tid = GetWindowThreadProcessId(fg, None);
        let hkl = GetKeyboardLayout(tid);
        let lang = (hkl.0 as usize & 0xFFFF) as u16;
        let primary = lang & 0x3FF;
        match primary {
            0x19 => "RU", 0x09 => "EN", 0x22 => "UA", 0x23 => "BY", 0x07 => "DE", 0x0C => "FR", 0x0A => "ES",
            0x10 => "IT", 0x15 => "PL", 0x1F => "TR", 0x3F => "KZ", 0x11 => "JA", 0x04 => "ZH", 0x12 => "KO",
            0x16 => "PT", 0x05 => "CS", 0x2C => "AZ", 0x2B => "HY", 0x37 => "KA", 0x43 => "UZ",
            _ => "??",
        }
        .to_string()
    }
}

fn is_fullscreen() -> bool {
    unsafe {
        let Ok(state) = SHQueryUserNotificationState() else { return false };
        if state != QUNS_BUSY && state != QUNS_RUNNING_D3D_FULL_SCREEN && state != QUNS_PRESENTATION_MODE {
            return false;
        }
        let foreground = GetForegroundWindow();
        if foreground.0.is_null() || foreground == GetShellWindow() || IsIconic(foreground).as_bool() {
            return false;
        }
        let mut pid = 0;
        GetWindowThreadProcessId(foreground, Some(&mut pid));
        if pid == std::process::id() { return false; }

        let monitor = MonitorFromWindow(foreground, MONITOR_DEFAULTTONULL);
        if monitor.0.is_null() { return false; }
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let mut window = RECT::default();
        if !GetMonitorInfoW(monitor, &mut info).as_bool() || GetWindowRect(foreground, &mut window).is_err() {
            return false;
        }
        // A notification state can linger after Alt+Tab. Check the actual foreground window.
        let bounds = info.rcMonitor;
        (window.left - bounds.left).abs() <= 2 && (window.top - bounds.top).abs() <= 2
            && (window.right - bounds.right).abs() <= 2 && (window.bottom - bounds.bottom).abs() <= 2
    }
}

pub fn start(app: AppHandle) {
    // Cursor / click-through thread (SPEC §2.4.1)
    let a = app.clone();
    std::thread::spawn(move || {
        let mut ignoring: Option<bool> = None;
        let mut last_emit = (i32::MIN, i32::MIN);
        let mut last_inside = false;
        let mut was_down = false;
        loop {
            std::thread::sleep(Duration::from_millis(16));
            let Some(win) = a.get_webview_window("main") else { continue };
            let (Ok(pos), Ok(isize), Ok(wscale)) = (win.inner_position(), win.inner_size(), win.scale_factor()) else { continue };
            let mut p = POINT::default();
            let down = unsafe {
                let _ = GetCursorPos(&mut p);
                (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0
                    || (GetAsyncKeyState(VK_RBUTTON.0 as i32) as u16 & 0x8000) != 0
            };
            let pm = *PAGE.lock().unwrap();
            let sx = if pm.css_w > 50.0 && isize.width > 50 {
                isize.width as f64 / pm.css_w
            } else {
                pm.dpr.max(wscale)
            };
            let sy = if pm.css_h > 50.0 && isize.height > 50 {
                isize.height as f64 / pm.css_h
            } else {
                sx
            };
            let r = *RECT_STATE.lock().unwrap();
            let lx = (p.x - pos.x) as f64 / sx;
            let ly = (p.y - pos.y) as f64 / sy;
            let pad = if r.open { 28.0 } else { 6.0 };
            let inside = lx >= r.x - pad && lx <= r.x + r.w + pad && ly >= r.y.min(0.0) - pad && ly <= r.y + r.h + pad;
            if down && !was_down && r.open && !inside {
                let _ = a.emit_to("main", "outside-click", ());
            }
            was_down = down;
            // when tucked: a thin strip at the top edge brings it back
            let edge = r.tucked && (-1.0..=10.0).contains(&ly) && lx >= r.x - 20.0 && lx <= r.x + r.w + 20.0;
            let want_ignore = !(r.grab || (inside && !r.tucked && !r.through));
            if ignoring != Some(want_ignore) && win.set_ignore_cursor_events(want_ignore).is_ok() {
                ignoring = Some(want_ignore);
            }
            let key = ((lx as i32) / 2, (ly as i32) / 2);
            if key != last_emit || inside != last_inside || edge {
                last_emit = key;
                last_inside = inside;
                let _ = a.emit_to("main", "cursor", json!({ "x": lx, "y": ly, "edge": edge, "inside": inside }));
            }
        }
    });

    // Watchers: foreground, caps, layout, fullscreen, volume, topmost
    let a = app.clone();
    std::thread::spawn(move || {
        let own = main_hwnd(&a).map(|h| h.0 as isize).unwrap_or(0);
        let mut caps: Option<bool> = None;
        let mut layout = String::new();
        let mut fs: Option<bool> = None;
        let mut vol: Option<(i32, bool)> = None;
        let mut tick: u64 = 0;
        crate::audio::com_init();
        loop {
            std::thread::sleep(Duration::from_millis(150));
            tick += 1;
            unsafe {
                let fg = GetForegroundWindow();
                if fg.0 as isize != 0 && fg.0 as isize != own {
                    let mut pid = 0u32;
                    GetWindowThreadProcessId(fg, Some(&mut pid));
                    if pid != std::process::id() {
                        *LAST_FG.lock().unwrap() = fg.0 as isize;
                    }
                }
                let c = (GetKeyState(VK_CAPITAL.0 as i32) & 1) != 0;
                if caps.is_some() && caps != Some(c) {
                    let _ = a.emit_to("main", "caps", c);
                }
                caps = Some(c);
            }
            let l = layout_code();
            if !layout.is_empty() && l != layout {
                let _ = a.emit_to("main", "layout", &l);
            }
            if l != layout {
                let _ = a.emit_to("main", "layout:state", &l);
            }
            layout = l;
            let f = is_fullscreen();
            if fs == Some(true) && !f {
                island_place(a.clone());
            }
            // Refresh the state after WebView startup or reload, in case it missed the transition.
            if fs != Some(f) || tick % 13 == 0 {
                let _ = a.emit_to("main", "fullscreen", f);
                let _ = a.emit_to("snow", "fullscreen", f);
            }
            fs = Some(f);
            if let Some(v) = crate::audio::volume_read() {
                let key = ((v.0 * 100.0).round() as i32, v.1);
                if vol.is_some() && vol != Some(key) {
                    let _ = a.emit_to("main", "volume", json!({ "level": v.0, "muted": v.1 }));
                }
                vol = Some(key);
            }
            if tick % 13 == 0 && !f {
                if let Some(h) = main_hwnd(&a) {
                    unsafe {
                        let _ = SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                    }
                }
            }
        }
    });
}

/// Hide the island from its own screenshots (SetWindowDisplayAffinity, SPEC §1.3).
pub fn exclude_from_capture(app: &AppHandle) {
    if let Some(h) = main_hwnd(app) {
        unsafe {
            let _ = SetWindowDisplayAffinity(h, WDA_EXCLUDEFROMCAPTURE);
            let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
            SetWindowLongPtrW(h, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW.0 as isize);
        }
    }
}
