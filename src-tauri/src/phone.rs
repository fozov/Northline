use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[derive(Clone, serde::Serialize)]
pub struct SharedItem {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub kind: String, // "file" | "text"
    pub path: String,
    pub text: String,
    pub taken: bool,
}

#[derive(Default)]
struct PhoneState {
    running: bool,
    ip: String,
    adapter: String,
    port: u16,
    token: String,
    offered: Vec<SharedItem>,
    stop: Option<Arc<AtomicBool>>,
}

static STATE: Lazy<Mutex<PhoneState>> = Lazy::new(|| Mutex::new(PhoneState::default()));

const VIRTUAL_KEYWORDS: &[&str] = &[
    "happ", "xray", "wintun", "wireguard", "openvpn", "tailscale", "zerotier",
    "wsl", "docker", "hyper-v", "vethernet", "vmware", "virtualbox", "radmin",
    "hamachi", "tap", "tun", "clash", "nekoray", "sing-box", "vpn", "loopback",
];

pub fn detect_lan() -> (String, String) {
    // Enumerate real IPv4 adapters, strictly skipping VPN/virtual tunnels (e.g. happ-xray 172.19.0.1)
    let script = "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object { \"$($_.InterfaceAlias)|$($_.IPAddress)|$($_.PrefixOrigin)\" }";
    if let Ok(out) = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(crate::shell::NO_WINDOW)
        .output()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        let mut candidates: Vec<(i32, String, String)> = vec![];
        for line in text.lines() {
            let parts: Vec<&str> = line.trim().split('|').collect();
            if parts.len() < 2 {
                continue;
            }
            let alias = parts[0].trim();
            let ip = parts[1].trim();
            let origin = parts.get(2).copied().unwrap_or("").trim();
            let low = alias.to_lowercase();
            if VIRTUAL_KEYWORDS.iter().any(|k| low.contains(k)) {
                continue;
            }
            let score = if ip.starts_with("192.168.") {
                100
            } else if ip.starts_with("10.") {
                70
            } else if ip.starts_with("172.") {
                40
            } else {
                10
            } + if origin.eq_ignore_ascii_case("Dhcp") { 20 } else { 0 };
            candidates.push((score, ip.to_string(), alias.to_string()));
        }
        candidates.sort_by(|a, b| b.0.cmp(&a.0));
        if let Some((_, ip, alias)) = candidates.into_iter().next() {
            return (ip, alias);
        }
    }
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                let s = addr.ip().to_string();
                if !s.starts_with("127.") && s != "0.0.0.0" {
                    return (s, "LAN".into());
                }
            }
        }
    }
    ("127.0.0.1".into(), "Loopback".into())
}

fn firewall_ok() -> bool {
    std::process::Command::new("netsh")
        .args(["advfirewall", "firewall", "show", "rule", "name=Island-phone"])
        .creation_flags(crate::shell::NO_WINDOW)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[tauri::command]
pub fn phone_firewall_allow(app: AppHandle) -> Value {
    let exe = std::env::current_exe().ok().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    if !exe.is_empty() {
        let params = format!(
            "advfirewall firewall add rule name=\"Island-phone\" dir=in action=allow program=\"{}\" enable=yes profile=any remoteip=localsubnet",
            exe
        );
        crate::shell::shell_exec("netsh.exe", "runas", Some(&params));
        std::thread::sleep(std::time::Duration::from_millis(800));
    }
    let st = status_json();
    let _ = app.emit("phone:changed", &st);
    st
}

fn pc_name() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".into())
}

fn gen_token() -> String {
    let t = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(1);
    let pid = std::process::id() as u128;
    format!("{:x}{:x}", t ^ (pid << 32), (t.wrapping_mul(6364136223846793005)).wrapping_add(1))
        .chars()
        .take(12)
        .collect()
}

fn recv_dir() -> PathBuf {
    let base = std::env::var("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(|_| crate::db::data_dir())
        .join("Downloads")
        .join("Island");
    let _ = std::fs::create_dir_all(&base);
    base
}

fn url_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        } else if b[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn sanitize_name(name: &str) -> String {
    let clean: String = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("file")
        .chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c })
        .collect();
    let trimmed = clean.trim();
    if trimmed.is_empty() { "file".into() } else { trimmed.into() }
}

