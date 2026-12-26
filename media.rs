use base64::Engine;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::sync::Mutex;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;

static COVER: Lazy<Mutex<(String, String)>> = Lazy::new(|| Mutex::new((String::new(), String::new())));
static MGR: Lazy<Mutex<Option<Manager>>> = Lazy::new(|| Mutex::new(None));

fn manager() -> Option<Manager> {
    let mut g = MGR.lock().unwrap();
    if g.is_none() {
        *g = Manager::RequestAsync().ok()?.get().ok();
    }
    g.clone()
}

fn pick_session(m: &Manager, ignored: &[String]) -> Option<Session> {
    let sessions = m.GetSessions().ok()?;
    let mut best: Option<Session> = None;
    for s in sessions {
        let id = s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default().to_lowercase();
        if ignored.iter().any(|i| !i.is_empty() && id.contains(&i.to_lowercase())) {
            continue;
        }
        let playing = s.GetPlaybackInfo().and_then(|p| p.PlaybackStatus()).map(|st| st == Status::Playing).unwrap_or(false);
        if playing {
            return Some(s);
        }
        if best.is_none() {
            best = Some(s);
        }
    }
    if let Ok(cur) = m.GetCurrentSession() {
        let id = cur.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default().to_lowercase();
        if !ignored.iter().any(|i| !i.is_empty() && id.contains(&i.to_lowercase())) {
            return Some(cur);
        }
    }
    best
}

fn read_cover(s: &Session) -> Option<String> {
    let props = s.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let thumb = props.Thumbnail().ok()?;
    let stream = thumb.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()? as u32;
    if size == 0 || size > 8_000_000 {
        return None;
    }
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    reader.LoadAsync(size).ok()?.get().ok()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf).ok()?;
    let mime = if buf.starts_with(&[0x89, b'P']) { "image/png" } else { "image/jpeg" };
    Some(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(buf)))
}

fn app_name(id: &str) -> String {
    let l = id.to_lowercase();
    let map = [
        ("spotify", "Spotify"), ("chrome", "Chrome"), ("msedge", "Edge"), ("firefox", "Firefox"), ("opera", "Opera"),
        ("yandex", "Яндекс"), ("telegram", "Telegram"), ("vlc", "VLC"), ("zune", "Медиаплеер"), ("music", "Музыка"),
        ("aimp", "AIMP"), ("brave", "Brave"), ("vivaldi", "Vivaldi"), ("discord", "Discord"), ("yandexmusic", "Яндекс Музыка"),
    ];
    for (k, v) in map {
        if l.contains(k) {
            return v.to_string();
        }
    }
    id.rsplit(['\\', '!', '.']).find(|s| !s.is_empty() && *s != "exe").unwrap_or(id).to_string()
}

#[tauri::command]
pub async fn media_state() -> Value {
    tauri::async_runtime::spawn_blocking(|| media_state_sync()).await.unwrap_or(Value::Null)
}

