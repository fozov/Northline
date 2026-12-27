use base64::Engine;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub struct Frame {
    pub x: i32,
    pub y: i32,
    pub img: image::RgbaImage,
}

static FRAME: Lazy<Mutex<Option<Frame>>> = Lazy::new(|| Mutex::new(None));
static MODE: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));

pub fn grab_virtual() -> Option<Frame> {
    unsafe {
        let x = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let y = GetSystemMetrics(SM_YVIRTUALSCREEN);
        let w = GetSystemMetrics(SM_CXVIRTUALSCREEN);
        let h = GetSystemMetrics(SM_CYVIRTUALSCREEN);
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(mem, bmp.into());
        let _ = BitBlt(mem, 0, 0, w, h, Some(screen), x, y, SRCCOPY | CAPTUREBLT);
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut buf = vec![0u8; (w * h * 4) as usize];
        GetDIBits(mem, bmp, 0, h as u32, Some(buf.as_mut_ptr() as _), &mut bmi, DIB_RGB_COLORS);
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        for c in buf.chunks_mut(4) {
            c.swap(0, 2);
            c[3] = 255;
        }
        Some(Frame { x, y, img: image::RgbaImage::from_raw(w as u32, h as u32, buf)? })
    }
}

fn png_data_url(img: &image::RgbaImage) -> String {
    let mut out = std::io::Cursor::new(Vec::new());
    let _ = img.write_to(&mut out, image::ImageFormat::Png);
    format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(out.into_inner()))
}

fn shots_dir() -> std::path::PathBuf {
    let s = crate::db::setting_str("screenshotDir");
    let d = if !s.is_empty() {
        std::path::PathBuf::from(s)
    } else {
        std::env::var("USERPROFILE").map(std::path::PathBuf::from).unwrap_or_default().join("Pictures").join("Island")
    };
    let _ = std::fs::create_dir_all(&d);
    d
}

fn save_shot(app: &AppHandle, img: &image::RgbaImage) {
    let name = format!("Island_{}.png", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"));
    let mut path = shots_dir().join(&name);
    if img.save(&path).is_err() {
        path = crate::db::data_dir().join(&name);
        let _ = img.save(&path);
    }
    crate::clip::set_image(img);
    let p = path.to_string_lossy().to_string();
    let _ = app.emit_to(
        "main",
        "peek",
        json!({ "kind": "screenshot", "path": p, "thumb": crate::clip::thumb(&p), "w": img.width(), "h": img.height() }),
    );
}

/// Start capture: `area` | `screen` | `ocr` | `qr` | `color`.
#[tauri::command]
pub async fn capture_start(app: AppHandle, mode: String) {
    tokio::time::sleep(std::time::Duration::from_millis(180)).await;
    let Some(frame) = tauri::async_runtime::spawn_blocking(grab_virtual).await.ok().flatten() else { return };
    if mode == "screen" {
        // only the monitor under the cursor
        let mut p = windows::Win32::Foundation::POINT::default();
        unsafe {
            let _ = GetCursorPos(&mut p);
        }
        let mon = app
            .get_webview_window("main")
            .and_then(|w| w.available_monitors().ok())
            .unwrap_or_default()
            .into_iter()
            .find(|m| {
                let (mp, ms) = (m.position(), m.size());
                p.x >= mp.x && p.x < mp.x + ms.width as i32 && p.y >= mp.y && p.y < mp.y + ms.height as i32
            });
        let img = match mon {
            Some(m) => image::imageops::crop_imm(
                &frame.img,
                (m.position().x - frame.x) as u32,
                (m.position().y - frame.y) as u32,
                m.size().width,
                m.size().height,
            )
            .to_image(),
            None => frame.img,
        };
        save_shot(&app, &img);
        return;
    }
    let (fx, fy, fw, fh) = (frame.x, frame.y, frame.img.width(), frame.img.height());
    *FRAME.lock().unwrap() = Some(frame);
    *MODE.lock().unwrap() = mode;
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.close();
    }
    let scale = app.get_webview_window("main").and_then(|w| w.scale_factor().ok()).unwrap_or(1.0);
    if let Ok(w) = WebviewWindowBuilder::new(&app, "overlay", WebviewUrl::App("overlay.html".into()))
        .title("Island capture")
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .position(fx as f64 / scale, fy as f64 / scale)
        .inner_size(fw as f64 / scale, fh as f64 / scale)
        .build()
    {
        let _ = w.set_position(tauri::PhysicalPosition::new(fx, fy));
        let _ = w.set_size(tauri::PhysicalSize::new(fw, fh));
    }
}