fn status_json() -> Value {
    let g = STATE.lock().unwrap();
    let url = if g.running {
        format!("http://{}:{}/{}/", g.ip, g.port, g.token)
    } else {
        String::new()
    };
    json!({
        "running": g.running,
        "ip": g.ip,
        "adapter": g.adapter,
        "port": g.port,
        "token": g.token,
        "url": url,
        "pc": pc_name(),
        "character": crate::db::setting_str("character"),
        "holidayMode": crate::db::setting_str("holidayMode"),
        "firewall": firewall_ok(),
        "offered": g.offered,
    })
}

#[tauri::command]
pub fn phone_status() -> Value {
    status_json()
}

#[tauri::command]
pub fn phone_start(app: AppHandle) -> Value {
    {
        let g = STATE.lock().unwrap();
        if g.running {
            drop(g);
            return status_json();
        }
    }
    let Ok(listener) = TcpListener::bind("0.0.0.0:0") else {
        return json!({ "running": false, "error": crate::language::text("Не удалось открыть порт","Could not open port") });
    };
    let port = listener.local_addr().map(|a| a.port()).unwrap_or(0);
    let (ip, adapter) = detect_lan();
    let token = gen_token();
    let stop = Arc::new(AtomicBool::new(false));
    let _ = listener.set_nonblocking(true);

    {
        let mut g = STATE.lock().unwrap();
        g.running = true;
        g.ip = ip;
        g.adapter = adapter;
        g.port = port;
        g.token = token.clone();
        g.stop = Some(stop.clone());
    }

    std::thread::spawn(move || {
        while !stop.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let a = app.clone();
                    let tok = token.clone();
                    std::thread::spawn(move || handle_conn(stream, a, tok));
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(std::time::Duration::from_millis(60));
                }
                Err(_) => break,
            }
        }
    });

    status_json()
}

#[tauri::command]
pub fn phone_stop() -> Value {
    let mut g = STATE.lock().unwrap();
    if let Some(s) = g.stop.take() {
        s.store(true, Ordering::SeqCst);
    }
    g.running = false;
    drop(g);
    status_json()
}

#[tauri::command]
pub fn phone_offer(app: AppHandle, path: String) -> Value {
    let p = std::path::Path::new(&path);
    let Ok(md) = std::fs::metadata(p) else { return status_json() };
    if md.is_dir() {
        return status_json();
    }
    let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
    let id = format!("{}", chrono::Utc::now().timestamp_millis());
    {
        let mut g = STATE.lock().unwrap();
        if !g.offered.iter().any(|x| x.kind == "file" && x.path == path) {
            g.offered.insert(
                0,
                SharedItem { id, name, size: md.len(), kind: "file".into(), path, text: String::new(), taken: false },
            );
        }
    }
    let st = status_json();
    let _ = app.emit("phone:changed", &st);
    st
}

#[tauri::command]
pub fn phone_offer_text(app: AppHandle, text: String) -> Value {
    let t = text.trim().to_string();
    if t.is_empty() {
        return status_json();
    }
    let id = format!("{}", chrono::Utc::now().timestamp_millis());
    let preview: String = t.chars().take(48).collect();
    {
        let mut g = STATE.lock().unwrap();
        g.offered.insert(
            0,
            SharedItem { id, name: preview, size: t.len() as u64, kind: "text".into(), path: String::new(), text: t, taken: false },
        );
    }
    let st = status_json();
    let _ = app.emit("phone:changed", &st);
    st
}

#[tauri::command]
pub fn phone_unoffer(app: AppHandle, id: String) -> Value {
    STATE.lock().unwrap().offered.retain(|x| x.id != id);
    let st = status_json();
    let _ = app.emit("phone:changed", &st);
    st
}

#[tauri::command]
pub fn phone_clear(app: AppHandle) -> Value {
    STATE.lock().unwrap().offered.clear();
    let st = status_json();
    let _ = app.emit("phone:changed", &st);
    st
}

