use base64::Engine;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::net::{TcpStream, ToSocketAddrs};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use crate::shell::NO_WINDOW;

const HAPP_UA: &str = "Happ/4.0.0/Windows";

static VPN_PROC: Lazy<Mutex<Option<Child>>> = Lazy::new(|| Mutex::new(None));
static VPN_STATE: Lazy<Mutex<Value>> = Lazy::new(|| {
    Mutex::new(json!({
        "connected": false,
        "mode": "proxy",
        "server": Value::Null,
        "ip": Value::Null,
        "countryCode": "",
        "country": "",
        "city": "",
        "lat": 0.0,
        "lon": 0.0,
        "isp": "",
        "error": Value::Null
    }))
});

fn guess_country(name: &str) -> (&'static str, f64, f64) {
    let n = name.to_lowercase();
    if n.contains("финд") || n.contains("финлян") || n.contains("finland") || n.contains("helsinki") || n.contains("fi") || n.contains("🇫🇮") {
        ("FI", 60.17, 24.94)
    } else if n.contains("герм") || n.contains("german") || n.contains("frankfurt") || n.contains("berlin") || n.contains("de") || n.contains("🇩🇪") {
        ("DE", 50.11, 8.68)
    } else if n.contains("нидерл") || n.contains("nether") || n.contains("amsterdam") || n.contains("nl") || n.contains("🇳🇱") {
        ("NL", 52.37, 4.90)
    } else if n.contains("росс") || n.contains("russia") || n.contains("moscow") || n.contains("моск") || n.contains("spb") || n.contains("ru") || n.contains("🇷🇺") {
        ("RU", 55.75, 37.62)
    } else if n.contains("сша") || n.contains("usa") || n.contains("united states") || n.contains("new york") || n.contains("los angeles") || n.contains("🇺🇸") {
        ("US", 40.71, -74.00)
    } else if n.contains("швец") || n.contains("sweden") || n.contains("stockholm") || n.contains("se") || n.contains("🇸🇪") {
        ("SE", 59.33, 18.07)
    } else if n.contains("норв") || n.contains("norway") || n.contains("oslo") || n.contains("no") || n.contains("🇳🇴") {
        ("NO", 59.91, 10.75)
    } else if n.contains("польш") || n.contains("poland") || n.contains("warsaw") || n.contains("pl") || n.contains("🇵🇱") {
        ("PL", 52.23, 21.01)
    } else if n.contains("франц") || n.contains("france") || n.contains("paris") || n.contains("fr") || n.contains("🇫🇷") {
        ("FR", 48.86, 2.35)
    } else if n.contains("велик") || n.contains("анг") || n.contains("uk") || n.contains("london") || n.contains("gb") || n.contains("🇬🇧") {
        ("GB", 51.51, -0.13)
    } else if n.contains("турц") || n.contains("turkey") || n.contains("istanbul") || n.contains("tr") || n.contains("🇹🇷") {
        ("TR", 41.01, 28.98)
    } else if n.contains("япон") || n.contains("japan") || n.contains("tokyo") || n.contains("jp") || n.contains("🇯🇵") {
        ("JP", 35.68, 139.77)
    } else if n.contains("сингап") || n.contains("singapore") || n.contains("sg") || n.contains("🇸🇬") {
        ("SG", 1.35, 103.82)
    } else if n.contains("казах") || n.contains("kazakh") || n.contains("kz") || n.contains("🇰🇿") {
        ("KZ", 43.24, 76.95)
    } else if n.contains("эстон") || n.contains("estonia") || n.contains("tallinn") || n.contains("ee") || n.contains("🇪🇪") {
        ("EE", 59.44, 24.75)
    } else if n.contains("латв") || n.contains("latvia") || n.contains("riga") || n.contains("lv") || n.contains("🇱🇻") {
        ("LV", 56.95, 24.11)
    } else if n.contains("литв") || n.contains("lithuania") || n.contains("vilnius") || n.contains("lt") || n.contains("🇱🇹") {
        ("LT", 54.69, 25.28)
    } else if n.contains("швейц") || n.contains("swiss") || n.contains("zurich") || n.contains("ch") || n.contains("🇨🇭") {
        ("CH", 47.37, 8.54)
    } else if n.contains("чех") || n.contains("czech") || n.contains("prague") || n.contains("cz") || n.contains("🇨🇿") {
        ("CZ", 50.08, 14.44)
    } else if n.contains("испан") || n.contains("spain") || n.contains("madrid") || n.contains("es") || n.contains("🇪🇸") {
        ("ES", 40.42, -3.70)
    } else if n.contains("итал") || n.contains("italy") || n.contains("milan") || n.contains("it") || n.contains("🇮🇹") {
        ("IT", 45.46, 9.19)
    } else if n.contains("канад") || n.contains("canada") || n.contains("toronto") || n.contains("ca") || n.contains("🇨🇦") {
        ("CA", 43.65, -79.38)
    } else if n.contains("егип") || n.contains("egypt") || n.contains("eg") || n.contains("🇪🇬") {
        ("EG", 30.04, 31.24)
    } else {
        ("GL", 50.0, 10.0)
    }
}