#[tauri::command]
pub fn capture_frame() -> Value {
    let g = FRAME.lock().unwrap();
    let Some(f) = g.as_ref() else { return Value::Null };
    json!({ "image": png_data_url(&f.img), "w": f.img.width(), "h": f.img.height(), "mode": *MODE.lock().unwrap() })
}

#[tauri::command]
pub fn capture_show(app: AppHandle) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Pixel patch around a point for the magnifier (SPEC: color_patch, 11×11).
#[tauri::command]
pub fn color_patch(x: u32, y: u32) -> Vec<String> {
    let g = FRAME.lock().unwrap();
    let Some(f) = g.as_ref() else { return vec![] };
    let mut v = vec![];
    for dy in -5i32..=5 {
        for dx in -5i32..=5 {
            let (px, py) = (x as i32 + dx, y as i32 + dy);
            if px < 0 || py < 0 || px >= f.img.width() as i32 || py >= f.img.height() as i32 {
                v.push("#000000".into());
            } else {
                let p = f.img.get_pixel(px as u32, py as u32);
                v.push(format!("#{:02x}{:02x}{:02x}", p[0], p[1], p[2]));
            }
        }
    }
    v
}

#[tauri::command]
pub async fn capture_finish(app: AppHandle, x: u32, y: u32, w: u32, h: u32, annotated: Option<String>) {
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.close();
    }
    let mode = MODE.lock().unwrap().clone();
    if mode == "chat_attach" || mode == "chat_attach_mini" {
        let crop = {
            let g = FRAME.lock().unwrap();
            let Some(f) = g.as_ref() else { return };
            if w < 4 || h < 4 { return; }
            let w = w.min(f.img.width().saturating_sub(x));
            let h = h.min(f.img.height().saturating_sub(y));
            image::imageops::crop_imm(&f.img, x, y, w, h).to_image()
        };
        *FRAME.lock().unwrap() = None;
        let url = png_data_url(&crop);
        let payload = json!({ "name": crate::language::text("Снимок экрана.png","Screenshot.png"), "kind": "image", "dataUrl": url });
        if mode == "chat_attach_mini" {
            let _ = app.emit_to("chatmini", "chat:attach", payload);
            if let Some(cw) = app.get_webview_window("chatmini") {
                let _ = cw.show();
                let _ = cw.set_focus();
            }
        } else {
            let _ = app.emit_to("main", "chat:attach", payload);
        }
        return;
    }
    if mode == "record_gif" || mode == "record_video" {
        let (fx, fy) = {
            let g = FRAME.lock().unwrap();
            let Some(f) = g.as_ref() else { return };
            (f.x, f.y)
        };
        *FRAME.lock().unwrap() = None;
        if w >= 8 && h >= 8 {
            let fmt = if mode == "record_gif" { "gif" } else { "video" };
            crate::recorder::start_region(app, fx + x as i32, fy + y as i32, w, h, fmt.into());
        }
        return;
    }
    let crop = {
        let g = FRAME.lock().unwrap();
        let Some(f) = g.as_ref() else { return };
        if mode == "color" {
            let p = f.img.get_pixel(x.min(f.img.width() - 1), y.min(f.img.height() - 1));
            let hex = format!("#{:02X}{:02X}{:02X}", p[0], p[1], p[2]);
            crate::clip::set_text(&hex);
            let mut hist: Vec<Value> = crate::db::kv_get("color_history").and_then(|v| v.as_array().cloned()).unwrap_or_default();
            hist.retain(|v| v.as_str() != Some(&hex));
            hist.insert(0, json!(hex));
            hist.truncate(9);
            crate::db::kv_set("color_history", &json!(hist));
            let _ = app.emit_to("main", "peek", json!({ "kind": "color", "hex": hex, "rgb": [p[0], p[1], p[2]], "history": hist }));
            return;
        }
        if w < 3 || h < 3 {
            return;
        }
        let w = w.min(f.img.width().saturating_sub(x));
        let h = h.min(f.img.height().saturating_sub(y));
        image::imageops::crop_imm(&f.img, x, y, w, h).to_image()
    };
    *FRAME.lock().unwrap() = None;
    let crop = match annotated.and_then(|d| {
        let b = d.split(',').nth(1)?.to_string();
        base64::engine::general_purpose::STANDARD.decode(b).ok()
    }) {
        Some(bytes) => image::load_from_memory(&bytes).map(|i| i.to_rgba8()).unwrap_or(crop),
        None => crop,
    };
    match mode.as_str() {
        "ocr" => {
            let text = tauri::async_runtime::spawn_blocking(move || ocr_image(&crop)).await.ok().flatten().unwrap_or_default();
            if text.trim().is_empty() {
                let _ = app.emit_to("main", "peek", json!({ "kind": "error", "title": crate::language::text("Текст не найден","No text found"), "text": crate::language::text("На выбранной области нет распознаваемого текста","No recognizable text in the selected area") }));
            } else {
                crate::clip::set_text(&text);
                let _ = app.emit_to("main", "peek", json!({ "kind": "ocr", "text": text }));
            }
        }
        "qr" => {
            let gray = image::DynamicImage::ImageRgba8(crop).to_luma8();
            let mut prep = rqrr::PreparedImage::prepare(gray);
            let found = prep.detect_grids().into_iter().find_map(|g| g.decode().ok().map(|(_, s)| s));
            match found {
                Some(t) => {
                    crate::clip::set_text(&t);
                    let _ = app.emit_to("main", "peek", json!({ "kind": "qr", "text": t }));
                }
                None => {
                    let _ = app.emit_to("main", "peek", json!({ "kind": "error", "title": crate::language::text("QR-код не найден","QR code not found"), "text": crate::language::text("Выделите область с QR-кодом целиком","Select the entire QR code") }));
                }
            }
        }
        _ => save_shot(&app, &crop),
    }
}

