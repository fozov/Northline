import { tr, locale } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { Crop, Monitor, ScanText, QrCode, Pipette, ClipboardType, Command, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX, Plus, Globe, X, Music2, ClipboardList, Speaker, Video, Film, Check } from "lucide-react";
import { useIsland, st, type LaunchItem } from "../store";
import { call, fmtTime } from "../ipc";
import { useNow } from "../island/Pill";
import { lineIndex, useLyrics } from "../lyrics";

function Lyrics({ pos, compact }: { pos: number; compact?: boolean }) {
  const lines = useLyrics((x) => x.lines);
  const i = lineIndex(lines, pos);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-i="${i}"]`);
    if (el && box.current) box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
  }, [i]);
  if (!lines.length) return null;
  return (
    <div ref={box} className={`overflow-hidden relative ${compact ? "h-[60px]" : "h-full"}`} style={{ maskImage: "linear-gradient(transparent, #000 25%, #000 75%, transparent)" }}>
      <div className="py-12">
        {lines.map((l, k) => (
          <div
            key={k}
            data-i={k}
            onClick={() => call("media_seek", { ms: l.ms })}
            className={`cursor-pointer py-[3px] text-[13px] font-semibold leading-snug transition-all duration-300 ${k === i ? "text-ink scale-100" : "text-ink-3 hover:text-ink-2"}`}
          >
            {l.text || "♪"}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Player({ accent }: { accent: string }) {
  const m = useIsland((x) => x.media);
  const s = useIsland((x) => x.s);
  const now = useNow(500);
  const hasLyrics = useLyrics((x) => x.lines.length > 0);
  if (!m) return null;
  const pos = m.playing ? Math.min(m.durationMs || Infinity, m.positionMs + (now - m.at)) : m.positionMs;
  const style = s.homePlayer;
  const lyricsOn = s.lyrics && s.lyricsInHome && hasLyrics && style !== "compact";
  const controls = (
    <div className="flex items-center gap-5">
      <button className="press opacity-80 hover:opacity-100" onClick={() => call("media_cmd", { cmd: "prev" })}><SkipBack size={18} fill="currentColor" /></button>
      <button className="press w-10 h-10 rounded-full flex items-center justify-center" style={{ background: "color-mix(in srgb, var(--ink) 14%, transparent)" }} onClick={() => call("media_cmd", { cmd: "toggle" })}>
        {m.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </button>
      <button className="press opacity-80 hover:opacity-100" onClick={() => call("media_cmd", { cmd: "next" })}><SkipForward size={18} fill="currentColor" /></button>
    </div>
  );
  const seek = m.seekable && (
    <div className="flex items-center gap-2 text-[10px] text-ink-3 tabular w-full">
      <span className="w-8">{fmtTime(pos)}</span>
      <input type="range" className="slim flex-1" min={0} max={m.durationMs} value={pos} style={{ ["--p" as any]: `${(pos / m.durationMs) * 100}%` }} onChange={(e) => call("media_seek", { ms: Number(e.target.value) })} />
      <span className="w-8 text-right">{fmtTime(m.durationMs)}</span>
    </div>
  );
  if (style === "compact") {
    return (
      <div className="tile h-[150px] p-3.5 flex flex-col justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {m.cover ? <img src={m.cover} className="w-14 h-14 rounded-xl object-cover" /> : <div className="w-14 h-14 rounded-xl bg-tile flex items-center justify-center"><Music2 size={20} /></div>}
          <div className="min-w-0">
            <div className="text-[14px] font-semibold truncate">{m.title}</div>
            <div className="text-[12px] text-ink-2 truncate">{m.artist}</div>
            <div className="text-[11px] text-ink-3">{m.app}</div>
          </div>
        </div>
        {seek}
        <div className="flex justify-center">{controls}</div>
      </div>
    );
  }
  const fill = style === "fill";
  return (
    <div className={`relative h-[220px] rounded-[18px] overflow-hidden flex ${fill ? "on-dark" : ""}`} style={{ background: fill ? "#111" : `color-mix(in srgb, ${accent || "#888"} 18%, var(--tile))` }}>
      {fill && m.cover && <img src={m.cover} className="absolute inset-0 w-full h-full object-cover scale-110 blur-[2px] opacity-60" />}
      {fill && <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />}
      <div className="relative flex-1 p-4 flex flex-col gap-3 min-w-0">
        <div className="flex gap-3.5 min-w-0">
          {!fill && (m.cover ? <img src={m.cover} className="w-[92px] h-[92px] rounded-2xl object-cover shadow-lg shrink-0" /> : <div className="w-[92px] h-[92px] rounded-2xl bg-tile flex items-center justify-center shrink-0"><Music2 size={28} /></div>)}
          <div className="min-w-0 flex flex-col justify-center">
            <div className="text-[16px] font-semibold leading-tight line-clamp-2">{m.title}</div>
            <div className="text-[13px] text-ink-2 truncate mt-0.5">{m.artist}</div>
            <div className="text-[11px] text-ink-3 mt-1">{m.app}</div>
          </div>
        </div>
        <div className="mt-auto flex flex-col items-center gap-2.5">
          {seek}
          {controls}
        </div>
      </div>
      {lyricsOn && (
        <div className="relative w-[230px] shrink-0 pr-4 pl-1">
          <Lyrics pos={pos} />
        </div>
      )}
    </div>
  );
}

function VolumeBar() {
  const v = useIsland((x) => x.volume);
  const [open, setOpen] = useState(false);
  const [devs, setDevs] = useState<{ id: string; name: string; default: boolean }[]>([]);
  const pct = Math.round(v.level * 100);
  const Icon = v.muted || pct === 0 ? VolumeX : pct < 50 ? Volume1 : Volume2;

  useEffect(() => {
    if (!open) return;
    let active = true;
    const refresh = () => call<typeof devs>("audio_outputs").then(list => {
      if (active) setDevs(list || []);
    });
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [open]);
  const toggleMenu = () => {
    const next = !open;
    setOpen(next);
    st().set({ holdOpen: next ? 1 : 0 });

  };
  useEffect(() => () => st().set({ holdOpen: 0 }), []);

  return (
    <div className="relative flex items-center gap-1.5">
      <div className="tile h-[38px] flex-1 flex items-center gap-3 px-3.5" onWheel={(e) => call("volume_step", { delta: e.deltaY < 0 ? 0.02 : -0.02 })}>
        <button className="press" onClick={() => call("volume_mute")}><Icon size={16} className={v.muted ? "text-danger" : "text-ink-2"} /></button>
        <input type="range" className="slim flex-1" min={0} max={100} value={v.muted ? 0 : pct} style={{ ["--p" as any]: `${v.muted ? 0 : pct}%` }} onChange={(e) => call("volume_set", { level: Number(e.target.value) / 100 })} />
        <span className="text-[11px] tabular text-ink-3 w-6 text-right">{pct}</span>
      </div>
      <button
        aria-expanded={open} title={tr("Выбрать устройство вывода звука")}
        onClick={toggleMenu}
        className={`tile-btn h-[38px] w-[38px] flex items-center justify-center shrink-0 ${open ? "text-accent ring-1 ring-accent" : "text-ink-2 hover:text-ink"}`}
      >
        <Speaker size={16} />
      </button>
      {open && (
        <div className="ctx-menu on-dark absolute right-0 bottom-[44px] z-40 w-[260px] p-1.5 flex flex-col gap-0.5 max-h-[200px] overflow-y-auto scroll-thin">
          <div className="text-[10.5px] text-ink-3 px-2 py-1 font-medium">{tr("Устройство вывода")}</div>
          {devs.length === 0 && <div className="text-[12px] text-ink-3 px-2 py-2">{tr("Устройства не найдены")}</div>}
          {devs.map((d) => (
            <button
              key={d.id}
              onClick={async () => {
                const ok = await call<boolean>("audio_set_output", { id: d.id });
                setOpen(false);
                st().set({ holdOpen: 0 });
                st().showPeek({ kind: "done", text: ok ? d.name.slice(0, 32) : tr("Не удалось сменить выход") });
              }}
              className={`w-full text-left px-2.5 py-2 rounded-lg text-[12px] flex items-center gap-2 hover:bg-white/10 ${d.default ? "text-accent font-medium" : "text-ink"}`}
            >
              <span className="truncate flex-1">{d.name}</span>
              {d.default && <Check size={13} className="shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const TOOLS = [
  { id: "area", name: tr("Область"), icon: Crop, run: () => call("capture_start", { mode: "area" }) },
  { id: "screen", name: tr("Экран"), icon: Monitor, run: () => call("capture_start", { mode: "screen" }) },
  { id: "ocr", name: tr("Текст"), icon: ScanText, run: () => call("capture_start", { mode: "ocr" }) },
  { id: "qr", name: "QR", icon: QrCode, run: () => call("capture_start", { mode: "qr" }) },
  { id: "color", name: tr("Пипетка"), icon: Pipette, run: () => call("capture_start", { mode: "color" }) },
  { id: "plain", name: tr("Чистый"), icon: ClipboardType, run: () => call("paste_plain") },
  { id: "video", name: tr("Видео"), icon: Video, run: () => call("capture_start", { mode: "record_video" }) },
  { id: "gif", name: "GIF", icon: Film, run: () => call("capture_start", { mode: "record_gif" }) },
  { id: "clips", name: tr("Буфер"), icon: ClipboardList, run: () => st().set({ tab: "clipboard" }) },
  { id: "palette", name: tr("Палитра"), icon: Command, run: () => st().set({ palette: true, expanded: false }) },
];

function Tools({ cols }: { cols: number }) {
  return (
    <div
      className="grid gap-1.5 content-start h-full"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridAutoRows: "minmax(36px, 1fr)",
      }}
    >
      {TOOLS.map((t) => {
        const I = t.icon;
        return (
          <button
            key={t.id}
            className="tile-btn h-full min-h-[36px] flex items-center justify-start gap-2 px-2.5 text-[11.5px] font-medium text-ink-2 hover:text-ink"
            onClick={() => {
              if (t.id !== "clips" && t.id !== "palette") st().close();
              t.run();
            }}
          >
            <I size={14} className="shrink-0 text-accent/90" />
            <span className="truncate">{t.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Launcher() {
  const items = useIsland((x) => x.launcher);
  const [menu, setMenu] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const remove = (id: string) => {
    useIsland.setState({ launcher: st().launcher.filter((x) => x.id !== id) });
    st().saveLauncher();
    setMenu(null);
  };
  const addUrl = async () => {
    let u = url.trim();
    if (!u) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
    let name = u;
    try {
      name = new URL(u).hostname.replace(/^www\./, "");
    } catch {}
    const it: LaunchItem = { id: crypto.randomUUID(), name, target: u, kind: "url", icon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u)}&sz=64` };
    useIsland.setState({ launcher: [...st().launcher, it] });
    st().saveLauncher();
    setUrl("");
    setAdding(false);
  };
  return (
    <div className="h-[54px] flex items-center gap-1.5 relative">
      {items.map((it) => (
        <div key={it.id} className="relative">
          <button
            title={it.name}
            className="press w-[46px] h-[46px] rounded-xl hover:bg-tile flex items-center justify-center"
            onClick={() => {
              call("open_path", { path: it.target });
              st().close();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(menu === it.id ? null : it.id);
            }}
          >
            {it.icon ? <img src={it.icon} className="w-8 h-8 object-contain" /> : <Globe size={22} />}
          </button>
          {menu === it.id && (
            <div className="ctx-menu absolute bottom-[50px] left-0 z-20 py-1 w-[190px] text-[12px] on-dark">
              {[
                [tr("Открыть"), () => call("open_path", { path: it.target })],
                ...(it.kind !== "url" ? [[tr("От имени администратора"), () => call("open_admin", { path: it.target })], [tr("Показать в папке"), () => call("reveal_path", { path: it.target })]] : []),
                [tr("Убрать"), () => remove(it.id)],
              ].map(([n, f]: any) => (
                <button key={n} className="w-full text-left px-3 py-1.5 hover:bg-white/10" onClick={() => { f(); setMenu(null); }}>{n}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      {adding ? (
        <div className="flex items-center gap-1.5 flex-1">
          <input autoFocus className="field flex-1" placeholder={tr("Ссылка или URI: https://…, steam://…")} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addUrl()} />
          <button className="press w-8 h-8 rounded-lg hover:bg-tile flex items-center justify-center" onClick={() => setAdding(false)}><X size={15} /></button>
        </div>
      ) : (
        <button title={tr("Добавить ссылку (программы и файлы — перетащите на остров)")} className="press w-[46px] h-[46px] rounded-xl border border-dashed border-white/15 text-ink-3 hover:text-ink flex items-center justify-center" onClick={() => setAdding(true)}>
          <Plus size={18} />
        </button>
      )}
      {!items.length && !adding && <span className="text-[12px] text-ink-3 ml-1">{tr("Перетащите программу, папку или файл на остров — появится здесь")}</span>}
    </div>
  );
}

function RecentClips() {
  const [clips, setClips] = useState<any[]>([]);
  useEffect(() => {
    call<any[]>("clip_list").then((c) => setClips((c || []).slice(0, 4)));
  }, []);
  return (
    <div className="tile h-[150px] p-3 flex flex-col gap-1.5">
      <div className="text-[11px] text-ink-3 font-medium">{tr("Недавно скопировано")}</div>
      {clips.length === 0 && <div className="text-[12px] text-ink-3 m-auto">{tr("Тихо. Музыка не играет, буфер пуст.")}</div>}
      {clips.map((c) => (
        <button key={c.id} className="text-left text-[12px] truncate rounded-lg px-2 py-1 hover:bg-tile-hover flex items-center gap-2" onClick={() => { st().close(); call("clip_paste", { id: c.id }); }}>
          {c.kind === "image" ? <img src={c.thumb} className="h-5 rounded" /> : <span className="truncate">{c.text}</span>}
        </button>
      ))}
    </div>
  );
}

export function Home({ accent = "" }: { accent?: string }) {
  const s = useIsland((x) => x.s);
  const media = useIsland((x) => x.media);
  const hidden = new Set(s.homeHidden);
  const showPlayer = s.moduleMedia && !!media && !hidden.has("player");
  const tools = !hidden.has("tools");
  return (
    <div className="h-full flex flex-col gap-2">
      <div className="flex gap-2.5 min-h-0">
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          {showPlayer ? <Player accent={accent || (window as any).__accent || ""} /> : <RecentClips />}
          {!hidden.has("volume") && <VolumeBar />}
        </div>
        {tools && (
          <div className="w-[228px] shrink-0">
            <Tools cols={2} />
          </div>
        )}
      </div>
      {s.moduleLauncher && !hidden.has("launcher") && <Launcher />}
    </div>
  );
}
