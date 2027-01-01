import { tr, locale } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { Star, AppWindow, Calculator, Command, CornerDownLeft, FileText, Globe, Sparkles, Terminal } from "lucide-react";
import { useIsland, st } from "../store";
import { call, fmtTime, kv, on } from "../ipc";
import { quickTimer } from "../quickTimer";
import { calc, fuzzy, swapLayout } from "../util";

interface Item {
  id: string;
  kind: "cmd" | "favorite" | "app" | "recent" | "calc" | "shell" | "web" | "ai";
  name: string;
  sub?: string;
  path?: string;
  run: (opts?: { admin?: boolean; reveal?: boolean }) => void;
}

const BUILTINS = (): Item[] => [
  { id: "c-area", kind: "cmd", name: tr("Скриншот области"), sub: tr("Инструмент"), run: () => { st().close(); call("capture_start", { mode: "area" }); } },
  { id: "c-scr", kind: "cmd", name: tr("Скриншот экрана"), sub: tr("Инструмент"), run: () => { st().close(); call("capture_start", { mode: "screen" }); } },
  { id: "c-ocr", kind: "cmd", name: tr("Распознать текст с экрана (OCR)"), sub: tr("Инструмент"), run: () => { st().close(); call("capture_start", { mode: "ocr" }); } },
  { id: "c-qr", kind: "cmd", name: tr("Прочитать QR с экрана"), sub: tr("Инструмент"), run: () => { st().close(); call("capture_start", { mode: "qr" }); } },
  { id: "c-col", kind: "cmd", name: tr("Пипетка (цвет экрана)"), sub: tr("Инструмент"), run: () => { st().close(); call("capture_start", { mode: "color" }); } },
  { id: "c-plain", kind: "cmd", name: tr("Вставить без форматирования"), sub: tr("Буфер"), run: () => { st().close(); call("paste_plain"); } },
  { id: "c-mic", kind: "cmd", name: tr("Включить / выключить микрофон"), sub: tr("Звук"), run: async () => { const m = await call<boolean>("mic_toggle"); st().close(); st().showPeek(m == null ? { kind: "done", text: tr("Микрофон недоступен") } : { kind: "micMuted", muted: m }); } },
  { id: "c-mute", kind: "cmd", name: tr("Без звука (Mute)"), sub: tr("Звук"), run: () => { call("volume_mute"); st().close(); } },
  { id: "c-home", kind: "cmd", name: tr("Главная"), sub: tr("Вкладка"), run: () => st().open("hotkey", "home") },
  { id: "c-clip", kind: "cmd", name: tr("История буфера"), sub: tr("Вкладка"), run: () => st().open("hotkey", "clipboard") },
  { id: "c-shelf", kind: "cmd", name: tr("Полка файлов"), sub: tr("Вкладка"), run: () => st().open("hotkey", "shelf") },
  { id: "c-text", kind: "cmd", name: tr("Текст-тулзы"), sub: tr("Вкладка"), run: () => st().open("hotkey", "text") },
  { id: "c-chat", kind: "cmd", name: tr("Чат с ИИ"), sub: tr("Вкладка"), run: () => st().open("hotkey", "chat") },
  { id: "c-timer", kind: "cmd", name: tr("Таймер"), sub: tr("Вкладка"), run: () => st().open("hotkey", "timer") },
  { id: "c-note", kind: "cmd", name: tr("Заметка и таймер"), sub: tr("Вкладка"), run: () => st().open("hotkey", "note") },
  { id: "c-weather", kind: "cmd", name: tr("Погода"), sub: tr("Вкладка"), run: () => st().open("hotkey", "weather") },
  { id: "c-ctrl", kind: "cmd", name: tr("Центр управления"), sub: tr("Вкладка"), run: () => st().open("hotkey", "controls") },
  { id: "c-theme", kind: "cmd", name: tr("Переключить тему острова"), sub: tr("Вид"), run: () => { const cur = st().s.theme; st().setS({ theme: cur === "light" ? "dark" : "light" }); st().close(); } },
  { id: "c-style", kind: "cmd", name: tr("Переключить стиль (вырез / капсула)"), sub: tr("Вид"), run: () => { const cur = st().s.style; st().setS({ style: cur === "notch" ? "capsule" : "notch" }); st().close(); } },
  { id: "c-skin-glass", kind: "cmd", name: tr("Материал: Liquid Glass (iOS)"), sub: tr("Вид"), run: () => { st().setS({ skin: "liquid-glass" }); st().close(); } },
  { id: "c-skin-siri", kind: "cmd", name: tr("Материал: Apple Intelligence (перелив)"), sub: tr("Вид"), run: () => { st().setS({ skin: "siri-ai", borderGlow: "rainbow" }); st().close(); } },
  { id: "c-skin-irid", kind: "cmd", name: tr("Материал: Переливной перламутр"), sub: tr("Вид"), run: () => { st().setS({ skin: "iridescent" }); st().close(); } },
  { id: "c-skin-aurora", kind: "cmd", name: tr("Материал: Северное сияние"), sub: tr("Вид"), run: () => { st().setS({ skin: "aurora", borderGlow: "aurora-rim" }); st().close(); } },
  { id: "c-skin-ice", kind: "cmd", name: tr("Материал: Морозный кристалл"), sub: tr("Вид"), run: () => { st().setS({ skin: "frosted-ice" }); st().close(); } },
  { id: "c-skin-oled", kind: "cmd", name: tr("Материал: Классический OLED"), sub: tr("Вид"), run: () => { st().setS({ skin: "oled", borderGlow: "none" }); st().close(); } },
  { id: "c-liquid", kind: "cmd", name: tr("Жидкий остров"), sub: tr("Персонаж"), run: () => { st().setS({ character: "liquid" }); st().close(); } },
  { id: "c-gemini", kind: "cmd", name: tr("Персонаж: Gemini (звезда)"), sub: tr("Персонаж"), run: () => { st().setS({ character: "gemini" }); st().close(); } },
  { id: "c-eyes", kind: "cmd", name: tr("Персонаж: Глазки"), sub: tr("Персонаж"), run: () => { st().setS({ character: "eyes" }); st().close(); } },
  { id: "c-through", kind: "cmd", name: tr("Сквозной режим"), sub: tr("Остров"), run: () => { st().setS({ through: !st().s.through }); st().close(); } },
  { id: "c-hide", kind: "cmd", name: tr("Автоскрытие"), sub: tr("Остров"), run: () => { st().setS({ autoHide: !st().s.autoHide }); st().close(); } },
  { id: "c-set", kind: "cmd", name: tr("Настройки Island"), sub: tr("Остров"), run: () => { st().close(); call("open_settings"); } },
  { id: "c-lock", kind: "cmd", name: tr("Заблокировать ПК"), sub: tr("Питание"), run: () => { st().close(); call("power_action", { action: "lock" }); } },
  { id: "c-sleep", kind: "cmd", name: tr("Спящий режим"), sub: tr("Питание"), run: () => { st().close(); call("power_action", { action: "sleep" }); } },
  { id: "c-taskmgr", kind: "cmd", name: tr("Диспетчер задач"), sub: tr("Система"), run: () => { st().close(); call("open_task_manager"); } },
];

