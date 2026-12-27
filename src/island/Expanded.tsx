import { tr, locale } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clipboard, CloudSun, Home as HomeIcon, MessageCircle, NotebookPen, Package, Palette as PaletteIcon, Pin, Settings as Gear, SlidersHorizontal, Timer as TimerIcon, Type, Mic, MicOff } from "lucide-react";
import { useIsland, st, type Tab } from "../store";
import { BORDER_GLOWS, SKINS } from "../defaults";
import { BlinStack, FryingPan, Snowman } from "./Festive";
import { resolveHoliday } from "../holiday";
import { call } from "../ipc";
import { SkyIcon } from "./Pill";
import { Home } from "../tabs/Home";
import { ClipboardTab } from "../tabs/Clipboard";
import { ShelfTab } from "../tabs/Shelf";
import { TextTab } from "../tabs/Text";
import { ChatTab } from "../tabs/Chat";
import { NoteTab } from "../tabs/Note";
import { TimerTab } from "../tabs/Timer";
import { WeatherTab } from "../tabs/Weather";
import { ControlsTab } from "../tabs/Controls";

export const TABS: { id: Tab; name: string; icon: any; module?: string }[] = [
  { id: "home", name: tr("Главная"), icon: HomeIcon },
  { id: "clipboard", name: tr("Буфер"), icon: Clipboard },
  { id: "shelf", name: tr("Полка"), icon: Package, module: "moduleShelf" },
  { id: "text", name: tr("Текст"), icon: Type },
  { id: "chat", name: tr("Чат"), icon: MessageCircle },
  { id: "timer", name: tr("Таймер"), icon: TimerIcon },
  { id: "note", name: tr("Заметка"), icon: NotebookPen },
  { id: "weather", name: tr("Погода"), icon: CloudSun, module: "moduleWeather" },
  { id: "controls", name: tr("Управление"), icon: SlidersHorizontal, module: "moduleControls" },
];

function MicChip() {
  const [muted, setMuted] = useState<boolean | null>(null);
  const request = useRef(0);
  const busy = useRef(false);
  useEffect(() => {
    const update = async () => {
      if (busy.current) return;
      const seq = ++request.current;
      const value = await call<boolean | null>("mic_status");
      if (seq === request.current) setMuted(value);
    };
    update();
    const timer = setInterval(update, 1500);
    return () => { ++request.current; clearInterval(timer); };
  }, []);
  return (
    <button
      aria-pressed={muted ?? undefined} title={muted == null ? tr("Состояние микрофона неизвестно") : muted ? tr("Включить микрофон") : tr("Выключить микрофон во всей системе")}
      className={`press h-8 rounded-full text-[11px] font-medium flex items-center gap-1 ${muted ? "bg-red-400/20 text-red-300 px-2.5" : "text-ink-3 hover:text-ink hover:bg-tile w-8 justify-center"}`}
      onClick={async () => {
        if (busy.current) return;
        busy.current = true;
        ++request.current;
        setMuted(await call<boolean | null>("mic_toggle"));
        busy.current = false;
      }}
    >
      {muted == null ? "?" : muted ? <MicOff size={14} /> : <Mic size={15} />}
      {muted && tr("выкл")}
    </button>
  );
}

