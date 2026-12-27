import { orderedLines, uniqueLines, cleanLines } from "../lines";
import { tr, locale } from "../i18n";
import { useEffect, useState } from "react";
import { ClipboardPaste, Copy, RotateCcw, Sparkles, Square } from "lucide-react";
import { useIsland, st } from "../store";
import { call, on } from "../ipc";
import { b64dec, b64enc, swapLayout, translit } from "../util";

const AI_ACTIONS: { id: string; name: string; prompt: string }[] = [
  { id: "translate", name: tr("Перевести"), prompt: tr("Переведи текст: если он на русском — на английский, если на другом языке — на русский. Сохрани тон и разметку. Верни только перевод.") },
  { id: "fix", name: tr("Исправить"), prompt: tr("Исправь орфографию, пунктуацию и явные опечатки, не меняя смысл и стиль. Верни только исправленный текст.") },
  { id: "shorter", name: tr("Короче"), prompt: tr("Сократи текст примерно вдвое, сохранив главную мысль. Верни только результат.") },
  { id: "explain", name: tr("Объяснить"), prompt: tr("Объясни суть этого текста простыми словами, коротко.") },
  { id: "reply", name: tr("Ответить"), prompt: tr("Напиши короткий, вежливый и естественный ответ на это сообщение. Верни только текст ответа.") },
  { id: "politer", name: tr("Вежливее"), prompt: tr("Переформулируй текст мягче и вежливее, сохранив смысл. Верни только результат.") },
];

