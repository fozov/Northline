import { tr, locale } from "../i18n";
import { syncLanguage } from "../i18n";
import { Surprise, Celebration, useCalendarDate, useGentleMotion } from "../Celebrations";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Package, Rocket } from "lucide-react";
import { useIsland, st, type Mood } from "../store";
import { call, fmtTime, kv, on } from "../ipc";
import { DEFAULTS } from "../defaults";
import { dropSize, expandedSize, mediaSize, paletteSize, peekSize, q, radiusFor, restSize, timerWidth, type Mode, type Widgets } from "../geometry";
import { coverAccent, nextRepeat, skyOf } from "../util";
import { chime } from "../util";
import { Liquid } from "./Liquid";
import { FallingBlins, Garland, IslandSnow, SnowCap } from "./Festive";
import { resolveHoliday } from "../holiday";
import { MediaPill, RestPill, timerText, useNow } from "./Pill";
import { PeekView } from "./Peek";
import { Expanded } from "./Expanded";
import { Palette } from "./Palette";
import { lineIndex, useLyrics } from "../lyrics";

// Framer Motion spring profiles (SPEC §2.3.1)
const OPEN_SPRING = { type: "spring" as const, stiffness: 380, damping: 32, mass: 0.85 };
const COMPACT_SPRING = { type: "spring" as const, stiffness: 520, damping: 42, mass: 0.8 };
const LIQ_OPEN_SPRING = { type: "spring" as const, stiffness: 260, damping: 18, mass: 1.0 };
const foldSpring = (delta: number, maxOver: number) => {
  const ratio = Math.min(0.113, maxOver / Math.max(Math.abs(delta), 1));
  const ln = -Math.log(ratio) / Math.PI;
  const zeta = ln / Math.sqrt(1 + ln * ln);
  return { type: "spring" as const, stiffness: 340, damping: 2 * Math.sqrt(340) * zeta, mass: 1 };
};