export function Expanded() {
  const tab = useIsland((x) => x.tab);
  const s = useIsland((x) => x.s);
  const shelf = useIsland((x) => x.shelf);
  const pinned = useIsland((x) => x.pinned);
  const weather = useIsland((x) => x.weather);
  const set = useIsland((x) => x.set);
  const rank = (id:string) => s.tabOrder.includes(id) ? s.tabOrder.indexOf(id) : TABS.length;
  const tabs = [...TABS].sort((a,b)=>rank(a.id)-rank(b.id)).filter((t) => !s.tabsHidden.includes(t.id) && (!t.module || (s as any)[t.module] !== false));
  const scroller = useRef<HTMLDivElement>(null);
  const [skinMenu, setSkinMenu] = useState(false);

  const toggleSkinMenu = () => {
    const next = !skinMenu;
    setSkinMenu(next);
    set({ holdOpen: next ? 1 : 0 });
  };
  useEffect(() => () => set({ holdOpen: 0 }), [set]);

  return (
    <div className="h-full flex flex-col">
      <div className="h-[56px] shrink-0 flex items-center justify-between px-5">
        <div ref={scroller} className="flex items-center gap-1 overflow-x-auto scroll-x-hide">
          {tabs.map((t) => {
            const active = t.id === tab;
            const Icon = t.icon;
            return (
              <button
                key={t.id} title={t.name} aria-label={t.name} aria-pressed={active}
                onClick={() => set({ tab: t.id })}
                className={`press h-8 rounded-full flex items-center gap-1.5 text-[12.5px] font-medium transition-colors ${active ? "bg-white/12 text-ink px-3" : "text-ink-3 hover:text-ink-2 hover:bg-tile px-2.5"}`}
                style={active ? { background: "color-mix(in srgb, var(--ink) 12%, transparent)" } : undefined}
              >
                <Icon size={15} />
                {active && <span className="tab-name whitespace-nowrap">{t.name}</span>}
                {t.id === "shelf" && shelf.length > 0 && <span className="text-[10px] rounded-full px-1.5 tabular" style={{ background: "color-mix(in srgb, var(--ink) 15%, transparent)" }}>{shelf.length}</span>}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1 shrink-0 pl-2">
          {resolveHoliday(s.holidaySchedule, s.holidayMode, new Date(), s.holidayRegion, s.holidayRegional) === "newyear" && (
            <div title={tr("С Новым годом!")} className="mr-0.5 flex items-center"><Snowman size={24} /></div>
          )}
          {resolveHoliday(s.holidaySchedule, s.holidayMode, new Date(), s.holidayRegion, s.holidayRegional) === "maslenitsa" && (
            <div title={tr("С Масленицей! Блинчик жарится и переворачивается")} className="mr-0.5 flex items-center"><FryingPan size={24} /></div>
          )}
          {s.moduleWeather && weather?.now && (
            <button
              title={s.weatherCity || tr("Погода")}
              onClick={() => set({ tab: "weather" })}
              className="press h-7 px-2 rounded-full bg-tile hover:bg-tile-hover flex items-center gap-1 text-[11.5px] font-medium tabular text-ink"
            >
              <SkyIcon sky={weather.now.sky} night={weather.now.night} size={14} />
              {Math.round(weather.now.temp)}°
            </button>
          )}
          <MicChip />
          <button
            title={tr("Стиль острова (Liquid Glass, Переливы)")}
            onClick={toggleSkinMenu}
            className={`press w-8 h-8 rounded-full flex items-center justify-center ${skinMenu || s.skin !== "oled" ? "text-accent bg-tile" : "text-ink-3 hover:text-ink hover:bg-tile"}`}
          >
            <PaletteIcon size={15} />
          </button>
          <button
            title={tr("Закрепить")}
            onClick={() => set({ pinned: !pinned })}
            className={`press w-8 h-8 rounded-full flex items-center justify-center ${pinned ? "text-accent bg-tile" : "text-ink-3 hover:text-ink hover:bg-tile"}`}
          >
            <Pin size={15} style={{ transform: pinned ? "rotate(-45deg)" : "none", transition: "transform 260ms cubic-bezier(0.3, 1.5, 0.5, 1)" }} />
          </button>
          <button title={tr("Настройки")} onClick={() => { call("open_settings"); st().close(); }} className="press w-8 h-8 rounded-full flex items-center justify-center text-ink-3 hover:text-ink hover:bg-tile">
            <Gear size={15} />
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 px-5 pb-5 relative">
        {skinMenu && (
          <div className="ctx-menu on-dark absolute right-5 top-0 z-40 p-3 w-[340px] max-h-full overflow-y-auto scroll-thin flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold">{tr("Стиль острова")}</span>
              <button className="text-[11px] text-ink-3 hover:text-ink" onClick={toggleSkinMenu}>{tr("Готово")}</button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SKINS.map((sk) => (
                <button
                  key={sk.id}
                  onClick={() => st().setS({ skin: sk.id })}
                  className={`press rounded-xl p-2 text-left flex items-center gap-2 bg-white/[0.06] hover:bg-white/[0.12] ${s.skin === sk.id ? "ring-1.5 ring-accent" : ""}`}
                >
                  <span className="w-5 h-5 rounded-full shrink-0 border border-white/25" style={{ background: sk.preview }} />
                  <span className="text-[11.5px] font-medium truncate">{sk.name}</span>
                </button>
              ))}
            </div>
            <div className="text-[11px] text-ink-3">{tr("Перелив канта")}</div>
            <div className="flex flex-wrap gap-1">
              {BORDER_GLOWS.map((g) => (
                <button
                  key={g.id}
                  onClick={() => st().setS({ borderGlow: g.id })}
                  className={`press h-6 px-2 rounded-full text-[11px] ${s.borderGlow === g.id ? "bg-accent text-black font-semibold" : "bg-white/[0.07] text-ink-2 hover:bg-white/[0.13]"}`}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            className="h-full"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] } }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.08 } }}
          >
            {tab === "home" && <Home />}
            {tab === "clipboard" && <ClipboardTab />}
            {tab === "shelf" && <ShelfTab />}
            {tab === "text" && <TextTab />}
            {tab === "chat" && <ChatTab />}
            {tab === "timer" && <TimerTab />}
            {tab === "note" && <NoteTab />}
            {tab === "weather" && <WeatherTab />}
            {tab === "controls" && <ControlsTab />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