export function TextTab() {
  const draft = useIsland((x) => x.textDraft);
  const [text, setText] = useState(draft ?? "");
  const [orig, setOrig] = useState<string | null>(null);
  const [mode, setMode] = useState<"tools" | "ai">("tools");
  const [custom, setCustom] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (draft !== null) {
      setText(draft);
      setOrig(draft);
      st().set({ textDraft: null });
    }
  }, [draft]);

  useEffect(() => {
    if (!busyId) return;
    let first = true;
    const u1 = on<{ id: string; delta: string }>("ai:chunk", (p) => {
      if (p.id !== busyId) return;
      if (first) {
        first = false;
        setText(p.delta);
      } else {
        setText((prev) => prev + p.delta);
      }
    });
    const u2 = on<{ id: string; error?: string }>("ai:done", (p) => {
      if (p.id !== busyId) return;
      setBusyId(null);
      if (p.error) setErr(p.error);
      else {
        setText((cur) => {
          if (cur) {
            call("clip_set_text", { text: cur });
            st().showPeek({ kind: "done", text: tr("Готово и скопировано") });
          }
          return cur;
        });
      }
    });
    return () => {
      u1();
      u2();
    };
  }, [busyId]);

  const runAi = (system: string) => {
    if (!text.trim() || busyId) return;
    setErr("");
    setOrig((o) => o ?? text);
    const id = `txt-${Date.now()}`;
    setBusyId(id);
    call("ai_chat", { id, system, messages: [{ role: "user", content: text }] });
  };

  useEffect(() => {
    const h = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const a = AI_ACTIONS.find((x) => x.id === id);
      if (a) {
        setMode("ai");
        runAi(a.prompt);
      }
    };
    window.addEventListener("text-ai", h);
    return () => window.removeEventListener("text-ai", h);
  });

  const apply = (fn: (s: string) => string) => {
    if (!text) return;
    try {
      setErr("");
      setOrig((o) => o ?? text);
      const res = fn(text);
      setText(res);
      call("clip_set_text", { text: res });
      st().showPeek({ kind: "done", text: tr("Скопировано") });
    } catch (e: any) {
      setErr(String(e?.message || e));
    }
  };

  const tools: [string, () => void][] = [
    [tr("Раскладка"), () => apply(swapLayout)],
    [tr("ВЕРХНИЙ"), () => apply((x) => x.toLocaleUpperCase())],
    [tr("нижний"), () => apply((x) => x.toLocaleLowerCase())],
    [tr("Каждое Слово"), () => apply((x) => x.toLocaleLowerCase().replace(/(^|\s|["«(])(\p{L})/gu, (_, p, c) => p + c.toLocaleUpperCase()))],
    [tr("Предложение"), () => apply((x) => x.toLocaleLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, p, c) => p + c.toLocaleUpperCase()))],
    [tr("Транслит"), () => apply(translit)],
    [tr("Убрать переносы"), () => apply((x) => x.replace(/-\r?\n/g, "").replace(/\r?\n+/g, " "))],
    [tr("Лишние пробелы"), () => apply((x) => x.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim())],
    [tr("Без повторов"), () => apply(uniqueLines)],
    [tr("По алфавиту"), () => apply(v=>orderedLines(v,locale))],
    [tr("Непустые строки"), () => apply(cleanLines)],
    [tr("JSON красиво"), () => apply((x) => JSON.stringify(JSON.parse(x), null, 2))],
    [tr("JSON в строку"), () => apply((x) => JSON.stringify(JSON.parse(x)))],
    ["→ Base64", () => apply(b64enc)],
    ["Base64 →", () => apply(b64dec)],
    ["→ URL", () => apply(encodeURIComponent)],
    ["URL →", () => apply(decodeURIComponent)],
  ];

  const chars = text.length;
  const noSp = text.replace(/\s/g, "").length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;

  return (
    <div className="h-full grid grid-cols-[1fr_262px] gap-3 min-h-0">
      <div className="flex flex-col gap-2 min-h-0">
        <textarea
          className="field flex-1 resize-none scroll-thin leading-relaxed text-[13px]"
          placeholder={tr("Вставьте или напишите текст…")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex items-center justify-between text-[11px] text-ink-3 px-0.5">
          <span className="tabular">
            {chars} {tr("симв. ·")} {noSp} {tr("без пробелов ·")} {words} {tr("слов ·")} {lines} {tr("строк")}
          </span>
          <div className="flex items-center gap-1">
            {orig !== null && (
              <button
                title={tr("Откатить исходный текст")}
                className="press h-6 px-2 rounded-md hover:bg-tile flex items-center gap-1 text-ink-2"
                onClick={() => {
                  setText(orig);
                  setOrig(null);
                  setErr("");
                }}
              >
                <RotateCcw size={12} />{tr("Откатить")}
              </button>
            )}
            <button
              title={tr("Взять из буфера")}
              className="press h-6 px-2 rounded-md hover:bg-tile flex items-center gap-1 text-ink-2"
              onClick={async () => {
                const t = await call<string>("clip_current_text");
                if (t) {
                  setOrig(null);
                  setText(t);
                }
              }}
            >
              <ClipboardPaste size={12} />{tr("Из буфера")}
            </button>
            <button
              title={tr("Скопировать")}
              className="press h-6 px-2 rounded-md bg-tile hover:bg-tile-hover flex items-center gap-1 text-ink"
              onClick={() => {
                if (!text) return;
                call("clip_set_text", { text });
                st().showPeek({ kind: "done", text: tr("Скопировано") });
              }}
            >
              <Copy size={12} />{tr("Копировать")}
            </button>
          </div>
        </div>
        {err && <div className="text-[11px] text-danger truncate">{err}</div>}
      </div>
      <div className="flex flex-col gap-2 min-h-0">
        <div className="flex bg-tile rounded-full p-0.5 shrink-0">
          {(["tools", "ai"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`press flex-1 h-7 rounded-full text-[12px] font-medium flex items-center justify-center gap-1 ${mode === m ? "bg-tile-hover text-ink" : "text-ink-3"}`}
            >
              {m === "ai" && <Sparkles size={12} />}
              {m === "tools" ? tr("Инструменты") : tr("ИИ")}
            </button>
          ))}
        </div>
        {mode === "tools" ? (
          <div className="flex-1 overflow-y-auto scroll-thin grid grid-cols-2 gap-1.5 content-start pr-0.5">
            {tools.map(([label, fn]) => (
              <button key={label} onClick={fn} className="tile-btn h-8 px-2 text-[12px] text-ink-2 hover:text-ink truncate">
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-2 min-h-0">
            <div className="grid grid-cols-2 gap-1.5">
              {AI_ACTIONS.map((a) => (
                <button
                  key={a.id}
                  disabled={!!busyId || !text.trim()}
                  onClick={() => runAi(a.prompt)}
                  className="tile-btn h-9 px-2 text-[12px] text-ink-2 hover:text-ink disabled:opacity-40"
                >
                  {a.name}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 mt-auto">
              <input
                className="field flex-1 text-[12px]"
                placeholder={tr("Своя команда, Enter…")}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && custom.trim()) {
                    runAi(`${custom.trim()}${tr(". Верни только результат, без пояснений.")}`);
                    setCustom("");
                  }
                }}
              />
              {busyId && (
                <button
                  title={tr("Остановить")}
                  onClick={() => call("ai_stop", { id: busyId })}
                  className="press w-8 h-8 rounded-lg bg-danger/20 text-danger flex items-center justify-center shrink-0"
                >
                  <Square size={12} fill="currentColor" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
