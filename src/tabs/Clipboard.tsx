import { tr, locale } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { Pin, PinOff, Trash2, Search, Type, Image as ImageIcon, Copy, FolderOpen } from "lucide-react";
import { useIsland, st } from "../store";
import { call, on } from "../ipc";

const ago = (ts: number) => {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return tr("сейчас");
  if (s < 3600) return `${Math.floor(s / 60)}${tr(" мин")}`;
  if (s < 86400) return `${Math.floor(s / 3600)}${tr(" ч")}`;
  return new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short" });
};

export function ClipboardTab() {
  const [items, setItems] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "pinned" | "images">("all");
  const s = useIsland((x) => x.s);
  const load = () => call<any[]>("clip_list").then((x) => setItems(x || []));
  useEffect(() => {
    load();
    return on("clip:new", load);
  }, []);
  const list = useMemo(() => {
    const ql = q.toLowerCase();
    return items.filter(
      (c) =>
        (filter === "all" || (filter === "pinned" && c.pinned) || (filter === "images" && c.kind === "image")) &&
        (!ql || (c.text || "").toLowerCase().includes(ql) || (c.source || "").toLowerCase().includes(ql)),
    );
  }, [items, q, filter]);

  const use = (c: any) => {
    if (s.pasteOnClick) {
      st().close();
      call("clip_paste", { id: c.id });
    } else {
      call("clip_copy", { id: c.id });
      st().showPeek({ kind: "done", text: tr("Скопировано") });
    }
  };

  return (
    <div className="h-full flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input autoFocus className="field w-full pl-8" placeholder={tr("Поиск по тексту и программе…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {(["all", "pinned", "images"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`press h-8 px-3 rounded-full text-[12px] ${filter === f ? "bg-tile-hover text-ink" : "text-ink-3 hover:text-ink-2"}`}>
            {{ all: tr("Все"), pinned: tr("Закреплённые"), images: tr("Картинки") }[f]}
          </button>
        ))}
        <button title={tr("Очистить незакреплённые")} className="press w-8 h-8 rounded-full hover:bg-tile flex items-center justify-center text-ink-3 hover:text-danger" onClick={async () => { await call("clip_clear"); load(); }}>
          <Trash2 size={14} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin grid grid-cols-2 gap-2 content-start pr-1">
        {list.length === 0 && <div className="col-span-2 text-center text-[12px] text-ink-3 py-10">{tr("Здесь появится всё, что вы копируете")}</div>}
        {list.map((c) => (
          <div key={c.id} className="group tile-btn relative p-2.5 h-[76px] cursor-pointer flex gap-2.5" onClick={() => use(c)}>
            {c.kind === "image" ? (
              <img src={c.thumb} className="h-full max-w-[110px] rounded-md object-cover" />
            ) : (
              <div className="text-[12px] leading-snug line-clamp-3 break-all text-ink flex-1 min-w-0 whitespace-pre-wrap">{c.text}</div>
            )}
            {c.kind === "image" && <div className="text-[11px] text-ink-3 tabular flex-1">{c.w}×{c.h}</div>}
            <div className="absolute left-2.5 bottom-1.5 text-[10px] text-ink-3 flex items-center gap-1">
              {c.kind === "image" ? <ImageIcon size={10} /> : <Type size={10} />}
              {c.source?.replace(/\.exe$/i, "")} · {ago(c.ts)}
            </div>
            {c.pinned && <Pin size={11} className="absolute right-2 top-2 text-accent" />}
            <div className="absolute right-1.5 bottom-1.5 hidden group-hover:flex gap-1" onClick={(e) => e.stopPropagation()}>
              <button title={tr("Скопировать")} className="press w-6 h-6 rounded-md bg-black/50 flex items-center justify-center" onClick={() => { call("clip_copy", { id: c.id }); st().showPeek({ kind: "done", text: tr("Скопировано") }); }}><Copy size={12} /></button>
              {c.kind === "text" && <button title={tr("В текст-тулзы")} className="press w-6 h-6 rounded-md bg-black/50 flex items-center justify-center" onClick={() => { st().set({ textDraft: c.text, tab: "text" }); }}><Type size={12} /></button>}
              {c.kind === "image" && <button title={tr("Показать файл")} className="press w-6 h-6 rounded-md bg-black/50 flex items-center justify-center" onClick={() => call("reveal_path", { path: c.image })}><FolderOpen size={12} /></button>}
              <button title={c.pinned ? tr("Открепить") : tr("Закрепить")} className="press w-6 h-6 rounded-md bg-black/50 flex items-center justify-center" onClick={async () => { await call("clip_pin", { id: c.id, pinned: !c.pinned }); load(); }}>{c.pinned ? <PinOff size={12} /> : <Pin size={12} />}</button>
              <button title={tr("Удалить")} className="press w-6 h-6 rounded-md bg-black/50 flex items-center justify-center hover:text-danger" onClick={async () => { await call("clip_delete", { id: c.id }); load(); }}><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
