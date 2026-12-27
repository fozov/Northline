use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::os::windows::process::CommandExt;
use std::sync::Mutex;
use windows::Win32::Devices::Display::*;
use windows::core::BOOL;
use windows::Win32::Foundation::{FILETIME, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};
use windows::Win32::System::Power::{GetSystemPowerStatus, SetSuspendState, SYSTEM_POWER_STATUS};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::GetSystemTimes;
use windows::Win32::UI::WindowsAndMessaging::{SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE};
use crate::shell::NO_WINDOW;

static CPU_PREV: Lazy<Mutex<(u64, u64)>> = Lazy::new(|| Mutex::new((0, 0)));

fn ft(f: FILETIME) -> u64 {
    ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64
}

#[tauri::command]
pub fn system_load() -> Value {
    let mut cpu = 0.0;
    unsafe {
        let (mut i, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
        if GetSystemTimes(Some(&mut i), Some(&mut k), Some(&mut u)).is_ok() {
            let idle = ft(i);
            let total = ft(k) + ft(u);
            let mut p = CPU_PREV.lock().unwrap();
            if p.1 > 0 && total > p.1 {
                cpu = 1.0 - (idle - p.0) as f64 / (total - p.1) as f64;
            }
            *p = (idle, total);
        }
    }
    let mut ms = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    unsafe {
        let _ = GlobalMemoryStatusEx(&mut ms);
    }
    json!({
        "cpu": cpu.clamp(0.0, 1.0),
        "memory": ms.dwMemoryLoad as f64 / 100.0,
        "memUsedGb": (ms.ullTotalPhys - ms.ullAvailPhys) as f64 / 1073741824.0,
        "memTotalGb": ms.ullTotalPhys as f64 / 1073741824.0,
    })
}

#[tauri::command]
pub fn battery() -> Value {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe {
        if GetSystemPowerStatus(&mut s).is_err() {
            return Value::Null;
        }
    }
    if s.BatteryFlag == 128 || s.BatteryFlag == 255 || s.BatteryLifePercent == 255 {
        return json!({ "present": false });
    }
    json!({
        "present": true,
        "percent": s.BatteryLifePercent,
        "charging": s.ACLineStatus == 1,
        "saver": s.SystemStatusFlag == 1,
        "secondsLeft": if s.BatteryLifeTime == u32::MAX { Value::Null } else { json!(s.BatteryLifeTime) },
    })
}

const PERSONALIZE: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";

#[tauri::command]
pub fn windows_dark() -> bool {
    let k = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    k.open_subkey(PERSONALIZE).and_then(|k| k.get_value::<u32, _>("AppsUseLightTheme")).map(|v| v == 0).unwrap_or(true)
}

#[tauri::command]
pub fn set_windows_dark(on: bool) {
    let k = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    if let Ok((key, _)) = k.create_subkey(PERSONALIZE) {
        let v: u32 = if on { 0 } else { 1 };
        let _ = key.set_value("AppsUseLightTheme", &v);
        let _ = key.set_value("SystemUsesLightTheme", &v);
    }
    let s: Vec<u16> = "ImmersiveColorSet\0".encode_utf16().collect();
    unsafe {
        let _ = SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, WPARAM(0), LPARAM(s.as_ptr() as isize), SMTO_ABORTIFHUNG, 200, None);
    }
}

fn ps(script: &str) -> String {
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(NO_WINDOW)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

unsafe extern "system" fn mon_cb(h: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> BOOL {
    let v = &mut *(data.0 as *mut Vec<HMONITOR>);
    v.push(h);
    BOOL(1)
}

fn physical_monitors() -> Vec<PHYSICAL_MONITOR> {
    let mut hs: Vec<HMONITOR> = vec![];
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(mon_cb), LPARAM(&mut hs as *mut _ as isize));
    }
    let mut out = vec![];
    for h in hs {
        unsafe {
            let mut n = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(h, &mut n).is_ok() && n > 0 {
                let mut arr = vec![PHYSICAL_MONITOR::default(); n as usize];
                if GetPhysicalMonitorsFromHMONITOR(h, &mut arr).is_ok() {
                    out.extend(arr);
                }
            }
        }
    }
    out
}

