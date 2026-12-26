use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const MAX_PIN_ATTEMPTS: u32 = 5;
const LOCKOUT_SECS: u64 = 60;

#[derive(Default)]
struct RemoteState {
    running: bool,
    ip: String,
    port: u16,
    pin: String,
    failed_attempts: u32,
    locked_until: Option<Instant>,
    stop: Option<Arc<AtomicBool>>,
}

static STATE: Lazy<Mutex<RemoteState>> = Lazy::new(|| Mutex::new(RemoteState::default()));

fn gen_pin() -> String {
    let n = (chrono::Utc::now().timestamp_nanos_opt().unwrap_or(123456).unsigned_abs() % 9000) + 1000;
    format!("{}", n)
}

fn status_json(s: &RemoteState) -> Value {
    // PIN is intentionally NOT placed in the URL.
    let url = if s.running {
        format!("http://{}:{}/", s.ip, s.port)
    } else {
        String::new()
    };
    let locked_secs = s
        .locked_until
        .and_then(|u| u.checked_duration_since(Instant::now()))
        .map(|d| d.as_secs())
        .unwrap_or(0);
    json!({
        "running": s.running,
        "ip": s.ip,
        "port": s.port,
        "pin": s.pin,
        "url": url,
        "lockedSecs": locked_secs,
    })
}

/// Checks PIN with rate limiting / temporary lockout after MAX_PIN_ATTEMPTS wrong tries.
fn check_pin(candidate: &str) -> Result<(), (u16, String)> {
    let mut g = STATE.lock().unwrap();
    if let Some(until) = g.locked_until {
        if Instant::now() < until {
            let left = until.duration_since(Instant::now()).as_secs().max(1);
            return Err((429, format!("{} {} s", crate::language::text("Слишком много попыток. Повторите через","Too many attempts. Retry in"), left)));
        }
        g.locked_until = None;
        g.failed_attempts = 0;
    }
    if !g.running || g.pin.is_empty() || candidate != g.pin {
        g.failed_attempts += 1;
        if g.failed_attempts >= MAX_PIN_ATTEMPTS {
            g.locked_until = Some(Instant::now() + Duration::from_secs(LOCKOUT_SECS));
            return Err((429, format!("{} {} s", crate::language::text("Слишком много попыток. Повторите через","Too many attempts. Retry in"), LOCKOUT_SECS)));
        }
        return Err((403, format!("{} {}", crate::language::text("Неверный PIN. Осталось попыток:", "Incorrect PIN. Attempts left:"), MAX_PIN_ATTEMPTS - g.failed_attempts)));
    }
    g.failed_attempts = 0;
    Ok(())
}

#[tauri::command]
pub fn remote_status() -> Value {
    status_json(&STATE.lock().unwrap())
}

#[tauri::command]
pub fn remote_start(app: AppHandle) -> Value {
    {
        let g = STATE.lock().unwrap();
        if g.running {
            return status_json(&g);
        }
    }
    let (ip, _adapter) = crate::phone::detect_lan();
    let port = 8788u16;
    let listener = TcpListener::bind(("0.0.0.0", port))
        .or_else(|_| TcpListener::bind(("0.0.0.0", 0)))
        .ok();
    let Some(listener) = listener else {
        return json!({ "running": false, "error": crate::language::text("Не удалось открыть порт","Could not open port") });
    };
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let _ = listener.set_nonblocking(true);
    let pin = gen_pin();
    let stop = Arc::new(AtomicBool::new(false));
    let stop_t = stop.clone();
    let app_t = app.clone();

    {
        let mut g = STATE.lock().unwrap();
        g.running = true;
        g.ip = ip;
        g.port = actual_port;
        g.pin = pin;
        g.failed_attempts = 0;
        g.locked_until = None;
        g.stop = Some(stop);
    }

    std::thread::spawn(move || {
        while !stop_t.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let a = app_t.clone();
                    std::thread::spawn(move || handle_client(stream, &a));
                }
                Err(_) => std::thread::sleep(Duration::from_millis(60)),
            }
        }
    });

    let out = status_json(&STATE.lock().unwrap());
    let _ = app.emit("remote:changed", out.clone());
    out
}