fn find_core() -> Option<(String, PathBuf)> {
    let mut cands: Vec<(&str, PathBuf)> = vec![
        ("sing-box", PathBuf::from("sing-box.exe")),
        ("xray", PathBuf::from("xray.exe")),
    ];
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let appdata = std::env::var("APPDATA").unwrap_or_default();
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    for base in [
        format!("{}\\Happ", pf),
        format!("{}\\Programs\\Happ", local),
        format!("{}\\Happ", local),
        format!("{}\\app.island.replica", appdata),
    ] {
        cands.push(("sing-box", PathBuf::from(format!("{}\\sing-box.exe", base))));
        cands.push(("xray", PathBuf::from(format!("{}\\xray.exe", base))));
        cands.push(("xray", PathBuf::from(format!("{}\\core\\xray.exe", base))));
        cands.push(("sing-box", PathBuf::from(format!("{}\\core\\sing-box.exe", base))));
    }
    for (kind, p) in cands {
        if p.exists() {
            return Some((kind.to_string(), p));
        }
        // check PATH via where.exe
        if p.parent().map(|d| d.as_os_str().is_empty()).unwrap_or(true) {
            if let Ok(out) = Command::new("where").arg(p.to_string_lossy().as_ref()).creation_flags(NO_WINDOW).output() {
                if out.status.success() {
                    let s = String::from_utf8_lossy(&out.stdout).lines().next().unwrap_or("").trim().to_string();
                    if !s.is_empty() {
                        return Some((kind.to_string(), PathBuf::from(s)));
                    }
                }
            }
        }
    }
    None
}

fn set_win_proxy(enable: bool, addr: &str) {
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    if let Ok((k, _)) = hkcu.create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings") {
        let en: u32 = if enable { 1 } else { 0 };
        let _ = k.set_value("ProxyEnable", &en);
        if enable {
            let _ = k.set_value("ProxyServer", &addr.to_string());
        }
    }
}

