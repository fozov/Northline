use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eCapture, eConsole, eRender, EDataFlow, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

pub fn com_init() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn endpoint(flow: EDataFlow) -> Option<IAudioEndpointVolume> {
    com_init();
    unsafe {
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let dev = en.GetDefaultAudioEndpoint(flow, eConsole).ok()?;
        dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None).ok()
    }
}

pub fn volume_read() -> Option<(f32, bool)> {
    let ep = endpoint(eRender)?;
    unsafe {
        let v = ep.GetMasterVolumeLevelScalar().ok()?;
        let m = ep.GetMute().ok()?.as_bool();
        Some((v, m))
    }
}

#[tauri::command]
pub fn volume_get() -> serde_json::Value {
    let (l, m) = volume_read().unwrap_or((0.0, false));
    serde_json::json!({ "level": l, "muted": m })
}

#[tauri::command]
pub fn volume_set(level: f32) {
    if let Some(ep) = endpoint(eRender) {
        unsafe {
            let _ = ep.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null());
            if level > 0.0 {
                let _ = ep.SetMute(false, std::ptr::null());
            }
        }
    }
}

#[tauri::command]
pub fn volume_step(delta: f32) {
    if let Some((v, _)) = volume_read() {
        volume_set(((v + delta) * 50.0).round() / 50.0);
    }
}

#[tauri::command]
pub fn volume_mute() {
    if let Some(ep) = endpoint(eRender) {
        unsafe {
            let m = ep.GetMute().map(|b| b.as_bool()).unwrap_or(false);
            let _ = ep.SetMute(!m, std::ptr::null());
        }
    }
}

#[tauri::command]
pub fn audio_outputs() -> Vec<serde_json::Value> {
    com_init();
    let mut out = vec![];
    unsafe {
        use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
        use windows::Win32::Media::Audio::DEVICE_STATE_ACTIVE;
        use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
        let Ok(en): Result<IMMDeviceEnumerator, _> = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) else {
            return out;
        };
        let default_id = en
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .ok()
            .and_then(|d| d.GetId().ok())
            .and_then(|p| p.to_string().ok())
            .unwrap_or_default();
        let Ok(col) = en.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) else { return out };
        let count = col.GetCount().unwrap_or(0);
        for i in 0..count {
            let Ok(dev) = col.Item(i) else { continue };
            let id = dev.GetId().ok().and_then(|p| p.to_string().ok()).unwrap_or_default();
            let name = dev
                .OpenPropertyStore(windows::Win32::System::Com::STGM_READ)
                .ok()
                .and_then(|st| st.GetValue(&PKEY_Device_FriendlyName).ok())
                .and_then(|pv| PropVariantToStringAlloc(&pv).ok())
                .and_then(|p| p.to_string().ok())
                .unwrap_or_else(|| crate::language::text("Динамики","Speakers").into());
            out.push(serde_json::json!({ "id": id, "name": name, "default": id == default_id }));
        }
    }
    out
}

#[tauri::command]
pub fn audio_set_output(id: String) -> bool {
    // Switch default playback device via undocumented but standard Windows COM IPolicyConfig interface.
    #[repr(C)]
    struct IPolicyConfigVtbl {
        query_interface: usize,
        add_ref: usize,
        release: usize,
        _get_mix_format: usize,
        _get_device_format: usize,
        _reset_device_format: usize,
        _set_device_format: usize,
        _get_processing_period: usize,
        _set_processing_period: usize,
        _get_share_mode: usize,
        _set_share_mode: usize,
        _get_property_value: usize,
        _set_property_value: usize,
        set_default_endpoint: unsafe extern "system" fn(*mut std::ffi::c_void, *const u16, u32) -> i32,
        _set_endpoint_visibility: usize,
    }
    com_init();
    unsafe {
        let clsid = windows::core::GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
        let iid = windows::core::GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
        let mut ptr: *mut std::ffi::c_void = std::ptr::null_mut();
        let Ok(u) = windows::Win32::System::Com::CoCreateInstance::<_, windows::core::IUnknown>(&clsid, None, CLSCTX_ALL) else {
            return false;
        };
        let hr = windows::core::Interface::query(&u, &iid, &mut ptr);
        if hr.is_err() || ptr.is_null() {
            return false;
        }
        let wide: Vec<u16> = id.encode_utf16().chain(std::iter::once(0)).collect();
        let vtbl = *(ptr as *const *const IPolicyConfigVtbl);
        let ok = ((*vtbl).set_default_endpoint)(ptr, wide.as_ptr(), 0) == 0; // eConsole
        let _ = ((*vtbl).set_default_endpoint)(ptr, wide.as_ptr(), 1); // eMultimedia
        let _ = ((*vtbl).set_default_endpoint)(ptr, wide.as_ptr(), 2); // eCommunications
        ok
    }
}