#[tauri::command]
pub fn remote_stop(app: AppHandle) -> Value {
    let mut g = STATE.lock().unwrap();
    if let Some(s) = g.stop.take() {
        s.store(true, Ordering::Relaxed);
    }
    g.running = false;
    g.pin.clear();
    g.failed_attempts = 0;
    g.locked_until = None;
    let out = status_json(&g);
    drop(g);
    let _ = app.emit("remote:changed", out.clone());
    out
}

fn respond(mut s: TcpStream, status: &str, ctype: &str, body: &[u8]) {
    let hdr = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n",
        status,
        ctype,
        body.len()
    );
    let _ = s.write_all(hdr.as_bytes());
    let _ = s.write_all(body);
    let _ = s.flush();
}

fn capture_screen_jpeg(max_w: u32) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
        ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};
    unsafe {
        let w = GetSystemMetrics(SM_CXSCREEN);
        let h = GetSystemMetrics(SM_CYSCREEN);
        if w <= 0 || h <= 0 {
            return None;
        }
        let hdc = GetDC(None);
        let mem = CreateCompatibleDC(Some(hdc));
        let bmp = CreateCompatibleBitmap(hdc, w, h);
        let old = SelectObject(mem, bmp.into());
        let _ = BitBlt(mem, 0, 0, w, h, Some(hdc), 0, 0, SRCCOPY);

        let mut bi = BITMAPINFO {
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
        let _ = GetDIBits(mem, bmp, 0, h as u32, Some(buf.as_mut_ptr() as *mut _), &mut bi, DIB_RGB_COLORS);
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, hdc);

        for px in buf.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }
        let img = image::RgbaImage::from_raw(w as u32, h as u32, buf)?;
        let resized = if (w as u32) > max_w {
            let nh = ((h as f32) * (max_w as f32 / w as f32)).round() as u32;
            image::imageops::resize(&img, max_w, nh.max(1), image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let rgb = image::DynamicImage::ImageRgba8(resized).to_rgb8();
        let mut out = Vec::new();
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 68);
        enc.encode_image(&rgb).ok()?;
        Some(out)
    }
}

fn mouse_action(nx: f64, ny: f64, btn: &str) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        mouse_event, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SetCursorPos, SM_CXSCREEN, SM_CYSCREEN};
    unsafe {
        let w = GetSystemMetrics(SM_CXSCREEN) as f64;
        let h = GetSystemMetrics(SM_CYSCREEN) as f64;
        let x = (nx.clamp(0.0, 1.0) * w).round() as i32;
        let y = (ny.clamp(0.0, 1.0) * h).round() as i32;
        let _ = SetCursorPos(x, y);
        if btn == "right" {
            mouse_event(MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, 0);
            mouse_event(MOUSEEVENTF_RIGHTUP, 0, 0, 0, 0);
        } else {
            mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0);
            mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0);
        }
    }
}

fn send_key(vk: u16) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP, VIRTUAL_KEY};
    unsafe {
        keybd_event(VIRTUAL_KEY(vk).0 as u8, 0, Default::default(), 0);
        keybd_event(VIRTUAL_KEY(vk).0 as u8, 0, KEYEVENTF_KEYUP, 0);
    }
}

fn scroll_action(delta: i32) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{mouse_event, MOUSEEVENTF_WHEEL};
    unsafe {
        mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0);
    }
}

fn type_unicode(text: &str) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
    };
    let mut inputs = Vec::new();
    for ch in text.encode_utf16() {
        inputs.push(INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wScan: ch,
                    dwFlags: KEYEVENTF_UNICODE,
                    ..Default::default()
                },
            },
        });
        inputs.push(INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wScan: ch,
                    dwFlags: KEYEVENTF_UNICODE | KEYEVENTF_KEYUP,
                    ..Default::default()
                },
            },
        });
    }
    if !inputs.is_empty() {
        unsafe {
            let _ = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
    }
}

