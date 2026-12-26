use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

static AUTH_CACHE: Lazy<Mutex<HashMap<String, Value>>> = Lazy::new(|| Mutex::new(HashMap::new()));

const NL_PREFIX: &str = "__NL_MSG__:";

fn profile_dir() -> PathBuf {
    let d = crate::db::data_dir().join("webai-profile");
    let _ = std::fs::create_dir_all(&d);
    d
}

fn provider_url(provider: &str) -> (&'static str, &'static str, &'static str) {
    match provider {
        "chatgpt" => ("chatgpt", "ChatGPT", "https://chatgpt.com/"),
        "claude" => ("claude", "Claude", "https://claude.ai/new"),
        "deepseek" => ("deepseek", "DeepSeek", "https://chat.deepseek.com/"),
        _ => ("gemini", "Gemini", "https://gemini.google.com/app"),
    }
}

fn store_auth(app: &AppHandle, provider: &str, signed_in: bool, status: &str) {
    let (id, _, _) = provider_url(provider);
    let val = json!({
        "provider": id,
        "signedIn": signed_in,
        "status": status,
        "checkedAt": chrono::Utc::now().timestamp_millis(),
    });
    if let Ok(mut m) = AUTH_CACHE.lock() {
        m.insert(id.to_string(), val.clone());
    }
    let _ = app.emit("webai:auth", val);
}

fn handle_nl_title(app: &AppHandle, title: &str) {
    let Some(rest) = title.strip_prefix(NL_PREFIX) else { return };
    let Ok(v) = serde_json::from_str::<Value>(rest) else { return };
    match v.get("t").and_then(|x| x.as_str()).unwrap_or("") {
        "auth" => {
            let p = v.get("p").and_then(|x| x.as_str()).unwrap_or("gemini");
            let ok = v.get("ok").and_then(|x| x.as_bool()).unwrap_or(false);
            let s = v.get("s").and_then(|x| x.as_str()).unwrap_or(if ok { "Авторизован" } else { "Не выполнен вход" });
            store_auth(app, p, ok, s);
        }
        "chunk" => {
            let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("");
            let d = v.get("d").and_then(|x| x.as_str()).unwrap_or("");
            if !id.is_empty() && !d.is_empty() {
                let _ = app.emit("ai:chunk", json!({ "id": id, "delta": d }));
            }
        }
        "done" => {
            let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("");
            let err = v.get("e").and_then(|x| x.as_str()).map(|s| s.to_string());
            if !id.is_empty() {
                let _ = app.emit("ai:done", json!({ "id": id, "error": err }));
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn webai_auth_report(app: AppHandle, provider: String, signed_in: bool, status: String) {
    store_auth(&app, &provider, signed_in, &status);
}

#[tauri::command]
pub fn webai_auth_status() -> Value {
    let m = AUTH_CACHE.lock().map(|g| g.clone()).unwrap_or_default();
    json!(m)
}

/// Drops the hidden bridge window so it reloads with fresh cookies after login.
#[tauri::command]
pub fn webai_reset_bridge(app: AppHandle, provider: String) {
    let (id, _, _) = provider_url(&provider);
    let label = format!("webai-bridge-{}", id);
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.destroy();
    }
}

fn auth_check_js(prov_id: &str) -> String {
    let prov_json = serde_json::to_string(prov_id).unwrap_or_else(|_| "\"gemini\"".into());
    format!(
        r#"(function() {{
            const prov = {prov_json};
            let seq = 0;
            const emit = (obj) => {{
                try {{
                    const prev = document.title;
                    document.title = "{prefix}" + JSON.stringify({{ ...obj, _q: ++seq }});
                    setTimeout(() => {{
                        if (document.title.startsWith("{prefix}")) document.title = prev;
                    }}, 80);
                }} catch {{}}
            }};
            let tries = 0;
            const check = () => {{
                tries++;
                const href = (location.href || "").toLowerCase();
                const txt = (document.body?.innerText || "").toLowerCase().slice(0, 1200);
                const hasInput = !!document.querySelector('#prompt-textarea, textarea[placeholder], textarea, rich-textarea [contenteditable="true"], div.ProseMirror[contenteditable="true"], [contenteditable="true"][role="textbox"], div[contenteditable="true"]');
                const loginWall = /accounts\.google\.com|auth0|\/auth\/login|\/login|\/signin|\/sign_in|verify you are human|captcha/.test(href);
                const txtLogin = !hasInput && /log in|sign in|войти|create account/.test(txt);

                let signedIn = false;
                let status = "Не выполнен вход";

                if (loginWall || txtLogin) {{
                    signedIn = false;
                    status = "Требуется вход";
                }} else if (prov === "gemini") {{
                    const signInBtn = Array.from(document.querySelectorAll('a, button')).some(el => {{
                        const t = (el.innerText || "").trim();
                        return /^(sign in|войти)$/i.test(t);
                    }});
                    const onApp = href.includes("gemini.google.com");
                    signedIn = onApp && hasInput && !signInBtn;
                    status = signedIn ? "Авторизован" : "Требуется вход";
                }} else if (prov === "chatgpt") {{
                    const signInBtn = !!document.querySelector('[data-testid="login-button"], a[href*="/auth/login"]');
                    const hasProfile = !!document.querySelector('[data-testid="profile-button"], button[aria-label*="Open profile"], button[aria-label*="Аккаунт"]');
                    signedIn = href.includes("chatgpt.com") && hasInput && (!signInBtn || hasProfile);
                    status = signedIn ? "Авторизован" : "Требуется вход";
                }} else if (prov === "claude") {{
                    signedIn = href.includes("claude.ai") && hasInput && !href.includes("/login");
                    status = signedIn ? "Авторизован" : "Требуется вход";
                }} else if (prov === "deepseek") {{
                    signedIn = href.includes("chat.deepseek.com") && hasInput && !href.includes("sign_in");
                    status = signedIn ? "Авторизован" : "Требуется вход";
                }}

                if (!signedIn && !loginWall && tries < 8) {{
                    setTimeout(check, 600);
                    return;
                }}
                emit({{ t: "auth", p: prov, ok: signedIn, s: status }});
            }};
            check();
        }})();"#,
        prov_json = prov_json,
        prefix = NL_PREFIX
    )
}