fn send_resp(mut stream: TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let hdr = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        status,
        content_type,
        body.len()
    );
    let _ = stream.write_all(hdr.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn handle_conn(stream: TcpStream, app: AppHandle, token: String) {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(120)));
    let Ok(clone) = stream.try_clone() else { return };
    let mut reader = BufReader::new(clone);

    let mut req_line = String::new();
    if reader.read_line(&mut req_line).unwrap_or(0) == 0 {
        return;
    }
    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let full_path = parts.next().unwrap_or("/");

    let mut content_len: u64 = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).unwrap_or(0) == 0 {
            break;
        }
        let tr = line.trim();
        if tr.is_empty() {
            break;
        }
        if let Some((k, v)) = tr.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                content_len = v.trim().parse().unwrap_or(0);
            }
        }
    }

    let (path, query) = match full_path.split_once('?') {
        Some((p, q)) => (p, q),
        None => (full_path, ""),
    };
    let prefix = format!("/{}", token);
    if !path.starts_with(&prefix) {
        send_resp(stream, "404 Not Found", "text/plain; charset=utf-8", b"Not found");
        return;
    }
    let rest = &path[prefix.len()..];

    match (method, rest) {
        ("GET", "") | ("GET", "/") => {
            let ch = {
                let s = crate::db::setting_str("character");
                if s.is_empty() { "eyes".into() } else { s }
            };
            let html = crate::language::page(PAGE_HTML)
                .replace("__PC__", &pc_name())
                .replace("__TOKEN__", &token)
                .replace("__CHAR__", &ch);
            send_resp(stream, "200 OK", "text/html; charset=utf-8", html.as_bytes());
        }
        ("GET", "/state") => {
            let g = STATE.lock().unwrap();
            let list: Vec<Value> = g
                .offered
                .iter()
                .map(|x| json!({ "id": x.id, "name": x.name, "size": x.size, "kind": x.kind, "text": x.text, "taken": x.taken }))
                .collect();
            let ch = {
                let s = crate::db::setting_str("character");
                if s.is_empty() { "eyes".into() } else { s }
            };
            let body = json!({ "pc": pc_name(), "character": ch, "offered": list }).to_string();
            send_resp(stream, "200 OK", "application/json; charset=utf-8", body.as_bytes());
        }
        ("POST", "/text") => {
            let limit = content_len.min(1024 * 1024) as usize;
            let mut buf = vec![0u8; limit];
            let _ = reader.read_exact(&mut buf);
            let txt = String::from_utf8_lossy(&buf).trim().to_string();
            if !txt.is_empty() {
                crate::clip::set_text(&txt);
                let _ = app.emit_to("main", "peek", json!({ "kind": "phoneText", "text": txt }));
            }
            send_resp(stream, "200 OK", "application/json", b"{\"ok\":true}");
        }
        ("POST", "/upload") | ("PUT", "/upload") => {
            let raw_name = query
                .split('&')
                .find_map(|kv| kv.strip_prefix("name="))
                .map(url_decode)
                .unwrap_or_else(|| "file".into());
            let mut name = sanitize_name(&raw_name);
            let dir = recv_dir();
            let mut dest = dir.join(&name);
            if dest.exists() {
                let ts = chrono::Local::now().format("%H%M%S");
                let stem = std::path::Path::new(&name).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
                let ext = std::path::Path::new(&name).extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
                name = format!("{}_{}{}", stem, ts, ext);
                dest = dir.join(&name);
            }
            let Ok(mut f) = std::fs::File::create(&dest) else {
                send_resp(stream, "500 Internal Server Error", "application/json", b"{\"ok\":false}");
                return;
            };
            let mut left = content_len;
            let mut buf = [0u8; 65536];
            while left > 0 {
                let to_read = (left as usize).min(buf.len());
                match reader.read(&mut buf[..to_read]) {
                    Ok(0) => break,
                    Ok(n) => {
                        let _ = f.write_all(&buf[..n]);
                        left -= n as u64;
                    }
                    Err(_) => break,
                }
            }
            let _ = f.flush();
            let p = dest.to_string_lossy().to_string();
            let _ = app.emit_to("main", "phone:file", json!({ "path": p, "name": name, "size": content_len }));
            send_resp(stream, "200 OK", "application/json", b"{\"ok\":true}");
        }
        ("GET", p) if p.starts_with("/file/") => {
            let id = &p[6..];
            let found = {
                let mut g = STATE.lock().unwrap();
                let item = g.offered.iter_mut().find(|x| x.id == id && x.kind == "file");
                if let Some(it) = item {
                    it.taken = true;
                    Some((it.name.clone(), it.path.clone(), it.size))
                } else {
                    None
                }
            };
            let Some((name, path, size)) = found else {
                send_resp(stream, "404 Not Found", "text/plain", b"Not found");
                return;
            };
            let Ok(mut f) = std::fs::File::open(&path) else {
                send_resp(stream, "404 Not Found", "text/plain", b"File missing");
                return;
            };
            let enc = crate::media::urlenc(&name);
            let hdr = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nContent-Disposition: attachment; filename*=UTF-8''{}\r\nConnection: close\r\n\r\n",
                size, enc
            );
            let mut s = stream;
            let _ = s.write_all(hdr.as_bytes());
            let mut buf = [0u8; 65536];
            while let Ok(n) = f.read(&mut buf) {
                if n == 0 {
                    break;
                }
                if s.write_all(&buf[..n]).is_err() {
                    break;
                }
            }
            let _ = s.flush();
            let st = status_json();
            let _ = app.emit("phone:changed", &st);
        }
        _ => send_resp(stream, "404 Not Found", "text/plain", b"Not found"),
    }
}