fn handle_client(stream: TcpStream, _app: &AppHandle) {
    let Ok(mut reader) = stream.try_clone().map(BufReader::new) else { return };
    let mut line = String::new();
    if reader.read_line(&mut line).unwrap_or(0) == 0 {
        return;
    }
    let parts: Vec<&str> = line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let full_path = parts[1];
    let path = full_path.split('?').next().unwrap_or(full_path);

    let mut content_len = 0usize;
    let mut hdr_pin = String::new();
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).unwrap_or(0) == 0 || h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                content_len = v.trim().parse().unwrap_or(0);
            } else if k.eq_ignore_ascii_case("x-northline-pin") {
                hdr_pin = v.trim().to_string();
            }
        }
    }
    let mut body = vec![0u8; content_len.min(64 * 1024)];
    if content_len > 0 {
        let _ = reader.read_exact(&mut body);
    }

    match (method, path) {
        ("GET", "/") => respond(stream, "200 OK", "text/html; charset=utf-8", crate::language::page(MOBILE_HTML).as_bytes()),
        ("GET", "/manifest.json") => respond(stream, "200 OK", "application/manifest+json", MANIFEST_JSON.as_bytes()),
        ("GET", "/icon.svg") => respond(stream, "200 OK", "image/svg+xml", ICON_SVG.as_bytes()),
        ("POST", "/api/auth") => {
            let v: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
            let candidate = v["pin"].as_str().unwrap_or("");
            match check_pin(candidate) {
                Ok(()) => respond(stream, "200 OK", "application/json", br#"{"ok":true}"#),
                Err((code, msg)) => {
                    let st = if code == 429 { "429 Too Many Requests" } else { "403 Forbidden" };
                    let b = json!({ "ok": false, "error": msg }).to_string();
                    respond(stream, st, "application/json", b.as_bytes());
                }
            }
        }
        _ => {
            // PIN MUST come via X-Northline-Pin header (never query string).
            if let Err((code, msg)) = check_pin(&hdr_pin) {
                let st = if code == 429 { "429 Too Many Requests" } else { "403 Forbidden" };
                let b = json!({ "ok": false, "error": msg }).to_string();
                respond(stream, st, "application/json", b.as_bytes());
                return;
            }
            match (method, path) {
                ("GET", "/api/state") => {
                    let load = crate::controls::system_load();
                    let bat = crate::controls::battery();
                    let vol = crate::audio::volume_get();
                    let awake = crate::controls::awake_get();
                    let data = json!({ "load": load, "battery": bat, "volume": vol, "awake": awake });
                    respond(stream, "200 OK", "application/json", data.to_string().as_bytes());
                }
                ("GET", "/api/screen.jpg") => {
                    if let Some(jpg) = capture_screen_jpeg(920) {
                        respond(stream, "200 OK", "image/jpeg", &jpg);
                    } else {
                        respond(stream, "500 Error", "text/plain", b"capture failed");
                    }
                }
                ("POST", "/api/action") => {
                    let v: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                    let act = v["action"].as_str().unwrap_or("");
                    match act {
                        "click" => mouse_action(v["x"].as_f64().unwrap_or(0.5), v["y"].as_f64().unwrap_or(0.5), v["btn"].as_str().unwrap_or("left")),
                        "scroll" => scroll_action(v["delta"].as_i64().unwrap_or(-120) as i32),
                        "text" => { if let Some(t) = v["text"].as_str() { type_unicode(t); } }
                        "key" => {
                            let vk = match v["key"].as_str().unwrap_or("") {
                                "enter" => 0x0D,
                                "backspace" => 0x08,
                                "esc" => 0x1B,
                                "space" => 0x20,
                                "tab" => 0x09,
                                "up" => 0x26,
                                "down" => 0x28,
                                "left" => 0x25,
                                "right" => 0x27,
                                _ => 0,
                            };
                            if vk != 0 { send_key(vk); }
                        }
                        "media_toggle" => send_key(0xB3),
                        "media_next" => send_key(0xB0),
                        "media_prev" => send_key(0xB1),
                        "vol_set" => { if let Some(l) = v["level"].as_f64() { crate::audio::volume_set(l as f32); } }
                        "vol_mute" => crate::audio::volume_mute(),
                        "awake" => { crate::controls::awake_toggle(); }
                        "lock" => { let _ = crate::controls::power_action("lock".into()); }
                        "sleep" => { let _ = crate::controls::power_action("sleep".into()); }
                        "screen_off" => crate::controls::screen_off(),
                        _ => {}
                    }
                    respond(stream, "200 OK", "application/json", br#"{"ok":true}"#);
                }
                _ => respond(stream, "404 Not Found", "text/plain", b"not found"),
            }
        }
    }
}

const MANIFEST_JSON: &str = r##"{
  "name": "Northline Remote",
  "short_name": "Northline",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#05060a",
  "theme_color": "#05060a",
  "icons": [{ "src": "/icon.svg", "sizes": "any", "type": "image/svg+xml" }]
}"##;