/// Global microphone mute state (`Some(true)` = muted, `None` on error).
#[tauri::command]
pub fn mic_status() -> Option<bool> {
    let ep = endpoint(eCapture)?;
    unsafe { ep.GetMute().ok().map(|b| b.as_bool()) }
}

/// Global microphone mute toggle (SPEC: mic_toggle). Reads back state after changing; `None` on error.
#[tauri::command]
pub fn mic_toggle() -> Option<bool> {
    let ep = endpoint(eCapture)?;
    unsafe {
        let cur = ep.GetMute().ok()?.as_bool();
        if ep.SetMute(!cur, std::ptr::null()).is_err() {
            return None;
        }
        ep.GetMute().ok().map(|b| b.as_bool())
    }
}

fn process_name(pid: u32) -> String {
    if pid == 0 {
        return crate::language::text("Система","System").into();
    }
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return format!("PID {}", pid);
        };
        let mut buf = [0u16; 260];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(h);
        if !ok || len == 0 {
            return format!("PID {}", pid);
        }
        let full = String::from_utf16_lossy(&buf[..len as usize]);
        let file = full.rsplit('\\').next().unwrap_or(&full);
        file.strip_suffix(".exe").or_else(|| file.strip_suffix(".EXE")).unwrap_or(file).to_string()
    }
}

/// EarTrumpet-style per-app audio session enumerator.
#[tauri::command]
pub fn audio_sessions() -> Vec<serde_json::Value> {
    com_init();
    let mut out = vec![];
    unsafe {
        use windows::core::Interface;
        use windows::Win32::Media::Audio::{IAudioSessionControl2, IAudioSessionManager2, ISimpleAudioVolume};
        let Ok(en): Result<IMMDeviceEnumerator, _> = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) else {
            return out;
        };
        let Ok(dev) = en.GetDefaultAudioEndpoint(eRender, eConsole) else { return out };
        let Ok(mgr) = dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { return out };
        let Ok(iter) = mgr.GetSessionEnumerator() else { return out };
        let count = iter.GetCount().unwrap_or(0);
        let mut seen = std::collections::HashSet::new();
        for i in 0..count {
            let Ok(ctrl) = iter.GetSession(i) else { continue };
            let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else { continue };
            let Ok(vol) = ctrl.cast::<ISimpleAudioVolume>() else { continue };
            let pid = ctrl2.GetProcessId().unwrap_or(0);
            if !seen.insert(pid) {
                continue;
            }
            let level = vol.GetMasterVolume().unwrap_or(1.0);
            let muted = vol.GetMute().map(|b| b.as_bool()).unwrap_or(false);
            let name = process_name(pid);
            out.push(serde_json::json!({ "pid": pid, "name": name, "level": level, "muted": muted }));
        }
    }
    out.sort_by(|a, b| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()));
    out
}

#[tauri::command]
pub fn audio_session_set(pid: u32, level: Option<f32>, muted: Option<bool>) {
    com_init();
    unsafe {
        use windows::core::Interface;
        use windows::Win32::Media::Audio::{IAudioSessionControl2, IAudioSessionManager2, ISimpleAudioVolume};
        let Ok(en): Result<IMMDeviceEnumerator, _> = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) else {
            return;
        };
        let Ok(dev) = en.GetDefaultAudioEndpoint(eRender, eConsole) else { return };
        let Ok(mgr) = dev.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { return };
        let Ok(iter) = mgr.GetSessionEnumerator() else { return };
        let count = iter.GetCount().unwrap_or(0);
        for i in 0..count {
            let Ok(ctrl) = iter.GetSession(i) else { continue };
            let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else { continue };
            if ctrl2.GetProcessId().unwrap_or(u32::MAX) != pid {
                continue;
            }
            if let Ok(vol) = ctrl.cast::<ISimpleAudioVolume>() {
                if let Some(l) = level {
                    let _ = vol.SetMasterVolume(l.clamp(0.0, 1.0), std::ptr::null());
                }
                if let Some(m) = muted {
                    let _ = vol.SetMute(m, std::ptr::null());
                }
            }
        }
    }
}