const PAGE_HTML: &str = r##"<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>Лови! — Island</title>
<style>
  :root {
    --bg: #000000;
    --card: #0e0e12;
    --tile: rgba(255,255,255,0.065);
    --tile-h: rgba(255,255,255,0.12);
    --ink: rgba(255,255,255,0.95);
    --ink-2: rgba(255,255,255,0.62);
    --ink-3: rgba(255,255,255,0.38);
    --accent: #8ea2ff;
    --ok: #5fe0a0;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0; background: var(--bg); color: var(--ink);
    font-family: "Segoe UI Variable Text", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    min-height: 100vh; overflow-x: hidden;
  }
  /* Top Island Pill with Gemini Mascot */
  .top-pill-wrap {
    position: sticky; top: 0; z-index: 50;
    display: flex; justify-content: center;
    padding-top: 0; pointer-events: none;
  }
  .top-pill {
    position: relative; pointer-events: auto;
    width: 196px; height: 48px;
    background: #000;
    border-radius: 0 0 26px 26px;
    box-shadow: 0 12px 32px rgba(0,0,0,0.85), inset 0 -1px 0 rgba(255,255,255,0.1), inset 1px 0 0 rgba(255,255,255,0.06), inset -1px 0 0 rgba(255,255,255,0.06);
    display: flex; align-items: center; justify-content: center; gap: 8px;
  }
  .ear {
    position: absolute; top: 0; width: 14px; height: 14px; pointer-events: none;
    background: radial-gradient(circle at 0 100%, transparent 14px, #000 14.5px);
  }
  .ear.l { left: -14px; transform: scaleX(-1); }
  .ear.r { right: -14px; }
  .gemini-wrap {
    width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;
    filter: drop-shadow(0 0 8px rgba(255,255,255,0.48));
    transition: transform 220ms cubic-bezier(.3,1.5,.5,1), filter 220ms ease;
  }
  .gemini-wrap.happy {
    transform: scale(1.22);
    filter: drop-shadow(0 0 14px rgba(95,224,160,0.8));
  }
  .pill-label { font-size: 13px; font-weight: 600; letter-spacing: -0.01em; color: var(--ink); }
  .pill-sub { font-size: 10.5px; color: var(--ink-3); }

  main {
    max-width: 520px; margin: 0 auto;
    padding: 18px 16px 40px;
    display: flex; flex-direction: column; gap: 14px;
  }
  .hero {
    text-align: center; padding: 6px 0 2px;
  }
  .hero h1 { margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.03em; }
  .hero p { margin: 4px 0 0; font-size: 13px; color: var(--ink-2); }
  .dot-ok {
    display: inline-block; width: 7px; height: 7px; border-radius: 50%;
    background: var(--ok); margin-right: 6px; vertical-align: middle;
    box-shadow: 0 0 8px var(--ok);
  }
  .card {
    background: var(--card);
    border-radius: 24px;
    padding: 18px;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,0.075), 0 10px 30px rgba(0,0,0,0.45);
    display: flex; flex-direction: column; gap: 12px;
  }
  .card-title {
    font-size: 12px; font-weight: 600; color: var(--ink-3);
    text-transform: uppercase; letter-spacing: 0.06em;
  }
  .drop-btn {
    width: 100%; border: 1.5px dashed rgba(142,162,255,0.45);
    background: rgba(142,162,255,0.09);
    color: var(--ink); border-radius: 18px;
    padding: 24px 16px; text-align: center; cursor: pointer;
    display: flex; flex-direction: column; align-items: center; gap: 6px;
    transition: transform 120ms cubic-bezier(.2,.8,.2,1), background 150ms;
  }
  .drop-btn:active { transform: scale(0.97); background: rgba(142,162,255,0.16); }
  .drop-btn strong { font-size: 15px; }
  .drop-btn span { font-size: 12px; color: var(--ink-2); }
  textarea {
    width: 100%; min-height: 76px; resize: vertical;
    background: var(--tile); border: 1px solid rgba(255,255,255,0.08);
    color: var(--ink); border-radius: 16px; padding: 12px 14px;
    font: inherit; font-size: 14px; outline: none;
  }
  textarea:focus { border-color: rgba(142,162,255,0.55); }
  .btn {
    border: none; border-radius: 14px; padding: 12px 16px;
    background: var(--accent); color: #0b0b10;
    font: inherit; font-size: 14px; font-weight: 600; cursor: pointer;
    transition: transform 120ms cubic-bezier(.2,.8,.2,1), opacity 150ms;
  }
  .btn:active { transform: scale(0.96); }
  .btn.ghost { background: var(--tile); color: var(--ink); }
  .progress {
    height: 6px; background: var(--tile); border-radius: 99px; overflow: hidden; display: none;
  }
  .progress.show { display: block; }
  .progress > i {
    display: block; height: 100%; width: 0%; background: var(--accent);
    border-radius: 99px; transition: width 120ms linear;
  }
  .status { font-size: 12.5px; color: var(--ok); text-align: center; min-height: 18px; }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .item {
    background: var(--tile); border-radius: 16px; padding: 12px 14px;
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
  }
  .item-info { min-width: 0; flex: 1; }
  .item-name { font-size: 13.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .item-meta { font-size: 11.5px; color: var(--ink-3); margin-top: 2px; }
  .dl {
    text-decoration: none; background: rgba(255,255,255,0.12); color: var(--ink);
    border: none; border-radius: 12px; padding: 8px 13px; font: inherit;
    font-size: 12.5px; font-weight: 600; cursor: pointer; shrink: 0;
  }
  .dl.done { color: var(--ok); background: rgba(95,224,160,0.14); }
  .empty { text-align: center; font-size: 13px; color: var(--ink-3); padding: 10px 0; }
  .toast {
    position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%) translateY(80px);
    background: #1a1a22; color: var(--ink); border-radius: 99px;
    padding: 10px 18px; font-size: 13px; font-weight: 500;
    box-shadow: 0 12px 30px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(255,255,255,0.1);
    transition: transform 280ms cubic-bezier(.2,.8,.2,1);
    pointer-events: none; z-index: 100;
  }
  .toast.show { transform: translateX(-50%) translateY(0); }