/// Brightness of every monitor: DDC/CI for external, WMI for laptop panels.
#[tauri::command]
pub async fn brightness_list() -> Vec<Value> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut out = vec![];
        for (i, m) in physical_monitors().into_iter().enumerate() {
            let (mut min, mut cur, mut max) = (0u32, 0u32, 0u32);
            unsafe {
                if GetMonitorBrightness(m.hPhysicalMonitor, &mut min, &mut cur, &mut max) != 0 && max > min {
                    let desc = m.szPhysicalMonitorDescription;
                    let name = String::from_utf16_lossy(&desc).trim_end_matches('\0').to_string();
                    out.push(json!({ "id": format!("ddc:{}", i), "name": if name.is_empty() { format!("Монитор {}", i + 1) } else { name }, "value": (cur - min) as f64 / (max - min) as f64 }));
                }
                let _ = DestroyPhysicalMonitor(m.hPhysicalMonitor);
            }
        }
        let w = ps("(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness");
        if let Ok(v) = w.parse::<f64>() {
            out.insert(0, json!({ "id": "wmi", "name": crate::language::text("Встроенный экран","Built-in display"), "value": v / 100.0 }));
        }
        out
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
pub async fn brightness_set(id: String, value: f64) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let pct = (value.clamp(0.0, 1.0) * 100.0).round() as u32;
        if id == "wmi" {
            ps(&format!("(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods) | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{{Timeout=0;Brightness={}}}", pct));
            return;
        }
        let idx: usize = id.trim_start_matches("ddc:").parse().unwrap_or(usize::MAX);
        for (i, m) in physical_monitors().into_iter().enumerate() {
            unsafe {
                if i == idx {
                    let (mut min, mut cur, mut max) = (0u32, 0u32, 0u32);
                    if GetMonitorBrightness(m.hPhysicalMonitor, &mut min, &mut cur, &mut max) != 0 {
                        let _ = SetMonitorBrightness(m.hPhysicalMonitor, min + (max - min) * pct / 100);
                    }
                }
                let _ = DestroyPhysicalMonitor(m.hPhysicalMonitor);
            }
        }
    })
    .await;
}

#[tauri::command]
pub fn power_action(action: String) -> Result<(), String> {
    let sys32 = |name: &str| {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
        format!("{}\\System32\\{}", root, name)
    };
    match action.as_str() {
        "lock" => {
            let ok = unsafe { windows::Win32::System::Shutdown::LockWorkStation().is_ok() };
            if !ok {
                std::process::Command::new(sys32("rundll32.exe"))
                    .args(["user32.dll,LockWorkStation"])
                    .creation_flags(NO_WINDOW)
                    .spawn()
                    .map_err(|e| e.to_string())?;
            }
            Ok(())
        }
        "sleep" => {
            let ok = unsafe { SetSuspendState(false, false, false) };
            if !ok {
                std::process::Command::new(sys32("rundll32.exe"))
                    .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                    .creation_flags(NO_WINDOW)
                    .spawn()
                    .map_err(|e| e.to_string())?;
            }
            Ok(())
        }
        "restart" => {
            let st = std::process::Command::new(sys32("shutdown.exe"))
                .args(["/r", "/t", "0"])
                .creation_flags(NO_WINDOW)
                .status()
                .map_err(|e| e.to_string())?;
            if st.success() { Ok(()) } else { Err(format!("shutdown /r: {}", st)) }
        }
        "shutdown" => {
            let st = std::process::Command::new(sys32("shutdown.exe"))
                .args(["/s", "/t", "0"])
                .creation_flags(NO_WINDOW)
                .status()
                .map_err(|e| e.to_string())?;
            if st.success() { Ok(()) } else { Err(format!("shutdown /s: {}", st)) }
        }
        _ => Err(format!("Unknown action: {}", action)),
    }
}

#[tauri::command]
pub fn open_task_manager() {
    crate::shell::shell_exec("taskmgr.exe", "open", None);
}

/// Wi-Fi networks via netsh (SPEC: wifi list).
#[tauri::command]
pub async fn wifi_list() -> Vec<Value> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = std::process::Command::new("netsh")
            .args(["wlan", "show", "networks", "mode=bssid"])
            .creation_flags(NO_WINDOW)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default();
        let cur = std::process::Command::new("netsh")
            .args(["wlan", "show", "interfaces"])
            .creation_flags(NO_WINDOW)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default();
        let connected = cur
            .lines()
            .find(|l| l.trim_start().starts_with("SSID"))
            .and_then(|l| l.split_once(':'))
            .map(|(_, v)| v.trim().to_string())
            .unwrap_or_default();
        let mut nets: Vec<Value> = vec![];
        let mut name = String::new();
        let mut secure = true;
        for l in out.lines() {
            let t = l.trim();
            if t.starts_with("SSID") && !t.starts_with("SSID ") || (t.starts_with("SSID ") && t.contains(':') && !t.contains("BSSID")) {
                name = t.split_once(':').map(|x| x.1.trim().to_string()).unwrap_or_default();
                secure = true;
            } else if t.contains("Authentication") || t.contains("Проверка подлинности") {
                secure = !t.to_lowercase().contains("open") && !t.to_lowercase().contains("открыт");
            } else if (t.starts_with("Signal") || t.starts_with("Сигнал")) && !name.is_empty() {
                let sig = t.split_once(':').map(|x| x.1.trim().trim_end_matches('%').parse::<u32>().unwrap_or(0)).unwrap_or(0);
                if !nets.iter().any(|n| n["ssid"] == name) {
                    nets.push(json!({ "ssid": name, "signal": sig, "secure": secure, "connected": name == connected }));
                }
            }
        }
        nets.sort_by(|a, b| b["connected"].as_bool().cmp(&a["connected"].as_bool()).then(b["signal"].as_u64().cmp(&a["signal"].as_u64())));
        nets
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
pub fn wifi_connect(ssid: String) {
    let _ = std::process::Command::new("netsh").args(["wlan", "connect", &format!("name={}", ssid)]).creation_flags(NO_WINDOW).spawn();
}

