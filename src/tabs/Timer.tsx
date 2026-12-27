import { tr, locale } from "../i18n";
import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Plus } from "lucide-react";
import { useIsland, st } from "../store";
import { fmtTime, kv } from "../ipc";
import { parseTimer } from "../util";

const PRESETS = [
  { label: tr("1 мин"), ms: 60e3 },
  { label: tr("3 мин"), ms: 3 * 60e3 },
  { label: tr("5 мин"), ms: 5 * 60e3 },
  { label: tr("10 мин"), ms: 10 * 60e3 },
  { label: tr("15 мин"), ms: 15 * 60e3 },
  { label: tr("25 мин"), ms: 25 * 60e3 },
  { label: tr("45 мин"), ms: 45 * 60e3 },
  { label: tr("1 час"), ms: 60 * 60e3 },
];

export function TimerTab() {
  const timer = useIsland((x) => x.timer);
  const [left, setLeft] = useState(() => (timer ? (timer.running ? Math.max(0, timer.endAt - Date.now()) : timer.left) : 0));
  const [mins, setMins] = useState(5);
  const [secs, setSecs] = useState(0);
  const [label, setLabel] = useState("");
  const [quick, setQuick] = useState("");

  useEffect(() => {
    if (!timer) {
      setLeft(0);
      return;
    }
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
  }, [timer?.running, timer?.endAt, timer?.left]);

  const startMs = (ms: number, text = "") => {
    if (ms <= 0) return;
    const next = { label: text, total: ms, endAt: Date.now() + ms, left: ms, running: true };
    st().set({ timer: next });
    kv.set("timer", next);
  };

  const toggle = () => {
    if (!timer) return;
    const next = timer.running
      ? { ...timer, running: false, left: Math.max(0, timer.endAt - Date.now()) }
      : { ...timer, running: true, endAt: Date.now() + timer.left };
    st().set({ timer: next });
    kv.set("timer", next);
  };

  const addMin = (m: number) => {
    if (!timer) return;
    const add = m * 60e3;
    const next = timer.running
      ? { ...timer, total: timer.total + add, endAt: timer.endAt + add }
      : { ...timer, total: timer.total + add, left: timer.left + add };
    st().set({ timer: next });
    kv.set("timer", next);
  };

  const reset = () => {
    st().set({ timer: null });
    kv.set("timer", null);
  };

  const r = 74;
  const circ = 2 * Math.PI * r;
  const ratio = timer && timer.total > 0 ? Math.max(0, Math.min(1, left / timer.total)) : 1;

  return (
    <div className="h-full grid grid-cols-[210px_1fr] gap-4 items-center min-h-0">
      {/* Large iPhone-style orange circular timer */}
      <div className="flex items-center justify-center relative h-full">
        <svg width="176" height="176" viewBox="0 0 176 176" className="-rotate-90">
          <circle cx="88" cy="88" r={r} fill="none" stroke="rgba(255,159,10,0.18)" strokeWidth="8" />
          <circle
            cx="88"
            cy="88"
            r={r}
            fill="none"
            stroke="#ff9f0a"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - ratio)}
            style={{ filter: timer?.running ? "drop-shadow(0 0 8px rgba(255,159,10,0.55))" : undefined }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <div className="text-[32px] font-light tabular leading-none tracking-tight" style={{ color: timer ? "#ff9f0a" : "var(--ink)" }}>
            {timer ? fmtTime(Math.ceil(left / 1000) * 1000) : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`}
          </div>
          {timer?.label && <div className="text-[11px] text-ink-2 truncate max-w-[125px] mt-1.5">{timer.label}</div>}
          {!timer && <div className="text-[10.5px] text-ink-3 mt-1.5">{tr("Готов к запуску")}</div>}
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 min-w-0">
        {timer ? (
          <>
            <div className="flex items-center gap-2">
              <button
                onClick={toggle}
                className="press flex-1 h-10 rounded-full font-semibold text-[13.5px] flex items-center justify-center gap-2 text-black"
                style={{ background: "#ff9f0a" }}
              >
                {timer.running ? <><Pause size={16} fill="currentColor" />{tr("Пауза")}</> : <><Play size={16} fill="currentColor" />{tr("Продолжить")}</>}
              </button>
              <button
                onClick={() => addMin(1)}
                className="press h-10 px-3.5 rounded-full bg-tile hover:bg-tile-hover text-[12.5px] font-medium flex items-center gap-1"
              >
                <Plus size={14} />{tr("1 мин")}
              </button>
              <button
                onClick={reset}
                className="press w-10 h-10 rounded-full bg-tile hover:bg-tile-hover text-ink-2 hover:text-danger flex items-center justify-center"
                title={tr("Сбросить таймер")}
              >
                <RotateCcw size={16} />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {PRESETS.map((p) => (
                <button key={p.label} onClick={() => startMs(p.ms, label.trim())} className="tile-btn h-8 text-[12px] tabular text-ink-2 hover:text-ink">
                  {p.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-1.5">
              {PRESETS.map((p) => (
                <button key={p.label} onClick={() => startMs(p.ms, label.trim())} className="tile-btn h-9 text-[12.5px] font-medium tabular text-ink-2 hover:text-ink">
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 bg-tile rounded-xl px-2.5 h-9 text-[12px] text-ink-2">
                <span>{tr("Мин")}</span>
                <input
                  type="number"
                  min={0}
                  max={599}
                  value={mins}
                  onChange={(e) => setMins(Math.max(0, Math.min(599, Number(e.target.value) || 0)))}
                  className="w-12 bg-transparent outline-none tabular text-ink font-semibold text-center"
                />
              </label>
              <label className="flex items-center gap-1.5 bg-tile rounded-xl px-2.5 h-9 text-[12px] text-ink-2">
                <span>{tr("Сек")}</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={secs}
                  onChange={(e) => setSecs(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
                  className="w-10 bg-transparent outline-none tabular text-ink font-semibold text-center"
                />
              </label>
              <input
                className="field flex-1 h-9 text-[12.5px]"
                placeholder={tr("Подпись (необязательно)")}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => startMs((mins * 60 + secs) * 1000, label.trim())}
                className="press h-10 px-6 rounded-full font-semibold text-[13.5px] flex items-center gap-2 text-black"
                style={{ background: "#ff9f0a" }}
              >
                <Play size={15} fill="currentColor" />{tr("Старт")}
              </button>
              <button
                onClick={() => startMs(25 * 60e3, tr("Фокус (Pomodoro)"))}
                className="press h-10 px-3.5 rounded-full bg-tile hover:bg-tile-hover text-[12px] font-medium text-ink-2 hover:text-ink shrink-0"
                title={tr("25 минут фокуса")}
              >
                🍅 25/5
              </button>
              <input
                className="field flex-1 h-10 text-[12.5px]"
                placeholder={tr("15м пицца, 1ч 20м…")}
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const p = parseTimer(quick);
                    if (p) {
                      startMs(p.ms, p.label);
                      setQuick("");
                    }
                  }
                }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
