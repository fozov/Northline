import { useEffect, useState } from "react";
import { BatteryCharging, Battery, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Package, Pause, Play, SkipBack, SkipForward, Sun, Timer as TimerIcon } from "lucide-react";
import { useIsland, type Mood } from "../store";
import { call, fmtTime } from "../ipc";
import { Eyes, Mascot } from "./Mascot";
import { BlinStack, FryingPan } from "./Festive";
import { resolveHoliday } from "../holiday";
import type { Sky } from "../util";

export function useNow(ms = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return n;
}

export function Clock() {
  const s = useIsland((x) => x.s);
  const now = useNow(1000);
  const d = new Date(now);
  const h12 = s.clockFormat === "12";
  const hh = h12 ? d.getHours() % 12 || 12 : d.getHours();
  const txt = `${String(hh).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}${s.clockSeconds ? ":" + String(d.getSeconds()).padStart(2, "0") : ""}`;
  return <span className="tabular text-[13px] font-medium text-ink">{txt}</span>;
}

export function SkyIcon({ sky, night, size = 16 }: { sky: Sky; night?: boolean; size?: number }) {
  const p = { size, strokeWidth: 2 };
  switch (sky) {
    case "clear":
      return night ? <Moon {...p} className="text-[#c9d4ff]" /> : <Sun {...p} className="text-[#ffd166]" />;
    case "partly":
      return <CloudSun {...p} className="text-[#ffd166]" />;
    case "cloudy":
      return <Cloud {...p} className="text-ink-2" />;
    case "fog":
      return <CloudFog {...p} className="text-ink-2" />;
    case "drizzle":
      return <CloudDrizzle {...p} className="text-rain" />;
    case "rain":
      return <CloudRain {...p} className="text-rain" />;
    case "sleet":
    case "snow":
      return <CloudSnow {...p} className="text-white" />;
    case "storm":
      return <CloudLightning {...p} className="text-[#fcd34d]" />;
  }
}

export function timerText(t: { endAt: number; left: number; running: boolean }, now: number) {
  const left = t.running ? Math.max(0, t.endAt - now) : t.left;
  return fmtTime(Math.ceil(left / 1000) * 1000);
}

/** iPhone-style smooth orange circular timer ring driven by requestAnimationFrame (no drift). */
function TimerRing({ timer }: { timer: { total: number; endAt: number; left: number; running: boolean } }) {
  const [left, setLeft] = useState(() => (timer.running ? Math.max(0, timer.endAt - Date.now()) : timer.left));
  useEffect(() => {
    if (!timer.running) {
      setLeft(timer.left);
      return;
    }
    let raf = 0;
    const tick = () => {
      setLeft(Math.max(0, timer.endAt - Date.now()));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timer.running, timer.endAt, timer.left]);

  const ratio = timer.total > 0 ? Math.max(0, Math.min(1, left / timer.total)) : 0;
  const r = 6.5;
  const circ = 2 * Math.PI * r;
  return (
    <span className="flex items-center gap-1.5 text-[12.5px] font-semibold tabular" style={{ color: timer.running ? "#ff9f0a" : "var(--ink-2)" }}>
      <svg width="17" height="17" viewBox="0 0 18 18" className="-rotate-90 shrink-0">
        <circle cx="9" cy="9" r={r} fill="none" stroke="rgba(255,159,10,0.22)" strokeWidth="2.2" />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke="#ff9f0a"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - ratio)}
        />
      </svg>
      {fmtTime(Math.ceil(left / 1000) * 1000)}
    </span>
  );
}