export function Palette({ onHeight }: { onHeight: (rows: number, ai: boolean) => void }) {
  const s = useIsland((x) => x.s);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const launcher = useIsland(x => x.launcher);
  const timerActive = useIsland(x => x.timer?.running === true);
  function toggleFavorite(path: string, name: string) {
    const list = st().launcher;
    if (list.some(x => x.target === path)) {
      useIsland.setState({ launcher: list.filter(x => x.target !== path) });
    } else {
      const id = crypto.randomUUID();
      useIsland.setState({ launcher: [{ id, target: path, name, kind: "app" }, ...list] });
      call<string>("file_icon", { path }).then(icon => {
        if (icon) useIsland.setState({ launcher: st().launcher.map(x => x.id === id ? {...x, icon} : x) });
      });
    }
    st().saveLauncher();
  }
  const [apps, setApps] = useState<{ name: string; path: string }[]>([]);
  const [recent, setRecent] = useState<{ name: string; path: string }[]>([]);
  const [aiMode, setAiMode] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiId, setAiId] = useState<string | null>(null);

  useEffect(() => {
    call<any[]>("palette_apps").then((a) => setApps(a || []));
    call<any[]>("palette_recent").then((r) => setRecent(r || []));
  }, []);

  useEffect(() => {
    if (!aiId) return;
    const u1 = on<{ id: string; delta: string }>("ai:chunk", (p) => {
      if (p.id === aiId) setAiText((t) => t + p.delta);
    });
    const u2 = on<{ id: string; error?: string }>("ai:done", (p) => {
      if (p.id === aiId) {
        if (p.error) setAiText((t) => t || `${tr("Ошибка: ")}${p.error}`);
        setAiId(null);
      }
    });
    return () => {
      u1();
      u2();
    };
  }, [aiId]);

  const items = useMemo<Item[]>(() => {
    const raw = q.trim();
    if (raw.startsWith(">")) {
      const cmd = raw.slice(1).trim();
      return cmd
        ? [{ id: "sh", kind: "shell", name: cmd, sub: tr("Выполнить в cmd (Ctrl+Shift+Enter — админ)"), run: (o) => { st().close(); call("run_shell", { cmd, admin: !!o?.admin }); } }]
        : [];
    }
    const out: { score: number; item: Item }[] = [];
    const c = raw ? calc(raw) : null;
    if (c !== null) {
      const str = String(Number(c.toFixed(8)));
      out.push({
        score: 999,
        item: {
          id: "calc",
          kind: "calc",
          name: `= ${str}`,
          sub: tr("Enter — скопировать результат"),
          run: () => {
            call("clip_set_text", { text: str });
            st().close();
            st().showPeek({ kind: "done", text: `${tr("Скопировано: ")}${str}` });
          },
        },
      });
    }
    const swapped = raw ? swapLayout(raw) : "";
    const scoreOf = (name: string) => {
      if (!raw) return 1;
      return Math.max(fuzzy(name, raw), swapped && swapped !== raw ? fuzzy(name, swapped) - 5 : -1);
    };
    const timerRequest = quickTimer(raw);
    if (timerRequest) {
      const { ms, label } = timerRequest;
      return [{
        id: "timer-command",
        kind: "cmd",
        name: timerActive ? tr("Открыть текущий таймер") : `${tr("Запустить таймер")} · ${fmtTime(ms)}${label ? ` · ${label}` : ""}`,
        run: () => {
          const island = st();
          if (!island.timer?.running) {
            const timer = { label, total: ms, endAt: Date.now() + ms, left: ms, running: true };
            island.set({ timer });
            void kv.set("timer", timer);
          }
          island.open("hotkey", "timer");
        },
      }];
    }
    const pinnedTargets = new Set(launcher.map((item) => item.target));
    for (const pinned of launcher) {
      const score = scoreOf(pinned.name);
      if (score <= 0) continue;
      out.push({
        score: score + 30,
        item: {
          id: "pinned-" + pinned.id,
          kind: "favorite",
          path: pinned.target,
          name: pinned.name,
          sub: tr("Закреплено"),
          run: (opts) => {
            st().close();
            const path = pinned.target;
            if (pinned.kind === "url") void call("open_url", { url: path });
            else if (opts?.reveal) void call("reveal_path", { path });
            else if (opts?.admin && pinned.kind === "app") void call("open_admin", { path });
            else void call("open_path", { path });
          },
        },
      });
    }
    for (const b of BUILTINS()) {
      const sc = scoreOf(b.name);
      if (sc > 0) out.push({ score: sc + (raw ? 10 : 5), item: b });
    }
    for (const a of apps) {
      if (pinnedTargets.has(a.path)) continue;
      const sc = scoreOf(a.name);
      if (sc > 0) {
        out.push({
          score: sc + 8,
          item: {
            id: "a-" + a.path,
            kind: "app",
            name: a.name,
            sub: tr("Приложение"),
            path: a.path,
            run: (o) => {
              st().close();
              if (o?.reveal) call("reveal_path", { path: a.path });
              else if (o?.admin) call("open_admin", { path: a.path });
              else call("open_path", { path: a.path });
            },
          },
        });
      }
    }
    if (raw) {
      for (const r of recent) {
        const sc = scoreOf(r.name);
        if (sc > 0) {
          out.push({
            score: sc,
            item: {
              id: "r-" + r.path,
              kind: "recent",
              name: r.name,
              sub: tr("Недавний файл"),
              path: r.path,
              run: (o) => {
                st().close();
                if (o?.reveal) call("reveal_path", { path: r.path });
                else call("open_path", { path: r.path });
              },
            },
          });
        }
      }
      out.push({
        score: 0.5,
        item: {
          id: "ai-ask",
          kind: "ai",
          name: `${tr("Спросить ИИ: ")}${raw}`,
          sub: tr("Alt+Enter — быстрый ответ здесь"),
          run: () => askAi(raw),
        },
      });
      const searchUrl =
        s.searchUrl
          ? s.searchUrl.replace("%s", encodeURIComponent(raw))
          : `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
      out.push({
        score: 0.1,
        item: {
          id: "web",
          kind: "web",
          name: `${tr("Найти в интернете: ")}${raw}`,
          sub: tr("Браузер"),
          run: () => {
            st().close();
            call("open_url", { url: searchUrl });
          },
        },
      });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 7).map((x) => x.item);
  }, [q, apps, launcher, recent, s.searchUrl, timerActive]);

  useEffect(() => {
    setIdx(0);
    onHeight(items.length, aiMode);
  }, [items.length, aiMode, onHeight]);

  const askAi = (prompt: string) => {
    if (!prompt.trim()) return;
    setAiMode(true);
    setAiText("");
    const id = `pal-${Date.now()}`;
    setAiId(id);
    call("ai_chat", { id, system: tr("Отвечай кратко, по делу, на русском языке."), messages: [{ role: "user", content: prompt }] });
  };

  const iconFor = (k: Item["kind"]) => {
    switch (k) {
      case "favorite": return <Star size={16} className="text-accent" />;
      case "app": return <AppWindow size={16} className="text-accent" />;
      case "recent": return <FileText size={16} className="text-ink-2" />;
      case "calc": return <Calculator size={16} className="text-ok" />;
      case "shell": return <Terminal size={16} className="text-timer" />;
      case "web": return <Globe size={16} className="text-rain" />;
      case "ai": return <Sparkles size={16} className="text-accent" />;
      default: return <Command size={16} className="text-ink-2" />;
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="h-[56px] shrink-0 flex items-center gap-3 px-4">
        <Command size={18} className="text-ink-3 shrink-0" />
        <input
          autoFocus
          className="flex-1 bg-transparent outline-none text-[16px] placeholder:text-ink-3"
          placeholder={tr("Приложение, команда или «таймер 5 мин»…")}
          value={q}
          onChange={(e) => {
            setIdx(0);
            setQ(e.target.value);
            if (aiMode) {
              if (aiId) call("ai_stop", { id: aiId });
              setAiMode(false);
              setAiId(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              if (aiId) call("ai_stop", { id: aiId });
              st().close();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setIdx((i) => Math.max(0, Math.min(items.length - 1, i + 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIdx((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && e.altKey && q.trim()) {
              e.preventDefault();
              askAi(q.trim());
            } else if (e.key === "Enter") {
              e.preventDefault();
              const it = items[idx];
              if (it) it.run({ admin: e.ctrlKey && e.shiftKey, reveal: e.ctrlKey && !e.shiftKey });
            }
          }}
        />
        <span className="text-[11px] text-ink-3 shrink-0">Esc</span>
      </div>

      {aiMode ? (
        <div className="flex-1 min-h-0 px-4 pb-4 flex flex-col gap-2">
          <div className="h-[1px] bg-white/10" />
          <div className="flex-1 overflow-y-auto scroll-thin text-[13px] leading-relaxed whitespace-pre-wrap" style={{ userSelect: "text" }}>
            {aiText || <span className="text-ink-3">{tr("Думаю…")}</span>}
          </div>
          <div className="flex justify-end gap-2">
            {aiText && (
              <button
                className="tile-btn h-7 px-3 text-[12px]"
                onClick={() => {
                  call("clip_set_text", { text: aiText });
                  st().close();
                  st().showPeek({ kind: "done", text: tr("Ответ скопирован") });
                }}
              >
                {tr("Копировать")}
              </button>
            )}
          </div>
        </div>
      ) : (
        items.length > 0 && (
          <div className="flex-1 px-2 pb-2 flex flex-col gap-0.5 overflow-hidden">
            {items.map((it, i) => (
              <div key={it.id} className="flex items-center gap-1">
              <button
                onMouseEnter={() => setIdx(i)}
                onClick={(e) => it.run({ admin: e.ctrlKey && e.shiftKey, reveal: e.ctrlKey && !e.shiftKey })}
                className={`h-[42px] flex-1 min-w-0 rounded-xl px-3 flex items-center gap-3 text-left transition-colors ${i === idx ? "bg-tile-hover text-ink" : "text-ink-2"}`}
              >
                {iconFor(it.kind)}
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium truncate">{it.name}</div>
                </div>
                {it.sub && <span className="text-[11px] text-ink-3 shrink-0">{it.sub}</span>}
                {i === idx && <CornerDownLeft size={13} className="text-ink-3 shrink-0" />}
              </button>
              {(it.kind === "app" || it.kind === "favorite") && it.path && (
                <button className="press p-2 rounded-xl hover:bg-tile-hover text-ink-2 aria-pressed:text-amber-400"
                  aria-pressed={launcher.some(x => x.target === it.path)}
                  title={launcher.some(x => x.target === it.path) ? tr("Убрать с главной") : tr("Закрепить на главной")}
                  onClick={() => toggleFavorite(it.path!, it.name)}>
                  <Star size={16} fill={launcher.some(x => x.target === it.path) ? "currentColor" : "none"} />
                </button>
              )}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