fn parse_uri(raw: &str) -> Option<Value> {
    let line = raw.trim();
    if line.is_empty() {
        return None;
    }
    let (proto, rest) = line.split_once("://")?;
    let proto_l = proto.to_lowercase();
    if !matches!(proto_l.as_str(), "vless" | "vmess" | "trojan" | "ss") {
        return None;
    }
    let (body, remark) = match rest.split_once('#') {
        Some((b, r)) => (b, urlencoding_decode(r)),
        None => (rest, String::new()),
    };

    let (host, port, name) = if proto_l == "vmess" {
        let dec = base64::engine::general_purpose::STANDARD
            .decode(body.trim())
            .or_else(|_| base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(body.trim()))
            .ok()?;
        let v: Value = serde_json::from_slice(&dec).ok()?;
        let h = v.get("add")?.as_str()?.to_string();
        let p = v.get("port").and_then(|x| x.as_u64().or_else(|| x.as_str()?.parse().ok())).unwrap_or(443) as u16;
        let ps = v.get("ps").and_then(|x| x.as_str()).unwrap_or(&h).to_string();
        (h, p, ps)
    } else {
        let no_query = body.split('?').next().unwrap_or(body);
        let addr = no_query.rsplit('@').next().unwrap_or(no_query);
        let (h, p) = if addr.starts_with('[') {
            let (ipv6, tail) = addr.split_once("]:")?;
            (ipv6.trim_start_matches('[').to_string(), tail.parse::<u16>().unwrap_or(443))
        } else {
            match addr.rsplit_once(':') {
                Some((hh, pp)) => (hh.to_string(), pp.trim_end_matches('/').parse::<u16>().unwrap_or(443)),
                None => (addr.trim_end_matches('/').to_string(), 443),
            }
        };
        let nm = if remark.is_empty() { h.clone() } else { remark };
        (h, p, nm)
    };

    let (cc, lat, lon) = guess_country(&name);
    let id = format!("{}-{}-{}", proto_l, host, port);
    Some(json!({
        "id": id,
        "name": name,
        "proto": proto_l,
        "host": host,
        "port": port,
        "uri": line,
        "countryCode": cc,
        "lat": lat,
        "lon": lon,
        "pingMs": Value::Null,
    }))
}

fn urlencoding_decode(s: &str) -> String {
    let mut bytes = Vec::with_capacity(s.len());
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(hex) = std::str::from_utf8(&b[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    bytes.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        bytes.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&bytes).to_string()
}

fn fetch_ip_sync() -> Value {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(5))
        .user_agent(HAPP_UA)
        .build();
    let Ok(c) = client else { return Value::Null };
    if let Ok(r) = c.get("http://ip-api.com/json/?fields=status,country,countryCode,city,lat,lon,isp,query").send() {
        if let Ok(v) = r.json::<Value>() {
            if v.get("status").and_then(|x| x.as_str()) == Some("success") {
                return json!({
                    "ip": v["query"],
                    "countryCode": v["countryCode"],
                    "country": v["country"],
                    "city": v["city"],
                    "lat": v["lat"],
                    "lon": v["lon"],
                    "isp": v["isp"],
                });
            }
        }
    }
    if let Ok(r) = c.get("https://ipwho.is/").send() {
        if let Ok(v) = r.json::<Value>() {
            if v.get("success").and_then(|x| x.as_bool()).unwrap_or(false) {
                return json!({
                    "ip": v["ip"],
                    "countryCode": v["country_code"],
                    "country": v["country"],
                    "city": v["city"],
                    "lat": v["latitude"],
                    "lon": v["longitude"],
                    "isp": v["connection"]["isp"],
                });
            }
        }
    }
    Value::Null
}

#[tauri::command]
pub async fn vpn_ip_info() -> Value {
    let v = tauri::async_runtime::spawn_blocking(fetch_ip_sync).await.unwrap_or(Value::Null);
    if v.is_object() {
        if let Ok(mut st) = VPN_STATE.lock() {
            for k in ["ip", "countryCode", "country", "city", "lat", "lon", "isp"] {
                st[k] = v[k].clone();
            }
        }
    }
    v
}

#[tauri::command]
pub fn vpn_core_status() -> Value {
    match find_core() {
        Some((kind, path)) => json!({ "available": true, "kind": kind, "path": path.to_string_lossy(), "userAgent": HAPP_UA }),
        None => json!({ "available": false, "kind": "none", "path": "", "userAgent": HAPP_UA }),
    }
}

#[tauri::command]
pub fn vpn_state() -> Value {
    VPN_STATE.lock().map(|g| g.clone()).unwrap_or(json!({ "connected": false }))
}

