use serde_json::{json, Value};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use crate::shell::NO_WINDOW;

fn find_scrcpy() -> Option<PathBuf> {
    if let Ok(out) = Command::new("where").arg("scrcpy.exe").creation_flags(NO_WINDOW).output() {
        if out.status.success() {
            if let Some(line) = String::from_utf8_lossy(&out.stdout).lines().next() {
                let p = PathBuf::from(line.trim());
                if p.exists() {
                    return Some(p);
                }
            }
        }
    }
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let appdata = std::env::var("APPDATA").unwrap_or_default();
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    for c in [
        format!("{}\\scrcpy\\scrcpy.exe", pf),
        format!("{}\\Programs\\scrcpy\\scrcpy.exe", local),
        format!("{}\\scrcpy\\scrcpy.exe", local),
        format!("{}\\app.island.replica\\scrcpy\\scrcpy.exe", appdata),
        format!("{}\\app.island.replica\\scrcpy.exe", appdata),
    ] {
        let p = PathBuf::from(c);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

#[tauri::command]
pub fn scrcpy_status() -> Value {
    match find_scrcpy() {
        Some(p) => json!({ "available": true, "path": p.to_string_lossy() }),
        None => json!({ "available": false, "path": "" }),
    }
}

/// Launches standard `scrcpy.exe` for Android screen mirroring/control.
/// Strictly requires explicit owner consent (`consent == true`) and never bypasses USB debugging prompts.
#[tauri::command]
pub fn scrcpy_launch(consent: bool, stay_awake: Option<bool>, turn_screen_off: Option<bool>) -> Value {
    if !consent {
        return json!({ "ok": false, "error": crate::language::text("Требуется явное подтверждение владельца устройства.","Explicit consent from the device owner is required.") });
    }
    let Some(path) = find_scrcpy() else {
        return json!({
            "ok": false,
            "error": crate::language::text("scrcpy.exe не найден. Установите официальный scrcpy и разрешите отладку по USB на телефоне.","scrcpy.exe not found. Install official scrcpy and authorize USB debugging on your phone.")
        });
    };
    let mut cmd = Command::new(&path);
    if let Some(dir) = path.parent() {
        cmd.current_dir(dir);
    }
    cmd.arg("--window-title=Northline Phone");
    if stay_awake.unwrap_or(true) {
        cmd.arg("--stay-awake");
    }
    if turn_screen_off.unwrap_or(false) {
        cmd.arg("--turn-screen-off");
    }
    match cmd.creation_flags(NO_WINDOW).spawn() {
        Ok(_) => json!({ "ok": true, "path": path.to_string_lossy() }),
        Err(e) => json!({ "ok": false, "error": format!("{}: {}", crate::language::text("Не удалось запустить scrcpy","Failed to launch scrcpy"), e) }),
    }
}