fn media_state_sync() -> Value {
    let ignored: Vec<String> = crate::db::settings()
        .get("mediaIgnored")
        .and_then(|v| v.as_array().cloned())
        .unwrap_or_default()
        .into_iter()
        .filter_map(|v| v.as_str().map(String::from))
        .collect();
    let Some(m) = manager() else { return Value::Null };
    let Some(s) = pick_session(&m, &ignored) else { return Value::Null };
    let Ok(props) = s.TryGetMediaPropertiesAsync().and_then(|a| a.get()) else { return Value::Null };
    let title = props.Title().map(|h| h.to_string()).unwrap_or_default();
    let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
    let album = props.AlbumTitle().map(|h| h.to_string()).unwrap_or_default();
    if title.is_empty() {
        return Value::Null;
    }
    let info = s.GetPlaybackInfo().ok();
    let playing = info.as_ref().and_then(|p| p.PlaybackStatus().ok()).map(|st| st == Status::Playing).unwrap_or(false);
    let ctrl = info.as_ref().and_then(|p| p.Controls().ok());
    let can_seek = ctrl.as_ref().and_then(|c| c.IsPlaybackPositionEnabled().ok()).unwrap_or(false);
    let (mut pos, mut dur) = (0i64, 0i64);
    if let Ok(t) = s.GetTimelineProperties() {
        let start = t.StartTime().map(|d| d.Duration).unwrap_or(0);
        let end = t.EndTime().map(|d| d.Duration).unwrap_or(0);
        let p = t.Position().map(|d| d.Duration).unwrap_or(0);
        dur = (end - start) / 10_000;
        pos = (p - start) / 10_000;
        if playing {
            if let Ok(upd) = t.LastUpdatedTime() {
                // FILETIME ticks (100ns since 1601) -> extrapolate position
                let now = chrono::Utc::now().timestamp_millis() * 10_000 + 116_444_736_000_000_000;
                let delta = (now - upd.UniversalTime) / 10_000;
                if delta > 0 && delta < 6 * 3600 * 1000 {
                    pos += delta;
                }
            }
        }
        if dur > 0 {
            pos = pos.clamp(0, dur);
        }
    }
    let id = s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default();
    let key = format!("{}|{}|{}", id, title, artist);
    let cover = {
        let cached = COVER.lock().unwrap().clone();
        if cached.0 == key {
            cached.1
        } else {
            let c = read_cover(&s).unwrap_or_default();
            *COVER.lock().unwrap() = (key, c.clone());
            c
        }
    };
    json!({
        "title": title, "artist": artist, "album": album, "playing": playing,
        "positionMs": pos, "durationMs": dur, "seekable": can_seek && dur > 0,
        "app": app_name(&id), "appId": id, "cover": cover,
    })
}

#[tauri::command]
pub async fn media_cmd(cmd: String) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let Some(m) = manager() else { return };
        let Some(s) = pick_session(&m, &[]) else { return };
        let r = match cmd.as_str() {
            "play" => s.TryPlayAsync(),
            "pause" => s.TryPauseAsync(),
            "toggle" => s.TryTogglePlayPauseAsync(),
            "next" => s.TrySkipNextAsync(),
            "prev" => s.TrySkipPreviousAsync(),
            _ => return,
        };
        if let Ok(op) = r {
            let _ = op.get();
        }
    })
    .await;
}

#[tauri::command]
pub async fn media_seek(ms: i64) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let Some(m) = manager() else { return };
        let Some(s) = pick_session(&m, &[]) else { return };
        let start = s.GetTimelineProperties().and_then(|t| t.StartTime()).map(|d| d.Duration).unwrap_or(0);
        if let Ok(op) = s.TryChangePlaybackPositionAsync(start + ms * 10_000) {
            let _ = op.get();
        }
    })
    .await;
}

/// Synced lyrics from LRCLIB (SPEC: lyrics.rs).
#[tauri::command]
pub async fn lyrics_get(title: String, artist: String, duration_ms: i64) -> Value {
    let clean = |s: &str| {
        let mut t = s.to_string();
        for pat in [" (", " [", " - remix", " sped up", " slowed", " feat.", " ft."] {
            if let Some(i) = t.to_lowercase().find(pat) {
                t.truncate(i);
            }
        }
        t.trim().to_string()
    };
    let client = reqwest::Client::builder().user_agent("Island/1.2.14 (Windows)").build().unwrap();
    let url = format!(
        "https://lrclib.net/api/get?track_name={}&artist_name={}&duration={}",
        urlenc(&clean(&title)),
        urlenc(&artist),
        duration_ms / 1000
    );
    if let Ok(r) = client.get(&url).send().await {
        if r.status().is_success() {
            if let Ok(v) = r.json::<Value>().await {
                return v;
            }
        }
    }
    let url = format!("https://lrclib.net/api/search?q={}", urlenc(&format!("{} {}", artist, clean(&title))));
    if let Ok(r) = client.get(&url).send().await {
        if let Ok(Value::Array(a)) = r.json::<Value>().await {
            if let Some(v) = a.into_iter().find(|v| v.get("syncedLyrics").map(|s| s.is_string()).unwrap_or(false)) {
                return v;
            }
        }
    }
    Value::Null
}

pub fn urlenc(s: &str) -> String {
    let mut o = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => o.push(b as char),
            _ => o.push_str(&format!("%{:02X}", b)),
        }
    }
    o
}