export function Island() {
  const s = useIsland((x) => x.s);
  const ready = useIsland((x) => x.ready);
  const expanded = useIsland((x) => x.expanded);
  const tab = useIsland((x) => x.tab);
  const palette = useIsland((x) => x.palette);
  const peek = useIsland((x) => x.peek);
  const dragOver = useIsland((x) => x.dragOver);
  const media = useIsland((x) => x.media);
  const shelf = useIsland((x) => x.shelf);
  const battery = useIsland((x) => x.battery);
  const weather = useIsland((x) => x.weather);
  const layout = useIsland((x) => x.layout);
  const caps = useIsland((x) => x.caps);
  const timer = useIsland((x) => x.timer);
  const fullscreen = useIsland((x) => x.fullscreen);
  const tucked = useIsland((x) => x.tucked);
  const aiBusy = useIsland((x) => x.aiBusy);
  const moodOverride = useIsland((x) => x.mood);
  const cursor = useIsland((x) => x.cursor);
  const lines = useLyrics((x) => x.lines);
  const now = useNow(500);

  const [accent, setAccent] = useState("");
  const [palMeta, setPalMeta] = useState({ rows: 7, ai: false });
  const [beat, setBeat] = useState(0);
  const [recording, setRecording] = useState<{ active: boolean; format: string; startedAt: number } | null>(null);
  const [blinBurst, setBlinBurst] = useState(0);
  const prevExpanded = useRef(false);
  const [{ width: winW, height: winH }, setWindowSize] = useState(() => ({
    width: window.innerWidth || 820,
    height: window.innerHeight || 520,
  }));
  const hoverTimer = useRef<number | undefined>(undefined);
  const collapseTimer = useRef<number | undefined>(undefined);
  const prevSize = useRef<[number, number]>([150, 30]);
  const cardRef = useRef<HTMLDivElement>(null);
  const weatherReqId = useRef(0);

  useEffect(() => {
    const syncScale = () => {
      const iw = window.innerWidth || 820;
      const ih = window.innerHeight || 520;
      setWindowSize({ width: iw, height: ih });
      call("report_page_scale", { dpr: window.devicePixelRatio || 1, innerW: iw, innerH: ih });
    };
    syncScale();
    const t = setTimeout(syncScale, 250);
    window.addEventListener("resize", syncScale);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", syncScale);
    };
  }, []);

  const onPalHeight = useCallback((rows: number, ai: boolean) => setPalMeta({ rows, ai }), []);

  async function openFromTray() {
    if (!st().ready || !(await call<boolean>("take_island_wake"))) return;
    st().set({ tucked: false, holdOpen: 0 });
    st().open("hotkey");
  }

  useEffect(() => {
    if (ready) void openFromTray();
  }, [ready]);

  // ---------- initial hydration ----------
  useEffect(() => {
    (async () => {
      const saved = (await call<any>("settings_get")) || {};
      const merged = { ...DEFAULTS, ...saved };
      syncLanguage(merged.language);
      if (!merged.weatherCity && !merged.weatherLat && !merged.weatherLon) {
        merged.weatherCity = DEFAULTS.weatherCity;
        merged.weatherLat = DEFAULTS.weatherLat;
        merged.weatherLon = DEFAULTS.weatherLon;
        merged.weatherPlaces = DEFAULTS.weatherPlaces;
      }
      const [sh, la, tm, rem] = await Promise.all([
        kv.get<any[]>("shelf"),
        kv.get<any[]>("launcher"),
        kv.get<any>("timer"),
        kv.get<any[]>("reminders"),
      ]);
      const shelfItems = Array.isArray(sh) ? sh : [];
      for (const it of shelfItems) {
        it.icon = await call<string>("file_icon", { path: it.path });
        if (/^(png|jpe?g|webp|gif|bmp)$/.test(it.ext || "")) it.thumb = await call<string>("image_thumb", { path: it.path });
      }
      const launchItems = Array.isArray(la) ? la : [];
      for (const it of launchItems) {
        if (it.kind !== "url") it.icon = await call<string>("file_icon", { path: it.target });
        else if (!it.icon) it.icon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(it.target)}&sz=64`;
      }
      useIsland.setState({
        s: merged,
        ready: true,
        shelf: shelfItems,
        launcher: launchItems,
        timer: tm || null,
        reminders: Array.isArray(rem) ? rem : [],
      });
      applyHotkeys(merged);
      call("island_place");
    })();
  }, []);

  const applyHotkeys = (cfg: any) => {
    const map: Record<string, string> = {};
    for (const k of Object.keys(cfg)) {
      if (k.startsWith("hotkey") && cfg[k]) map[k] = cfg[k];
    }
    call("hotkeys_apply", { map });
  };

  // ---------- theme ----------
  useEffect(() => {
    let dark = true;
    if (s.theme === "light") dark = false;
    else if (s.theme === "system") dark = !window.matchMedia("(prefers-color-scheme: light)").matches;
    if (s.islandColor && /^#[0-9a-f]{6}$/i.test(s.islandColor)) {
      const r = parseInt(s.islandColor.slice(1, 3), 16) / 255;
      const g = parseInt(s.islandColor.slice(3, 5), 16) / 255;
      const b = parseInt(s.islandColor.slice(5, 7), 16) / 255;
      dark = 0.2126 * r + 0.7152 * g + 0.0722 * b <= 0.42;
      document.documentElement.style.setProperty("--island", s.islandColor);
    } else {
      document.documentElement.style.removeProperty("--island");
    }
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.font = s.fontFamily || "system";
    document.documentElement.dataset.anim = s.animSpeed || "normal";
    document.documentElement.dataset.reduceGlow = s.reduceGlow ? "true" : "false";
    if (s.accentColor && /^#[0-9a-f]{6}$/i.test(s.accentColor)) {
      document.documentElement.style.setProperty("--personal-accent",s.accentColor);
      document.documentElement.style.setProperty("--accent", s.accentColor);
    } else {
      document.documentElement.style.removeProperty("--personal-accent");
      document.documentElement.style.removeProperty("--accent");
    }
  }, [s.theme, s.islandColor, s.fontFamily, s.animSpeed, s.reduceGlow, s.accentColor]);

  const calendarDay = useCalendarDate();
  const activeHoliday = resolveHoliday(s.holidaySchedule, s.holidayMode, calendarDay, s.holidayRegion, s.holidayRegional);
  const allowMotion = useGentleMotion(s.animSpeed !== "off");
  const festiveMotion = allowMotion && s.holidayMotion;
  // ---------- fullscreen click-through snow sync ----------
  useEffect(() => {
    const on = festiveMotion && ["newyear","winter","eve"].includes(activeHoliday) && !!s.snowScreen;
    call("snow_sync", { on, amount: s.snowAmount || 100 });
  }, [activeHoliday, festiveMotion, s.snowScreen, s.snowAmount]);

  // ---------- backend events ----------
  useEffect(() => {
    const uns = [
      on<any>("settings:changed", (p) => {
        const merged = { ...DEFAULTS, ...p };
        useIsland.setState({ s: merged });
        applyHotkeys(merged);
      }),
      on<any>("cursor", (c) => {
        st().set({ cursor: { x: c.x, y: c.y } });
        if (c.edge && st().tucked) st().set({ tucked: false });
      }),
      on<any>("outside-click", () => {
        const cur = st();
        if ((cur.expanded || cur.palette) && !cur.pinned) cur.close();
      }),
      on<boolean>("caps", (on_) => {
        st().set({ caps: on_ });
        if (st().s.showCaps) st().showPeek({ kind: "caps", on: on_ });
      }),
      on<string>("layout", (code) => {
        st().set({ layout: code });
        if (st().s.showLayout && !st().expanded && !st().palette) st().showPeek({ kind: "layout", code });
      }),
      on<string>("layout:state", (code) => st().set({ layout: code })),
      on<boolean>("fullscreen", (fullscreen) => {
        const cur = st();
        if (cur.fullscreen === fullscreen) return;
        cur.set(!fullscreen && cur.s.hideInFullscreen
          ? { fullscreen, tucked: false }
          : { fullscreen });
      }),
      on<any>("volume", (v) => {
        st().set({ volume: v });
        if (st().s.showVolume && !st().expanded && !st().palette) st().showPeek({ kind: "volume" });
      }),
      on<any>("clip:new", (c) => {
        if (!st().expanded && !st().palette) st().showPeek({ kind: "copied", ...c });
      }),
      on<any>("phone:file", (f) => {
        if (f?.path) st().addShelf([f.path]);
      }),
      on<any>("peek", (p) => st().showPeek(p)),
      on<any>("recording", (r) => setRecording(r && r.active ? r : null)),
      on("island:wake", openFromTray),
      on<any>("chat:attach", () => {
        st().open("hotkey", "chat");
      }),
      on<string>("hotkey", (act) => {
        const cur = st();
        if (act === "hotkeyPalette") {
          if (cur.palette) cur.close();
          else {
            cur.set({ palette: true, expanded: false, openedBy: "hotkey", entered: false, tucked: false });
            call("island_focus");
          }
        } else if (act === "hotkeyToggle") {
          if (cur.expanded || cur.palette) cur.close();
          else cur.open("hotkey");
        } else if (act === "hotkeyClipboard") cur.open("hotkey", "clipboard");
        else if (act === "hotkeyChat") call("open_chat_mini");
        else if (act === "hotkeyArea") call("capture_start", { mode: "area" });
        else if (act === "hotkeyScreen") call("capture_start", { mode: "screen" });
        else if (act === "hotkeyOcr") call("capture_start", { mode: "ocr" });
        else if (act === "hotkeyQr") call("capture_start", { mode: "qr" });
        else if (act === "hotkeyColor") call("capture_start", { mode: "color" });
        else if (act === "hotkeyPlainPaste") call("paste_plain");
        else if (act === "hotkeyMic") call<boolean>("mic_toggle").then((m) => cur.showPeek(m == null ? { kind: "done", text: tr("Микрофон недоступен") } : { kind: "micMuted", muted: m }));
        else if (act === "hotkeyThrough") cur.setS({ through: !cur.s.through });
        else if (act === "hotkeyAutoHide") cur.setS({ autoHide: !cur.s.autoHide });
        else if (act === "hotkeyTheme") cur.setS({ theme: cur.s.theme === "light" ? "dark" : "light" });
        else if (act === "hotkeyMediaPill") {
          const order = ["normal", "title", "lyrics", "player"] as const;
          const i = (order.indexOf(cur.s.mediaPill) + 1) % order.length;
          cur.setS({ mediaPill: order[i] });
        }
      }),
    ];
    return () => uns.forEach((u) => u());
  }, []);

  // ---------- drag & drop ----------
  useEffect(() => {
    let un: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((e) => {
        const p = e.payload;
        if (p.type === "enter") st().set({ dragOver: p.paths ?? [] });
        else if (p.type === "over") { if (!st().dragOver) st().set({ dragOver: [] }); }
        else if (p.type === "leave") st().set({ dragOver: null });
        else if (p.type === "drop") {
          st().set({ dragOver: null });
          if (p.paths?.length) st().addShelf(p.paths);
        }
      })
      .then((u) => (un = u));
    return () => un?.();
  }, []);

  // ---------- polling: media, battery, volume ----------
  useEffect(() => {
    const pollMedia = async () => {
      const m = await call<any>("media_state");
      if (m) {
        const prev = st().media;
        st().set({ media: { ...m, at: Date.now() } });
        if (!prev || prev.title !== m.title || prev.artist !== m.artist) {
          useLyrics.getState().load(m.title, m.artist, m.durationMs);
          if (m.cover) coverAccent(m.cover).then((c) => { setAccent(c); (window as any).__accent = c; });
          else setAccent("");
        }
      } else if (st().media) {
        st().set({ media: null });
      }
    };
    const pollSys = async () => {
      const [b, v] = await Promise.all([call<any>("battery"), call<any>("volume_get")]);
      if (b) st().set({ battery: b });
      if (v) st().set({ volume: v });
    };
    pollMedia();
    pollSys();
    const t1 = setInterval(pollMedia, 1500);
    const t2 = setInterval(pollSys, 5000);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, []);

  // ---------- weather (race-safe via monotonic weatherReqId) ----------
  useEffect(() => {
    if (!s.weatherLat && !s.weatherLon) return;
    const reqId = ++weatherReqId.current;
    const targetLat = s.weatherLat;
    const targetLon = s.weatherLon;
    const load = async () => {
      const myId = ++weatherReqId.current;
      const data = await call<any>("weather_get", { lat: targetLat, lon: targetLon });
      if (myId !== weatherReqId.current) return; // discard stale response from previous city
      const ts = data?.properties?.timeseries;
      if (!Array.isArray(ts) || !ts.length) return;
      const parse = (entry: any) => {
        const d = entry.data.instant.details;
        const sym = entry.data.next_1_hours?.summary?.symbol_code || entry.data.next_6_hours?.summary?.symbol_code || "cloudy";
        const rain = entry.data.next_1_hours?.details?.precipitation_amount ?? 0;
        const dt = new Date(entry.time);
        return {
          time: dt.getTime(),
          hour: dt.getHours(),
          temp: d.air_temperature,
          wind: d.wind_speed,
          windDir: d.wind_from_direction,
          humidity: d.relative_humidity,
          pressure: d.air_pressure_at_sea_level,
          cloud: d.cloud_area_fraction,
          uv: d.ultraviolet_index_clear_sky,
          rain,
          sky: skyOf(sym),
          night: sym.includes("_night"),
        };
      };
      const hours = ts.slice(0, 24).map(parse);
      const byDay = new Map<string, any[]>();
      for (const e of ts) {
        const dt = new Date(e.time);
        const key = dt.toISOString().slice(0, 10);
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key)!.push(parse(e));
      }
      const days = [...byDay.entries()].slice(0, 7).map(([k, list], i) => {
        const dt = new Date(k);
        return {
          label: i === 0 ? tr("сег") : dt.toLocaleDateString(locale, { weekday: "short" }),
          min: Math.min(...list.map((x) => x.temp)),
          max: Math.max(...list.map((x) => x.temp)),
          sky: list[Math.floor(list.length / 2)].sky,
        };
      });
      const today = days[0];
      let sunrise = "", sunset = "";
      try {
        const off = -new Date().getTimezoneOffset();
        const sign = off >= 0 ? "+" : "-";
        const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
        const mm = String(Math.abs(off) % 60).padStart(2, "0");
        const sun = await call<any>("weather_sun", { lat: targetLat, lon: targetLon, date: new Date().toISOString().slice(0, 10), offset: `${sign}${hh}:${mm}` });
        const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "");
        sunrise = fmt(sun?.properties?.sunrise?.time);
        sunset = fmt(sun?.properties?.sunset?.time);
      } catch {}
      if (myId !== weatherReqId.current) return;
      st().set({ weather: { now: hours[0], hours, days, min: today?.min, max: today?.max, sunrise, sunset, city: s.weatherCity } });
    };
    st().set({ weather: null });
    load();
    const t = setInterval(load, 30 * 60e3);
    window.addEventListener("weather-refresh", load);
    return () => {
      if (reqId === weatherReqId.current) weatherReqId.current++;
      clearInterval(t);
      window.removeEventListener("weather-refresh", load);
    };
  }, [s.weatherCity, s.weatherLat, s.weatherLon]);

  // ---------- timers & reminders ----------
  useEffect(() => {
    const t = setInterval(() => {
      const cur = st();
      const ts = Date.now();
      if (cur.timer?.running && ts >= cur.timer.endAt) {
        const done = cur.timer;
        cur.set({ timer: null });
        kv.set("timer", null);
        chime(cur.s.alertSound);
        cur.showPeek({ kind: "timer", label: done.label, total: done.total });
      }
      const due = cur.reminders.filter((r) => ts >= r.at);
      if (due.length) {
        const rest = cur.reminders.flatMap((r) => {
          if (ts < r.at) return [r];
          if (r.repeat) return [{ ...r, at: nextRepeat(r.at, r.repeat) }];
          return [];
        });
        cur.set({ reminders: rest });
        kv.set("reminders", rest);
        chime(cur.s.alertSound);
        cur.showPeek({ kind: "reminder", ...due[0] });
      }
    }, 500);
    const again = () => {
      const p = st().peek;
      if (p?.total) {
        const tm = { label: p.label || "", total: p.total, endAt: Date.now() + p.total, left: p.total, running: true };
        st().set({ timer: tm });
        kv.set("timer", tm);
      }
    };
    const snooze = (e: Event) => {
      const p = st().peek;
      if (p?.kind === "reminder") {
        const next = [...st().reminders, { id: crypto.randomUUID(), text: p.text, at: Date.now() + 10 * 60e3 }];
        st().set({ reminders: next });
        kv.set("reminders", next);
      }
      void e;
    };
    window.addEventListener("timer-again", again);
    window.addEventListener("reminder-snooze", snooze);
    return () => { clearInterval(t); window.removeEventListener("timer-again", again); window.removeEventListener("reminder-snooze", snooze); };
  }, []);

  // clear temporary mood override (e.g. `eat`)
  useEffect(() => {
    if (!moodOverride) return;
    const t = setTimeout(() => st().set({ mood: null }), 1400);
    return () => clearTimeout(t);
  }, [moodOverride]);

  // simple beat envelope when music is playing
  useEffect(() => {
    if (!media?.playing) { setBeat(0); return; }
    let r = 0;
    const loop = (t: number) => {
      setBeat(Math.pow(0.5 + 0.5 * Math.sin(t / 190), 2) * (0.65 + 0.35 * Math.sin(t / 470)));
      r = requestAnimationFrame(loop);
    };
    r = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(r);
  }, [media?.playing]);

  // Trigger Maslenitsa falling blins burst whenever island opens
  useEffect(() => {
    if (expanded && !prevExpanded.current && activeHoliday === "maslenitsa") {
      setBlinBurst((n) => n + 1);
    }
    prevExpanded.current = expanded;
  }, [expanded, activeHoliday]);

  // ---------- state machine (SPEC §2.1.2) ----------
  const mediaLive = s.moduleMedia && !!media;
  const mode: Mode = dragOver
    ? "drop"
    : palette
      ? "palette"
      : expanded
        ? "expanded"
        : recording
          ? "liveRecording"
          : peek
            ? "peek"
          : mediaLive
            ? "liveMedia"
            : s.moduleShelf && shelf.length > 0
              ? "liveShelf"
              : caps || (s.showBattery && battery?.present) || (s.moduleWeather && s.showWeather && weather?.now) || timer
                ? "liveStatus"
                : "idle";

  // current synced lyric
  const mPos = media ? (media.playing ? media.positionMs + (now - media.at) : media.positionMs) : 0;
  const lIdx = lines.length ? lineIndex(lines, mPos) : -1;
  const lyric = lIdx >= 0 ? lines[lIdx].text : "";

  // sizes
  const widgets: Widgets = {
    clock: s.showClock ? (s.clockSeconds ? 58 : 38) : 0,
    battery: s.showBattery && battery?.present ? 50 : 0,
    weather: s.moduleWeather && s.showWeather && weather?.now ? 56 : 0,
    timer: timer ? timerWidth(timerText(timer, now)) : 0,
    left: (s.layoutInPill && layout ? 22 : 0) + (s.showCaps && caps ? 16 : 0) + (s.moduleShelf && shelf.length > 0 ? (shelf.length > 9 ? 44 : 36) : 0),
    right: 0,
  };
  const face = s.character === "eyes";
  const slotW = !face && s.character !== "liquid" && s.character !== "none" ? 38 : 0;
  let [w, h]: [number, number] = [150, 30];
  if (mode === "drop") [w, h] = dropSize(2);
  else if (mode === "palette") [w, h] = paletteSize(palMeta.rows, palMeta.ai);
  else if (mode === "expanded") {
    const hidden = new Set(s.homeHidden);
    [w, h] = expandedSize(
      tab,
      {
        player: s.moduleMedia && !!media && !hidden.has("player"),
        compact: s.homePlayer === "compact",
        tools: !hidden.has("tools"),
        launcher: s.moduleLauncher && !hidden.has("launcher"),
        lyrics: s.lyrics && s.lyricsInHome && lines.length > 0,
        volume: !hidden.has("volume"),
      },
      winH,
    );
  } else if (mode === "liveRecording") [w, h] = [262, 34];
  else if (mode === "peek" && peek) [w, h] = peekSize(peek);
  else if (mode === "liveMedia" && media) [w, h] = mediaSize(s.mediaPill, widgets, lyric.length, media.seekable, false);
  else [w, h] = restSize(widgets, face, slotW);
  w = q(w);
  h = q(h);

  const isBig = mode === "expanded" || mode === "drop" || mode === "palette";
  const isOpen = isBig || mode === "peek";
  const customSkin = s.skin && s.skin !== "oled";
  const notch = s.style === "notch";
  const padTop = notch ? 0 : 8;
  const preferredScale = Math.max(0.7, Math.min(1.5, (s.islandScale ?? 100) / 100));
  const uiScale = Math.min(
    preferredScale,
    Math.max(1, winW - 16) / w,
    Math.max(1, winH - padTop - 8) / h,
  );
  const scaledW = w * uiScale;
  const scaledH = h * uiScale;
  const x = (winW - w) / 2;
  const sx = (winW - scaledW) / 2;
  const radius = isBig ? Math.min(h / 2, Math.max(12, Math.min(30, s.cornerRadius ?? 24))) : radiusFor(h, false);
  const liquid = (s.character === "liquid" || (s.liquidWith && !isBig)) && !customSkin;

  const isNY = ["newyear","winter","eve"].includes(activeHoliday);
  const isMasl = activeHoliday === "maslenitsa";
  const garlandMode = s.garland || "off";

  // auto-hide / fullscreen tuck
  const shouldHide =
    !isOpen &&
    ((s.hideInFullscreen && fullscreen) || (s.autoHide && !(s.autoHideMusic && media?.playing)));
  useEffect(() => {
    if (!shouldHide) {
      if (tucked) st().set({ tucked: false });
      return;
    }
    if (tucked) return;
    const t = window.setTimeout(() => st().set({ tucked: true }), 700);
    return () => clearTimeout(t);
  }, [shouldHide, tucked]);

  // report EXACT target logical rect (with islandScale applied!) to Rust click-through loop
  useEffect(() => {
    call("report_island_rect", {
      x: sx,
      y: padTop,
      w: scaledW,
      h: scaledH,
      through: s.through && !isOpen,
      tucked: tucked && !isOpen,
      grab: !!dragOver,
      open: isBig,
    });
  }, [sx, padTop, scaledW, scaledH, s.through, isOpen, isBig, tucked, dragOver]);

  // Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (st().expanded || st().palette)) st().close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // spring transition
  const [pw, ph] = prevSize.current;
  const growing = w > pw || h > ph;
  const dw = Math.abs(w - pw);
  const dh = Math.abs(h - ph);
  useEffect(() => {
    prevSize.current = [w, h];
  }, [w, h]);
  const wTrans = liquid ? (growing ? LIQ_OPEN_SPRING : foldSpring(dw, 16)) : isBig ? OPEN_SPRING : COMPACT_SPRING;
  const hTrans = liquid ? (growing ? LIQ_OPEN_SPRING : foldSpring(dh, 7)) : isBig ? OPEN_SPRING : COMPACT_SPRING;

  const pace = s.animSpeed==="fast" ? 1.4 : s.animSpeed==="calm" ? .75 : 1;
  const timed = (spring:typeof OPEN_SPRING) => !allowMotion ? {duration:0} :
    {...spring,stiffness:spring.stiffness*pace*pace,damping:spring.damping*pace};

  // mood
  const mood: Mood =
    moodOverride ??
    (aiBusy
      ? "think"
      : peek?.kind === "error"
        ? "sad"
        : peek?.kind === "timer" || peek?.kind === "reminder"
          ? "attn"
          : media?.playing
            ? "music"
            : "idle");

  const opacity = (s.through && !isOpen ? s.opacityThrough : isOpen ? s.opacityOpen : s.opacityIdle) / 100;
  const noHoverOpen = mode === "peek" || mode === "drop" || mode === "liveRecording" || (mode === "liveMedia" && s.mediaPill === "player");

  // Reliable Win32 GetCursorPos-driven collapse (never misfires on edge buttons!)
  const rectRef = useRef({ x: sx, padTop, w: scaledW, h: scaledH });
  rectRef.current = { x: sx, padTop, w: scaledW, h: scaledH };

  useEffect(() => {
    if (!expanded || !cursor) return;
    const r = rectRef.current;
    const insideTarget =
      cursor.x >= r.x - 16 &&
      cursor.x <= r.x + r.w + 16 &&
      cursor.y >= -6 &&
      cursor.y <= r.padTop + r.h + 16;
    if (insideTarget) {
      clearTimeout(collapseTimer.current);
      collapseTimer.current = undefined;
      if (!st().entered) st().set({ entered: true });
    } else if (!st().pinned && !st().holdOpen && st().entered && collapseTimer.current === undefined) {
      collapseTimer.current = window.setTimeout(() => {
        collapseTimer.current = undefined;
        const cur = st();
        if (!cur.expanded || cur.pinned || cur.holdOpen || !cur.entered) return;
        const c = cur.cursor;
        const rr = rectRef.current;
        if (c && c.x >= rr.x - 16 && c.x <= rr.x + rr.w + 16 && c.y >= -6 && c.y <= rr.padTop + rr.h + 16) return;
        cur.close();
      }, Math.max(380, s.collapseDelayMs));
    }
  }, [cursor, expanded, s.collapseDelayMs]);

  useEffect(() => {
    if (!expanded) {
      clearTimeout(collapseTimer.current);
      collapseTimer.current = undefined;
    }
  }, [expanded]);

  const onEnter = () => {
    clearTimeout(collapseTimer.current);
    collapseTimer.current = undefined;
    if (st().tucked) st().set({ tucked: false });
    if (st().expanded) {
      st().set({ entered: true });
      return;
    }
    if (s.hoverOpen && !s.through && !noHoverOpen) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = window.setTimeout(() => st().open("hover"), s.hoverDelayMs);
    }
  };
  const onLeave = () => {
    clearTimeout(hoverTimer.current);
  };

  if (!ready) return null;

  const pillData = { mood, beat, accent, cursor: cursor ? { x: cursor.x - x, y: cursor.y - padTop } : null, w, lyric };
  const tuckedY = -(h + padTop + 18 + (liquid ? 44 : 0));
  const gx = cursor ? `${Math.round(cursor.x - x)}px` : "50%";
  const gy = cursor ? `${Math.round(cursor.y - padTop)}px` : "15%";
  const effectiveGlow =
    s.borderGlow !== "none"
      ? s.borderGlow
      : s.skin === "siri-ai"
        ? "rainbow"
        : s.skin === "liquid-glass"
          ? "glass-rim"
          : "none";

  return (
    <div
      className="fixed inset-0 pointer-events-none flex justify-center items-start"
      style={{ paddingTop: padTop }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {festiveMotion && isNY && s.snowFall !== false && !(tucked && !isOpen) && (
        <IslandSnow width={164 * uiScale} height={padTop + 43 * uiScale} amount={s.snowAmount || 100} />
      )}
      <motion.div
        ref={cardRef}
        className="relative z-10 pointer-events-auto shrink-0"
        style={{ transformOrigin: "top center" }}
        initial={false}
        animate={{
          width: w,
          height: h,
          scale: uiScale,
          y: tucked && !isOpen ? tuckedY : 0,
          opacity: tucked && !isOpen ? 0 : opacity,
        }}
        transition={{
          width: timed(wTrans),
          height: timed(hTrans),
          y: timed(tucked ? { type: "spring", stiffness: 300, damping: 34, mass: 0.9 } : OPEN_SPRING),
          opacity: { duration: allowMotion ? (tucked ? 0.24 : 0.18)/pace : 0 },
        }}
        onMouseEnter={() => {
          onEnter();
          if (peek) st().set({ peekHover: true });
        }}
        onMouseLeave={() => {
          onLeave();
          if (peek) st().set({ peekHover: false });
        }}
        onWheel={(e) => {
          if (!isBig && !st().s.through) {
            e.preventDefault();
            call("volume_step", { delta: e.deltaY < 0 ? 0.02 : -0.02 });
          }
        }}
        onClick={() => {
          if (!isOpen && !s.through) st().open("click", (s.clickTab || undefined) as import("../store").Tab | undefined);
        }}
      >
        {liquid && (
          <Liquid
            w={w}
            h={h}
            mood={mood}
            cursor={cursor ? { x: cursor.x - winW / 2, y: cursor.y - padTop } : null}
            notch={notch}
            accent={accent}
            beat={beat}
          />
        )}
        <div
          className={`relative w-full h-full overflow-hidden island-surface ${notch ? "edge-notch" : ""} ${customSkin ? `skin-${s.skin}` : ""}`}
          style={{
            background: liquid ? "transparent" : "var(--island)",
            borderTopLeftRadius: notch ? 0 : radius,
            borderTopRightRadius: notch ? 0 : radius,
            borderBottomLeftRadius: radius,
            borderBottomRightRadius: radius,
            boxShadow: liquid ? "none" : isOpen ? "var(--shadow-open)" : "inset 0 0 0 1px var(--island-edge)",
            transition: "border-radius 220ms cubic-bezier(0.2, 0.8, 0.2, 1)",
            ["--gx" as any]: gx,
            ["--gy" as any]: gy,
            ["--sheen" as any]: ((s.glassSheen ?? 80) / 100).toFixed(2),
            ["--music-c" as any]: accent || "#8ea2ff",
          }}
        >
          {effectiveGlow !== "none" && !liquid && <span className={`glow-ring glow-${effectiveGlow}`} />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode === "expanded" ? "expanded" : mode === "peek" ? `peek-${peek?.kind}` : mode}
              className="w-full h-full"
              initial={{ opacity: 0, filter: "blur(6px)" }}
              animate={{ opacity: 1, filter: "blur(0px)", transition: { delay: allowMotion ? 0.06/pace : 0, duration: allowMotion ? 0.22/pace : 0, ease: [0.2, 0.8, 0.2, 1] } }}
              exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: allowMotion ? 0.09/pace : 0 } }}
            >
              {mode === "drop" && (
                <div className="h-full flex items-center justify-center gap-3 p-3">
                  <div className="flex-1 h-full rounded-2xl border border-dashed border-white/25 flex flex-col items-center justify-center gap-1 text-[12px] text-ink-2">
                    <Package size={20} className="text-[#85B7EB]" />
                    <span>{tr("На полку")}</span>
                  </div>
                  <div className="flex-1 h-full rounded-2xl border border-dashed border-white/25 flex flex-col items-center justify-center gap-1 text-[12px] text-ink-2">
                    <Rocket size={20} className="text-accent" />
                    <span>{tr("В лаунчер")}</span>
                  </div>
                </div>
              )}
              {mode === "palette" && <Palette onHeight={onPalHeight} />}
              {mode === "expanded" && <Expanded />}
              {mode === "liveRecording" && recording && (
                <div className="h-full flex items-center justify-between px-3 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rec-dot w-2.5 h-2.5 rounded-full bg-[#ef4444] shrink-0" />
                    <span className="text-[11px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/10">{recording.format === "gif" ? "GIF" : "REC"}</span>
                    <span className="text-[12.5px] font-medium tabular">{fmtTime(Math.max(0, Date.now() - recording.startedAt))}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      call("record_stop");
                    }}
                    className="press h-6 px-2.5 rounded-full bg-[#ef4444] text-white text-[11.5px] font-semibold"
                  >
                    {tr("Стоп")}
                  </button>
                </div>
              )}
              {mode === "peek" && peek && <PeekView p={peek} />}
              {mode === "liveMedia" && <MediaPill d={pillData} />}
              {(mode === "idle" || mode === "liveStatus" || mode === "liveShelf") && <RestPill d={pillData} />}
            </motion.div>
          </AnimatePresence>
        </div>
        {mode === "expanded" && festiveMotion && s.holidaySurprises && <Surprise id={activeHoliday}/>}
        {activeHoliday !== "off" && !(tucked && !isOpen) && (
          <div className="absolute inset-0 pointer-events-none" style={{borderRadius:radius, borderTopLeftRadius:notch?0:radius,borderTopRightRadius:notch?0:radius}}>
            <Celebration id={activeHoliday} kind="island" motion={festiveMotion} strength={s.holidayStrength}/>
          </div>
        )}
        {festiveMotion && isMasl && <FallingBlins trigger={blinBurst} width={w} height={h} />}
        {garlandMode !== "off" && !(tucked && !isOpen) && (
          <Garland notch={notch} motion={festiveMotion} speed={s.garlandSpeed} spacing={s.garlandSpacing} color={s.garlandColor}
            width={w}
            height={h}
            radius={radius}
            trackRef={cardRef}
            mode={garlandMode}
            styleMode={s.garlandStyle || "wrap"}
            beat={beat}
            theme={activeHoliday}
            position="bottom"
          />
        )}
      </motion.div>
      {festiveMotion && isNY && s.snowCap !== false && !notch && !(tucked && !isOpen) && (
        <SnowCap expanded={mode === "expanded"} trackRef={cardRef} />
      )}
    </div>
  );
}