</style>
</head>
<body>
  <div class="top-pill-wrap">
    <div class="top-pill" id="topPill">
      <span class="ear l"></span>
      <span class="ear r"></span>
      <div class="gemini-wrap" id="gemWrap">
        <svg id="gemSvg" width="34" height="34" viewBox="0 0 32 32" style="overflow:visible">
          <g id="gemBody">
            <path d="M16,1 Q17.2,12.2 30,16 Q17.2,19.8 16,31 Q14.8,19.8 2,16 Q14.8,12.2 16,1 Z" fill="#ffffff"/>
            <g id="gemEyes">
              <rect id="eyeL" x="12.0" y="13.8" width="2.6" height="4.4" rx="1.3" fill="#0b0b10"/>
              <rect id="eyeR" x="17.4" y="13.8" width="2.6" height="4.4" rx="1.3" fill="#0b0b10"/>
            </g>
          </g>
        </svg>
      </div>
      <div>
        <div class="pill-label">Лови!</div>
        <div class="pill-sub">__PC__</div>
      </div>
    </div>
  </div>

  <main>
    <div class="hero">
      <h1>Передача с островом</h1>
      <p><span class="dot-ok"></span>Подключено к <b>__PC__</b> по Wi-Fi</p>
    </div>

    <div class="card">
      <div class="card-title">На компьютер</div>
      <label class="drop-btn" id="dropZone">
        <input type="file" id="fileInput" multiple style="display:none" accept="*/*">
        <strong>Фото, видео или файлы</strong>
        <span>Нажмите или перетащите сюда</span>
      </label>
      <div class="progress" id="prog"><i id="progBar"></i></div>
      <div class="status" id="status"></div>
      <textarea id="txt" placeholder="Текст или ссылка для буфера обмена ПК…"></textarea>
      <button class="btn" id="sendTxt">Отправить текст на ПК</button>
    </div>

    <div class="card">
      <div class="card-title">С компьютера</div>
      <div class="list" id="list"><div class="empty">Пока ничего не отправлено с ПК</div></div>
    </div>
  </main>

  <div class="toast" id="toast"></div>

