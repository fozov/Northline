use futures_util::StreamExt;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncReadExt;

const UA: &str = "Island/1.2.14 (Windows; github.com/island-replica)";

fn client(proxy: bool) -> reqwest::Client {
    let mut b = reqwest::Client::builder().user_agent(UA).timeout(std::time::Duration::from_secs(120));
    if proxy {
        let p = crate::db::setting_str("aiProxy");
        if !p.is_empty() {
            if let Ok(px) = reqwest::Proxy::all(&p) {
                b = b.proxy(px);
            }
        }
    }
    b.build().unwrap()
}

#[tauri::command]
pub async fn weather_search(q: String) -> Value {
    let url = format!(
        "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=ru&q={}",
        crate::media::urlenc(&q)
    );
    match client(false).get(url).send().await {
        Ok(r) => r.json::<Value>().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

#[tauri::command]
pub async fn weather_get(lat: f64, lon: f64) -> Value {
    let url = format!("https://api.met.no/weatherapi/locationforecast/2.0/complete?lat={:.4}&lon={:.4}", lat, lon);
    match client(false).get(url).send().await {
        Ok(r) => r.json::<Value>().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

/// Sunrise/sunset from MET Norway sunrise API.
#[tauri::command]
pub async fn weather_sun(lat: f64, lon: f64, date: String, offset: String) -> Value {
    let url = format!("https://api.met.no/weatherapi/sunrise/3.0/sun?lat={:.4}&lon={:.4}&date={}&offset={}", lat, lon, date, offset);
    match client(false).get(url).send().await {
        Ok(r) => r.json::<Value>().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

#[tauri::command]
pub async fn currency_rates() -> Value {
    match client(false).get("https://www.cbr-xml-daily.ru/daily_json.js").send().await {
        Ok(r) => r.json::<Value>().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

static CANCEL: Lazy<Mutex<HashMap<String, Arc<AtomicBool>>>> = Lazy::new(|| Mutex::new(HashMap::new()));

#[tauri::command]
pub fn ai_stop(id: String) {
    if let Some(f) = CANCEL.lock().unwrap().get(&id) {
        f.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
pub async fn ai_models() -> Value {
    let s = crate::db::settings();
    let base = s.get("aiBaseUrl").and_then(|v| v.as_str()).unwrap_or("").trim_end_matches('/').to_string();
    let key = s.get("aiKey").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if base.starts_with("cli:") {
        return json!([]);
    }
    match client(true).get(format!("{}/models", base)).bearer_auth(key).send().await {
        Ok(r) => r.json::<Value>().await.unwrap_or(Value::Null),
        Err(_) => Value::Null,
    }
}

/// Streaming chat (SPEC: ai.rs). Emits `ai:chunk {id, delta}` and `ai:done {id, error?}`.
#[tauri::command]
pub async fn ai_chat(app: AppHandle, id: String, messages: Value, system: Option<String>) {
    let flag = Arc::new(AtomicBool::new(false));
    CANCEL.lock().unwrap().insert(id.clone(), flag.clone());
    let s = crate::db::settings();
    let base = s.get("aiBaseUrl").and_then(|v| v.as_str()).unwrap_or("").trim_end_matches('/').to_string();
    let key = s.get("aiKey").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let model = s.get("aiModel").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let mut msgs = vec![];
    if let Some(sys) = system.filter(|s| !s.is_empty()) {
        msgs.push(json!({ "role": "system", "content": sys }));
    }
    if let Value::Array(a) = messages {
        msgs.extend(a);
    }
    let res = if base.starts_with("cli:") {
        cli_chat(&app, &id, &base[4..], &msgs, &flag).await
    } else {
        http_chat(&app, &id, &base, &key, &model, msgs, &flag).await
    };
    CANCEL.lock().unwrap().remove(&id);
    let _ = app.emit("ai:done", json!({ "id": id, "error": res.err() }));
}

async fn http_chat(app: &AppHandle, id: &str, base: &str, key: &str, model: &str, msgs: Vec<Value>, flag: &AtomicBool) -> Result<(), String> {
    if base.is_empty() {
        return Err(crate::language::text("Не задан адрес API в настройках ИИ","Set an API endpoint in AI settings").into());
    }
    let body = json!({ "model": model, "messages": msgs, "stream": true });
    let mut req = client(true).post(format!("{}/chat/completions", base)).json(&body);
    if !key.is_empty() {
        req = req.bearer_auth(key);
    }
    let r = req.send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        let st = r.status();
        let t = r.text().await.unwrap_or_default();
        return Err(format!("{}: {}", st, t.chars().take(300).collect::<String>()));
    }
    let mut stream = r.bytes_stream();
    let mut buf = String::new();
    while let Some(chunk) = stream.next().await {
        if flag.load(Ordering::SeqCst) {
            break;
        }
        let chunk = chunk.map_err(|e| e.to_string())?;
        buf.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buf.find('\n') {
            let line = buf[..pos].trim().to_string();
            buf.drain(..=pos);
            let Some(data) = line.strip_prefix("data:") else { continue };
            let data = data.trim();
            if data == "[DONE]" {
                return Ok(());
            }
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if let Some(d) = v["choices"][0]["delta"]["content"].as_str() {
                    if !d.is_empty() {
                        let _ = app.emit("ai:chunk", json!({ "id": id, "delta": d }));
                    }
                }
            }
        }
    }
    Ok(())
}

/// Local subscription CLIs: `claude -p` / `codex exec` (SPEC: cli:claude, cli:codex).
async fn cli_chat(app: &AppHandle, id: &str, which: &str, msgs: &[Value], flag: &AtomicBool) -> Result<(), String> {
    let mut prompt = String::new();
    for m in msgs {
        let role = m["role"].as_str().unwrap_or("user");
        let content = match &m["content"] {
            Value::String(s) => s.clone(),
            Value::Array(parts) => parts.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n"),
            _ => String::new(),
        };
        prompt.push_str(&format!("[{}]\n{}\n\n", role, content));
    }
    let mut cmd = if which == "claude" {
        let mut c = tokio::process::Command::new("cmd");
        c.args(["/c", "claude", "-p", "--output-format", "text"]);
        c
    } else {
        let mut c = tokio::process::Command::new("cmd");
        c.args(["/c", "codex", "exec", "--skip-git-repo-check", "--sandbox", "read-only", "-"]);
        c
    };
    cmd.creation_flags(crate::shell::NO_WINDOW)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("{} не найден: {}", which, e))?;
    if let Some(mut si) = child.stdin.take() {
        use tokio::io::AsyncWriteExt;
        let _ = si.write_all(prompt.as_bytes()).await;
    }
    let mut out = child.stdout.take().unwrap();
    let mut buf = [0u8; 2048];
    let mut pending: Vec<u8> = vec![];
    loop {
        if flag.load(Ordering::SeqCst) {
            let _ = child.kill().await;
            break;
        }
        let n = out.read(&mut buf).await.map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        pending.extend_from_slice(&buf[..n]);
        let valid = match std::str::from_utf8(&pending) {
            Ok(_) => pending.len(),
            Err(e) => e.valid_up_to(),
        };
        if valid > 0 {
            let s = String::from_utf8_lossy(&pending[..valid]).to_string();
            pending.drain(..valid);
            let _ = app.emit("ai:chunk", json!({ "id": id, "delta": s }));
        }
    }
    let st = child.wait().await.map_err(|e| e.to_string())?;
    if !st.success() {
        let mut e = String::new();
        if let Some(mut er) = child.stderr.take() {
            let _ = er.read_to_string(&mut e).await;
        }
        return Err(e.chars().take(300).collect());
    }
    Ok(())
}
