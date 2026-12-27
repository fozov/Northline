use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::io::{Cursor, Write};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows::Win32::Graphics::Gdi::*;

#[derive(Clone)]
struct RecState {
    active: bool,
    format: String,
    started_at: u64,
    stop: Option<Arc<AtomicBool>>,
}

static REC: Lazy<Mutex<RecState>> = Lazy::new(|| Mutex::new(RecState { active: false, format: String::new(), started_at: 0, stop: None }));

fn videos_dir() -> PathBuf {
    let d = std::env::var("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(|_| crate::db::data_dir())
        .join("Videos")
        .join("Northline");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn grab_region(rx: i32, ry: i32, rw: u32, rh: u32) -> Option<image::RgbaImage> {
    let (w, h) = (rw as i32, rh as i32);
    if w < 4 || h < 4 {
        return None;
    }
    unsafe {
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(mem, bmp.into());
        let _ = BitBlt(mem, 0, 0, w, h, Some(screen), rx, ry, SRCCOPY | CAPTUREBLT);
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
        image::RgbaImage::from_raw(rw, rh, buf)
    }
}

/// Write a standards-compliant MJPEG AVI container (plays natively in Windows Photos, VLC, Telegram, Discord).
fn write_mjpeg_avi(path: &PathBuf, jpegs: &[Vec<u8>], w: u32, h: u32, fps: u32) -> std::io::Result<()> {
    let mut movi_data = Vec::<u8>::new();
    let mut idx = Vec::<u8>::new();
    let mut offset = 4u32;
    for jpg in jpegs {
        movi_data.extend_from_slice(b"00dc");
        movi_data.extend_from_slice(&(jpg.len() as u32).to_le_bytes());
        movi_data.extend_from_slice(jpg);
        let pad = jpg.len() % 2;
        if pad == 1 {
            movi_data.push(0);
        }
        idx.extend_from_slice(b"00dc");
        idx.extend_from_slice(&16u32.to_le_bytes()); // AVIIF_KEYFRAME
        idx.extend_from_slice(&offset.to_le_bytes());
        idx.extend_from_slice(&(jpg.len() as u32).to_le_bytes());
        offset += 8 + jpg.len() as u32 + pad as u32;
    }

    let us_per_frame = 1_000_000u32 / fps.max(1);
    let frames = jpegs.len() as u32;

    let mut avih = Vec::with_capacity(56);
    avih.extend_from_slice(&us_per_frame.to_le_bytes());
    avih.extend_from_slice(&(w * h * fps).to_le_bytes());
    avih.extend_from_slice(&0u32.to_le_bytes());
    avih.extend_from_slice(&0x10u32.to_le_bytes()); // AVIF_HASINDEX
    avih.extend_from_slice(&frames.to_le_bytes());
    avih.extend_from_slice(&0u32.to_le_bytes());
    avih.extend_from_slice(&1u32.to_le_bytes()); // streams
    avih.extend_from_slice(&(w * h * 3).to_le_bytes());
    avih.extend_from_slice(&w.to_le_bytes());
    avih.extend_from_slice(&h.to_le_bytes());
    avih.extend_from_slice(&[0u8; 16]);

    let mut strh = Vec::with_capacity(56);
    strh.extend_from_slice(b"vids");
    strh.extend_from_slice(b"MJPG");
    strh.extend_from_slice(&0u32.to_le_bytes());
    strh.extend_from_slice(&0u16.to_le_bytes());
    strh.extend_from_slice(&0u16.to_le_bytes());
    strh.extend_from_slice(&0u32.to_le_bytes());
    strh.extend_from_slice(&1u32.to_le_bytes()); // scale
    strh.extend_from_slice(&fps.max(1).to_le_bytes()); // rate
    strh.extend_from_slice(&0u32.to_le_bytes());
    strh.extend_from_slice(&frames.to_le_bytes());
    strh.extend_from_slice(&(w * h * 3).to_le_bytes());
    strh.extend_from_slice(&10000u32.to_le_bytes());
    strh.extend_from_slice(&0u32.to_le_bytes());
    strh.extend_from_slice(&0u16.to_le_bytes());
    strh.extend_from_slice(&0u16.to_le_bytes());
    strh.extend_from_slice(&(w as u16).to_le_bytes());
    strh.extend_from_slice(&(h as u16).to_le_bytes());

    let mut strf = Vec::with_capacity(40);
    strf.extend_from_slice(&40u32.to_le_bytes());
    strf.extend_from_slice(&(w as i32).to_le_bytes());
    strf.extend_from_slice(&(h as i32).to_le_bytes());
    strf.extend_from_slice(&1u16.to_le_bytes());
    strf.extend_from_slice(&24u16.to_le_bytes());
    strf.extend_from_slice(b"MJPG");
    strf.extend_from_slice(&(w * h * 3).to_le_bytes());
    strf.extend_from_slice(&[0u8; 16]);

    let mut strl = Vec::new();
    strl.extend_from_slice(b"strl");
    strl.extend_from_slice(b"strh");
    strl.extend_from_slice(&(strh.len() as u32).to_le_bytes());
    strl.extend_from_slice(&strh);
    strl.extend_from_slice(b"strf");
    strl.extend_from_slice(&(strf.len() as u32).to_le_bytes());
    strl.extend_from_slice(&strf);

    let mut hdrl = Vec::new();
    hdrl.extend_from_slice(b"hdrl");
    hdrl.extend_from_slice(b"avih");
    hdrl.extend_from_slice(&(avih.len() as u32).to_le_bytes());
    hdrl.extend_from_slice(&avih);
    hdrl.extend_from_slice(b"LIST");
    hdrl.extend_from_slice(&(strl.len() as u32).to_le_bytes());
    hdrl.extend_from_slice(&strl);

    let movi_len = 4 + movi_data.len() as u32;
    let total_riff = 4 + 8 + hdrl.len() as u32 + 8 + movi_len + 8 + idx.len() as u32;

    let mut f = std::fs::File::create(path)?;
    f.write_all(b"RIFF")?;
    f.write_all(&total_riff.to_le_bytes())?;
    f.write_all(b"AVI ")?;
    f.write_all(b"LIST")?;
    f.write_all(&(hdrl.len() as u32).to_le_bytes())?;
    f.write_all(&hdrl)?;
    f.write_all(b"LIST")?;
    f.write_all(&movi_len.to_le_bytes())?;
    f.write_all(b"movi")?;
    f.write_all(&movi_data)?;
    f.write_all(b"idx1")?;
    f.write_all(&(idx.len() as u32).to_le_bytes())?;
    f.write_all(&idx)?;
    f.flush()?;
    Ok(())
}

pub fn start_region(app: AppHandle, rx: i32, ry: i32, rw: u32, rh: u32, format: String) {
    let stop = Arc::new(AtomicBool::new(false));
    let started_at = chrono::Utc::now().timestamp_millis() as u64;
    let fmt = if format == "gif" { "gif".to_string() } else { "video".to_string() };
    let rw = (rw & !1).max(16);
    let rh = (rh & !1).max(16);

    {
        let mut g = REC.lock().unwrap();
        if g.active {
            if let Some(old) = g.stop.take() {
                old.store(true, Ordering::SeqCst);
            }
        }
        g.active = true;
        g.format = fmt.clone();
        g.started_at = started_at;
        g.stop = Some(stop.clone());
    }

    let _ = app.emit_to("main", "recording", json!({ "active": true, "format": fmt, "startedAt": started_at }));

    std::thread::spawn(move || {
        let fps: u32 = if fmt == "gif" { 10 } else { 15 };
        let frame_dur = Duration::from_millis(1000 / fps as u64);
        let max_dur = Duration::from_secs(60);
        let t0 = Instant::now();

        let mut gif_frames: Vec<image::RgbaImage> = vec![];
        let mut jpg_frames: Vec<Vec<u8>> = vec![];
        let mut thumb = String::new();

        while !stop.load(Ordering::SeqCst) && t0.elapsed() < max_dur {
            let tick = Instant::now();
            if let Some(img) = grab_region(rx, ry, rw, rh) {
                if thumb.is_empty() {
                    let t = image::DynamicImage::ImageRgba8(img.clone()).thumbnail(232, 144);
                    let mut out = Cursor::new(Vec::new());
                    if t.to_rgb8().write_to(&mut out, image::ImageFormat::Jpeg).is_ok() {
                        use base64::Engine;
                        thumb = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(out.into_inner()));
                    }
                }
                if fmt == "gif" {
                    // keep GIF lightweight and snappy (cap width at 720px)
                    let gimg = if img.width() > 720 {
                        let k = 720.0 / img.width() as f32;
                        image::imageops::resize(&img, 720, (img.height() as f32 * k).round() as u32, image::imageops::FilterType::Triangle)
                    } else {
                        img
                    };
                    gif_frames.push(gimg);
                } else {
                    let rgb = image::DynamicImage::ImageRgba8(img).to_rgb8();
                    let mut out = Cursor::new(Vec::new());
                    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82);
                    if enc.encode_image(&rgb).is_ok() {
                        jpg_frames.push(out.into_inner());
                    }
                }
            }
            let spent = tick.elapsed();
            if spent < frame_dur {
                std::thread::sleep(frame_dur - spent);
            }
        }

        let dur_ms = t0.elapsed().as_millis() as u64;
        let _ = app.emit_to("main", "recording", Value::Null);
        {
            let mut g = REC.lock().unwrap();
            g.active = false;
            g.stop = None;
        }

        let stamp = chrono::Local::now().format("%Y-%m-%d_%H-%M-%S");
        let dir = videos_dir();
        let saved_path: Option<(PathBuf, String)> = if fmt == "gif" && !gif_frames.is_empty() {
            let p = dir.join(format!("Northline_{}.gif", stamp));
            let res = std::fs::File::create(&p).ok().map(|f| {
                let mut enc = image::codecs::gif::GifEncoder::new_with_speed(f, 15);
                let _ = enc.set_repeat(image::codecs::gif::Repeat::Infinite);
                let delay = image::Delay::from_numer_denom_ms(1000 / fps, 1);
                for fr in gif_frames {
                    let _ = enc.encode_frame(image::Frame::from_parts(fr, 0, 0, delay));
                }
            });
            res.map(|_| (p, "GIF".into()))
        } else if !jpg_frames.is_empty() {
            let avi_path = dir.join(format!("Northline_{}.avi", stamp));
            if write_mjpeg_avi(&avi_path, &jpg_frames, rw, rh, fps).is_ok() {
                // If ffmpeg happens to be installed, remux to crisp H.264 MP4 and remove temporary AVI
                let mp4_path = dir.join(format!("Northline_{}.mp4", stamp));
                let ok_mp4 = std::process::Command::new("ffmpeg")
                    .args(["-y", "-i", &avi_path.to_string_lossy(), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", &mp4_path.to_string_lossy()])
                    .creation_flags(crate::shell::NO_WINDOW)
                    .output()
                    .map(|o| o.status.success())
                    .unwrap_or(false);
                if ok_mp4 {
                    let _ = std::fs::remove_file(&avi_path);
                    Some((mp4_path, "MP4".into()))
                } else {
                    Some((avi_path, "AVI".into()))
                }
            } else {
                None
            }
        } else {
            None
        };

        if let Some((path, label)) = saved_path {
            let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            let _ = app.emit_to(
                "main",
                "peek",
                json!({
                    "kind": "recorded",
                    "path": path.to_string_lossy().to_string(),
                    "format": label,
                    "durMs": dur_ms,
                    "size": size,
                    "thumb": thumb,
                }),
            );
        } else {
            let _ = app.emit_to("main", "peek", json!({ "kind": "error", "title": crate::language::text("Не удалось сохранить запись","Could not save recording") }));
        }
    });
}

#[tauri::command]
pub fn record_stop() {
    if let Some(s) = REC.lock().unwrap().stop.take() {
        s.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
pub fn record_state() -> Value {
    let g = REC.lock().unwrap();
    if g.active {
        json!({ "active": true, "format": g.format, "startedAt": g.started_at })
    } else {
        Value::Null
    }
}
