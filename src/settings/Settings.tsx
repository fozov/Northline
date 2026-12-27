import {Profiles, WidgetOrder, profile} from "./Profiles";
import { tr, locale } from "../i18n";
import { syncLanguage } from "../i18n";
import { Celebration, HolidayPanel, useCalendarDate, useGentleMotion } from "../Celebrations";
import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { AI_PRESETS, BORDER_GLOWS, DEFAULTS, HOTKEYS, SKINS, type Settings } from "../defaults";
import { call, on } from "../ipc";
import { CHARACTERS, Eyes, Mascot } from "../island/Mascot";
import { Garland } from "../island/Festive";
import { HOLIDAYS, resolveHoliday } from "../holiday";
import { TABS } from "../island/Expanded";

type Page = "general" | "look" | "holidays" | "character" | "media" | "widgets" | "clipboard" | "ai" | "weather" | "hotkeys" | "about";

const PAGES: [Page, string][] = [
  ["general", tr("Общие")],
  ["look", tr("Внешний вид")],
  ["holidays", tr("Праздники")],
  ["character", tr("Персонаж")],
  ["media", tr("Музыка")],
  ["widgets", tr("Модули и вкладки")],
  ["clipboard", tr("Буфер и поиск")],
  ["ai", tr("ИИ")],
  ["weather", tr("Погода")],
  ["hotkeys", tr("Сочетания клавиш")],
  ["about", tr("О программе")],
];

const SEARCH_INDEX: { page: Page; title: string; keys: string }[] = [
  { page: "general", title: "Northline Mobile", keys: tr("телефон пульт remote qr мобильный") },
  { page: "general", title: tr("Автозапуск с Windows"), keys: tr("автозапуск старт windows реестр run") },
  { page: "general", title: tr("Монитор и сдвиг по горизонтали"), keys: tr("монитор экран позиция сдвиг") },
  { page: "general", title: tr("Масштаб острова"), keys: tr("масштаб размер scale процент") },
  { page: "general", title: tr("Задержка раскрытия и сворачивания"), keys: tr("наведение ховер задержка сворачивание") },
  { page: "general", title: tr("Полноэкранные игры и автоскрытие"), keys: tr("игры полноэкранный автоскрытие сквозной") },
  { page: "look", title: tr("Материал и стиль (Liquid Glass, Морозный кристалл)"), keys: tr("стиль скин liquid glass морозный кристалл перелив тема цвет прозрачность") },
  { page: "look", title: tr("Часы, секунды, батарея, раскладка, Caps Lock"), keys: tr("часы секунды формат батарея раскладка caps громкость") },
  { page: "holidays", title: tr("Режим праздников и даты"), keys: tr("праздник новый год масленица блин 23 февраля 8 марта дата календарь") },
  { page: "holidays", title: tr("Гирлянда внизу острова"), keys: tr("гирлянда мигает волна музыка бегущие огни") },
  { page: "holidays", title: tr("Снег, сугроб на крыше, снег по экрану"), keys: tr("снег сугроб крыша экран снежинки количество") },
  { page: "holidays", title: tr("Праздничная тема настроек"), keys: tr("тема настроек фон праздник") },
  { page: "character", title: tr("Персонаж / маскот и шапки"), keys: tr("персонаж маскот глазки gemini пиксель искра котик бот капля снеговик камин шапка блин") },
  { page: "media", title: tr("Музыкальный плеер, тексты песен и звук таймера"), keys: tr("музыка плеер трек текст lrclib таймер звук звонок") },
  { page: "widgets", title: tr("Модули и видимые вкладки (Таймер, Полка, Погода…)"), keys: tr("модули вкладки таймер полка лаунчер погода управление") },
  { page: "clipboard", title: tr("Буфер обмена, поиск и папка скриншотов"), keys: tr("буфер лимит исключения поиск скриншот папка") },
  { page: "ai", title: tr("ИИ-чат, авторизация Gemini / ChatGPT / Claude / DeepSeek"), keys: tr("ии ai чат gemini chatgpt claude deepseek авторизация вход api ключ модель прокси мини окно") },
  { page: "weather", title: tr("Погода, город и единицы измерения"), keys: tr("погода город температура цельсий фаренгейт") },
  { page: "hotkeys", title: tr("Сочетания клавиш (горячие клавиши)"), keys: tr("горячие клавиши сочетание хоткей палитра чат скриншот ocr qr пипетка микрофон") },
  { page: "about", title: tr("О программе и выход из Northline"), keys: tr("версия выход закрыть программа northline") },
];

function RemoteStatus() {
  const [running, setRunning] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (document.hidden) return;
      const status = await call<{running: boolean}>("remote_status");
      if (active) setRunning(status?.running ?? null);
    };
    refresh();
    const timer = setInterval(refresh, 3000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return <Row title="Northline Mobile" sub={tr("Остров → Управление → Пульт. Используйте только доверенную сеть Wi-Fi.")}>
    <span role="status" className={running ? "text-emerald-400 text-xs" : "text-ink-3 text-xs"}>
      {running == null ? tr("Нет данных") : running ? tr("Пульт включён") : tr("Выключен")}
    </span>
  </Row>;
}

function Row({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="settings-row flex items-center justify-between gap-4 py-3 border-b border-white/[0.06]">
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium">{title}</div>
        {sub && <div className="text-[12px] text-ink-3 mt-0.5">{sub}</div>}
      </div>
      <div className="shrink-0 flex items-center gap-2">{children}</div>
    </div>
  );
}