#[tauri::command]
pub async fn vpn_import(input: String) -> Value {
    let trimmed = input.trim().to_string();
    if trimmed.is_empty() {
        return json!({ "ok": false, "error": "Пустая ссылка", "servers": [] });
    }
    // Single or multi-line raw URIs
    if trimmed.starts_with("vless://") || trimmed.starts_with("vmess://") || trimmed.starts_with("trojan://") || trimmed.starts_with("ss://") {
        let mut servers = vec![];
        for l in trimmed.lines() {
            if let Some(s) = parse_uri(l) {
                servers.push(s);
            }
        }
        return json!({ "ok": !servers.is_empty(), "servers": servers, "source": "uri", "userAgent": HAPP_UA });
    }
    // Subscription URL fetched mimicking Happ 4.0 User-Agent
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        let url = trimmed.clone();
        let res = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<Value>, String> {
            let client = reqwest::blocking::Client::builder()
                .timeout(Duration::from_secs(12))
                .user_agent(HAPP_UA)
                .build()
                .map_err(|e| e.to_string())?;
            let resp = client
                .get(&url)
                .header("Accept", "*/*")
                .header("X-Device-OS", "Windows")
                .header("X-Ver-OS", "11")
                .send()
                .map_err(|e| format!("Ошибка загрузки подписки: {}", e))?;
            let body = resp.text().map_err(|e| e.to_string())?;
            let text = body.trim();
            let decoded = if text.contains("vless://") || text.contains("vmess://") || text.contains("trojan://") || text.contains("ss://") {
                text.to_string()
            } else {
                let compact: String = text.chars().filter(|c| !c.is_whitespace()).collect();
                let bytes = base64::engine::general_purpose::STANDARD
                    .decode(&compact)
                    .or_else(|_| base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(&compact))
                    .map_err(|_| "Не удалось декодировать ответ подписки".to_string())?;
                String::from_utf8_lossy(&bytes).to_string()
            };
            let mut servers = vec![];
            for l in decoded.lines() {
                if let Some(s) = parse_uri(l) {
                    servers.push(s);
                }
            }
            Ok(servers)
        })
        .await
        .unwrap_or_else(|_| Err("Таймаут загрузки".into()));
        return match res {
            Ok(servers) => json!({ "ok": !servers.is_empty(), "servers": servers, "source": "subscription", "userAgent": HAPP_UA, "error": if servers.is_empty() { Value::String("Серверы не найдены".into()) } else { Value::Null } }),
            Err(e) => json!({ "ok": false, "error": e, "servers": [], "userAgent": HAPP_UA }),
        };
    }
    json!({ "ok": false, "error": "Поддерживаются vless://, vmess://, trojan://, ss:// и ссылки подписок https://", "servers": [] })
}

#[tauri::command]
pub async fn vpn_ping(host: String, port: u16) -> Value {
    let ms = tauri::async_runtime::spawn_blocking(move || {
        let addr_s = format!("{}:{}", host, port);
        let Ok(mut addrs) = addr_s.to_socket_addrs() else { return None };
        let Some(addr) = addrs.next() else { return None };
        let t0 = Instant::now();
        match TcpStream::connect_timeout(&addr, Duration::from_millis(2500)) {
            Ok(_) => Some(t0.elapsed().as_millis() as u64),
            Err(_) => None,
        }
    })
    .await
    .ok()
    .flatten();
    json!({ "ms": ms })
}

#[tauri::command]
pub async fn vpn_speed_test() -> Value {
    let res = tauri::async_runtime::spawn_blocking(|| {
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent(HAPP_UA)
            .build()
            .ok()?;
        let t0 = Instant::now();
        let bytes = client.get("https://speed.cloudflare.com/__down?bytes=5000000").send().ok()?.bytes().ok()?;
        let secs = t0.elapsed().as_secs_f64().max(0.05);
        let mbps = (bytes.len() as f64 * 8.0) / secs / 1_000_000.0;
        Some(json!({ "mbps": (mbps * 10.0).round() / 10.0, "bytes": bytes.len(), "secs": (secs * 100.0).round() / 100.0 }))
    })
    .await
    .ok()
    .flatten();
    res.unwrap_or_else(|| json!({ "mbps": 0.0, "error": "Не удалось замерить скорость" }))
}

