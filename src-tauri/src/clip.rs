use base64::Engine;
use clipboard_master::{CallbackResult, ClipboardHandler, Master};
use once_cell::sync::Lazy;
use rusqlite::params;
use serde_json::{json, Value};
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use windows::Win32::UI::Input::KeyboardAndMouse::*;

static SUPPRESS: AtomicBool = AtomicBool::new(false);
static LAST_HASH: Lazy<Mutex<u64>> = Lazy::new(|| Mutex::new(0));

fn h64<T: Hash + ?Sized>(t: &T) -> u64 {
    let mut s = std::collections::hash_map::DefaultHasher::new();
    t.hash(&mut s);
    s.finish()
}

fn source_app() -> String {
    use windows::Win32::System::Threading::*;
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe {
        let fg = GetForegroundWindow();
        let mut pid = 0u32;
        GetWindowThreadProcessId(fg, Some(&mut pid));
        let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() };
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = windows::Win32::Foundation::CloseHandle(h);
        if !ok {
            return String::new();
        }
        let p = String::from_utf16_lossy(&buf[..len as usize]);
        p.rsplit('\\').next().unwrap_or("").to_string()
    }
}

const PASSWORD_APPS: [&str; 6] = ["1password", "bitwarden", "keepass", "keepassxc", "credentialuibroker", "lastpass"];

struct H {
    app: AppHandle,
}

impl ClipboardHandler for H {
    fn on_clipboard_change(&mut self) -> CallbackResult {
        if SUPPRESS.swap(false, Ordering::SeqCst) {
            return CallbackResult::Next;
        }
        std::thread::sleep(std::time::Duration::from_millis(60));
        let src = source_app();
        let low = src.to_lowercase();
        let s = crate::db::settings();
        let excluded: Vec<String> = s
            .get("clipExcludedApps")
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|v| v.as_str().map(|x| x.to_lowercase()))
            .collect();
        if PASSWORD_APPS.iter().any(|p| low.contains(p)) || excluded.iter().any(|e| !e.is_empty() && low.contains(e)) {
            return CallbackResult::Next;
        }
        let Ok(mut cb) = arboard::Clipboard::new() else { return CallbackResult::Next };
        let now = chrono::Utc::now().timestamp_millis();
        if let Ok(text) = cb.get_text() {
            if text.trim().is_empty() {
                return CallbackResult::Next;
            }
            let hash = h64(&text);
            if *LAST_HASH.lock().unwrap() == hash {
                return CallbackResult::Next;
            }
            *LAST_HASH.lock().unwrap() = hash;
            let id = crate::db::with(|c| {
                let _ = c.execute("DELETE FROM clips WHERE hash=?1 AND pinned=0", params![hash.to_string()]);
                let _ = c.execute(
                    "INSERT INTO clips(kind,text,source,hash,ts) VALUES('text',?1,?2,?3,?4)",
                    params![text, src, hash.to_string(), now],
                );
                c.last_insert_rowid()
            });
            trim(&s);
            let preview: String = text.chars().take(200).collect();
            let _ = self.app.emit("clip:new", json!({ "id": id, "kind": "text", "text": preview, "source": src }));
        } else if let Ok(img) = cb.get_image() {
            let hash = h64(&img.bytes[..img.bytes.len().min(200_000)]);
            if *LAST_HASH.lock().unwrap() == hash {
                return CallbackResult::Next;
            }
            *LAST_HASH.lock().unwrap() = hash;
            let dir = crate::db::data_dir().join("clips");
            let _ = std::fs::create_dir_all(&dir);
            let path = dir.join(format!("{}.png", now));
            if let Some(buf) = image::RgbaImage::from_raw(img.width as u32, img.height as u32, img.bytes.into_owned()) {
                if buf.save(&path).is_ok() {
                    let p = path.to_string_lossy().to_string();
                    let id = crate::db::with(|c| {
                        let _ = c.execute(
                            "INSERT INTO clips(kind,image,w,h,source,hash,ts) VALUES('image',?1,?2,?3,?4,?5,?6)",
                            params![p, img.width as i64, img.height as i64, src, hash.to_string(), now],
                        );
                        c.last_insert_rowid()
                    });
                    trim(&s);
                    let _ = self.app.emit(
                        "clip:new",
                        json!({ "id": id, "kind": "image", "thumb": thumb(&p), "w": img.width, "h": img.height, "source": src }),
                    );
                }
            }
        }
        CallbackResult::Next
    }
}

fn trim(s: &Value) {
    let limit = s.get("clipLimit").and_then(|v| v.as_i64()).unwrap_or(80).clamp(20, 500);
    let old: Vec<(i64, Option<String>)> = crate::db::with(|c| {
        let mut st = c
            .prepare("SELECT id,image FROM clips WHERE pinned=0 ORDER BY ts DESC LIMIT -1 OFFSET ?1")
            .unwrap();
        st.query_map(params![limit], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().filter_map(|x| x.ok()).collect()
    });
    for (id, img) in old {
        if let Some(p) = img {
            let _ = std::fs::remove_file(p);
        }
        crate::db::with(|c| c.execute("DELETE FROM clips WHERE id=?1", params![id]).ok());
    }
}

pub fn thumb(path: &str) -> String {
    let Ok(img) = image::open(path) else { return String::new() };
    let t = img.thumbnail(240, 160);
    let mut out = std::io::Cursor::new(Vec::new());
    if t.to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).is_err() {
        return String::new();
    }
    format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(out.into_inner()))
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        if let Ok(mut m) = Master::new(H { app }) {
            let _ = m.run();
        }
    });
}