export function Equalizer({ playing, color, bars = 4 }: { playing: boolean; color: string; bars?: number }) {
  return (
    <div className="flex items-end gap-[2.5px] h-[14px] shrink-0">
      {Array.from({ length: bars }).map((_, i) => (
        <span
          key={i}
          className="eq-bar w-[3px] h-full"
          style={{
            background: color || "var(--ink)",
            animation: playing ? `eq${i % 4} ${0.7 + i * 0.13}s ease-in-out infinite alternate` : "none",
            transform: playing ? undefined : "scaleY(0.25)",
          }}
        />
      ))}
      <style>{`
        @keyframes eq0{0%{transform:scaleY(.25)}50%{transform:scaleY(1)}100%{transform:scaleY(.45)}}
        @keyframes eq1{0%{transform:scaleY(.7)}50%{transform:scaleY(.3)}100%{transform:scaleY(.95)}}
        @keyframes eq2{0%{transform:scaleY(.4)}50%{transform:scaleY(.85)}100%{transform:scaleY(.2)}}
        @keyframes eq3{0%{transform:scaleY(.9)}50%{transform:scaleY(.5)}100%{transform:scaleY(.75)}}
      `}</style>
    </div>
  );
}

export interface PillData {
  mood: Mood;
  beat: number;
  accent: string;
  cursor: { x: number; y: number } | null;
  w: number;
  lyric: string;
}

/** Widgets shown in the resting pill wings. */
function LeftWing() {
  const s = useIsland((x) => x.s);
  const layout = useIsland((x) => x.layout);
  const caps = useIsland((x) => x.caps);
  const shelf = useIsland((x) => x.shelf);
  const timer = useIsland((x) => x.timer);
  const now = useNow(250);
  return (
    <div className="flex items-center gap-2 min-w-0">
      {s.layoutInPill && layout && <span className="text-[10px] font-semibold text-ink-2 w-[22px] text-center">{layout}</span>}
      {s.showCaps && caps && <span className="text-[11px] font-bold text-[#fcd34d] w-4 text-center">⇪</span>}
      {s.moduleShelf && shelf.length > 0 && (
        <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-[11px] font-semibold leading-none rounded-full px-1.5 py-[2.5px] bg-white/15 text-ink tabular">
          <span>{shelf.length > 9 ? "9+" : shelf.length}</span>
          <Package size={10} className="shrink-0 opacity-90" />
        </span>
      )}
      {s.showClock && <Clock />}
      {timer && <TimerRing timer={timer} />}
    </div>
  );
}

function RightWing() {
  const s = useIsland((x) => x.s);
  const battery = useIsland((x) => x.battery);
  const weather = useIsland((x) => x.weather);
  return (
    <div className="flex items-center gap-2 min-w-0">
      {s.moduleWeather && s.showWeather && weather?.now && (
        <span className="flex items-center gap-1 text-[13px] font-medium tabular">
          <SkyIcon sky={weather.now.sky} night={weather.now.night} size={16} />
          {Math.round(weather.now.temp)}°
        </span>
      )}
      {s.showBattery && battery?.present && (
        <span className={`flex items-center gap-1 text-[12px] font-medium tabular ${battery.percent <= 20 && !battery.charging ? "text-danger" : "text-ink"}`}>
          {battery.charging ? <BatteryCharging size={16} className="text-ok" /> : <Battery size={16} />}
          {battery.percent}%
        </span>
      )}
    </div>
  );
}

export function RestPill({ d }: { d: PillData }) {
  const s = useIsland((x) => x.s);
  const face = s.character === "eyes";
  const slot = !face && s.character !== "liquid" && s.character !== "none";
  const holiday = resolveHoliday(s.holidaySchedule, s.holidayMode, new Date(), s.holidayRegion, s.holidayRegional);
  const masl = holiday === "maslenitsa";
  return (
    <div className="flex items-center justify-between h-full px-[13px] gap-2.5">
      <div className="flex-1 flex justify-start min-w-0 items-center gap-1.5">
        <LeftWing />
        {masl && <BlinStack size={18} />}
      </div>
      {face && (
        <div className="relative shrink-0">
          <Eyes mood={d.mood} cursor={d.cursor} cx={d.w / 2} beat={d.beat} holiday={holiday} />
        </div>
      )}
      {slot && (
        <div className="relative shrink-0">
          <Mascot id={s.character} mood={d.mood} cursor={d.cursor} cx={d.w / 2} beat={d.beat} holiday={holiday} />
        </div>
      )}
      <div className="flex-1 flex justify-end min-w-0">
        <RightWing />
      </div>
    </div>
  );
}