/// Opens a visible mini-browser window ONLY for signing in to the selected provider.
/// Uses the shared WebView2 profile directory so cookies persist for the hidden background bridge.
#[tauri::command]
pub async fn webai_login(app: AppHandle, provider: String) {
    let (id, name, url) = provider_url(&provider);
    let label = format!("webai-login-{}", id);
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    if let Ok(parsed) = url.parse() {
        let app_title = app.clone();
        let app_ev = app.clone();
        let prov_id = id.to_string();
        if let Ok(win) = WebviewWindowBuilder::new(&app, label, WebviewUrl::External(parsed))
            .title(format!("Вход в {} — Northline (после входа можно закрыть)", name))
            .inner_size(560.0, 740.0)
            .center()
            .focused(true)
            .data_directory(profile_dir())
            .on_document_title_changed(move |_w, title| {
                handle_nl_title(&app_title, &title);
            })
            .build()
        {
            // Periodically check login state while user is signing in
            let w_poll = win.clone();
            let p_poll = prov_id.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(3500)).await;
                for _ in 0..40 {
                    if w_poll.is_visible().is_err() {
                        break;
                    }
                    let _ = w_poll.eval(&auth_check_js(&p_poll));
                    tokio::time::sleep(std::time::Duration::from_millis(3000)).await;
                }
            });

            win.on_window_event(move |ev| {
                if matches!(ev, WindowEvent::Destroyed) {
                    let a = app_ev.clone();
                    let p = prov_id.clone();
                    tauri::async_runtime::spawn(async move {
                        webai_reset_bridge(a.clone(), p.clone());
                        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                        webai_check_auth(a, p).await;
                    });
                }
            });
        }
    }
}