function Toggle({ on: v, set }: { on: boolean; set: (b: boolean) => void }) {
  return (
    <button
      onClick={() => set(!v)}
      className={`press w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${v ? "bg-accent justify-end" : "bg-tile-hover justify-start"}`}
    >
      <span className="w-5 h-5 rounded-full bg-white shadow" />
    </button>
  );
}

function Seg<T extends string>({ value, options, set }: { value: T; options: [T, string][]; set: (v: T) => void }) {
  return (
    <div className="flex bg-tile rounded-lg p-0.5 gap-0.5">
      {options.map(([k, label]) => (
        <button key={k} onClick={() => set(k)} className={`press h-7 px-2.5 rounded-md text-[12px] ${value === k ? "bg-tile-hover text-ink font-medium" : "text-ink-3 hover:text-ink-2"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function HotkeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [rec, setRec] = useState(false);
  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => setRec((r) => !r)}
        onKeyDown={(e) => {
          if (!rec) return;
          e.preventDefault();
          if (e.key === "Escape") { setRec(false); return; }
          if (e.key === "Backspace" || e.key === "Delete") { onChange(""); setRec(false); return; }
          const mods: string[] = [];
          if (e.ctrlKey) mods.push("Ctrl");
          if (e.altKey) mods.push("Alt");
          if (e.shiftKey) mods.push("Shift");
          const k = e.key;
          if (["Control", "Alt", "Shift", "Meta"].includes(k)) return;
          const keyName = k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k;
          onChange([...mods, keyName].join("+"));
          setRec(false);
        }}
        className={`press h-8 min-w-[140px] px-3 rounded-lg text-[12px] font-mono ${rec ? "bg-accent text-black" : "bg-tile hover:bg-tile-hover text-ink"}`}
      >
        {rec ? tr("Нажмите клавиши…") : value || tr("Не задано")}
      </button>
      {value && <button className="press text-[11px] text-ink-3 hover:text-danger" onClick={() => onChange("")}>×</button>}
    </div>
  );
}

export function SettingsApp() {
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) || "general");
  const [monitors, setMonitors] = useState<any[]>([]);
  const [auto, setAuto] = useState(false);
  const [autoReg, setAutoReg] = useState<boolean | null>(null);
  const [version, setVersion] = useState("2.0.1");
  const [winW, setWinW] = useState(() => window.innerWidth || 880);
  const [authMap, setAuthMap] = useState<Record<string, { signedIn: boolean; status: string }>>({});
  const [previewHoliday, setPreviewHoliday] = useState<"auto" | "newyear" | "maslenitsa" | "off">("auto");
  const [query, setQuery] = useState("");

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return SEARCH_INDEX.filter((item) => {
      const pName = PAGES.find((p) => p[0] === item.page)?.[1] || "";
      return (item.title + " " + item.keys + " " + pName).toLowerCase().includes(q);
    });
  }, [query]);

  useEffect(() => {
    const onR = () => setWinW(window.innerWidth || 880);
    window.addEventListener("resize", onR);
    return () => window.removeEventListener("resize", onR);
  }, []);

  useEffect(() => {
    call<any>("settings_get").then((v) => v && (syncLanguage(v.language), setS({ ...DEFAULTS, ...v })));
    call<any[]>("monitors").then((m) => setMonitors(m || []));
    call<boolean>("autostart_get").then((a) => setAuto(!!a));
    call<{ registered: boolean }>("autostart_status").then((st) => st && setAutoReg(!!st.registered));
    call<string>("app_version").then((v) => v && setVersion(v));
    call<Record<string, { signedIn: boolean; status: string }>>("webai_auth_status").then((m) => m && setAuthMap(m));
    const u1 = on<any>("settings:changed", (v) => setS({ ...DEFAULTS, ...v }));
    const u2 = on<string>("settings:page", (p) => setPage(p as Page));
    const u3 = on<any>("webai:auth", (info) => {
      if (info?.provider) setAuthMap((cur) => ({ ...cur, [info.provider]: { signedIn: !!info.signedIn, status: info.status || "" } }));
    });
    return () => { u1(); u2(); u3(); };
  }, []);

  useEffect(() => {
    const scheme=matchMedia("(prefers-color-scheme: light)");
    const sync=()=>{document.documentElement.dataset.theme = (s.theme === "light" || s.theme==="system" && scheme.matches) ? "light" : "dark";};
    sync();
    scheme.addEventListener("change",sync);
    document.documentElement.dataset.font = s.fontFamily || "system";
    document.documentElement.dataset.anim = s.animSpeed || "normal";
    document.documentElement.dataset.reduceGlow = s.reduceGlow ? "true" : "false";
    if (s.accentColor && /^#[0-9a-f]{6}$/i.test(s.accentColor)) {
      document.documentElement.style.setProperty("--accent", s.accentColor);
    } else {
      document.documentElement.style.removeProperty("--accent");
    }
    return ()=>scheme.removeEventListener("change",sync);
  }, [s.theme, s.fontFamily, s.animSpeed, s.reduceGlow, s.accentColor]);

  const set = (patch: Partial<Settings>) => {
    setS((cur) => ({ ...cur, ...patch }));
    call("settings_set", { patch });
  };

  const day = useCalendarDate();
  const motionAllowed = useGentleMotion(s.holidayMotion && s.animSpeed !== "off");
  const fest = resolveHoliday(s.settingsFestiveSchedule, s.settingsFestive, day, s.holidayRegion, s.holidayRegional);
  const bgStyle: React.CSSProperties =
    s.theme==="light" ? {background:"var(--island)", color:"var(--ink)"} : fest === "newyear"
      ? { background: "radial-gradient(ellipse at top, #13253a 0%, #090e1a 60%, #05070c 100%)", color: "var(--ink)" }
      : fest === "maslenitsa"
        ? { background: "radial-gradient(ellipse at top, #36200b 0%, #1a0f06 60%, #0d0704 100%)", color: "var(--ink)" }
        : fest === "feb23"
          ? { background: "radial-gradient(ellipse at top, #1f2e12 0%, #0e140a 60%, #060904 100%)", color: "var(--ink)" }
          : fest === "mar8"
            ? { background: "radial-gradient(ellipse at top, #3b1730 0%, #1a0b16 60%, #0b0509 100%)", color: "var(--ink)" }
            : { background: "var(--island)", color: "var(--ink)" };

  return (
    <div className="north-settings min-h-screen flex relative overflow-x-hidden" style={bgStyle}>
      {fest !== "off" && <Celebration id={fest} kind="settings" motion={motionAllowed} strength={s.holidayStrength}/> }
      {fest !== "off" && s.garland !== "off" && (
        <div className="fixed top-0 left-0 right-0 pointer-events-none" style={{ zIndex: 50 }}>
          <Garland
            width={winW}
            mode={s.garland}
            theme={fest} motion={motionAllowed} speed={s.garlandSpeed} spacing={s.garlandSpacing} color={s.garlandColor}
            position="top"
          />
        </div>
      )}
      <aside className="w-[218px] shrink-0 border-r border-white/[0.07] p-3 pt-5 flex flex-col gap-0.5 sticky top-0 h-screen relative z-10">
        <div className="px-2.5 pt-2 pb-2 flex items-baseline gap-2">
          <span className="text-[17px] font-semibold">Northline</span>
          <span className="text-[10.5px] text-accent font-medium">v{version}</span>
        </div>
        <div className="relative px-1 pb-2">
          <Search size={13} className="absolute left-3.5 top-3 text-ink-3 pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{paddingInline:"30px"}} aria-label={tr("Поиск настроек")} placeholder={tr("Поиск настроек…")}
            className="field w-full pl-8 pr-7 py-1.5 text-[12px]"
          />
          {query && (
            <button onClick={() => setQuery("")} className="absolute right-3 top-2 text-ink-3 hover:text-ink">
              <X size={13} />
            </button>
          )}
        </div>
        {PAGES.map(([id, label]) => (
          <button
            key={id}
            onClick={() => { setPage(id); setQuery(""); }}
            className={`press text-left px-3 py-2 rounded-lg text-[13px] ${page === id && !query.trim() ? "bg-tile-hover text-ink font-medium" : "text-ink-2 hover:bg-tile"}`}
          >
            {label}
          </button>
        ))}
        <div className="mt-auto pt-3 border-t border-white/[0.07] flex flex-col gap-1">
          <button
            onClick={() => call("open_chat_mini")}
            className="press text-left px-3 py-2 rounded-lg text-[12.5px] text-ink-2 hover:bg-tile hover:text-ink"
          >
            {tr("Открыть чат с ИИ")}
          </button>
          <button
            onClick={() => call("quit")}
            className="press text-left px-3 py-2 rounded-lg text-[12.5px] text-danger hover:bg-danger/15 font-medium"
          >
            {tr("Выйти из Northline")}
          </button>
        </div>
      </aside>

      <main className="flex-1 p-7 pt-9 max-w-[780px] overflow-y-auto relative z-10">
        {query.trim() ? (
          <div className="flex flex-col gap-2">
            <h1 className="text-[20px] font-semibold mb-2">{tr("Поиск: «")}{query.trim()}»</h1>
            {searchResults.length === 0 ? (
              <div className="text-[13px] text-ink-3 py-4">{tr("Ничего не найдено. Попробуйте: «снег», «гирлянда», «таймер», «gemini», «выход».")}</div>
            ) : (
              searchResults.map((r, i) => (
                <button
                  key={`${r.page}-${i}`}
                  onClick={() => { setPage(r.page); setQuery(""); }}
                  className="tile-btn p-3.5 text-left flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[13.5px] font-medium">{r.title}</div>
                    <div className="text-[11.5px] text-ink-3 mt-0.5">{tr("Раздел:")} {PAGES.find((p) => p[0] === r.page)?.[1]}</div>
                  </div>
                  <span className="text-accent text-[12px] font-medium shrink-0">{tr("Открыть →")}</span>
                </button>
              ))
            )}
          </div>
        ) : (
        <>
        <h1 className="text-[20px] font-semibold mb-4">{PAGES.find((p) => p[0] === page)?.[1]}</h1>

        {page === "general" && (
          <>
            <Row title={tr("Язык / Language")} sub={tr("Окна обновятся · Windows will reload")}>
              <select aria-label={tr("Язык / Language")} className="field" value={s.language} onChange={async e=>{
                const language = e.target.value;
                const updated = await call<Settings>("settings_set",{patch:{language}});
                if (updated?.language===language) syncLanguage(language);
              }}>
                <option value="ru">Русский</option><option value="en">English</option>
              </select>
            </Row>
            <RemoteStatus />
            <Row
              title={tr("Запускать вместе с Windows")}
              sub={autoReg === null ? tr("Проверка реестра…") : autoReg ? tr("✓ Подтверждено в реестре Windows (Run)") : tr("Не добавлено в автозагрузку")}
            >
              <Toggle on={auto} set={async (b) => { setAuto(b); await call("autostart_set", { on: b }); const st = await call<{ registered: boolean }>("autostart_status"); if (st) setAutoReg(!!st.registered); }} />
            </Row>
            <Row title={tr("Монитор")} sub={tr("На каком экране показывать остров")}>
              <select className="field" value={s.monitor} onChange={(e) => set({ monitor: e.target.value })}>
                <option value="auto">{tr("Основной")}</option>
                {monitors.map((m, i) => (
                  <option key={m.name || i} value={m.name || ""}>{m.name || `${tr("Монитор ")}${i + 1}`} ({m.w}×{m.h})</option>
                ))}
              </select>
            </Row>
            <Row title={tr("Сдвиг по горизонтали")} sub={`${s.offsetX}%`}>
              <input type="range" className="w-40" min={-50} max={50} value={s.offsetX} onChange={(e) => set({ offsetX: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Масштаб острова")} sub={`${s.islandScale ?? 100}%`}>
              <input type="range" className="w-40" min={70} max={150} step={5} value={s.islandScale ?? 100} onChange={(e) => set({ islandScale: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Сдвигать под верхнюю панель задач")}>
              <Toggle on={s.underTaskbar} set={(b) => set({ underTaskbar: b })} />
            </Row>
            <Row title={tr("Раскрывать при наведении курсора")}>
              <Toggle on={s.hoverOpen} set={(b) => set({ hoverOpen: b })} />
            </Row>
            <Row title={tr("Задержка раскрытия")} sub={`${s.hoverDelayMs}${tr(" мс")}`}>
              <input type="range" className="w-40" min={0} max={800} step={25} value={s.hoverDelayMs} onChange={(e) => set({ hoverDelayMs: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Задержка сворачивания")} sub={`${s.collapseDelayMs}${tr(" мс")}`}>
              <input type="range" className="w-40" min={100} max={1500} step={50} value={s.collapseDelayMs} onChange={(e) => set({ collapseDelayMs: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Время показа карточек (Peek)")}>
              <Seg value={s.cardTime} options={[["short", tr("Короче")], ["normal", tr("Обычно")], ["long", tr("Дольше")]]} set={(v) => set({ cardTime: v })} />
            </Row>
            <Row title={tr("Скрывать в полноэкранных приложениях и играх")}>
              <Toggle on={s.hideInFullscreen} set={(b) => set({ hideInFullscreen: b })} />
            </Row>
            <Row title={tr("Автоскрытие у верхнего края")}>
              <Toggle on={s.autoHide} set={(b) => set({ autoHide: b })} />
            </Row>
            <Row title={tr("Не прятать автоскрытием, когда играет музыка")}>
              <Toggle on={s.autoHideMusic} set={(b) => set({ autoHideMusic: b })} />
            </Row>
            <Row title={tr("Сквозной режим")} sub={tr("Пилюля полупрозрачна и пропускает клики")}>
              <Toggle on={s.through} set={(b) => set({ through: b })} />
            </Row>
          </>
        )}

        {page === "look" && (
          <>
            <div className="mb-4 tile p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="text-[13px] font-semibold">{tr("Профили оформления")}</div>
                <button
                  onClick={() => set(profile(DEFAULTS))}
                  className="press h-7 px-2.5 rounded-lg bg-danger/15 hover:bg-danger/25 text-danger text-[11.5px] font-medium"
                >
                  {tr("Сбросить вид")}
                </button>
              </div>
              <Profiles s={s} set={set}/>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                {[
                  { name: "OLED", patch: { skin: "oled" as const, borderGlow: "none" as const, accentColor: "", cornerRadius: 24, fontFamily: "system" as const, animSpeed: "normal" as const, reduceGlow: false } },
                  { name: "Liquid Glass", patch: { skin: "liquid-glass" as const, borderGlow: "glass-rim" as const, accentColor: "#8ea2ff", cornerRadius: 26, fontFamily: "system" as const, animSpeed: "normal" as const, reduceGlow: false } },
                  { name: tr("Минимализм"), patch: { skin: "oled" as const, borderGlow: "none" as const, accentColor: "#e2e8f0", cornerRadius: 18, fontFamily: "rounded" as const, animSpeed: "fast" as const, reduceGlow: true } },
                  { name: tr("Кибер"), patch: { skin: "cyber" as const, borderGlow: "rainbow" as const, accentColor: "#22d3ee", cornerRadius: 16, fontFamily: "mono" as const, animSpeed: "fast" as const, reduceGlow: false } },
                ].map((pr) => (
                  <button
                    key={pr.name}
                    onClick={() => set(pr.patch)}
                    className="tile-btn h-8 text-[12px] font-medium text-ink-2 hover:text-ink"
                  >
                    {pr.name}
                  </button>
                ))}
              </div>
            </div>
            <Row title={tr("Акцентный цвет")} sub={tr("Свой цвет кнопок, колец и индикаторов")}>
              <input type="color" value={s.accentColor || "#8ea2ff"} onChange={(e) => set({ accentColor: e.target.value })} className="w-9 h-8 rounded cursor-pointer bg-transparent" />
              {s.accentColor && <button className="press text-[12px] text-ink-3 hover:text-ink" onClick={() => set({ accentColor: "" })}>{tr("Сброс")}</button>}
            </Row>
            <Row title={tr("Шрифт интерфейса")}>
              <Seg value={s.fontFamily || "system"} options={[["system", tr("Системная")], ["rounded", tr("Округлый")], ["mono", tr("Моно")]]} set={(v) => set({ fontFamily: v })} />
            </Row>
            <Row title={tr("Скорость анимаций")}>
              <Seg value={s.animSpeed || "normal"} options={[["fast", tr("Быстро")], ["normal", tr("Обычно")], ["calm", tr("Плавно")], ["off", tr("Выкл")]]} set={(v) => set({ animSpeed: v })} />
            </Row>
            <Row title={tr("Скругление углов")} sub={`${s.cornerRadius ?? 24} px`}>
              <input type="range" className="w-40" min={12} max={30} value={s.cornerRadius ?? 24} onChange={(e) => set({ cornerRadius: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Уменьшить свечение")}>
              <Toggle on={!!s.reduceGlow} set={(b) => set({ reduceGlow: b })} />
            </Row>
            <div className="mb-4">
              <div className="text-[13.5px] font-medium mb-2">{tr("Материал и стиль острова")}</div>
              <div className="grid grid-cols-2 gap-2">
                {SKINS.map((sk) => (
                  <button
                    key={sk.id}
                    onClick={() => set({ skin: sk.id })}
                    className={`tile-btn p-3 text-left flex items-center gap-3 ${s.skin === sk.id ? "ring-2 ring-accent" : ""}`}
                  >
                    <div className="w-11 h-8 rounded-xl shrink-0 border border-white/25 shadow-inner" style={{ background: sk.preview }} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate">{sk.name}</div>
                      <div className="text-[11px] text-ink-3 truncate">{sk.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <Row title={tr("Переливная окантовка")} sub={tr("Спектральное свечение или хрустальная грань вокруг острова")}>
              <div className="flex flex-wrap gap-1 justify-end max-w-[360px]">
                {BORDER_GLOWS.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => set({ borderGlow: g.id })}
                    className={`press h-7 px-2.5 rounded-lg text-[12px] ${s.borderGlow === g.id ? "bg-accent text-black font-semibold" : "bg-tile text-ink-2 hover:bg-tile-hover"}`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            </Row>
            <Row title={tr("Интенсивность блика стекла")} sub={`${s.glassSheen}${tr("% (живой отклик на движение курсора)")}`}>
              <input type="range" className="w-40" min={0} max={100} value={s.glassSheen} onChange={(e) => set({ glassSheen: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Форма острова")} sub={tr("Вырез прилегает к краю экрана, капсула отделена от него")}>
              <Seg value={s.style} options={[["notch", tr("Вырез у края")], ["capsule", tr("Капсула")]]} set={(v) => set({ style: v })} />
            </Row>
            <Row title={tr("Тема")}>
              <Seg value={s.theme} options={[["dark", tr("Тёмная")], ["light", tr("Светлая")], ["system", tr("Системная")]]} set={(v) => set({ theme: v })} />
            </Row>
            <Row title={tr("Свой цвет острова")} sub={tr("Оставьте пустым для стандартного")}>
              <input type="color" value={s.islandColor || "#000000"} onChange={(e) => set({ islandColor: e.target.value })} className="w-9 h-8 rounded cursor-pointer bg-transparent" />
              {s.islandColor && <button className="press text-[12px] text-ink-3 hover:text-ink" onClick={() => set({ islandColor: "" })}>{tr("Сбросить")}</button>}
            </Row>
            <Row title={tr("Прозрачность в покое")} sub={`${s.opacityIdle}%`}>
              <input type="range" className="w-40" min={20} max={100} value={s.opacityIdle} onChange={(e) => set({ opacityIdle: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Прозрачность при раскрытии")} sub={`${s.opacityOpen}%`}>
              <input type="range" className="w-40" min={40} max={100} value={s.opacityOpen} onChange={(e) => set({ opacityOpen: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Прозрачность в сквозном режиме")} sub={`${s.opacityThrough}%`}>
              <input type="range" className="w-40" min={10} max={90} value={s.opacityThrough} onChange={(e) => set({ opacityThrough: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Часы в пилюле")}><Toggle on={s.showClock} set={(b) => set({ showClock: b })} /></Row>
            <Row title={tr("Показывать секунды")}><Toggle on={s.clockSeconds} set={(b) => set({ clockSeconds: b })} /></Row>
            <Row title={tr("Формат времени")}>
              <Seg value={s.clockFormat} options={[["auto", tr("Авто")], ["24", tr("24 ч")], ["12", tr("12 ч")]]} set={(v) => set({ clockFormat: v })} />
            </Row>
            <Row title={tr("Батарея в пилюле")}><Toggle on={s.showBattery} set={(b) => set({ showBattery: b })} /></Row>
            <Row title={tr("Раскладка в пилюле")}><Toggle on={s.layoutInPill} set={(b) => set({ layoutInPill: b })} /></Row>
            <Row title={tr("Уведомление смены раскладки")}><Toggle on={s.showLayout} set={(b) => set({ showLayout: b })} /></Row>
            <Row title={tr("Индикатор Caps Lock")}><Toggle on={s.showCaps} set={(b) => set({ showCaps: b })} /></Row>
            <Row title={tr("Карточка громкости")}><Toggle on={s.showVolume} set={(b) => set({ showVolume: b })} /></Row>
          </>
        )}

        {page === "holidays" && (
          <>
            <HolidayPanel s={s} set={set} day={day}/>
            <Row title={tr("Режим праздников на острове")} sub={tr("По календарным датам (авто) или выбор вручную")}>
              <Seg
                value={s.holidaySchedule || "manual"}
                options={[
                  ["auto", tr("По датам")],
                  ["manual", tr("Вручную")],
                  ["off", tr("Нет")],
                ]}
                set={(v) => set({ holidaySchedule: v })}
              />
            </Row>
            {(s.holidaySchedule || "manual") === "manual" && (
              <Row title={tr("Праздник")} sub={tr("Ручной выбор действует независимо от календаря")}>
                <select className="field w-56" value={s.holidayMode || "off"} onChange={(e) => set({ holidayMode: e.target.value as any })}>
                  {HOLIDAYS.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}{h.dates ? ` (${h.dates})` : ""}</option>
                  ))}
                </select>
              </Row>
            )}
            <Row title={tr("Интервал лампочек")}>
              <input aria-label={tr("Интервал лампочек")} type="range" min="12" max="36" value={s.garlandSpacing} onChange={e=>set({garlandSpacing:+e.target.value})}/>{s.garlandSpacing} px
            </Row>
            <Row title={tr("Скорость гирлянды")}>
              <input aria-label={tr("Скорость гирлянды")} type="range" min="25" max="180" value={s.garlandSpeed} onChange={e=>set({garlandSpeed:+e.target.value})}/>{s.garlandSpeed}%
            </Row>
            <Row title={tr("Цвет лампочек")}>
              <input aria-label={tr("Цвет лампочек")} type="color" value={s.garlandColor||"#ffaf46"} onChange={e=>set({garlandColor:e.target.value})}/>
              <button onClick={()=>set({garlandColor:""})}>{tr("Палитра праздника")}</button>
            </Row>
            <Row title={tr("Расположение гирлянды")} sub={tr("Снизу вдоль края или полностью обхватывает весь остров")}>
              <Seg
                value={s.garlandStyle || "wrap"}
                options={[
                  ["bottom", tr("Снизу")],
                  ["wrap", tr("Вокруг острова")],
                ]}
                set={(v) => set({ garlandStyle: v })}
              />
            </Row>
            <Row title={tr("Подсветка гирлянды")} sub={tr("Плавно растягивается вместе с островом")}>
              <select className="field w-56" value={s.garland || "off"} onChange={(e) => set({ garland: e.target.value as any })}>
                <option value="off">{tr("Нет")}</option>
                <option value="blink">{tr("Мигает")}</option>
                <option value="wave">{tr("Волна")}</option>
                <option value="music">{tr("Под музыку")}</option>
                <option value="chase">{tr("Бегущие огни")}</option>
                <option value="warm">{tr("Тёплый уют")}</option>
                <option value="twinkle">{tr("Искры")}</option>
              </select>
            </Row>
            <Row title={tr("Снег из-под острова")} sub={tr("Умеренные снежинки плавно падают из-под острова")}>
              <Toggle on={s.snowFall !== false} set={(b) => set({ snowFall: b })} />
            </Row>
            <Row title={tr("Сугроб на крыше острова")} sub={tr("Копится сверху и ссыпается при раскрытии")}>
              <Toggle on={s.snowCap !== false} set={(b) => set({ snowCap: b })} />
            </Row>
            <Row title={tr("Количество снега")} sub={`${s.snowAmount ?? 100}%`}>
              <input type="range" className="w-40" min={25} max={300} step={25} value={s.snowAmount ?? 100} onChange={(e) => set({ snowAmount: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Снег по всему экрану")} sub={tr("Падает поверх всех окон, клики проходят насквозь")}>
              <Toggle on={!!s.snowScreen} set={(b) => set({ snowScreen: b })} />
            </Row>
            <Row title={tr("Праздничная тема настроек")} sub={tr("Снег/искры + гирлянда сверху окна настроек")}>
              <div className="flex items-center gap-2">
                <select className="field w-36" value={s.settingsFestiveSchedule || "manual"} onChange={(e) => set({ settingsFestiveSchedule: e.target.value as any })}>
                  <option value="auto">{tr("По датам")}</option>
                  <option value="manual">{tr("Вручную")}</option>
                  <option value="off">{tr("Обычная")}</option>
                </select>
                {(s.settingsFestiveSchedule || "manual") === "manual" && (
                  <select className="field w-40" value={s.settingsFestive || "off"} onChange={(e) => set({ settingsFestive: e.target.value as any })}>
                    {HOLIDAYS.map((h) => (
                      <option key={h.id} value={h.id}>{h.name}</option>
                    ))}
                  </select>
                )}
              </div>
            </Row>
          </>
        )}

        {page === "character" && (() => {
          const activeH = resolveHoliday(s.holidaySchedule, s.holidayMode, day, s.holidayRegion, s.holidayRegional);
          const showH = previewHoliday === "auto" ? activeH : previewHoliday;
          return (
          <>
            <Row title={tr("Предпросмотр праздника на персонажах")} sub={tr("Посмотрите, как каждый маскот выглядит в шапке или с блином")}>
              <Seg
                value={previewHoliday}
                options={[
                  ["auto", tr("Текущий")],
                  ["newyear", tr("Новый год")],
                  ["maslenitsa", tr("Масленица")],
                  ["off", tr("Обычный")],
                ]}
                set={(v) => setPreviewHoliday(v)}
              />
            </Row>
            <div className="grid grid-cols-3 gap-2 my-4">
              {CHARACTERS.map((c) => (
                <button
                  key={c.id}
                  onClick={() => set({ character: c.id })}
                  className={`tile-btn p-3 text-left flex items-center gap-3 ${s.character === c.id ? "ring-2 ring-accent" : ""}`}
                >
                  <div className="w-12 h-10 rounded-lg bg-black/80 flex items-center justify-center shrink-0 overflow-visible">
                    {c.id === "eyes" ? (
                      <div className="scale-[0.72]"><Eyes mood="idle" cursor={null} cx={34} beat={0} holiday={showH} /></div>
                    ) : c.id === "liquid" ? (
                      <div className="w-7 h-3.5 rounded-b-full bg-white/80" />
                    ) : c.id === "none" ? (
                      <div className="w-7 h-2.5 rounded-full bg-white/25" />
                    ) : (
                      <Mascot id={c.id} mood="idle" cursor={null} cx={16} beat={0} holiday={showH} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium truncate">{c.name}</div>
                    <div className="text-[11px] text-ink-3 truncate">{c.group}</div>
                  </div>
                </button>
              ))}
            </div>
            <Row title={tr("Размер персонажа в пилюле")}>
              <Seg value={s.characterSize || "normal"} options={[["normal", tr("Обычный")], ["large", tr("Крупный")]]} set={(v) => set({ characterSize: v })} />
            </Row>
            <Row title={tr("Жидкий остров под персонажем")} sub={tr("Совместить физику магнитной жидкости и выбранного маскота")}>
              <Toggle on={s.liquidWith} set={(b) => set({ liquidWith: b })} />
            </Row>
            <Row title={tr("Отдельный персонаж для музыки")}>
              <select className="field" value={s.characterMusic} onChange={(e) => set({ characterMusic: e.target.value })}>
                <option value="">{tr("Как обычно")}</option>
                {CHARACTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Row>
          </>
          );
        })()}

        {page === "media" && (
          <>
            <Row title={tr("Вид музыкальной пилюли")}>
              <Seg value={s.mediaPill} options={[["normal", tr("Обычная")], ["title", tr("Название")], ["lyrics", tr("Текст")], ["player", tr("Мини-плеер")]]} set={(v) => set({ mediaPill: v })} />
            </Row>
            <Row title={tr("Стиль плеера на Главной")}>
              <Seg value={s.homePlayer} options={[["soft", tr("Мягкий")], ["fill", tr("Обложка")], ["compact", tr("Компактный")]]} set={(v) => set({ homePlayer: v })} />
            </Row>
            <Row title={tr("Синхронные тексты песен (LRCLIB)")}><Toggle on={s.lyrics} set={(b) => set({ lyrics: b })} /></Row>
            <Row title={tr("Текст песни на Главной")}><Toggle on={s.lyricsInHome} set={(b) => set({ lyricsInHome: b })} /></Row>
            <Row title={tr("Звук таймера и напоминаний")}>
              <Seg value={s.alertSound as any} options={[["gentle", tr("Мягкий")], ["bell", tr("Звонок")], ["soft", tr("Тихий")], ["digital", tr("Писк")]]} set={(v) => set({ alertSound: v })} />
            </Row>
            <Row title={tr("Игнорируемые плееры")} sub={tr("Через запятую (например: chrome, telegram)")}>
              <input
                className="field w-56"
                value={s.mediaIgnored.join(", ")}
                onChange={(e) => set({ mediaIgnored: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })}
              />
            </Row>
          </>
        )}

        {page === "widgets" && (
          <>
            <Row title={tr("Модуль медиа")}><Toggle on={s.moduleMedia} set={(b) => set({ moduleMedia: b })} /></Row>
            <Row title={tr("Модуль Полки")}><Toggle on={s.moduleShelf} set={(b) => set({ moduleShelf: b })} /></Row>
            <Row title={tr("Модуль Лаунчера")}><Toggle on={s.moduleLauncher} set={(b) => set({ moduleLauncher: b })} /></Row>
            <Row title={tr("Модуль Погоды")}><Toggle on={s.moduleWeather} set={(b) => set({ moduleWeather: b })} /></Row>
            <Row title={tr("Модуль Управления")}><Toggle on={s.moduleControls} set={(b) => set({ moduleControls: b })} /></Row>
            <WidgetOrder s={s} set={set}/>
          </>
        )}

        {page === "clipboard" && (
          <>
            <Row title={tr("Вставлять по клику на запись")}><Toggle on={s.pasteOnClick} set={(b) => set({ pasteOnClick: b })} /></Row>
            <Row title={tr("Лимит истории")} sub={`${s.clipLimit}${tr(" записей")}`}>
              <input type="range" className="w-40" min={20} max={500} step={10} value={s.clipLimit} onChange={(e) => set({ clipLimit: Number(e.target.value) })} />
            </Row>
            <Row title={tr("Исключённые приложения")} sub={tr("Через запятую (например: keePass, mybank.exe)")}>
              <input className="field w-56" value={s.clipExcludedApps.join(", ")} onChange={(e) => set({ clipExcludedApps: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
            </Row>
            <Row title={tr("Шаблон поиска в палитре")} sub={tr("Используйте %s вместо запроса")}>
              <input className="field w-64" placeholder="https://www.google.com/search?q=%s" value={s.searchUrl} onChange={(e) => set({ searchUrl: e.target.value })} />
            </Row>
            <Row title={tr("Папка для скриншотов")} sub={tr("По умолчанию: Изображения\\Island")}>
              <input className="field w-64" placeholder={tr("По умолчанию")} value={s.screenshotDir} onChange={(e) => set({ screenshotDir: e.target.value })} />
            </Row>
          </>
        )}

        {page === "ai" && (
          <>
            <Row title={tr("Сочетание клавиш для мини-окна чата")} sub={tr("Открывает плавающее окно «Чем помочь?» поверх всех окон")}>
              <HotkeyInput value={String(s.hotkeyChat || "")} onChange={(v) => set({ hotkeyChat: v })} />
              <button onClick={() => call("open_chat_mini")} className="tile-btn h-8 px-3 text-[12px] text-ink-2 hover:text-ink">
                {tr("Открыть")}
              </button>
            </Row>
            <Row title={tr("Режим работы ИИ")} sub={tr("API-ключ или вход в личный аккаунт через внутренний браузер")}>
              <Seg
                value={s.aiMode || "api"}
                options={[
                  ["api", tr("API-ключ")],
                  ["auth", tr("Авторизация")],
                ]}
                set={(v) => set({ aiMode: v })}
              />
            </Row>
            {(s.aiMode || "api") === "auth" ? (
              <div className="mt-3 flex flex-col gap-3">
                <Row title={tr("Активная нейросеть")} sub={tr("Можно переключать и прямо в шапке чата")}>
                  <select className="field w-44" value={s.webaiProvider || "gemini"} onChange={(e) => set({ webaiProvider: e.target.value as any })}>
                    <option value="gemini">Gemini</option>
                    <option value="chatgpt">ChatGPT</option>
                    <option value="claude">Claude</option>
                    <option value="deepseek">DeepSeek</option>
                  </select>
                  <button
                    onClick={() => ["gemini", "chatgpt", "claude", "deepseek"].forEach((id) => call("webai_check_auth", { provider: id }))}
                    className="tile-btn h-8 px-3 text-[12px] text-ink-2 hover:text-ink"
                  >
                    {tr("Проверить все")}
                  </button>
                </Row>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  {[
                    ["gemini", "Gemini"],
                    ["chatgpt", "ChatGPT"],
                    ["claude", "Claude"],
                    ["deepseek", "DeepSeek"],
                  ].map(([id, label]) => {
                    const st = authMap[id];
                    return (
                      <div key={id} className={`tile p-3 flex flex-col gap-2 ${s.webaiProvider === id ? "ring-1 ring-accent" : ""}`}>
                        <div className="flex items-center justify-between">
                          <div className="text-[13.5px] font-medium">{label}</div>
                          <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${st?.signedIn ? "bg-ok/15 text-ok" : "bg-white/10 text-ink-3"}`}>
                            {st ? (st.signedIn ? tr("✓ Авторизован") : st.status || tr("Не вошёл")) : tr("Не проверено")}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              set({ webaiProvider: id as any });
                              call("webai_login", { provider: id });
                            }}
                            className="press flex-1 h-7 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent text-[11.5px] font-medium"
                          >
                            {tr("Войти / сменить аккаунт")}
                          </button>
                          <button
                            onClick={() => call("webai_check_auth", { provider: id })}
                            className="press h-7 px-2.5 rounded-lg bg-tile-hover text-[11.5px] text-ink-2 hover:text-ink"
                          >
                            {tr("Проверить")}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5 my-3">
                  {AI_PRESETS.map((p) => (
                    <button key={p.name} onClick={() => set({ aiBaseUrl: p.url, aiModel: p.model })} className={`tile-btn h-8 px-3 text-[12px] ${s.aiBaseUrl === p.url ? "ring-1 ring-accent text-ink" : "text-ink-2"}`}>
                      {p.name}
                    </button>
                  ))}
                </div>
                <Row title="Base URL" sub={tr("OpenAI-совместимый адрес, либо cli:claude / cli:codex")}>
                  <input className="field w-72 font-mono text-[12px]" value={s.aiBaseUrl} onChange={(e) => set({ aiBaseUrl: e.target.value })} />
                </Row>
                <Row title={tr("API-ключ")}>
                  <input type="password" className="field w-72 font-mono text-[12px]" placeholder="sk-…" value={s.aiKey} onChange={(e) => set({ aiKey: e.target.value })} />
                </Row>
                <Row title={tr("Модель")}>
                  <input className="field w-72 font-mono text-[12px]" value={s.aiModel} onChange={(e) => set({ aiModel: e.target.value })} />
                </Row>
                <Row title={tr("Прокси (опционально)")} sub={tr("http://127.0.0.1:7890 или socks5://…")}>
                  <input className="field w-72 font-mono text-[12px]" value={s.aiProxy} onChange={(e) => set({ aiProxy: e.target.value })} />
                </Row>
              </>
            )}
          </>
        )}

        {page === "weather" && (
          <>
            <Row title={tr("Показывать погоду в пилюле")}><Toggle on={s.showWeather} set={(b) => set({ showWeather: b })} /></Row>
            <Row title={tr("Единицы измерения")}>
              <Seg value={s.weatherUnits} options={[["metric", tr("°C, м/с, мм")], ["imperial", "°F, mph, inHg"]]} set={(v) => set({ weatherUnits: v })} />
            </Row>
            <Row title={tr("Текущий город")} sub={tr("Выбирается во вкладке «Погода» внутри острова")}>
              <span className="text-[13px] text-ink-2">{s.weatherCity || tr("Не выбран")}</span>
            </Row>
          </>
        )}

        {page === "hotkeys" && (
          <>
            {HOTKEYS.map(([key, label]) => (
              <Row key={key} title={label}>
                <HotkeyInput value={String(s[key] || "")} onChange={(v) => set({ [key]: v } as any)} />
              </Row>
            ))}
          </>
        )}

        {page === "about" && (
          <div className="flex flex-col gap-3">
            <div className="tile p-5 flex flex-col gap-2 text-[13px] text-ink-2">
              <div className="flex items-baseline gap-2">
                <span className="text-[20px] font-semibold text-ink">Northline</span>
                <span className="text-[11.5px] px-2 py-0.5 rounded-full bg-accent/20 text-accent font-semibold">v{version}</span>
              </div>
              <div>{tr("Быстрый и кастомизируемый динамический остров для Windows на стеке Rust + Tauri v2 + React 19 + Tailwind CSS v4 + Motion + SQLite.")}</div>
              <div className="text-ok font-medium mt-1">{tr("Независимый открытый проект — все функции разблокированы по умолчанию.")}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => call("quit")}
                className="press h-10 px-5 rounded-xl bg-danger/15 hover:bg-danger/25 text-danger text-[13px] font-semibold"
              >
                {tr("Выйти из Northline")}
              </button>
              <button
                onClick={() => call("island_wake")}
                className="press h-10 px-4 rounded-xl bg-tile hover:bg-tile-hover text-ink text-[13px]"
              >
                {tr("Показать / разбудить остров")}
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </main>
    </div>
  );
}