#[tauri::command]
pub fn wifi_disconnect() {
    let _ = std::process::Command::new("netsh").args(["wlan", "disconnect"]).creation_flags(NO_WINDOW).spawn();
}

#[tauri::command]
pub fn open_settings_uri(uri: String) {
    crate::shell::shell_exec(&uri, "open", None);
}

#[tauri::command]
pub fn screen_off() {
    use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, HWND_BROADCAST, WM_SYSCOMMAND};
    unsafe {
        let _ = PostMessageW(Some(HWND_BROADCAST), WM_SYSCOMMAND, WPARAM(0xF170), LPARAM(2));
    }
}

#[tauri::command]
pub fn empty_recycle_bin() {
    let _ = ps("Clear-RecycleBin -Force -ErrorAction SilentlyContinue");
}

static AWAKE: Lazy<Mutex<bool>> = Lazy::new(|| Mutex::new(false));

/// Keep Awake (Caffeine / PowerToys Awake): prevents Windows & display from sleeping.
#[tauri::command]
pub fn awake_get() -> bool {
    *AWAKE.lock().unwrap()
}

#[tauri::command]
pub fn awake_toggle() -> bool {
    use windows::Win32::System::Power::{
        SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED,
    };
    let mut g = AWAKE.lock().unwrap();
    let next = !*g;
    *g = next;
    unsafe {
        if next {
            SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED);
        } else {
            SetThreadExecutionState(ES_CONTINUOUS);
        }
    }
    next
}

/// Always On Top (PowerToys-style): toggles topmost pin on the currently active window (skipping Northline itself).
#[tauri::command]
pub fn window_pin_top(app: tauri::AppHandle) -> Value {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowLongPtrW, GetWindowTextW, SetWindowPos,
        GWL_EXSTYLE, HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOMOVE, SWP_NOSIZE, WS_EX_TOPMOST,
    };
    use tauri::Manager;
    let self_hwnd = app
        .get_webview_window("main")
        .and_then(|w| w.hwnd().ok())
        .map(|h| h.0 as isize)
        .unwrap_or(0);
    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() || fg.0 as isize == self_hwnd {
            return json!({ "ok": false, "error": crate::language::text("Сначала выберите окно","Select a window first") });
        }
        let ex = GetWindowLongPtrW(fg, GWL_EXSTYLE);
        let is_top = (ex & (WS_EX_TOPMOST.0 as isize)) != 0;
        let target = if is_top { HWND_NOTOPMOST } else { HWND_TOPMOST };
        let _ = SetWindowPos(fg, Some(target), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
        let mut buf = [0u16; 128];
        let len = GetWindowTextW(fg, &mut buf);
        let title = String::from_utf16_lossy(&buf[..len as usize]);
        json!({ "ok": true, "pinned": !is_top, "title": title })
    }
}

/// Lists connected Bluetooth devices (keyboard, mouse, headset, etc.) with real battery level from Windows PnP properties.
#[tauri::command]
pub async fn bt_devices() -> Vec<Value> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$devs = Get-PnpDevice -Class Bluetooth | Where-Object { $_.Status -eq 'OK' -and $_.FriendlyName -and $_.FriendlyName -notmatch 'Enum|Protocol|Service|Adapter|Radio|Bluetooth LE|Generic|TDI|Avrcp|A2DP|Hands-Free' }
$res = @()
$seen = @{}
foreach ($d in $devs) {
  $name = $d.FriendlyName.Trim()
  if ($seen.ContainsKey($name)) { continue }
  $batProp = Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
  $bat = $null
  if ($batProp -and $batProp.Data -ne $null) { $bat = [int]$batProp.Data }
  if ($bat -eq $null) {
    $alts = Get-PnpDevice -PresentOnly | Where-Object { $_.FriendlyName -like "*$name*" }
    foreach ($a in $alts) {
      $p = Get-PnpDeviceProperty -InstanceId $a.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
      if ($p -and $p.Data -ne $null) { $bat = [int]$p.Data; break }
    }
  }
  $seen[$name] = $true
  $kind = 'other'
  if ($name -match 'key|клав|k380|k810|mx keys|rk|akko') { $kind = 'keyboard' }
  elseif ($name -match 'mouse|мыш|mx master|mx anywhere|g pro|g305|razer|deathadder|viper') { $kind = 'mouse' }
  elseif ($name -match 'airpods|buds|pods|head|wh-|wf-|xm|sony|jbl|bose|marshall|ear|науш|гарнит|audio|sound|beats') { $kind = 'headset' }
  $res += [PSCustomObject]@{ name = $name; battery = $bat; kind = $kind }
}
$res | ConvertTo-Json -Compress
"#;
        let out = ps(script);
        if out.is_empty() {
            return vec![];
        }
        let parsed: Value = serde_json::from_str(&out).unwrap_or(Value::Null);
        match parsed {
            Value::Array(arr) => arr,
            Value::Object(_) => vec![parsed],
            _ => vec![],
        }
    })
    .await
    .unwrap_or_default()
}