#[tauri::command]
pub fn webai_chunk(app: AppHandle, id: String, delta: String) {
    let _ = app.emit("ai:chunk", json!({ "id": id, "delta": delta }));
}

#[tauri::command]
pub fn webai_done(app: AppHandle, id: String, error: Option<String>) {
    let _ = app.emit("ai:done", json!({ "id": id, "error": error }));
}

async fn ensure_bridge(app: &AppHandle, provider: &str) -> Result<tauri::WebviewWindow, String> {
    let (id, _name, url) = provider_url(provider);
    let label = format!("webai-bridge-{}", id);
    if let Some(w) = app.get_webview_window(&label) {
        return Ok(w);
    }
    let parsed = url.parse().map_err(|_| "Неверный URL провайдера".to_string())?;
    let app_title = app.clone();
    let w = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(parsed))
        .title(format!("Northline WebAI {}", id))
        .inner_size(1100.0, 780.0)
        .visible(false)
        .skip_taskbar(true)
        .data_directory(profile_dir())
        .on_document_title_changed(move |_win, title| {
            handle_nl_title(&app_title, &title);
        })
        .build()
        .map_err(|_| "Не удалось создать скрытый мост WebAI".to_string())?;
    tokio::time::sleep(std::time::Duration::from_millis(3600)).await;
    Ok(w)
}

/// Checks whether the user is actually signed in to the provider inside the shared WebView2 profile.
/// Uses the native document.title bridge so remote CSP and missing __TAURI_INTERNALS__ cannot block it.
#[tauri::command]
pub async fn webai_check_auth(app: AppHandle, provider: String) -> Value {
    let (id, _name, _url) = provider_url(&provider);
    store_auth(&app, id, false, "Проверка…");
    let win = match ensure_bridge(&app, id).await {
        Ok(w) => w,
        Err(e) => {
            store_auth(&app, id, false, &e);
            return json!({ "provider": id, "signedIn": false, "status": e });
        }
    };
    let _ = win.eval(&auth_check_js(id));
    json!({ "provider": id, "signedIn": false, "status": "Проверка…" })
}

