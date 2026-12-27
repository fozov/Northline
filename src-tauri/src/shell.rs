use base64::Engine;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use windows::core::{HSTRING, PCWSTR};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
use windows::Win32::UI::Shell::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub const NO_WINDOW: u32 = 0x0800_0000;
static ICONS: Lazy<Mutex<HashMap<String, String>>> = Lazy::new(|| Mutex::new(HashMap::new()));

/// Extract the shell icon of a file/folder/exe/lnk as a 48px PNG data URL.
#[tauri::command]
pub fn file_icon(path: String) -> String {
    if let Some(v) = ICONS.lock().unwrap().get(&path) {
        return v.clone();
    }
    let r = unsafe { icon_png(&path) }.unwrap_or_default();
    ICONS.lock().unwrap().insert(path, r.clone());
    r
}

unsafe fn icon_png(path: &str) -> Option<String> {
    let mut info = SHFILEINFOW::default();
    let w = HSTRING::from(path);
    let r = SHGetFileInfoW(
        PCWSTR(w.as_ptr()),
        FILE_FLAGS_AND_ATTRIBUTES(0),
        Some(&mut info),
        std::mem::size_of::<SHFILEINFOW>() as u32,
        SHGFI_SYSICONINDEX,
    );
    if r == 0 {
        return None;
    }
    // jumbo/extra-large image list for crisp icons
    let list: windows::Win32::UI::Controls::IImageList = SHGetImageList(SHIL_EXTRALARGE as i32).ok()?;
    let hicon = list.GetIcon(info.iIcon, 0x20 /*ILD_TRANSPARENT*/).ok()?;
    let size = 48i32;
    let hdc = CreateCompatibleDC(None);
    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: size,
            biHeight: -size,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
    let bmp = CreateDIBSection(Some(hdc), &bmi, DIB_RGB_COLORS, &mut bits, None, 0).ok()?;
    let old = SelectObject(hdc, bmp.into());
    let _ = DrawIconEx(hdc, 0, 0, hicon, size, size, 0, None, DI_NORMAL);
    let px = std::slice::from_raw_parts(bits as *const u8, (size * size * 4) as usize);
    let mut rgba = Vec::with_capacity(px.len());
    for c in px.chunks(4) {
        rgba.extend_from_slice(&[c[2], c[1], c[0], c[3]]);
    }
    SelectObject(hdc, old);
    let _ = DeleteObject(bmp.into());
    let _ = DeleteDC(hdc);
    let _ = DestroyIcon(hicon);
    let img = image::RgbaImage::from_raw(size as u32, size as u32, rgba)?;
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Png).ok()?;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(out.into_inner())))
}

pub fn shell_exec(target: &str, verb: &str, params: Option<&str>) -> bool {
    let t = HSTRING::from(target);
    let v = HSTRING::from(verb);
    let p = params.map(HSTRING::from);
    unsafe {
        let r = ShellExecuteW(
            None,
            PCWSTR(v.as_ptr()),
            PCWSTR(t.as_ptr()),
            p.as_ref().map(|h| PCWSTR(h.as_ptr())).unwrap_or(PCWSTR::null()),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
        r.0 as isize > 32
    }
}

#[tauri::command]
pub fn open_path(path: String) -> bool {
    shell_exec(&path, "open", None)
}

#[tauri::command]
pub fn open_admin(path: String) -> bool {
    shell_exec(&path, "runas", None)
}

#[tauri::command]
pub fn reveal_path(path: String) {
    let _ = std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path)).spawn();
}

#[tauri::command]
pub fn file_info(path: String) -> Value {
    let p = Path::new(&path);
    let md = std::fs::metadata(p).ok();
    json!({
        "path": path,
        "name": p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| path.clone()),
        "ext": p.extension().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default(),
        "size": md.as_ref().map(|m| m.len()).unwrap_or(0),
        "dir": md.as_ref().map(|m| m.is_dir()).unwrap_or(false),
        "exists": md.is_some(),
    })
}

#[tauri::command]
pub fn image_thumb(path: String) -> String {
    crate::clip::thumb(&path)
}

fn walk(dir: &Path, out: &mut Vec<Value>, depth: u32) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth < 4 {
                walk(&p, out, depth + 1);
            }
            continue;
        }
        let ext = p.extension().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
        if ext != "lnk" && ext != "url" && ext != "appref-ms" {
            continue;
        }
        let name = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let l = name.to_lowercase();
        if l.contains("uninstall") || l.contains("удал") || l.contains("readme") || l.contains("help") {
            continue;
        }
        out.push(json!({ "name": name, "path": p.to_string_lossy() }));
    }
}

/// Start Menu + Desktop shortcuts (SPEC: palette_apps).
#[tauri::command]
pub async fn palette_apps() -> Vec<Value> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut out = vec![];
        let env = |k: &str| std::env::var(k).map(PathBuf::from).ok();
        if let Some(a) = env("APPDATA") {
            walk(&a.join("Microsoft\\Windows\\Start Menu\\Programs"), &mut out, 0);
        }
        if let Some(a) = env("PROGRAMDATA") {
            walk(&a.join("Microsoft\\Windows\\Start Menu\\Programs"), &mut out, 0);
        }
        if let Some(a) = env("USERPROFILE") {
            walk(&a.join("Desktop"), &mut out, 3);
        }
        if let Some(a) = env("PUBLIC") {
            walk(&a.join("Desktop"), &mut out, 3);
        }
        let mut seen = std::collections::HashSet::new();
        out.retain(|v| seen.insert(v["name"].as_str().unwrap_or("").to_lowercase()));
        out
    })
    .await
    .unwrap_or_default()
}

/// Recent files (SPEC: palette_recent).
#[tauri::command]
pub fn palette_recent() -> Vec<Value> {
    let Some(dir) = std::env::var("APPDATA").ok().map(|a| PathBuf::from(a).join("Microsoft\\Windows\\Recent")) else { return vec![] };
    let mut v: Vec<(std::time::SystemTime, Value)> = std::fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().extension().map(|x| x == "lnk").unwrap_or(false))
                .map(|e| {
                    let t = e.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH);
                    let p = e.path();
                    (t, json!({ "name": p.file_stem().unwrap().to_string_lossy(), "path": p.to_string_lossy() }))
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| b.0.cmp(&a.0));
    v.into_iter().take(40).map(|x| x.1).collect()
}

/// Run a shell command (SPEC: run_shell) — `>` prefix in palette.
#[tauri::command]
pub fn run_shell(cmd: String, admin: bool) {
    if admin {
        shell_exec("cmd.exe", "runas", Some(&format!("/k {}", cmd)));
    } else {
        let _ = std::process::Command::new("cmd.exe").raw_arg(format!("/k {}", cmd)).creation_flags(0x10 /*NEW_CONSOLE*/).spawn();
    }
}

#[tauri::command]
pub fn open_url(url: String) {
    shell_exec(&url, "open", None);
}