<script>
const BASE = "/__TOKEN__";
const CHAR = "__CHAR__";
const toast = (m) => {
  const el = document.getElementById("toast");
  el.textContent = m; el.classList.add("show");
  clearTimeout(window.__tt); window.__tt = setTimeout(() => el.classList.remove("show"), 2200);
};
const fmt = (n) => n < 1024 ? n + " Б" : n < 1048576 ? (n/1024).toFixed(0) + " КБ" : (n/1048576).toFixed(1) + " МБ";

// Render user's chosen mascot (eyes, gemini, snowman, cat, bot, pixel, spark, blob, kao, cradle)
const gemSvg = document.getElementById("gemSvg");
const MASCOT_SVG = {
  gemini: `<g id="gemBody"><path d="M16,1 Q17.2,12.2 30,16 Q17.2,19.8 16,31 Q14.8,19.8 2,16 Q14.8,12.2 16,1 Z" fill="#fff"/><rect id="eyeL" x="12" y="13.8" width="2.6" height="4.4" rx="1.3" fill="#0b0b10"/><rect id="eyeR" x="17.4" y="13.8" width="2.6" height="4.4" rx="1.3" fill="#0b0b10"/></g>`,
  eyes: `<g id="gemBody"><rect id="eyeL" x="6" y="10" width="6.5" height="12" rx="3.25" fill="#fff"/><rect id="eyeR" x="19.5" y="10" width="6.5" height="12" rx="3.25" fill="#fff"/></g>`,
  bot: `<g id="gemBody"><line x1="16" y1="2" x2="16" y2="6" stroke="#aaa" stroke-width="1.6"/><circle cx="16" cy="2.5" r="2" fill="#8ea2ff"/><rect x="4" y="6" width="24" height="20" rx="5" fill="#fff"/><rect x="7" y="9.5" width="18" height="12" rx="3" fill="#0b0b10"/><rect id="eyeL" x="10.5" y="13" width="3.2" height="5" rx="1.3" fill="#8ea2ff"/><rect id="eyeR" x="18.3" y="13" width="3.2" height="5" rx="1.3" fill="#8ea2ff"/></g>`,
  cat: `<g id="gemBody"><path d="M5,11 L8,2 L13,8 L19,8 L24,2 L27,11 Q29,26 16,27 Q3,26 5,11 Z" fill="#fff"/><rect id="eyeL" x="10.5" y="13.5" width="3" height="4.4" rx="1.5" fill="#0b0b10"/><rect id="eyeR" x="18.5" y="13.5" width="3" height="4.4" rx="1.5" fill="#0b0b10"/><path d="M15,19 L17,19 L16,20.5 Z" fill="#f87171"/></g>`,
  snowman: `<g id="gemBody"><circle cx="16" cy="23" r="6.8" fill="#f8fafc"/><circle cx="16" cy="13" r="5" fill="#fff"/><rect x="11" y="16.5" width="10" height="2.4" rx="1.2" fill="#ff5e57"/><polygon points="16,13.5 21,14.5 16,15.3" fill="#f97316"/><rect id="eyeL" x="13.6" y="11" width="1.8" height="2" rx="0.9" fill="#111"/><rect id="eyeR" x="16.8" y="11" width="1.8" height="2" rx="0.9" fill="#111"/><polygon points="12,8.5 13.5,3.5 18.5,3.5 20,8.5" fill="#64748b"/></g>`,
  spark: `<g id="gemBody"><path d="M16,2 C22,9 25,14 24,21 C23,26 20,29 16,29 C12,29 9,26 8,21 C7,14 10,9 16,2 Z" fill="#fb923c"/><rect id="eyeL" x="12.2" y="16.5" width="2.4" height="3.8" rx="1.2" fill="#fff"/><rect id="eyeR" x="17.4" y="16.5" width="2.4" height="3.8" rx="1.2" fill="#fff"/></g>`,
  blob: `<g id="gemBody"><path d="M4,26 Q3,6 16,5 Q29,6 28,26 Q16,29 4,26 Z" fill="#97C459"/><rect id="eyeL" x="11.2" y="14" width="2.8" height="4.4" rx="1.4" fill="#111"/><rect id="eyeR" x="18" y="14" width="2.8" height="4.4" rx="1.4" fill="#111"/></g>`,
  pixel: `<g id="gemBody"><rect x="7" y="7" width="18" height="15" rx="2" fill="#D97757"/><rect x="5" y="13" width="22" height="5" fill="#D97757"/><rect x="9" y="22" width="4" height="5" fill="#D97757"/><rect x="19" y="22" width="4" height="5" fill="#D97757"/><rect id="eyeL" x="10.5" y="11" width="3" height="4.5" fill="#111"/><rect id="eyeR" x="18.5" y="11" width="3" height="4.5" fill="#111"/></g>`,
};
gemSvg.innerHTML = MASCOT_SVG[CHAR] || MASCOT_SVG.eyes;
const gemBody = document.getElementById("gemBody");
const gemWrap = document.getElementById("gemWrap");
const eyeL = document.getElementById("eyeL");
const eyeR = document.getElementById("eyeR");
const baseLX = Number(eyeL.getAttribute("x")), baseLY = Number(eyeL.getAttribute("y")), baseEH = Number(eyeL.getAttribute("height"));
const baseRX = Number(eyeR.getAttribute("x"));
let targetX = 0, targetY = 0, curX = 0, curY = 0;
let happyUntil = 0, blink = false;