const ICON_SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="24" fill="#090b12"/>
  <rect x="14" y="34" width="72" height="32" rx="16" fill="#000" stroke="#8ea2ff" stroke-width="3"/>
  <rect x="34" y="43" width="9" height="14" rx="4.5" fill="#fff"/>
  <rect x="57" y="43" width="9" height="14" rx="4.5" fill="#fff"/>
</svg>"##;

const MOBILE_HTML: &str = r##"<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="theme-color" content="#05060a" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<link rel="manifest" href="/manifest.json" />
<link rel="icon" href="/icon.svg" />
<title>Northline Mobile</title>
<style>
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
  body{margin:0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:radial-gradient(ellipse at top,#141b30,#05060a 65%);color:#f4f7ff;min-height:100vh;padding:12px;display:flex;flex-direction:column;gap:12px}
  .pill{display:flex;align-items:center;justify-content:space-between;background:rgba(0,0,0,.78);border:1px solid rgba(255,255,255,.12);border-radius:999px;padding:10px 16px}
  .card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09);border-radius:18px;padding:12px}
  .screen-wrap{position:relative;border-radius:14px;overflow:hidden;background:#000;touch-action:none}
  #scr{width:100%;display:block;min-height:140px;object-fit:contain}
  .row{display:flex;gap:8px;align-items:center}
  .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
  button{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.1);color:#fff;border-radius:12px;padding:11px 8px;font-size:13px;font-weight:600;cursor:pointer}
  button:active{transform:scale(.95);background:rgba(142,162,255,.35)}
  .acc{background:#8ea2ff;color:#05060a;border:none}
  input[type=text],input[type=password]{flex:1;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.14);color:#fff;border-radius:10px;padding:10px 12px;font-size:14px}
  input[type=range]{flex:1;accent-color:#8ea2ff}
  .sub{font-size:11.5px;color:rgba(255,255,255,.58)}
  .hidden{display:none!important}
  .row input,.row>*{min-width:0}
  .grid{grid-template-columns:repeat(4,minmax(0,1fr))}
  button{min-height:44px;min-width:0;overflow-wrap:anywhere}
  input[type=text]{font-size:16px}
  #scr{min-height:0;cursor:crosshair}
  .screen-wrap{touch-action:pan-y pinch-zoom}
  .sub{color:#bdc5d6}
  @media(max-width:375px){
    .pill{flex-direction:column;align-items:flex-start;gap:4px;border-radius:20px}
    .card.grid{grid-template-columns:repeat(2,minmax(0,1fr))}
    button{padding-inline:4px}
  }
</style>
</head>
<body>
  <div class="pill">
    <div style="display:flex;align-items:center;gap:8px">
      <svg width="26" height="16" viewBox="0 0 26 16"><rect x="1" y="1" width="24" height="14" rx="7" fill="#000" stroke="#8ea2ff" stroke-width="1.5"/><rect x="7" y="4.5" width="3.5" height="7" rx="1.7" fill="#fff"/><rect x="15.5" y="4.5" width="3.5" height="7" rx="1.7" fill="#fff"/></svg>
      <b>Northline Mobile</b>
    </div>
    <span class="sub" id="stats">PIN</span>
  </div>

  <div id="gate" class="card" style="display:flex;flex-direction:column;gap:10px;margin:auto;width:100%;max-width:340px;text-align:center">
    <b>Введите 4-значный PIN с острова</b>
    <div class="sub">PIN не передаётся в URL — авторизация через заголовок.</div>
    <div class="row">
      <input aria-label="PIN с острова" id="pinIn" type="password" inputmode="numeric" maxlength="4" placeholder="••••" style="text-align:center;letter-spacing:6px;font-size:18px" />
      <button class="acc" onclick="login()">Войти</button>
    </div>
    <div role="alert" id="pinErr" class="sub" style="color:#ff6b6b"></div>
  </div>

  <div id="app" class="hidden" style="display:flex;flex-direction:column;gap:12px">
    <div class="card" style="display:flex;flex-direction:column;gap:8px">
      <div class="row" style="justify-content:space-between">
        <span class="sub">Экран ПК · тап = клик</span>
        <div class="row">
          <button style="padding:5px 10px;font-size:12px" onclick="act({action:'scroll',delta:240})">▲</button>
          <button style="padding:5px 10px;font-size:12px" onclick="act({action:'scroll',delta:-240})">▼</button>
        </div>
      </div>
      <div class="screen-wrap"><img id="scr" alt="Ожидание экрана ПК…" /></div>
      <div class="row">
        <input aria-label="Текст для ПК" id="txt" type="text" placeholder="Ввести текст на ПК…" />
        <button class="acc" onclick="sendTxt()">Ввод</button>
      </div>
      <div class="grid">
        <button onclick="act({action:'key',key:'enter'})">Enter</button>
        <button onclick="act({action:'key',key:'backspace'})">⌫</button>
        <button onclick="act({action:'key',key:'esc'})">Esc</button>
        <button onclick="act({action:'key',key:'space'})">Space</button>
      </div>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <div class="grid" style="grid-template-columns:repeat(3,1fr)">
        <button aria-label="Предыдущий трек" onclick="act({action:'media_prev'})">⏮</button>
        <button class="acc" aria-label="Пуск или пауза" onclick="act({action:'media_toggle'})">⏯</button>
        <button aria-label="Следующий трек" onclick="act({action:'media_next'})">⏭</button>
      </div>
      <div class="row">
        <button style="padding:8px 12px" aria-label="Переключить звук" onclick="act({action:'vol_mute'})">🔇</button>
        <input aria-label="Громкость" id="vol" type="range" min="0" max="100" value="50" oninput="act({action:'vol_set',level:this.value/100})" />
        <span class="sub" id="volv" style="width:32px;text-align:right">50%</span>
      </div>
    </div>

    <div class="card grid">
      <button onclick="act({action:'awake'})">☕ Не спать</button>
      <button onclick="act({action:'screen_off'})">🌙 Экран</button>
      <button onclick="act({action:'lock'})">🔒 Блок</button>
      <button onclick="act({action:'sleep'})">💤 Спать</button>
    </div>
  </div>

<script>
  let pin = '';
  let lastUrl = '';
  const scr = document.getElementById('scr');
  const vol = document.getElementById('vol');
  const volv = document.getElementById('volv');
  const stats = document.getElementById('stats');
  const txt = document.getElementById('txt');
  const gate = document.getElementById('gate');
  const app = document.getElementById('app');
  const pinErr = document.getElementById('pinErr');

  document.getElementById('pinIn').onkeydown = e=>{if(e.key==='Enter')login()};
  txt.onkeydown = e=>{if(e.key==='Enter'&&!e.isComposing)sendTxt()};
  function hdr(){ return {'X-Northline-Pin': pin}; }
  function login(){
    const v = document.getElementById('pinIn').value.trim();
    if(!v) return;
    pinErr.textContent = '';
    fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:v})})
      .then(async r=>{
        const d = await r.json().catch(()=>({}));
        if(!r.ok || !d.ok){ pinErr.textContent = d.error || 'Неверный PIN'; return; }
        pin = v;
        gate.classList.add('hidden');
        app.classList.remove('hidden');
        refreshScreen();
        pollState();
        setInterval(pollState, 2500);
      }).catch(()=>{ pinErr.textContent='Нет связи'; });
  }
  function act(p){
    fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json',...hdr()},body:JSON.stringify(p)}).catch(()=>{});
  }
  function sendTxt(){
    if(!txt.value) return;
    act({action:'text',text:txt.value});
    txt.value='';
  }
  scr.addEventListener('click', (e)=>{
    const r = scr.getBoundingClientRect();
    act({action:'click',x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,btn:'left'});
  });
  function refreshScreen(){
    if(!pin) return;
    fetch('/api/screen.jpg',{headers:hdr()}).then(r=>r.ok?r.blob():null).then(b=>{
      if(b){
        const u = URL.createObjectURL(b);
        scr.src = u;
        if(lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = u;
      }
      setTimeout(refreshScreen, 550);
    }).catch(()=>setTimeout(refreshScreen, 1200));
  }
  function pollState(){
    if(!pin) return;
    fetch('/api/state',{headers:hdr()}).then(r=>r.ok?r.json():null).then(d=>{
      if(!d) return;
      const cpu = Math.round((d.load?.cpu||0)*100);
      const ram = Math.round((d.load?.memory||0)*100);
      const b = d.battery?.present ? ` · ${d.battery.percent}%` : '';
      stats.textContent = `CPU ${cpu}% · RAM ${ram}%${b}`;
      const v = Math.round((d.volume?.level||0)*100);
      vol.value = v; volv.textContent = v+'%';
    }).catch(()=>{});
  }
</script>
</body>
</html>"##;
