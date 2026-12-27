import { tr, locale } from "../i18n";
import { useEffect, useState } from "react";
import { Wifi, Moon, Sun, Battery, BatteryCharging, Lock, Power, RotateCcw, MoonStar, Cpu, MemoryStick, ChevronDown, Bluetooth, Keyboard, Mouse, Headphones, Shield, MonitorOff, Trash2, Volume2, VolumeX, Monitor, Coffee, Pin, Sliders, Smartphone, Copy } from "lucide-react";
import QRCode from "qrcode";
import { useIsland, st } from "../store";
import { call, on } from "../ipc";

interface BtDev {
  name: string;
  battery: number | null;
  kind: "keyboard" | "mouse" | "headset" | "other";
}
interface AudioSession {
  pid: number;
  name: string;
  level: number;
  muted: boolean;
}

function BtIcon({ kind }: { kind: BtDev["kind"] }) {
  if (kind === "keyboard") return <Keyboard size={14} className="text-accent shrink-0" />;
  if (kind === "mouse") return <Mouse size={14} className="text-ok shrink-0" />;
  if (kind === "headset") return <Headphones size={14} className="text-timer shrink-0" />;
  return <Bluetooth size={14} className="text-ink-2 shrink-0" />;
}

export function ControlsTab() {
  const battery = useIsland((x) => x.battery);
  const [dark, setDark] = useState(true);
  const [load, setLoad] = useState({ cpu: 0, memory: 0, memUsedGb: 0, memTotalGb: 0 });
  const [screens, setScreens] = useState<{ id: string; name: string; value: number }[]>([]);
  const [bt, setBt] = useState<BtDev[]>([]);
  const [vpn, setVpn] = useState<any>({ connected: false, countryCode: "", country: "", city: "", ip: "" });
  const [awake, setAwake] = useState(false);
  const [view, setView] = useState<"main" | "wifi" | "mixer" | "remote">("main");
  const [nets, setNets] = useState<any[]>([]);
  const [sessions, setSessions] = useState<AudioSession[]>([]);
  const [remote, setRemote] = useState<any>({ running: false, url: "", pin: "" });
  const [scrcpy, setScrcpy] = useState<{ available: boolean; path?: string }>({ available: false });
  const [scrcpyConsent, setScrcpyConsent] = useState(false);
  const [scrcpyMsg, setScrcpyMsg] = useState("");
  const [qr, setQr] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);

  const syncRemote = (d: any) => {
    if (!d) return;
    setRemote(d);
    if (d.running && d.url) {
      QRCode.toDataURL(d.url, { width: 180, margin: 1 }).then(setQr).catch(() => {});
    } else setQr("");
  };

  useEffect(() => {
    call<boolean>("windows_dark").then((d) => setDark(!!d));
    call<boolean>("awake_get").then((a) => setAwake(!!a));
    call<any[]>("brightness_list").then((b) => setScreens(b || []));
    call<BtDev[]>("bt_devices").then((d) => setBt(Array.isArray(d) ? d : []));
    call<any>("vpn_state").then((v) => v && setVpn((cur: any) => ({ ...cur, ...v })));
    call<any>("vpn_ip_info").then((i) => i?.ip && setVpn((cur: any) => ({ ...cur, ...i })));
    call<any>("remote_status").then(syncRemote);
    call<any>("scrcpy_status").then((s) => s && setScrcpy(s));
    const uVpn = on<any>("vpn:ip", (i) => i?.ip && setVpn((cur: any) => ({ ...cur, ...i })));
    const uRem = on<any>("remote:changed", syncRemote);
    const poll = () => call<any>("system_load").then((l) => l && setLoad(l));
    poll();
    const t = setInterval(poll, 1500);
    return () => { clearInterval(t); uVpn(); uRem(); };
  }, []);

  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(null), 5000);
    return () => clearTimeout(t);
  }, [confirm]);

  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    call("set_windows_dark", { on: next });
  };

  const openWifi = async () => {
    setView("wifi");
    setNets((await call<any[]>("wifi_list")) || []);
  };

  const openMixer = async () => {
    setView("mixer");
    setSessions((await call<AudioSession[]>("audio_sessions")) || []);
  };

  const power = async (id: string) => {
    const run = async () => {
      st().close();
      const res = await call("power_action", { action: id });
      if (res === null) st().showPeek({ kind: "error", title: tr("Не удалось выполнить команду"), text: id });
    };
    if (id === "lock") return run();
    if (confirm === id) {
      setConfirm(null);
      return run();
    } else setConfirm(id);
  };

  if (view === "wifi") {
    return (
      <div className="h-full flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <button onClick={() => setView("main")} className="press text-[12.5px] font-semibold flex items-center gap-1.5"><Wifi size={15} />{tr("← Wi-Fi сети")}</button>
          <button className="press text-[11.5px] text-accent" onClick={() => call("open_settings_uri", { uri: "ms-settings:network-wifi" })}>{tr("Параметры Windows")}</button>
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin flex flex-col gap-1">
          {nets.length === 0 && <div className="text-[12px] text-ink-3 p-4 text-center">{tr("Сети не найдены")}</div>}
          {nets.map((n) => (
            <button
              key={n.ssid}
              onClick={() => (n.connected ? call("wifi_disconnect") : call("wifi_connect", { ssid: n.ssid }))}
              className="tile-btn px-3 py-2 flex items-center justify-between text-[12.5px]"
            >
              <span className="flex items-center gap-2">
                <Wifi size={14} className={n.connected ? "text-ok" : "text-ink-3"} />
                <span className={n.connected ? "font-semibold" : ""}>{n.ssid}</span>
              </span>
              <span className="text-[11px] text-ink-3 tabular">{n.connected ? tr("Подключено") : `${n.signal}%`}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view === "mixer") {
    return (
      <div className="h-full flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <button onClick={() => setView("main")} className="press text-[12.5px] font-semibold flex items-center gap-1.5"><Sliders size={14} />{tr("← Микшер приложений")}</button>
          <button className="press text-[11.5px] text-accent" onClick={openMixer}>{tr("Обновить")}</button>
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin flex flex-col gap-1.5">
          {sessions.length === 0 && <div className="text-[12px] text-ink-3 p-6 text-center">{tr("Активных аудиосессий сейчас нет")}</div>}
          {sessions.map((ss) => (
            <div key={ss.pid} className="tile px-3 py-2 flex items-center gap-2.5">
              <button
                onClick={() => {
                  const m = !ss.muted;
                  setSessions((arr) => arr.map((x) => (x.pid === ss.pid ? { ...x, muted: m } : x)));
                  call("audio_session_set", { pid: ss.pid, muted: m });
                }}
                className="press text-ink-2 hover:text-ink"
              >
                {ss.muted ? <VolumeX size={14} className="text-danger" /> : <Volume2 size={14} />}
              </button>
              <span className="text-[12px] w-[128px] truncate font-medium">{ss.name}</span>
              <input
                type="range"
                className="slim flex-1"
                min={0}
                max={100}
                value={ss.muted ? 0 : Math.round(ss.level * 100)}
                style={{ ["--p" as any]: `${ss.muted ? 0 : Math.round(ss.level * 100)}%` }}
                onChange={(e) => {
                  const lv = Number(e.target.value) / 100;
                  setSessions((arr) => arr.map((x) => (x.pid === ss.pid ? { ...x, level: lv, muted: false } : x)));
                  call("audio_session_set", { pid: ss.pid, level: lv, muted: false });
                }}
              />
              <span className="text-[11px] tabular text-ink-3 w-7 text-right">{Math.round(ss.level * 100)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === "remote") {
    return (
      <div className="h-full flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <button onClick={() => setView("main")} className="press text-[12.5px] font-semibold flex items-center gap-1.5"><Smartphone size={14} />{tr("← Northline Mobile (Пульт)")}</button>
          <span className={`text-[11px] font-medium ${remote.running ? "text-ok" : "text-ink-3"}`}>{remote.running ? tr("Онлайн") : tr("Выключен")}</span>
        </div>
        <div className="flex-1 flex items-center gap-4 min-h-0">
          {remote.running ? (
            <>
              {qr && (
                <div className="bg-white rounded-2xl p-2 shadow shrink-0">
                  <img src={qr} className="w-[140px] h-[140px] block rounded-lg" />
                </div>
              )}
              <div className="flex-1 flex flex-col gap-2 min-w-0">
                <div className="text-[13px] font-semibold">{tr("Отсканируйте QR на телефоне")}</div>
                <div className="text-[11.5px] text-ink-2 leading-snug">
                  {tr("Откройте ссылку или QR на телефоне и введите PIN ниже (в URL не передаётся). Защита от перебора: 5 попыток → блок на 60 с.")}
                </div>
                <div className="flex items-center gap-2 bg-tile rounded-lg px-2.5 py-1.5">
                  <span className="font-mono text-[11px] truncate flex-1">{remote.url}</span>
                  <button className="press text-ink-3 hover:text-ink" onClick={() => { call("clip_set_text", { text: remote.url }); st().showPeek({ kind: "done", text: tr("Ссылка скопирована") }); }}>
                    <Copy size={12} />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] text-ink-3">PIN: <b className="text-ink font-mono">{remote.pin}</b></span>
                  <button onClick={async () => syncRemote(await call("remote_stop"))} className="press ml-auto h-8 px-3.5 rounded-lg bg-danger/20 text-danger text-[12px] font-semibold">
                    {tr("Остановить")}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="m-auto flex flex-col items-center gap-3 text-center max-w-[380px]">
              <Smartphone size={28} className="text-accent" />
              <div className="text-[13px] font-semibold">{tr("Управляйте ПК прямо с телефона")}</div>
              <div className="text-[11.5px] text-ink-2">{tr("Экран ПК с тапом, ввод текста, музыка, громкость, «Не спать» и блокировка. Устанавливается как PWA без App Store.")}</div>
              <button onClick={async () => syncRemote(await call("remote_start"))} className="press h-9 px-6 rounded-full bg-accent text-black text-[13px] font-semibold">
                {tr("Запустить пульт")}
              </button>
            </div>
          )}
        </div>
        <div className="tile p-2.5 flex flex-col gap-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold">{tr("Обратное управление Android (scrcpy)")}</span>
            <span className={`text-[10.5px] ${scrcpy.available ? "text-ok" : "text-ink-3"}`}>
              {scrcpy.available ? tr("scrcpy найден") : tr("scrcpy не найден")}
            </span>
          </div>
          <label className="flex items-center gap-2 text-[11px] text-ink-2 cursor-pointer">
            <input type="checkbox" checked={scrcpyConsent} onChange={(e) => setScrcpyConsent(e.target.checked)} />
            <span>{tr("Я владелец телефона и разрешаю управление через USB/scrcpy")}</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              disabled={!scrcpyConsent}
              onClick={async () => {
                const r = await call<any>("scrcpy_launch", { consent: scrcpyConsent, stayAwake: true, turnScreenOff: false });
                setScrcpyMsg(r?.ok ? tr("scrcpy запущен") : r?.error || tr("Ошибка запуска"));
              }}
              className="press h-7 px-3 rounded-lg bg-tile-hover text-[11.5px] font-medium disabled:opacity-40"
            >
              {tr("Открыть экран телефона")}
            </button>
            {scrcpyMsg && <span className="text-[10.5px] text-ink-3 truncate">{scrcpyMsg}</span>}
          </div>
        </div>
      </div>
    );
  }

  const btWithBat = bt.filter((d) => d.battery !== null && d.battery !== undefined);
  const btShown = btWithBat.length ? btWithBat : bt;

  return (
    <div className="h-full flex flex-col gap-2 overflow-y-auto scroll-thin pr-0.5">
      <div className="grid grid-cols-4 gap-1.5 shrink-0">
        <button onClick={openWifi} className="tile-btn h-[46px] px-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Wifi size={16} className="text-accent shrink-0" />
            <div className="text-left min-w-0">
              <div className="text-[12px] font-medium truncate">Wi-Fi</div>
              <div className="text-[10px] text-ink-3">{tr("Сети")}</div>
            </div>
          </div>
          <ChevronDown size={12} className="text-ink-3 shrink-0" />
        </button>

        <button
          onClick={async () => {
            await call("vpn_open_happ");
            const i = await call<any>("vpn_ip_info");
            if (i?.ip) setVpn((cur: any) => ({ ...cur, ...i }));
          }}
          title={vpn.ip ? `IP: ${vpn.ip}${vpn.city ? ` (${vpn.city})` : ""}${tr(" · Нажмите, чтобы открыть Happ")}` : tr("Определить страну по IP и открыть Happ")}
          className={`tile-btn h-[46px] px-2.5 flex items-center gap-2 min-w-0 ${
            vpn.countryCode && vpn.countryCode !== "RU"
              ? "bg-ok/15 ring-1 ring-ok/40 text-ok"
              : ""
          }`}
        >
          <Shield size={16} className={vpn.countryCode && vpn.countryCode !== "RU" ? "text-ok shrink-0" : "text-ink-2 shrink-0"} />
          <div className="text-left min-w-0">
            <div className="text-[12px] font-medium truncate">VPN{vpn.countryCode ? ` · ${vpn.countryCode}` : ""}</div>
            <div className="text-[10px] opacity-75 truncate">{vpn.city || vpn.country || tr("Определяю…")}</div>
          </div>
        </button>

        <button onClick={toggleDark} className="tile-btn h-[46px] px-2.5 flex items-center gap-2 min-w-0">
          {dark ? <Moon size={16} className="text-accent shrink-0" /> : <Sun size={16} className="text-timer shrink-0" />}
          <div className="text-left min-w-0">
            <div className="text-[12px] font-medium truncate">{tr("Тема")}</div>
            <div className="text-[10px] text-ink-3">{dark ? tr("Тёмная") : tr("Светлая")}</div>
          </div>
        </button>

        <button onClick={() => call("open_task_manager")} className="tile-btn h-[46px] px-2.5 flex items-center gap-2 min-w-0">
          {battery?.present ? (
            <>
              {battery.charging ? <BatteryCharging size={16} className="text-ok shrink-0" /> : <Battery size={16} className="shrink-0" />}
              <div className="text-left min-w-0">
                <div className="text-[12px] font-medium tabular truncate">{battery.percent}%</div>
                <div className="text-[10px] text-ink-3 truncate">{battery.charging ? tr("Зарядка") : tr("Батарея")}</div>
              </div>
            </>
          ) : (
            <>
              <Cpu size={16} className="text-ink-2 shrink-0" />
              <div className="text-left min-w-0">
                <div className="text-[12px] font-medium truncate">{tr("Задачи")}</div>
                <div className="text-[10px] text-ink-3">{tr("Открыть")}</div>
              </div>
            </>
          )}
        </button>
      </div>

      {btShown.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto scroll-x-hide shrink-0">
          {btShown.slice(0, 6).map((d, i) => (
            <div key={i} className="tile px-2.5 py-1.5 flex items-center gap-1.5 shrink-0 text-[11px]">
              <BtIcon kind={d.kind} />
              <span className="max-w-[110px] truncate text-ink-2">{d.name}</span>
              {d.battery !== null && d.battery !== undefined && (
                <span className={`font-semibold tabular ${d.battery <= 20 ? "text-danger" : "text-ok"}`}>{d.battery}%</span>
              )}
            </div>
          ))}
        </div>
      )}

      <button onClick={() => call("open_task_manager")} className="tile p-2.5 flex gap-4 text-left hover:bg-tile-hover transition-colors shrink-0">
        <div className="flex-1 flex flex-col gap-1">
          <div className="flex justify-between text-[11px] text-ink-2 tabular">
            <span className="flex items-center gap-1"><Cpu size={12} />CPU</span>
            <span>{Math.round(load.cpu * 100)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-tile-hover overflow-hidden">
            <div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${Math.round(load.cpu * 100)}%` }} />
          </div>
        </div>
        <div className="flex-1 flex flex-col gap-1">
          <div className="flex justify-between text-[11px] text-ink-2 tabular">
            <span className="flex items-center gap-1"><MemoryStick size={12} />{tr("ОЗУ")}</span>
            <span>{load.memUsedGb.toFixed(1)} / {load.memTotalGb.toFixed(0)} {tr("ГБ")}</span>
          </div>
          <div className="h-1.5 rounded-full bg-tile-hover overflow-hidden">
            <div className="h-full rounded-full bg-ok transition-all duration-300" style={{ width: `${Math.round(load.memory * 100)}%` }} />
          </div>
        </div>
      </button>

      {screens.length > 0 && (
        <div className="tile p-2.5 flex flex-col gap-1.5 shrink-0">
          {screens.slice(0, 2).map((sc) => (
            <div key={sc.id} className="flex items-center gap-2.5">
              <Sun size={14} className="text-timer shrink-0" />
              <span className="text-[11.5px] text-ink-2 w-[110px] truncate">{sc.name}</span>
              <input
                type="range"
                className="slim flex-1"
                min={0}
                max={100}
                value={Math.round(sc.value * 100)}
                style={{ ["--p" as any]: `${Math.round(sc.value * 100)}%` }}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  setScreens((arr) => arr.map((x) => (x.id === sc.id ? { ...x, value: v } : x)));
                  call("brightness_set", { id: sc.id, value: v });
                }}
              />
              <span className="text-[11px] tabular text-ink-3 w-7 text-right">{Math.round(sc.value * 100)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Quick PC tools (incl. EarTrumpet Mixer, Mobile Remote, Keep Awake, Always On Top) */}
      <div className="grid grid-cols-4 gap-1.5 shrink-0">
        <button onClick={openMixer} className="tile-btn h-8 text-[11px] text-ink-2 hover:text-ink flex items-center justify-center gap-1" title={tr("Громкость по приложениям (EarTrumpet)")}>
          <Sliders size={12} />{tr("Микшер")}
        </button>
        <button onClick={() => setView("remote")} className={`tile-btn h-8 text-[11px] flex items-center justify-center gap-1 ${remote.running ? "bg-ok/15 text-ok font-semibold" : "text-ink-2 hover:text-ink"}`} title={tr("Пульт управления с телефона (PWA)")}>
          <Smartphone size={12} />{remote.running ? tr("Пульт ●") : tr("Пульт")}
        </button>
        <button
          onClick={async () => {
            const on_ = await call<boolean>("awake_toggle");
            setAwake(!!on_);
            st().showPeek({ kind: "done", text: on_ ? tr("Не спать: включено") : tr("Не спать: выключено") });
          }}
          className={`tile-btn h-8 text-[11px] flex items-center justify-center gap-1 ${awake ? "bg-timer/20 text-timer font-semibold" : "text-ink-2 hover:text-ink"}`}
        >
          <Coffee size={12} />{awake ? tr("Не спит ●") : tr("Не спать")}
        </button>
        <button
          onClick={async () => {
            st().close();
            setTimeout(async () => {
              const r = await call<any>("window_pin_top");
              if (r?.ok) st().showPeek({ kind: "done", text: r.pinned ? `${tr("Поверх: ")}${(r.title || tr("окно")).slice(0, 18)}` : tr("Окно откреплено") });
            }, 180);
          }}
          className="tile-btn h-8 text-[11px] text-ink-2 hover:text-ink flex items-center justify-center gap-1"
        >
          <Pin size={12} />{tr("Поверх")}
        </button>
        <button onClick={() => call("screen_off")} className="tile-btn h-8 text-[11px] text-ink-2 hover:text-ink flex items-center justify-center gap-1">
          <MonitorOff size={12} />{tr("Экран выкл")}
        </button>
        <button onClick={() => call("open_settings_uri", { uri: "ms-settings:sound" })} className="tile-btn h-8 text-[11px] text-ink-2 hover:text-ink flex items-center justify-center gap-1">
          <Volume2 size={12} />{tr("Звук")}
        </button>
        <button onClick={() => call("open_settings_uri", { uri: "ms-settings:display" })} className="tile-btn h-8 text-[11px] text-ink-2 hover:text-ink flex items-center justify-center gap-1">
          <Monitor size={12} />{tr("Экран")}
        </button>
        <button onClick={() => { call("empty_recycle_bin"); st().showPeek({ kind: "done", text: tr("Корзина очищена") }); }} className="tile-btn h-8 text-[11px] text-ink-2 hover:text-ink flex items-center justify-center gap-1">
          <Trash2 size={12} />{tr("Корзина")}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5 mt-auto shrink-0">
        {[
          { id: "lock", name: tr("Блок"), icon: Lock },
          { id: "sleep", name: tr("Сон"), icon: MoonStar },
          { id: "restart", name: tr("Рестарт"), icon: RotateCcw },
          { id: "shutdown", name: tr("Выкл."), icon: Power },
        ].map((b) => {
          const I = b.icon;
          const armed = confirm === b.id;
          return (
            <button
              key={b.id}
              onClick={() => power(b.id)}
              className={`tile-btn h-9 flex items-center justify-center gap-1.5 text-[11.5px] font-medium ${armed ? "bg-danger/25 text-danger" : "text-ink-2 hover:text-ink"}`}
            >
              <I size={14} />
              {armed ? tr("Точно?") : b.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