#[tauri::command]
pub fn capture_cancel(app: AppHandle) {
    *FRAME.lock().unwrap() = None;
    let mode = MODE.lock().unwrap().clone();
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.close();
    }
    if mode == "chat_attach_mini" {
        if let Some(cw) = app.get_webview_window("chatmini") {
            let _ = cw.show();
            let _ = cw.set_focus();
        }
    }
}

/// Native Windows.Media.Ocr (SPEC: ocr.rs).
pub fn ocr_image(img: &image::RgbaImage) -> Option<String> {
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    crate::audio::com_init();
    let mut img = img.clone();
    if img.height() < 60 {
        img = image::imageops::resize(&img, img.width() * 2, img.height() * 2, image::imageops::FilterType::CatmullRom);
    }
    let max = OcrEngine::MaxImageDimension().unwrap_or(10000);
    if img.width() > max || img.height() > max {
        let k = max as f32 / img.width().max(img.height()) as f32;
        img = image::imageops::resize(&img, (img.width() as f32 * k) as u32, (img.height() as f32 * k) as u32, image::imageops::FilterType::Triangle);
    }
    let (w, h) = (img.width(), img.height());
    let mut bgra = img.into_raw();
    for c in bgra.chunks_mut(4) {
        c.swap(0, 2);
    }
    let writer = DataWriter::new().ok()?;
    writer.WriteBytes(&bgra).ok()?;
    let buf = writer.DetachBuffer().ok()?;
    let bmp = SoftwareBitmap::CreateCopyFromBuffer(&buf, BitmapPixelFormat::Bgra8, w as i32, h as i32).ok()?;
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().ok()?;
    let res = engine.RecognizeAsync(&bmp).ok()?.get().ok()?;
    let mut out = String::new();
    for line in res.Lines().ok()? {
        out.push_str(&line.Text().ok()?.to_string());
        out.push('\n');
    }
    Some(out.trim_end().to_string())
}

/// OCR of an image file (SPEC: ocr_file).
#[tauri::command]
pub async fn ocr_file(path: String) -> String {
    tauri::async_runtime::spawn_blocking(move || ocr_image(&image::open(&path).ok()?.to_rgba8()))
        .await
        .ok()
        .flatten()
        .unwrap_or_default()
}
