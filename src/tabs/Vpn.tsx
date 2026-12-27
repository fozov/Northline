import { tr, locale } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { Shield, ShieldCheck, Globe, Zap, Plus, Trash2, RefreshCw, Maximize2, Minimize2, Power } from "lucide-react";
import { call, kv, on } from "../ipc";
import { st } from "../store";
import { DotGlobe, type GlobePin } from "./DotGlobe";

interface VpnServer {
  id: string;
  name: string;
  proto: string;
  host: string;
  port: number;
  uri: string;
  countryCode: string;
  lat: number;
  lon: number;
  pingMs?: number | null;
}

export function VpnTab() {
  const [servers, setServers] = useState<VpnServer[]>([]);
  const [state, setState] = useState<any>({ connected: false, mode: "tun", countryCode: "", ip: "", city: "" });
  const [core, setCore] = useState<any>({ available: false, kind: "none", userAgent: "Happ/4.0.0/Windows" });
  const [happ, setHapp] = useState<{ installed: boolean; running: boolean; path?: string }>({ installed: false, running: false });
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [speed, setSpeed] = useState<number | null>(null);
  const [speedBusy, setSpeedBusy] = useState(false);
  const [globeBig, setGlobeBig] = useState(false);
  const [msg, setMsg] = useState("");
  const [mode, setMode] = useState<"tun" | "proxy">("tun");

  useEffect(() => {
    kv.get<VpnServer[]>("vpn_servers").then((s) => Array.isArray(s) && setServers(s));
    call<any>("vpn_state").then((v) => v && setState(v));
    call<any>("vpn_core_status").then((c) => c && setCore(c));
    call<any>("vpn_happ_status").then((h) => h && setHapp(h));
    call<any>("vpn_ip_info").then((i) => i?.ip && setState((cur: any) => ({ ...cur, ...i })));
    const u1 = on<any>("vpn:state", (v) => v && setState(v));
    const u2 = on<any>("vpn:ip", (i) => i?.ip && setState((cur: any) => ({ ...cur, ...i })));
    return () => { u1(); u2(); };
  }, []);

  const saveServers = (next: VpnServer[]) => {
    setServers(next);
    kv.set("vpn_servers", next);
  };

  const doImport = async () => {
    const q = link.trim();
    if (!q || busy) return;
    setBusy(true);
    setMsg("");
    const res = await call<any>("vpn_import", { input: q });
    setBusy(false);
    if (res?.ok && Array.isArray(res.servers) && res.servers.length) {
      const merged = [...servers];
      for (const s of res.servers) {
        if (!merged.some((x) => x.id === s.id)) merged.push(s);
      }
      saveServers(merged);
      setLink("");
      setMsg(`${tr("Импортировано: ")}${res.servers.length} (${res.userAgent || "Happ/4.0.0"})`);
      pingAll(merged);
    } else {
      setMsg(res?.error || tr("Не удалось импортировать ссылку"));
    }
  };

  const pingAll = async (list = servers) => {
    const copy = [...list];
    for (let i = 0; i < Math.min(copy.length, 24); i++) {
      const r = await call<{ ms: number | null }>("vpn_ping", { host: copy[i].host, port: copy[i].port });
      copy[i] = { ...copy[i], pingMs: r?.ms ?? null };
      setServers([...copy]);
    }
    kv.set("vpn_servers", copy);
  };

  const connect = async (srv: VpnServer) => {
    const res = await call<any>("vpn_connect", { server: srv, mode });
    if (res) setState(res);
    setTimeout(() => call<any>("vpn_ip_info").then((i) => i?.ip && setState((cur: any) => ({ ...cur, ...i }))), 1800);
  };

  const disconnect = async () => {
    const res = await call<any>("vpn_disconnect");
    if (res) setState(res);
    st().showPeek({ kind: "done", text: tr("VPN отключён") });
  };

  const runSpeed = async () => {
    if (speedBusy) return;
    setSpeedBusy(true);
    const r = await call<any>("vpn_speed_test");
    setSpeedBusy(false);
    setSpeed(typeof r?.mbps === "number" ? r.mbps : 0);
  };

  const pins = useMemo<GlobePin[]>(() => {
    const out: GlobePin[] = [];
    if (state?.lat && state?.lon) {
      out.push({
        id: "__me__",
        label: state.city || state.countryCode || "IP",
        countryCode: state.countryCode || "",
        lat: state.lat,
        lon: state.lon,
        isMe: true,
      });
    }
    for (const s of servers) {
      out.push({
        id: s.id,
        label: s.name,
        countryCode: s.countryCode || "GL",
        lat: s.lat,
        lon: s.lon,
        active: state.connected && state.server?.id === s.id,
      });
    }
    return out;
  }, [servers, state]);

  const activeSrv: VpnServer | undefined = state.connected ? servers.find((s) => s.id === state.server?.id) : undefined;
  const focusLat = activeSrv?.lat ?? state.lat ?? 52;
  const focusLon = activeSrv?.lon ?? state.lon ?? 15;

  return (
    <div className="h-full flex flex-col gap-2 min-h-0">
      {/* Top compact VPN row: status + TUN/Proxy toggle + Speed/IP + DotGlobe */}
      <div className={`flex gap-2.5 shrink-0 transition-all ${globeBig ? "flex-col items-center" : "items-center"}`}>
        {!globeBig && (
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <button
                onClick={() => (state.connected ? disconnect() : servers[0] && connect(servers[0]))}
                className={`press h-9 px-3.5 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 shrink-0 ${
                  state.connected ? "bg-ok/20 text-ok ring-1 ring-ok/40" : "bg-tile hover:bg-tile-hover text-ink"
                }`}
              >
                {state.connected ? <ShieldCheck size={15} /> : <Shield size={15} />}
                {state.connected ? `${tr("Подключён · ")}${state.countryCode || "VPN"}` : tr("Отключён")}
              </button>
              <div className="flex bg-tile rounded-full p-0.5 text-[11px] font-semibold">
                <button
                  onClick={() => setMode("tun")}
                  className={`press h-7 px-2.5 rounded-full ${mode === "tun" ? "bg-accent text-black" : "text-ink-3 hover:text-ink"}`}
                >
                  TUN
                </button>
                <button
                  onClick={() => setMode("proxy")}
                  className={`press h-7 px-2.5 rounded-full ${mode === "proxy" ? "bg-accent text-black" : "text-ink-3 hover:text-ink"}`}
                >
                  Proxy
                </button>
              </div>
              {state.connected && (
                <button onClick={disconnect} className="press w-8 h-8 rounded-full bg-danger/15 text-danger flex items-center justify-center" title={tr("Отключить")}>
                  <Power size={13} />
                </button>
              )}
              <button
                onClick={async () => {
                  const r = await call<any>("vpn_open_happ");
                  if (r?.ok) {
                    setHapp((h) => ({ ...h, installed: true, running: true }));
                    setMsg(tr("Happ запущен — при подключении страна появится сверху"));
                  } else {
                    setMsg(r?.error || tr("Не удалось найти Happ"));
                  }
                }}
                className={`press h-8 px-2.5 rounded-full text-[11px] font-medium shrink-0 ${
                  happ.running ? "bg-ok/15 text-ok" : "bg-tile hover:bg-tile-hover text-ink-2 hover:text-ink"
                }`}
                title={happ.path || tr("Найти и открыть приложение Happ")}
              >
                {happ.running ? "Happ ●" : tr("Открыть Happ")}
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11.5px] text-ink-2">
              <Globe size={13} className="text-accent shrink-0" />
              <span className="truncate font-mono">{state.ip || "—"}</span>
              {state.countryCode && (
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-ink">{state.countryCode}</span>
              )}
              {state.city && <span className="text-ink-3 truncate">{state.city}</span>}
              <button
                onClick={() => call<any>("vpn_ip_info").then((i) => i?.ip && setState((cur: any) => ({ ...cur, ...i })))}
                className="press ml-auto text-ink-3 hover:text-ink"
                title={tr("Проверить IP")}
              >
                <RefreshCw size={12} />
              </button>
              <button
                onClick={runSpeed}
                className="press h-6 px-2 rounded-full bg-tile hover:bg-tile-hover text-[10.5px] flex items-center gap-1 tabular"
                title={tr("Замерить скорость")}
              >
                <Zap size={11} className="text-timer" />
                {speedBusy ? "…" : speed !== null ? `${speed}${tr(" Мбит")}` : tr("Тест")}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && doImport()}
                placeholder={tr("vless://… или ссылка подписки (UA: Happ/4.0)")}
                className="field flex-1 text-[11.5px] py-1.5"
              />
              <button
                onClick={doImport}
                disabled={busy}
                className="press h-8 px-2.5 rounded-lg bg-accent text-black text-[11.5px] font-semibold flex items-center gap-1 shrink-0"
              >
                <Plus size={13} />{busy ? "…" : tr("Добавить")}
              </button>
            </div>
            {(msg || !core.available) && (
              <div className="text-[10.5px] text-ink-3 truncate">
                {msg || tr("Ядро sing-box / xray не найдено — работает пинг, подписки Happ/4.0, IP-детект и системный прокси.")}
              </div>
            )}
          </div>
        )}

        {/* Interactive Dot-Matrix 3D Earth Globe */}
        <div
          className={`relative rounded-2xl bg-black/35 border border-white/[0.06] flex items-center justify-center shrink-0 transition-all ${
            globeBig ? "w-full h-[185px]" : "w-[118px] h-[118px]"
          }`}
        >
          <DotGlobe
            size={globeBig ? 174 : 112}
            pins={pins}
            focusLat={focusLat}
            focusLon={focusLon}
            onClick={() => setGlobeBig((b) => !b)}
            onSelectPin={(id) => {
              const s = servers.find((x) => x.id === id);
              if (s) connect(s);
            }}
          />
          <button
            onClick={() => setGlobeBig((b) => !b)}
            className="press absolute right-1.5 top-1.5 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-ink-2 flex items-center justify-center"
            title={globeBig ? tr("Свернуть глобус") : tr("Развернуть глобус")}
          >
            {globeBig ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
          {globeBig && (
            <div className="absolute left-3 top-2.5 text-[11px] text-ink-2 flex flex-col gap-0.5 pointer-events-none">
              <span className="font-semibold text-ink">{tr("Карта серверов · крутите мышью")}</span>
              <span className="text-[10px] text-ink-3">{tr("Нажмите на точку страны, чтобы подключиться")}</span>
            </div>
          )}
        </div>
      </div>

      {/* Server list */}
      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin flex flex-col gap-1 pr-0.5">
        <div className="flex items-center justify-between text-[10.5px] text-ink-3 px-1">
          <span>{tr("Серверы (")}{servers.length}) · {mode.toUpperCase()}</span>
          {servers.length > 0 && (
            <button onClick={() => pingAll()} className="press hover:text-ink flex items-center gap-1">
              <RefreshCw size={10} />{tr("Пинг всех")}
            </button>
          )}
        </div>
        {servers.length === 0 && (
          <div className="text-[11.5px] text-ink-3 text-center py-5">
            {tr("Вставьте `vless://` ссылку или подписку — серверы появятся здесь и на планете Земля.")}
          </div>
        )}
        {servers.map((s) => {
          const isAct = state.connected && state.server?.id === s.id;
          return (
            <div
              key={s.id}
              onClick={() => (isAct ? disconnect() : connect(s))}
              className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl cursor-pointer text-[12px] ${
                isAct ? "bg-ok/15 ring-1 ring-ok/40" : "bg-tile hover:bg-tile-hover"
              }`}
            >
              <span className="w-7 text-center text-[10px] font-bold px-1 py-0.5 rounded bg-white/10 text-ink shrink-0">
                {s.countryCode || "GL"}
              </span>
              <div className="flex-1 min-w-0">
                <div className="truncate font-medium">{s.name}</div>
                <div className="text-[10px] text-ink-3 uppercase truncate">{s.proto} · {s.host}:{s.port}</div>
              </div>
              <span className={`text-[11px] tabular shrink-0 ${s.pingMs && s.pingMs < 120 ? "text-ok" : s.pingMs ? "text-timer" : "text-ink-3"}`}>
                {s.pingMs ? `${s.pingMs}${tr(" мс")}` : "—"}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  saveServers(servers.filter((x) => x.id !== s.id));
                }}
                className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-danger p-0.5"
                title={tr("Удалить")}
              >
                <Trash2 size={12} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