function aimAt(cx, cy) {
  const r = gemSvg.getBoundingClientRect();
  const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
  const dx = cx - ox, dy = cy - oy;
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(1, d / 240);
  targetX = (dx / d) * 3.1 * k;
  targetY = (dy / d) * 2.4 * k;
}
window.addEventListener("pointermove", (e) => aimAt(e.clientX, e.clientY), { passive: true });
window.addEventListener("pointerdown", (e) => aimAt(e.clientX, e.clientY), { passive: true });
window.addEventListener("touchstart", (e) => { if (e.touches[0]) aimAt(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener("touchmove", (e) => { if (e.touches[0]) aimAt(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });

function pulseHappy() {
  happyUntil = performance.now() + 950;
  gemWrap.classList.add("happy");
  setTimeout(() => gemWrap.classList.remove("happy"), 950);
}
setInterval(() => {
  blink = true;
  setTimeout(() => { blink = false; }, 125);
}, 3200 + Math.random() * 2400);

(function tick(now) {
  curX += (targetX - curX) * 0.12;
  curY += (targetY - curY) * 0.12;
  const rot = Math.sin(now / 1900) * 3 + curX * 2.2;
  const sc = 1 + Math.sin(now / 1200) * 0.035;
  gemBody.setAttribute("transform", `translate(16 16) rotate(${rot.toFixed(2)}) scale(${sc.toFixed(3)}) translate(-16 -16)`);
  const happy = now < happyUntil;
  const eh = blink ? Math.max(0.8, baseEH * 0.2) : happy ? Math.max(1.5, baseEH * 0.55) : baseEH;
  const ey = baseLY + (baseEH - eh) / 2 + curY;
  eyeL.setAttribute("x", (baseLX + curX).toFixed(2));
  eyeL.setAttribute("y", ey.toFixed(2));
  eyeL.setAttribute("height", eh.toFixed(2));
  eyeR.setAttribute("x", (baseRX + curX).toFixed(2));
  eyeR.setAttribute("y", ey.toFixed(2));
  eyeR.setAttribute("height", eh.toFixed(2));
  requestAnimationFrame(tick);
})(performance.now());

// Upload files / photos / videos
const fi = document.getElementById("fileInput");
const prog = document.getElementById("prog");
const progBar = document.getElementById("progBar");
const statusEl = document.getElementById("status");

async function uploadFiles(files) {
  if (!files || !files.length) return;
  prog.classList.add("show");
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    statusEl.textContent = `Отправка (${i+1}/${files.length}): ${f.name}`;
    progBar.style.width = "0%";
    await new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${BASE}/upload?name=${encodeURIComponent(f.name)}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) progBar.style.width = Math.round((e.loaded / e.total) * 100) + "%";
      };
      xhr.onload = () => resolve();
      xhr.onerror = () => resolve();
      xhr.send(f);
    });
  }
  prog.classList.remove("show");
  statusEl.textContent = `Отправлено: ${files.length}`;
  pulseHappy();
  toast(`Отправлено на ПК (${files.length})`);
  fi.value = "";
}
fi.addEventListener("change", () => uploadFiles(fi.files));