/// Sends a prompt through the hidden background WebView2 window using the user's saved session.
/// Streams the answer back into our own UI via native title-change callbacks (no browser shown).
#[tauri::command]
pub async fn webai_send(app: AppHandle, id: String, provider: String, prompt: String) {
    let (prov_id, name, _url) = provider_url(&provider);
    let win = match ensure_bridge(&app, prov_id).await {
        Ok(w) => w,
        Err(e) => {
            let _ = app.emit("ai:done", json!({ "id": id, "error": e }));
            return;
        }
    };

    let prompt_json = serde_json::to_string(&prompt).unwrap_or_else(|_| "\"\"".into());
    let id_json = serde_json::to_string(&id).unwrap_or_else(|_| "\"\"".into());
    let prov_json = serde_json::to_string(prov_id).unwrap_or_else(|_| "\"gemini\"".into());
    let name_json = serde_json::to_string(name).unwrap_or_else(|_| "\"Gemini\"".into());

    let js = format!(
        r#"(function() {{
            const prompt = {prompt_json};
            const reqId = {id_json};
            const prov = {prov_json};
            const name = {name_json};
            const queue = [];
            let flushing = false;
            let seq = 0;

            const flush = () => {{
                if (flushing || queue.length === 0) return;
                flushing = true;
                const payload = queue.shift();
                const prev = document.title;
                document.title = "{prefix}" + JSON.stringify({{ ...payload, _q: ++seq }});
                setTimeout(() => {{
                    if (document.title.startsWith("{prefix}")) document.title = prev;
                    flushing = false;
                    if (queue.length > 0) flush();
                }}, 65);
            }};
            const emit = (obj) => {{ queue.push(obj); flush(); }};
            const emitChunk = (text) => {{
                for (let i = 0; i < text.length; i += 600) {{
                    emit({{ t: "chunk", id: reqId, d: text.slice(i, i + 600) }});
                }}
            }};
            const fail = (msg) => emit({{ t: "done", id: reqId, e: msg }});

            const findInput = () =>
                document.querySelector('#prompt-textarea, rich-textarea [contenteditable="true"], div.ProseMirror[contenteditable="true"], textarea[placeholder], textarea, [contenteditable="true"][role="textbox"], div[contenteditable="true"]');

            let waitTries = 0;
            const startSend = () => {{
                waitTries++;
                const href = (location.href || "").toLowerCase();
                const input = findInput();

                if (!input && waitTries < 14 && !/accounts\.google\.com|\/login|sign_in|signin/.test(href)) {{
                    setTimeout(startSend, 500);
                    return;
                }}

                if (!input) {{
                    emit({{ t: "auth", p: prov, ok: false, s: "Требуется вход" }});
                    fail("Вы не авторизованы в " + name + ". Нажмите «Войти», войдите один раз и повторите запрос.");
                    return;
                }}

                emit({{ t: "auth", p: prov, ok: true, s: "Авторизован" }});

                const msgSel = prov === "chatgpt"
                    ? '[data-message-author-role="assistant"]'
                    : prov === "claude"
                        ? '.font-claude-message, [data-is-streaming], .standard-markdown, .markdown'
                        : prov === "deepseek"
                            ? '.ds-markdown, .markdown'
                            : 'message-content, model-response, .markdown';

                const prevNodes = document.querySelectorAll(msgSel);
                const prevCount = prevNodes.length;
                const prevLast = prevCount ? (prevNodes[prevCount - 1].innerText || "") : "";

                input.focus();
                if (input.tagName === "TEXTAREA" || input.tagName === "INPUT") {{
                    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
                    if (setter) setter.call(input, prompt);
                    else input.value = prompt;
                    input.dispatchEvent(new Event("input", {{ bubbles: true }}));
                }} else {{
                    try {{ document.execCommand("selectAll", false, null); }} catch {{}}
                    let ok = false;
                    try {{ ok = document.execCommand("insertText", false, prompt); }} catch {{}}
                    if (!ok) {{
                        input.innerText = prompt;
                        input.dispatchEvent(new InputEvent("input", {{ bubbles: true, data: prompt, inputType: "insertText" }}));
                    }}
                }}

                setTimeout(() => {{
                    const sendBtn = document.querySelector(
                        'button[data-testid="send-button"], button[aria-label*="Send"], button[aria-label*="Отправить"], button.send-button, button[type="submit"]'
                    );
                    if (sendBtn && !sendBtn.disabled) sendBtn.click();
                    else input.dispatchEvent(new KeyboardEvent("keydown", {{ key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }}));

                    let sentLen = 0;
                    let stable = 0;
                    let ticks = 0;
                    const iv = setInterval(() => {{
                        ticks++;
                        const nodes = document.querySelectorAll(msgSel);
                        let cur = "";
                        if (nodes.length > prevCount) cur = nodes[nodes.length - 1].innerText || "";
                        else if (nodes.length === prevCount && prevCount > 0) {{
                            const cand = nodes[nodes.length - 1].innerText || "";
                            if (cand !== prevLast && cand.length > prevLast.length) cur = cand;
                        }}
                        if (cur.length > sentLen) {{
                            const delta = cur.slice(sentLen);
                            sentLen = cur.length;
                            stable = 0;
                            emitChunk(delta);
                        }} else if (sentLen > 0) {{
                            stable++;
                        }}
                        if ((sentLen > 0 && stable >= 6) || ticks >= 180) {{
                            clearInterval(iv);
                            if (sentLen === 0) fail("Нет ответа от " + name + ". Проверьте авторизацию во внутреннем браузере.");
                            else emit({{ t: "done", id: reqId, e: null }});
                        }}
                    }}, 450);
                }}, 350);
            }};
            startSend();
        }})();"#,
        prompt_json = prompt_json,
        id_json = id_json,
        prov_json = prov_json,
        name_json = name_json,
        prefix = NL_PREFIX
    );

    let _ = win.eval(&js);
    let _ = Value::Null;
}