#[tauri::command]
pub fn clip_list() -> Vec<Value> {
    crate::db::with(|c| {
        let mut st = c
            .prepare("SELECT id,kind,text,image,w,h,source,pinned,ts FROM clips ORDER BY pinned DESC, ts DESC LIMIT 500")
            .unwrap();
        st.query_map([], |r| {
            let img: Option<String> = r.get(3)?;
            Ok(json!({
                "id": r.get::<_, i64>(0)?, "kind": r.get::<_, String>(1)?, "text": r.get::<_, Option<String>>(2)?,
                "image": img.clone(), "thumb": img.map(|p| thumb(&p)).unwrap_or_default(),
                "w": r.get::<_, Option<i64>>(4)?, "h": r.get::<_, Option<i64>>(5)?,
                "source": r.get::<_, Option<String>>(6)?, "pinned": r.get::<_, i64>(7)? == 1, "ts": r.get::<_, i64>(8)?,
            }))
        })
        .unwrap()
        .filter_map(|x| x.ok())
        .collect()
    })
}

#[tauri::command]
pub fn clip_delete(id: i64) {
    let img: Option<String> = crate::db::with(|c| c.query_row("SELECT image FROM clips WHERE id=?1", params![id], |r| r.get(0)).ok().flatten());
    if let Some(p) = img {
        let _ = std::fs::remove_file(p);
    }
    crate::db::with(|c| c.execute("DELETE FROM clips WHERE id=?1", params![id]).ok());
}

#[tauri::command]
pub fn clip_clear() {
    let ids: Vec<i64> = crate::db::with(|c| {
        let mut st = c.prepare("SELECT id FROM clips WHERE pinned=0").unwrap();
        st.query_map([], |r| r.get(0)).unwrap().filter_map(|x| x.ok()).collect()
    });
    for id in ids {
        clip_delete(id);
    }
}

#[tauri::command]
pub fn clip_pin(id: i64, pinned: bool) {
    crate::db::with(|c| c.execute("UPDATE clips SET pinned=?1 WHERE id=?2", params![pinned as i64, id]).ok());
}

pub fn set_text(text: &str) {
    SUPPRESS.store(true, Ordering::SeqCst);
    *LAST_HASH.lock().unwrap() = h64(text);
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text.to_string());
    }
}

pub fn set_image(img: &image::RgbaImage) {
    SUPPRESS.store(true, Ordering::SeqCst);
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_image(arboard::ImageData {
            width: img.width() as usize,
            height: img.height() as usize,
            bytes: std::borrow::Cow::Borrowed(img.as_raw()),
        });
    }
}

fn copy_clip(id: i64) -> bool {
    let row: Option<(String, Option<String>, Option<String>)> = crate::db::with(|c| {
        c.query_row("SELECT kind,text,image FROM clips WHERE id=?1", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).ok()
    });
    match row {
        Some((k, Some(t), _)) if k == "text" => {
            set_text(&t);
            true
        }
        Some((_, _, Some(p))) => {
            if let Ok(i) = image::open(&p) {
                set_image(&i.to_rgba8());
                true
            } else {
                false
            }
        }
        _ => false,
    }
}

#[tauri::command]
pub fn clip_copy(id: i64) {
    copy_clip(id);
}

pub fn send_ctrl(vk: VIRTUAL_KEY) {
    let mk = |k: VIRTUAL_KEY, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT { wVk: k, wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, time: 0, dwExtraInfo: 0 },
        },
    };
    let seq = [mk(VK_CONTROL, false), mk(vk, false), mk(vk, true), mk(VK_CONTROL, true)];
    unsafe {
        SendInput(&seq, std::mem::size_of::<INPUT>() as i32);
    }
}

/// Copy the clip, give focus back to the user's window and press Ctrl+V.
#[tauri::command]
pub async fn clip_paste(id: i64) {
    if copy_clip(id) {
        crate::sys::restore_foreground();
        tokio::time::sleep(std::time::Duration::from_millis(120)).await;
        send_ctrl(VK_V);
    }
}

#[tauri::command]
pub async fn paste_plain() {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        if let Ok(t) = cb.get_text() {
            set_text(&t);
        }
    }
    crate::sys::restore_foreground();
    tokio::time::sleep(std::time::Duration::from_millis(120)).await;
    send_ctrl(VK_V);
}

#[tauri::command]
pub fn clip_set_text(text: String) {
    set_text(&text);
}

#[tauri::command]
pub fn clip_set_png(data_url: String) {
    let b64 = data_url.split(',').nth(1).unwrap_or("");
    if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
        if let Ok(i) = image::load_from_memory(&bytes) {
            set_image(&i.to_rgba8());
        }
    }
}

#[tauri::command]
pub fn clip_current_text() -> String {
    arboard::Clipboard::new().and_then(|mut c| c.get_text()).unwrap_or_default()
}
