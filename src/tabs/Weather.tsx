import { tr, locale } from "../i18n";
import { useState } from "react";
import { MapPin, Pencil, Search, Sunrise, Sunset, Droplets, Wind, Gauge, Sun } from "lucide-react";
import { useIsland, st } from "../store";
import { call } from "../ipc";
import { SkyIcon } from "../island/Pill";
import { SKY_RU, windDir, type Sky } from "../util";

function skyGrad(sky: Sky, night: boolean) {
  if (night) return "linear-gradient(160deg, #10162a, #1d2642 65%, #0c101d)";
  switch (sky) {
    case "clear":
      return "linear-gradient(160deg, #2b6cb0, #4a90d9 60%, #7bb5ee)";
    case "partly":
      return "linear-gradient(160deg, #3b638f, #607f9e 65%, #465b73)";
    case "rain":
    case "drizzle":
    case "storm":
      return "linear-gradient(160deg, #1e2a3a, #2f4056 65%, #1b222c)";
    case "snow":
    case "sleet":
      return "linear-gradient(160deg, #3f5368, #637991 65%, #374759)";
    default:
      return "linear-gradient(160deg, #3d4856, #576373 65%, #2f3844)";
  }
}

export function WeatherTab() {
  const s = useIsland((x) => x.s);
  const w = useIsland((x) => x.weather);
  const [mode, setMode] = useState<"hours" | "week">("hours");
  const [picking, setPicking] = useState(!s.weatherCity);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<any[]>([]);

  const search = async () => {
    if (!q.trim()) return;
    const r = await call<any[]>("weather_search", { q: q.trim() });
    setFound(Array.isArray(r) ? r : []);
  };

  const pick = (p: { name: string; lat: number; lon: number }) => {
    const places = [p, ...s.weatherPlaces.filter((x) => x.name !== p.name)].slice(0, 6);
    st().setS({ weatherCity: p.name, weatherLat: p.lat, weatherLon: p.lon, weatherPlaces: places });
    setPicking(false);
    setFound([]);
    setQ("");
    window.dispatchEvent(new CustomEvent("weather-refresh"));
  };

  const imp = s.weatherUnits === "imperial";
  const fmtT = (c: number) => `${Math.round(imp ? c * 1.8 + 32 : c)}°`;
  const fmtWind = (ms: number) => (imp ? `${(ms * 2.237).toFixed(1)} mph` : `${ms.toFixed(1)}${tr(" м/с")}`);
  const fmtP = (hpa: number) => (imp ? `${(hpa * 0.02953).toFixed(2)} inHg` : `${Math.round(hpa * 0.75006)}${tr(" мм")}`);

  if (picking) {
    return (
      <div className="h-full flex flex-col gap-3 p-2">
        <div className="flex items-center justify-between">
          <div className="text-[14px] font-semibold flex items-center gap-1.5"><MapPin size={15} className="text-accent" />{tr("Выберите город")}</div>
          {s.weatherCity && <button className="press text-[12px] text-ink-3 hover:text-ink" onClick={() => setPicking(false)}>{tr("Назад")}</button>}
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input autoFocus className="field w-full pl-8" placeholder={tr("Например: Москва, Санкт-Петербург, Токио…")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
          </div>
          <button onClick={search} className="tile-btn px-4 text-[13px]">{tr("Найти")}</button>
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin flex flex-col gap-1">
          {found.map((f, i) => (
            <button
              key={i}
              onClick={() => pick({ name: (f.name || f.display_name.split(",")[0]).trim(), lat: parseFloat(f.lat), lon: parseFloat(f.lon) })}
              className="tile-btn text-left px-3 py-2 text-[12.5px]"
            >
              <div className="font-medium">{f.name || f.display_name.split(",")[0]}</div>
              <div className="text-[11px] text-ink-3 truncate">{f.display_name}</div>
            </button>
          ))}
          {!found.length && s.weatherPlaces.length > 0 && (
            <div className="flex flex-col gap-1 mt-1">
              <div className="text-[11px] text-ink-3 px-1">{tr("Сохранённые")}</div>
              {s.weatherPlaces.map((p) => (
                <button key={p.name} onClick={() => pick(p)} className="tile-btn text-left px-3 py-2 text-[12.5px] flex items-center gap-2">
                  <MapPin size={13} className="text-ink-3" />{p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!w?.now) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-ink-3 text-[13px]">
        <div>{tr("Загрузка погоды для «")}{s.weatherCity}»…</div>
        <button className="press text-[12px] text-accent" onClick={() => setPicking(true)}>{tr("Сменить город")}</button>
      </div>
    );
  }

  const cur = w.now;
  const maxRain = Math.max(1, ...(w.hours || []).map((h: any) => h.rain || 0));

  return (
    <div className="h-full grid grid-cols-[198px_minmax(0,1fr)] gap-2.5">
      <div className="on-dark rounded-[20px] p-4 flex flex-col justify-between relative overflow-hidden" style={{ background: skyGrad(cur.sky, cur.night) }}>
        <div className="flex items-start justify-between gap-1">
          <button onClick={() => setPicking(true)} className="text-left group" title={tr("Сменить город")}>
            <div className="text-[14px] font-semibold flex items-center gap-1.5 group-hover:underline">
              <MapPin size={13} />
              <span>{s.weatherCity}</span>
              <Pencil size={11} className="opacity-70 group-hover:opacity-100" />
            </div>
            <div className="text-[11px] text-white/70">{SKY_RU[cur.sky as Sky]}</div>
          </button>
          <SkyIcon sky={cur.sky} night={cur.night} size={28} />
        </div>
        <div>
          <div className="text-[46px] font-light leading-none tabular" style={{ letterSpacing: "-0.025em" }}>{fmtT(cur.temp)}</div>
          <div className="text-[11.5px] text-white/75 mt-1.5 tabular">
            {tr("Мин")} {fmtT(w.min ?? cur.temp)} {tr("· Макс")} {fmtT(w.max ?? cur.temp)}
          </div>
        </div>
        <div className="text-[10.5px] text-white/55">MET Norway</div>
      </div>

      <div className="flex flex-col gap-2 min-w-0">
        <div className="tile p-2.5 h-[112px] flex flex-col gap-1.5">
          <div className="flex items-center gap-1">
            {(["hours", "week"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`press h-6 px-2.5 rounded-full text-[11px] ${mode === m ? "bg-tile-hover text-ink font-medium" : "text-ink-3"}`}>
                {m === "hours" ? tr("Часы") : tr("Неделя")}
              </button>
            ))}
          </div>
          {mode === "hours" ? (
            <div className="flex-1 flex gap-2 overflow-x-auto scroll-x-hide items-center" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
              {(w.hours || []).slice(0, 24).map((h: any, i: number) => (
                <div key={i} className="w-10 shrink-0 flex flex-col items-center gap-1 text-[11px] tabular">
                  <span className="text-ink-3 text-[10px]">{i === 0 ? tr("сейч") : `${String(h.hour).padStart(2, "0")}`}</span>
                  <SkyIcon sky={h.sky} night={h.night} size={15} />
                  <span className="font-medium">{fmtT(h.temp)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-7 gap-1 items-center">
              {(w.days || []).slice(0, 7).map((d: any, i: number) => (
                <div key={i} className="flex flex-col items-center gap-0.5 text-[10.5px] tabular">
                  <span className="text-ink-3">{d.label}</span>
                  <SkyIcon sky={d.sky} size={15} />
                  <span className="font-medium">{fmtT(d.max)}</span>
                  <span className="text-ink-3">{fmtT(d.min)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 grid grid-cols-3 grid-rows-2 gap-2">
          <div className="tile p-2.5 flex flex-col justify-between">
            <div className="text-[10.5px] text-ink-3 flex items-center gap-1"><Wind size={11} />{tr("Ветер")}</div>
            <div className="text-[15px] font-semibold tabular">{fmtWind(cur.wind)}</div>
            <div className="text-[10.5px] text-ink-2">{windDir(cur.windDir || 0)}</div>
          </div>
          <div className="tile p-2.5 flex flex-col justify-between">
            <div className="text-[10.5px] text-ink-3 flex items-center gap-1"><Droplets size={11} />{tr("Влажность")}</div>
            <div className="text-[15px] font-semibold tabular">{Math.round(cur.humidity || 0)}%</div>
            <div className="h-1.5 rounded-full bg-tile-hover overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${cur.humidity || 0}%`, background: "linear-gradient(90deg, #5dcaa5, var(--rain))" }} />
            </div>
          </div>
          <div className="tile p-2.5 flex flex-col justify-between">
            <div className="text-[10.5px] text-ink-3 flex items-center gap-1"><Gauge size={11} />{tr("Давление")}</div>
            <div className="text-[15px] font-semibold tabular">{fmtP(cur.pressure || 1013)}</div>
            <div className="text-[10.5px] text-ink-2">{Math.round(cur.pressure || 1013)} {tr("гПа")}</div>
          </div>
          <div className="tile p-2.5 flex flex-col justify-between">
            <div className="text-[10.5px] text-ink-3 flex items-center gap-1"><Sun size={11} />{tr("Облачность")}</div>
            <div className="text-[15px] font-semibold tabular">{Math.round(cur.cloud || 0)}%</div>
            <div className="text-[10.5px] text-ink-2">{tr("УФ")} {cur.uv != null ? cur.uv.toFixed(1) : "—"}</div>
          </div>
          <div className="tile p-2.5 flex flex-col justify-between">
            <div className="text-[10.5px] text-ink-3 flex items-center gap-1"><Sunrise size={11} />{tr("Восход / Закат")}</div>
            <div className="text-[12px] font-medium tabular flex items-center gap-1.5">
              <span>↑ {w.sunrise || "—"}</span>
            </div>
            <div className="text-[12px] font-medium tabular flex items-center gap-1 text-ink-2">
              <Sunset size={11} /> {w.sunset || "—"}
            </div>
          </div>
          <div className="tile p-2.5 flex flex-col justify-between">
            <div className="text-[10.5px] text-ink-3 flex items-center gap-1"><Droplets size={11} className="text-rain" />{tr("Осадки")}</div>
            <div className="flex items-end gap-[2px] h-7">
              {(w.hours || []).slice(0, 12).map((h: any, i: number) => (
                <div key={i} className="flex-1 rounded-sm bg-rain/70" style={{ height: `${Math.max(8, ((h.rain || 0) / maxRain) * 100)}%`, opacity: h.rain > 0 ? 1 : 0.2 }} />
              ))}
            </div>
            <div className="text-[10.5px] text-ink-2 tabular">{(w.hours || []).slice(0, 24).reduce((a: number, h: any) => a + (h.rain || 0), 0).toFixed(1)} {tr("мм/сут")}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