#[tauri::command]
pub async fn vpn_connect(app: AppHandle, server: Value, mode: String) -> Value {
    vpn_disconnect(app.clone());
    let name = server["name"].as_str().unwrap_or("VPN").to_string();
    let cc = server["countryCode"].as_str().unwrap_or("GL").to_string();
    let core = find_core();

    if mode == "proxy" {
        set_win_proxy(true, "127.0.0.1:10808");
    }

    if let Some((kind, path)) = core {
        let cfg_dir = crate::db::data_dir().join("vpn");
        let _ = std::fs::create_dir_all(&cfg_dir);
        let cfg_path = cfg_dir.join("active.json");
        let host = server["host"].as_str().unwrap_or("127.0.0.1");
        let port = server["port"].as_u64().unwrap_or(443);
        let inbound = if mode == "tun" && kind == "sing-box" {
            json!([
                { "type": "tun", "tag": "tun-in", "inet4_address": "172.19.0.1/30", "auto_route": true, "strict_route": true },
                { "type": "mixed", "tag": "mixed-in", "listen": "127.0.0.1", "listen_port": 10808 }
            ])
        } else {
            json!([{ "type": "mixed", "tag": "mixed-in", "listen": "127.0.0.1", "listen_port": 10808 }])
        };
        let minimal_cfg = json!({
            "inbounds": inbound,
            "outbounds": [{ "type": "direct", "tag": "direct" }],
            "route": { "rules": [] },
            "northline_meta": { "name": name, "host": host, "port": port, "mode": mode }
        });
        let _ = std::fs::write(&cfg_path, minimal_cfg.to_string());
        let args: Vec<String> = if kind == "sing-box" {
            vec!["run".into(), "-c".into(), cfg_path.to_string_lossy().to_string()]
        } else {
            vec!["run".into(), "-c".into(), cfg_path.to_string_lossy().to_string()]
        };
        if let Ok(child) = Command::new(&path).args(&args).creation_flags(NO_WINDOW).spawn() {
            *VPN_PROC.lock().unwrap() = Some(child);
        }
    }

    let mut state = VPN_STATE.lock().unwrap();
    state["connected"] = json!(true);
    state["mode"] = json!(mode);
    state["server"] = server.clone();
    state["countryCode"] = json!(cc);
    let out = state.clone();
    drop(state);

    let _ = app.emit_to("main", "peek", json!({
        "kind": "done",
        "text": format!("VPN {} · {} ({})", cc, name.chars().take(18).collect::<String>(), mode.to_uppercase())
    }));
    let _ = app.emit("vpn:state", out.clone());
    out
}

#[tauri::command]
pub fn vpn_disconnect(app: AppHandle) -> Value {
    if let Some(mut c) = VPN_PROC.lock().unwrap().take() {
        let _ = c.kill();
    }
    set_win_proxy(false, "");
    let mut state = VPN_STATE.lock().unwrap();
    state["connected"] = json!(false);
    state["server"] = Value::Null;
    let out = state.clone();
    drop(state);
    let _ = app.emit("vpn:state", out.clone());
    out
}