export function MediaPill({ d }: { d: PillData }) {
  const s = useIsland((x) => x.s);
  const m = useIsland((x) => x.media)!;
  const now = useNow(500);
  const pos = m.playing ? Math.min(m.durationMs || Infinity, m.positionMs + (now - m.at)) : m.positionMs;
  const mascot = s.characterMusic || s.character;
  const holiday = resolveHoliday(s.holidaySchedule, s.holidayMode, new Date(), s.holidayRegion, s.holidayRegional);
  const right =
    mascot === "eyes" ? (
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="scale-[0.72] -mx-2"><Eyes mood={d.mood} cursor={d.cursor} cx={d.w - 36} beat={d.beat} holiday={holiday} /></div>
        <Equalizer playing={m.playing} color={d.accent} bars={3} />
      </div>
    ) : mascot === "liquid" || mascot === "none" ? (
      <Equalizer playing={m.playing} color={d.accent} />
    ) : (
      <Mascot id={mascot} mood={d.mood} cursor={d.cursor} cx={d.w / 2} beat={d.beat} holiday={holiday} />
    );
  const cover = (size: number) =>
    m.cover ? <img src={m.cover} className="rounded-[6px] object-cover shrink-0" style={{ width: size, height: size }} /> : <div className="rounded-[6px] bg-tile shrink-0" style={{ width: size, height: size }} />;

  if (s.mediaPill === "player") {
    return (
      <div className="h-full flex flex-col px-3.5 pt-3 pb-2.5 gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          {cover(62)}
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold truncate">{m.title}</div>
            <div className="text-[12px] text-ink-2 truncate">{m.artist}</div>
            <div className="text-[11px] text-ink-3 truncate">{m.app}</div>
          </div>
          {right}
        </div>
        {m.seekable && (
          <div className="flex items-center gap-2 text-[10px] text-ink-3 tabular">
            <span>{fmtTime(pos)}</span>
            <input
              type="range"
              className="slim flex-1"
              min={0}
              max={m.durationMs}
              value={pos}
              style={{ ["--p" as any]: `${(pos / m.durationMs) * 100}%` }}
              onChange={(e) => call("media_seek", { ms: Number(e.target.value) })}
            />
            <span>{fmtTime(m.durationMs)}</span>
          </div>
        )}
        <div className="flex items-center justify-center gap-6">
          <button className="press text-ink-2 hover:text-ink" onClick={() => call("media_cmd", { cmd: "prev" })}><SkipBack size={18} fill="currentColor" /></button>
          <button className="press" onClick={() => call("media_cmd", { cmd: "toggle" })}>{m.playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}</button>
          <button className="press text-ink-2 hover:text-ink" onClick={() => call("media_cmd", { cmd: "next" })}><SkipForward size={18} fill="currentColor" /></button>
        </div>
      </div>
    );
  }
  if (s.mediaPill === "title" || s.mediaPill === "lyrics") {
    const line = s.mediaPill === "lyrics" && d.lyric ? d.lyric : `${m.title}${m.artist ? " — " + m.artist : ""}`;
    return (
      <div className="h-full flex items-center gap-2.5 px-2.5">
        {cover(28)}
        <div className="flex-1 min-w-0 overflow-hidden text-[13px] font-medium whitespace-nowrap text-ellipsis" key={line}>
          <span className={s.mediaPill === "lyrics" ? "pop-in inline-block" : ""}>{line}</span>
        </div>
        {right}
      </div>
    );
  }
  return (
    <div className="h-full flex items-center justify-between px-[7px] gap-2">
      <div className="flex items-center gap-2 min-w-0">
        {cover(22)}
        {s.showClock && <Clock />}
      </div>
      <div className="flex items-center gap-2">
        <RightWing />
        {right}
      </div>
    </div>
  );
}