// Send text / link
document.getElementById("sendTxt").addEventListener("click", async () => {
  const el = document.getElementById("txt");
  const val = el.value.trim();
  if (!val) return;
  await fetch(`${BASE}/text`, { method: "POST", body: val });
  el.value = "";
  pulseHappy();
  toast("Текст скопирован на ПК");
});

// Poll files offered by PC
async function loadState() {
  try {
    const r = await fetch(`${BASE}/state`, { cache: "no-store" });
    const d = await r.json();
    const list = document.getElementById("list");
    if (!d.offered || !d.offered.length) {
      list.innerHTML = `<div class="empty">Пока ничего не отправлено с ПК</div>`;
      return;
    }
    list.innerHTML = "";
    for (const it of d.offered) {
      const row = document.createElement("div");
      row.className = "item";
      const info = document.createElement("div");
      info.className = "item-info";
      info.innerHTML = `<div class="item-name"></div><div class="item-meta"></div>`;
      info.querySelector(".item-name").textContent = it.name;
      info.querySelector(".item-meta").textContent = it.kind === "text" ? "Текст" : fmt(it.size);
      row.appendChild(info);
      if (it.kind === "text") {
        const b = document.createElement("button");
        b.className = "dl";
        b.textContent = "Копировать";
        b.onclick = async () => {
          try { await navigator.clipboard.writeText(it.text); } catch { prompt("Скопируйте текст:", it.text); }
          pulseHappy();
          toast("Скопировано");
        };
        row.appendChild(b);
      } else {
        const a = document.createElement("a");
        a.className = "dl" + (it.taken ? " done" : "");
        a.href = `${BASE}/file/${it.id}`;
        a.textContent = it.taken ? "Скачано" : "Скачать";
        a.onclick = () => pulseHappy();
        row.appendChild(a);
      }
      list.appendChild(row);
    }
  } catch {}
}
loadState();
setInterval(loadState, 2000);
</script>
</body>
</html>
"##;
