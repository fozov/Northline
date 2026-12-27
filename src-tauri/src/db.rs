use once_cell::sync::OnceCell;
use rusqlite::{params, Connection};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Mutex;

static DB: OnceCell<Mutex<Connection>> = OnceCell::new();

pub fn data_dir() -> PathBuf {
    let base = std::env::var("APPDATA").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir());
    let d = base.join("app.island.replica");
    let _ = std::fs::create_dir_all(&d);
    d
}

pub fn init() {
    let path = data_dir().join("island.db");
    let c = Connection::open(path).expect("db");
    let _ = c.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS clips (
           id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, text TEXT, image TEXT,
           w INTEGER, h INTEGER, source TEXT, hash TEXT, pinned INTEGER DEFAULT 0, ts INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS chats (
           id TEXT PRIMARY KEY, title TEXT NOT NULL, provider TEXT NOT NULL DEFAULT 'gemini',
           pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS chat_messages (
           id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL, role TEXT NOT NULL,
           content TEXT NOT NULL, attachments TEXT, ts INTEGER NOT NULL);",
    );
    // Safe migration for existing databases created before `pinned` column existed
    let _ = c.execute("ALTER TABLE chats ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0", []);
    let _ = DB.set(Mutex::new(c));
}

pub fn with<R>(f: impl FnOnce(&Connection) -> R) -> R {
    let g = DB.get().expect("db not init").lock().unwrap();
    f(&g)
}

pub fn kv_get(key: &str) -> Option<Value> {
    with(|c| {
        c.query_row("SELECT value FROM kv WHERE key=?1", params![key], |r| r.get::<_, String>(0))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
    })
}

pub fn kv_set(key: &str, v: &Value) {
    let s = v.to_string();
    with(|c| {
        let _ = c.execute(
            "INSERT INTO kv(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![key, s],
        );
    });
}

#[tauri::command]
pub fn kv_read(key: String) -> Value {
    kv_get(&key).unwrap_or(Value::Null)
}

#[tauri::command]
pub fn kv_write(key: String, value: Value) {
    kv_set(&key, &value);
}

pub fn settings() -> Value {
    kv_get("settings").unwrap_or_else(|| Value::Object(Default::default()))
}

pub fn setting_str(k: &str) -> String {
    settings().get(k).and_then(|v| v.as_str()).unwrap_or("").to_string()
}

#[tauri::command]
pub fn chat_list() -> Vec<Value> {
    with(|c| {
        let mut st = c
            .prepare("SELECT id, title, provider, COALESCE(pinned,0), created_at, updated_at FROM chats ORDER BY COALESCE(pinned,0) DESC, updated_at DESC LIMIT 100")
            .unwrap();
        st.query_map([], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "provider": r.get::<_, String>(2)?,
                "pinned": r.get::<_, i64>(3)? != 0,
                "createdAt": r.get::<_, i64>(4)?,
                "updatedAt": r.get::<_, i64>(5)?,
            }))
        })
        .unwrap()
        .filter_map(|x| x.ok())
        .collect()
    })
}

#[tauri::command]
pub fn chat_pin(id: String, pinned: bool) {
    with(|c| {
        let _ = c.execute("UPDATE chats SET pinned=?1 WHERE id=?2", params![if pinned { 1 } else { 0 }, id]);
    });
}

#[tauri::command]
pub fn chat_create(id: String, title: String, provider: String) {
    let now = chrono::Utc::now().timestamp_millis();
    with(|c| {
        let _ = c.execute(
            "INSERT INTO chats(id, title, provider, created_at, updated_at) VALUES(?1,?2,?3,?4,?4)",
            params![id, title, provider, now],
        );
    });
}

#[tauri::command]
pub fn chat_rename(id: String, title: String) {
    let now = chrono::Utc::now().timestamp_millis();
    with(|c| {
        let _ = c.execute("UPDATE chats SET title=?1, updated_at=?2 WHERE id=?3", params![title, now, id]);
    });
}

#[tauri::command]
pub fn chat_delete(id: String) {
    with(|c| {
        let _ = c.execute("DELETE FROM chat_messages WHERE chat_id=?1", params![id]);
        let _ = c.execute("DELETE FROM chats WHERE id=?1", params![id]);
    });
}

#[tauri::command]
pub fn chat_messages(chat_id: String) -> Vec<Value> {
    with(|c| {
        let mut st = c
            .prepare("SELECT id, role, content, attachments, ts FROM chat_messages WHERE chat_id=?1 ORDER BY id ASC")
            .unwrap();
        st.query_map(params![chat_id], |r| {
            let att: Option<String> = r.get(3)?;
            Ok(serde_json::json!({
                "id": r.get::<_, i64>(0)?,
                "role": r.get::<_, String>(1)?,
                "content": r.get::<_, String>(2)?,
                "attachments": att.and_then(|s| serde_json::from_str::<Value>(&s).ok()),
                "ts": r.get::<_, i64>(4)?,
            }))
        })
        .unwrap()
        .filter_map(|x| x.ok())
        .collect()
    })
}

#[tauri::command]
pub fn chat_save_msg(chat_id: String, role: String, content: String, attachments: Option<Value>) {
    let now = chrono::Utc::now().timestamp_millis();
    let att_s = attachments.map(|v| v.to_string());
    with(|c| {
        let _ = c.execute(
            "INSERT INTO chat_messages(chat_id, role, content, attachments, ts) VALUES(?1,?2,?3,?4,?5)",
            params![chat_id, role, content, att_s, now],
        );
        let _ = c.execute("UPDATE chats SET updated_at=?1 WHERE id=?2", params![now, chat_id]);
    });
}
