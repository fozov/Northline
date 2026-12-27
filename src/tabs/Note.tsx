import { tr, locale } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { Bold, Italic, Strikethrough, Code, List, ListOrdered, CheckSquare, Heading2, Plus, X, Play, Pause, RotateCcw, Bell, Trash2 } from "lucide-react";
import { useIsland, st, type Reminder } from "../store";
import { kv } from "../ipc";
import { useNow, timerText } from "../island/Pill";
import { parseReminder, parseTimer } from "../util";

interface Folder {
  id: string;
  name: string;
  html: string;
}

const DEFAULT_FOLDERS: Folder[] = [{ id: "main", name: tr("Заметка"), html: "" }];

export function NoteTab() {
  const [folders, setFolders] = useState<Folder[]>(DEFAULT_FOLDERS);
  const [active, setActive] = useState("main");
  const editor = useRef<HTMLDivElement>(null);
  const timer = useIsland((x) => x.timer);
  const reminders = useIsland((x) => x.reminders);
  const now = useNow(250);
  const [tInput, setTInput] = useState("");
  const [rInput, setRInput] = useState("");

  useEffect(() => {
    kv.get<Folder[]>("note_folders").then((f) => {
      if (Array.isArray(f) && f.length) {
        setFolders(f);
        setActive(f[0].id);
        if (editor.current) editor.current.innerHTML = f[0].html || "";
      }
    });
  }, []);

  const cur = folders.find((f) => f.id === active) ?? folders[0];

  useEffect(() => {
    if (editor.current && editor.current.innerHTML !== (cur?.html || "")) {
      editor.current.innerHTML = cur?.html || "";
    }
  }, [active]);

  const saveFolders = (next: Folder[]) => {
    setFolders(next);
    kv.set("note_folders", next);
  };

  const onEdit = () => {
    if (!editor.current || !cur) return;
    const html = editor.current.innerHTML;
    const next = folders.map((f) => (f.id === cur.id ? { ...f, html } : f));
    saveFolders(next);
  };

  const exec = (cmd: string, val?: string) => {
    editor.current?.focus();
    document.execCommand(cmd, false, val);
    onEdit();
  };

  const addFolder = () => {
    if (folders.length >= 12) return;
    const id = `n-${Date.now()}`;
    const next = [...folders, { id, name: `${tr("Заметка ")}${folders.length + 1}`, html: "" }];
    saveFolders(next);
    setActive(id);
  };

  const delFolder = (id: string) => {
    if (folders.length <= 1) return;
    const next = folders.filter((f) => f.id !== id);
    saveFolders(next);
    if (active === id) setActive(next[0].id);
  };

  const startTimer = (ms: number, label = "") => {
    const t = { label, total: ms, endAt: Date.now() + ms, left: ms, running: true };
    st().set({ timer: t });
    kv.set("timer", t);
  };

  const toggleTimer = () => {
    if (!timer) return;
    const next = timer.running
      ? { ...timer, running: false, left: Math.max(0, timer.endAt - Date.now()) }
      : { ...timer, running: true, endAt: Date.now() + timer.left };
    st().set({ timer: next });
    kv.set("timer", next);
  };

  const clearTimer = () => {
    st().set({ timer: null });
    kv.set("timer", null);
  };

  const addReminder = () => {
    const p = parseReminder(rInput);
    if (!p) {
      st().showPeek({ kind: "error", title: tr("Не понял время"), text: tr("Например: через 20 минут позвонить, завтра в 9:00 отчёт") });
      return;
    }
    const r: Reminder = { id: crypto.randomUUID(), text: p.text, at: p.at, repeat: p.repeat };
    const next = [...reminders, r].sort((a, b) => a.at - b.at);
    st().set({ reminders: next });
    kv.set("reminders", next);
    setRInput("");
  };

  const delReminder = (id: string) => {
    const next = reminders.filter((x) => x.id !== id);
    st().set({ reminders: next });
    kv.set("reminders", next);
  };

  return (
    <div className="h-full grid grid-cols-[1fr_240px] gap-3 min-h-0">
      <div className="flex flex-col gap-2 min-h-0">
        <div className="flex items-center gap-1 overflow-x-auto scroll-x-hide shrink-0">
          {folders.map((f) => (
            <div
              key={f.id}
              onClick={() => setActive(f.id)}
              className={`group flex items-center gap-1 h-7 px-2.5 rounded-full text-[12px] cursor-pointer shrink-0 ${f.id === active ? "bg-tile-hover text-ink font-medium" : "text-ink-3 hover:bg-tile"}`}
              onDoubleClick={() => {
                const n = prompt(tr("Название заметки:"), f.name);
                if (n?.trim()) saveFolders(folders.map((x) => (x.id === f.id ? { ...x, name: n.trim() } : x)));
              }}
            >
              <span className="max-w-[100px] truncate">{f.name}</span>
              {folders.length > 1 && (
                <button className="opacity-0 group-hover:opacity-100 hover:text-danger" onClick={(e) => { e.stopPropagation(); delFolder(f.id); }}>
                  <X size={11} />
                </button>
              )}
            </div>
          ))}
          {folders.length < 12 && (
            <button onClick={addFolder} className="press w-7 h-7 rounded-full hover:bg-tile text-ink-3 hover:text-ink flex items-center justify-center shrink-0">
              <Plus size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 bg-tile rounded-lg p-1 shrink-0">
          {[
            [Heading2, () => exec("formatBlock", "h2"), tr("Заголовок")],
            [Bold, () => exec("bold"), tr("Жирный")],
            [Italic, () => exec("italic"), tr("Курсив")],
            [Strikethrough, () => exec("strikeThrough"), tr("Зачёркнутый")],
            [Code, () => exec("insertHTML", `<code>${document.getSelection()?.toString() || tr("код")}</code>`), tr("Код")],
            [List, () => exec("insertUnorderedList"), tr("Список")],
            [ListOrdered, () => exec("insertOrderedList"), tr("Нумерованный список")],
            [CheckSquare, () => exec("insertHTML", tr("<div class=\"task\">Задача</div>")), tr("Задача")],
          ].map(([Icon, fn, title]: any) => (
            <button key={title} title={title} onClick={fn} className="press w-7 h-7 rounded-md hover:bg-tile-hover text-ink-2 hover:text-ink flex items-center justify-center">
              <Icon size={14} />
            </button>
          ))}
          <div className="flex gap-1 ml-auto pr-1">
            {["#fef08a", "#bbf7d0", "#bae6fd", "#fbcfe8", "#ddd6fe"].map((c) => (
              <button key={c} title={tr("Выделить")} onClick={() => exec("hiliteColor", c)} className="w-3.5 h-3.5 rounded-full" style={{ background: c }} />
            ))}
          </div>
        </div>

        <div
          ref={editor}
          contentEditable
          suppressContentEditableWarning
          data-placeholder={tr("Напишите что-нибудь…")}
          className="note-editor field flex-1 overflow-y-auto scroll-thin text-[13px] leading-relaxed outline-none"
          onInput={onEdit}
          onClick={(e) => {
            const el = e.target as HTMLElement;
            if (el.classList.contains("task")) {
              el.classList.toggle("done");
              onEdit();
            }
          }}
        />
      </div>

      <div className="flex flex-col gap-2.5 min-h-0">
        <div className="tile p-3 flex flex-col gap-2 shrink-0">
          <div className="text-[11px] font-semibold text-ink-2">{tr("Таймер")}</div>
          {timer ? (
            <div className="flex flex-col gap-2">
              <div className="text-[28px] font-light tabular text-timer leading-none">{timerText(timer, now)}</div>
              {timer.label && <div className="text-[11px] text-ink-2 truncate">{timer.label}</div>}
              <div className="flex gap-1.5">
                <button onClick={toggleTimer} className="tile-btn flex-1 h-7 text-[12px] flex items-center justify-center gap-1">
                  {timer.running ? <><Pause size={12} />{tr("Пауза")}</> : <><Play size={12} />{tr("Дальше")}</>}
                </button>
                <button onClick={clearTimer} className="tile-btn w-8 h-7 flex items-center justify-center text-ink-3 hover:text-danger">
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-1">
                {[1, 5, 10, 15, 25, 45].map((m) => (
                  <button key={m} onClick={() => startTimer(m * 60e3)} className="tile-btn h-7 text-[11.5px] tabular text-ink-2 hover:text-ink">
                    {m} {tr("мин")}
                  </button>
                ))}
              </div>
              <input
                className="field text-[12px]"
                placeholder={tr("15м пицца, 1ч 30м…")}
                value={tInput}
                onChange={(e) => setTInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const p = parseTimer(tInput);
                    if (p) {
                      startTimer(p.ms, p.label);
                      setTInput("");
                    }
                  }
                }}
              />
            </>
          )}
        </div>

        <div className="tile p-3 flex flex-col gap-2 flex-1 min-h-0">
          <div className="text-[11px] font-semibold text-ink-2 flex items-center gap-1">
            <Bell size={12} />{tr("Напоминания")}
          </div>
          <input
            className="field text-[12px] shrink-0"
            placeholder={tr("через 20 мин…, в 18:30…")}
            value={rInput}
            onChange={(e) => setRInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addReminder()}
          />
          <div className="flex-1 overflow-y-auto scroll-thin flex flex-col gap-1">
            {reminders.length === 0 && <div className="text-[11px] text-ink-3">{tr("Нет напоминаний")}</div>}
            {reminders.map((r) => (
              <div key={r.id} className="group flex items-start gap-1.5 rounded-lg px-2 py-1 hover:bg-tile-hover">
                <div className="flex-1 min-w-0">
                  <div className="text-[12px] truncate">{r.text}</div>
                  <div className="text-[10px] text-ink-3 tabular">
                    {new Date(r.at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    {r.repeat ? ` · ${r.repeat === "daily" ? tr("ежедневно") : r.repeat === "weekdays" ? tr("будни") : tr("раз в нед.")}` : ""}
                  </div>
                </div>
                <button onClick={() => delReminder(r.id)} className="opacity-0 group-hover:opacity-100 text-ink-3 hover:text-danger mt-0.5">
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