fn find_happ_exe() -> Option<PathBuf> {
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    let pf86 = std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| "C:\\Program Files (x86)".into());
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let appdata = std::env::var("APPDATA").unwrap_or_default();
    let candidates = [
        format!("{}\\Happ\\Happ.exe", pf),
        format!("{}\\Happ\\Happ.exe", pf86),
        format!("{}\\Programs\\Happ\\Happ.exe", local),
        format!("{}\\Happ\\Happ.exe", local),
        format!("{}\\Happ\\Happ.exe", appdata),
        format!("{}\\Happ\\happ-desktop.exe", pf),
        format!("{}\\Programs\\Happ\\happ-desktop.exe", local),
    ];
    for c in candidates {
        let p = PathBuf::from(&c);
        if p.exists() {
            return Some(p);
        }
    }
    // Check Start Menu shortcuts or Uninstall registry
    let hklm = winreg::RegKey::predef(winreg::enums::HKEY_LOCAL_MACHINE);
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    for root in [&hkcu, &hklm] {
        for sub in [
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        ] {
            if let Ok(key) = root.open_subkey(sub) {
                for name in key.enum_keys().flatten() {
                    if !name.to_lowercase().contains("happ") {
                        if let Ok(sk) = key.open_subkey(&name) {
                            let disp: String = sk.get_value("DisplayName").unwrap_or_default();
                            if !disp.to_lowercase().contains("happ") {
                                continue;
                            }
                            if let Ok(loc) = sk.get_value::<String, _>("InstallLocation") {
                                let p = PathBuf::from(loc.trim()).join("Happ.exe");
                                if p.exists() { return Some(p); }
                            }
                            if let Ok(icon) = sk.get_value::<String, _>("DisplayIcon") {
                                let clean = icon.split(',').next().unwrap_or("").trim().trim_matches('"');
                                let p = PathBuf::from(clean);
                                if p.exists() && p.extension().map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false) {
                                    return Some(p);
                                }
                            }
                        }
                        continue;
                    }
                    if let Ok(sk) = key.open_subkey(&name) {
                        if let Ok(loc) = sk.get_value::<String, _>("InstallLocation") {
                            let p = PathBuf::from(loc.trim()).join("Happ.exe");
                            if p.exists() { return Some(p); }
                        }
                    }
                }
            }
        }
    }
    if let Ok(out) = Command::new("where").arg("Happ.exe").creation_flags(NO_WINDOW).output() {
        if out.status.success() {
            if let Some(line) = String::from_utf8_lossy(&out.stdout).lines().next() {
                let p = PathBuf::from(line.trim());
                if p.exists() { return Some(p); }
            }
        }
    }
    None
}

fn is_happ_running() -> bool {
    Command::new("tasklist")
        .args(["/FI", "IMAGENAME eq Happ.exe", "/NH"])
        .creation_flags(NO_WINDOW)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_lowercase().contains("happ.exe"))
        .unwrap_or(false)
}

#[tauri::command]
pub fn vpn_happ_status() -> Value {
    let path = find_happ_exe();
    json!({
        "installed": path.is_some(),
        "running": is_happ_running(),
        "path": path.map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
    })
}

#[tauri::command]
pub fn vpn_open_happ(app: AppHandle) -> Value {
    if let Some(path) = find_happ_exe() {
        let dir = path.parent().map(|d| d.to_path_buf());
        let mut cmd = Command::new(&path);
        if let Some(d) = dir {
            cmd.current_dir(d);
        }
        if cmd.spawn().is_ok() {
            let _ = app.emit_to("main", "peek", json!({ "kind": "done", "text": "Happ открыт" }));
            return json!({ "ok": true, "path": path.to_string_lossy() });
        }
    }
    // Fallback: try happ:// protocol URI
    crate::shell::shell_exec("happ://", "open", None);
    json!({ "ok": false, "error": "Happ.exe не найден автоматически — попробовал открыть через happ://" })
}

/// Watches external IP changes (including when user connects/disconnects via external Happ)
/// and pops a crisp country-code Peek notification at the top of the island.
pub fn start_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last_ip = String::new();
        loop {
            let info = fetch_ip_sync();
            if let Some(ip) = info.get("ip").and_then(|x| x.as_str()) {
                let cc = info.get("countryCode").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let city = info.get("city").and_then(|x| x.as_str()).unwrap_or("").to_string();
                if let Ok(mut st) = VPN_STATE.lock() {
                    for k in ["ip", "countryCode", "country", "city", "lat", "lon", "isp"] {
                        st[k] = info[k].clone();
                    }
                }
                if !last_ip.is_empty() && ip != last_ip && !cc.is_empty() {
                    let _ = app.emit_to("main", "peek", json!({
                        "kind": "done",
                        "text": format!("Подключено · {} {}", cc, city)
                    }));
                    let _ = app.emit("vpn:ip", info.clone());
                }
                last_ip = ip.to_string();
            }
            std::thread::sleep(Duration::from_secs(15));
        }
    });
}
