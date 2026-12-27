import { tr, locale } from "../i18n";
import { AlertTriangle, Check, Clipboard, CloudRain, Copy, ExternalLink, FolderOpen, Keyboard, Languages, MicOff, Mic, Pencil, QrCode, ScanText, Timer, Bell, Volume1, Volume2, VolumeX, Package, Rocket, Music } from "lucide-react";
import { useIsland, st, type Peek } from "../store";
import { call, fmtBytes, fmtTime } from "../ipc";

const Row = ({ icon, title, sub, right, onClick }: { icon: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; onClick?: () => void }) => (
  <div className="h-full flex items-center gap-3 px-4 cursor-default" onClick={onClick}>
    <div className="shrink-0 flex items-center justify-center">{icon}</div>
    <div className="flex-1 min-w-0">
      <div className="text-[13px] font-semibold truncate">{title}</div>
      {sub && <div className="text-[12px] text-ink-2 truncate">{sub}</div>}
    </div>
    {right && <div className="shrink-0 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>{right}</div>}
  </div>
);

const Btn = ({ children, onClick, title, white }: { children: React.ReactNode; onClick: () => void; title?: string; white?: boolean }) => (
  <button title={title} onClick={onClick} className={`press h-7 px-2.5 rounded-full text-[12px] font-medium flex items-center gap-1 ${white ? "bg-white text-black" : "bg-tile hover:bg-tile-hover"}`}>
    {children}
  </button>
);

export function PeekView({ p }: { p: Peek }) {
  const { open, hidePeek, s } = useIsland.getState();
  const go = (tab: any) => {
    hidePeek();
    open("click", tab);
  };
  switch (p.kind) {
    case "volume": {
      const v = useIsland.getState().volume;
      const pct = Math.round(v.level * 100);
      const Icon = v.muted || pct === 0 ? VolumeX : pct < 50 ? Volume1 : Volume2;
      return (
        <div className="h-full flex items-center gap-3 px-4" onWheel={(e) => call("volume_step", { delta: e.deltaY < 0 ? 0.02 : -0.02 })}>
          <button className="press" onClick={() => call("volume_mute")}><Icon size={18} className={v.muted ? "text-danger" : ""} /></button>
          <input type="range" className="slim flex-1" min={0} max={100} value={v.muted ? 0 : pct} style={{ ["--p" as any]: `${v.muted ? 0 : pct}%` }} onChange={(e) => call("volume_set", { level: Number(e.target.value) / 100 })} />
          <span className="tabular text-[12px] w-7 text-right text-ink-2">{pct}</span>
        </div>
      );
    }
    case "layout":
      return (
        <div className="h-full flex items-center justify-center gap-2">
          <Keyboard size={15} className="text-ink-2" />
          <span className="text-[14px] font-bold tracking-wide">{p.code}</span>
        </div>
      );
    case "caps":
      return (
        <div className="h-full flex items-center justify-center gap-2.5">
          <span className="rounded-md px-1.5 text-[12px] font-bold bg-[#fcd34d] text-black">⇪</span>
          <span className="text-[13px] font-medium">Caps Lock {p.on ? tr("включён") : tr("выключен")}</span>
        </div>
      );
    case "micMuted":
      return <Row icon={p.muted ? <MicOff size={18} className="text-danger" /> : <Mic size={18} className="text-ok" />} title={p.muted ? tr("Микрофон выключен") : tr("Микрофон включён")} />;
    case "copied":
      return (
        <Row
          onClick={() => go("clipboard")}
          icon={p.thumb ? <img src={p.thumb} className="w-14 h-10 rounded-md object-cover" /> : <Clipboard size={18} className="text-accent" />}
          title={tr("Скопировано")}
          sub={p.text || (p.w ? `${p.w}×${p.h}` : "")}
        />
      );
    case "recorded":
      return (
        <div className="h-full flex items-center gap-3 px-3">
          {p.thumb ? (
            <img src={p.thumb} className="w-[116px] h-[72px] rounded-lg object-cover bg-tile shrink-0 cursor-pointer" onClick={() => call("open_path", { path: p.path })} />
          ) : (
            <div className="w-[116px] h-[72px] rounded-lg bg-tile shrink-0 flex items-center justify-center text-[12px] font-bold text-accent">{p.format}</div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold">{tr("Запись сохранена ·")} {p.format}</div>
            <div className="text-[12px] text-ink-2 tabular">{fmtTime(p.durMs || 0)} · {fmtBytes(p.size || 0)}</div>
            <div className="flex gap-1.5 mt-2">
              <Btn onClick={() => call("open_path", { path: p.path })}><ExternalLink size={13} />{tr("Открыть")}</Btn>
              <Btn onClick={() => call("reveal_path", { path: p.path })}><FolderOpen size={13} />{tr("Папка")}</Btn>
            </div>
          </div>
        </div>
      );
    case "screenshot":
      return (
        <div className="h-full flex items-center gap-3 px-3">
          <img src={p.thumb} className="w-[116px] h-[72px] rounded-lg object-cover bg-tile shrink-0 cursor-pointer" onClick={() => call("open_path", { path: p.path })} />
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold">{tr("Скриншот в буфере")}</div>
            <div className="text-[12px] text-ink-2 tabular">{p.w}×{p.h}</div>
            <div className="flex gap-1.5 mt-2">
              <Btn title={tr("Распознать текст")} onClick={async () => { const t = await call<string>("ocr_file", { path: p.path }); if (t) { call("clip_set_text", { text: t }); st().showPeek({ kind: "ocr", text: t }); } else st().showPeek({ kind: "error", title: tr("Текст не найден") }); }}><ScanText size={13} />{tr("Текст")}</Btn>
              <Btn title={tr("Открыть")} onClick={() => call("open_path", { path: p.path })}><Pencil size={13} />{tr("Открыть")}</Btn>
              <Btn title={tr("Показать в папке")} onClick={() => call("reveal_path", { path: p.path })}><FolderOpen size={13} /></Btn>
            </div>
          </div>
        </div>
      );
    case "ocr":
      return (
        <Row
          onClick={() => { st().set({ textDraft: p.text }); go("text"); }}
          icon={<ScanText size={18} className="text-accent" />}
          title={`${tr("Текст скопирован · ")}${p.text.length}${tr(" симв.")}`}
          sub={p.text.replace(/\n/g, " ")}
          right={<Btn onClick={() => { st().set({ textDraft: p.text }); go("text"); setTimeout(() => window.dispatchEvent(new CustomEvent("text-ai", { detail: "translate" })), 200); }}><Languages size={13} />{tr("Перевести")}</Btn>}
        />
      );
    case "qr": {
      const url = /^https?:\/\//i.test(p.text);
      return (
        <Row
          onClick={() => { st().set({ textDraft: p.text }); go("text"); }}
          icon={<QrCode size={18} className="text-accent" />}
          title={tr("QR-код прочитан и скопирован")}
          sub={p.text}
          right={url && <Btn onClick={() => call("open_url", { url: p.text })}><ExternalLink size={13} />{tr("Открыть")}</Btn>}
        />
      );
    }
    case "color":
      return (
        <div className="h-full flex items-center gap-3 px-4">
          <div className="w-14 h-14 rounded-xl shrink-0" style={{ background: p.hex, boxShadow: "inset 0 0 0 1px rgba(255,255,255,.15)" }} />
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-semibold tabular">{p.hex} <span className="text-[11px] text-ink-3 font-normal">{tr("в буфере")}</span></div>
            <div className="flex gap-1 mt-1.5">
              {(p.history || []).slice(1, 9).map((c: string) => (
                <button key={c} title={c} className="press w-4 h-4 rounded" style={{ background: c }} onClick={() => call("clip_set_text", { text: c })} />
              ))}
            </div>
          </div>
          <Btn onClick={() => call("clip_set_text", { text: `rgb(${p.rgb.join(", ")})` })}><Copy size={13} />rgb</Btn>
        </div>
      );
    case "shelf":
      return <Row onClick={() => go("shelf")} icon={<Package size={18} className="text-[#85B7EB]" />} title={tr("Положено на полку")} sub={p.count > 1 ? `${p.name}${tr(" и ещё ")}${p.count - 1}` : p.name} />;
    case "phoneText": {
      const url = /^https?:\/\//i.test(String(p.text || ""));
      return (
        <Row
          onClick={() => { st().set({ textDraft: p.text }); go("text"); }}
          icon={<Clipboard size={18} className="text-accent" />}
          title={tr("Получено с телефона")}
          sub={p.text}
          right={url ? <Btn onClick={() => call("open_url", { url: p.text })}><ExternalLink size={13} />{tr("Открыть")}</Btn> : undefined}
        />
      );
    }
    case "launcher":
      return <Row onClick={() => go("home")} icon={<Rocket size={18} className="text-accent" />} title={tr("Добавлено в лаунчер")} sub={p.name} />;
    case "chat":
      return <Row onClick={() => go("chat")} icon={<Check size={18} className="text-ok" />} title={tr("ИИ ответил")} sub={p.text} />;
    case "media":
      return <Row icon={p.cover ? <img src={p.cover} className="w-9 h-9 rounded-md object-cover" /> : <Music size={18} />} title={p.title} sub={p.artist} />;
    case "weather":
      return <Row onClick={() => go("weather")} icon={<CloudRain size={18} className="text-rain" />} title={p.title} sub={p.text} />;
    case "timer":
      return (
        <div data-alert-glow className="h-full">
          <Row
            icon={<Timer size={20} className="text-timer" />}
            title={p.label || tr("Таймер")}
            sub={tr("Время вышло")}
            right={
              <>
                <Btn onClick={() => { window.dispatchEvent(new CustomEvent("timer-again")); hidePeek(); }}>{tr("Ещё раз")}</Btn>
                <Btn white onClick={hidePeek}><Check size={14} />{tr("Готово")}</Btn>
              </>
            }
          />
        </div>
      );
    case "reminder":
      return (
        <div data-alert-glow className="h-full">
          <Row
            icon={<Bell size={20} className="text-timer" />}
            title={p.text}
            sub={new Date(p.at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
            right={
              <>
                <Btn onClick={() => { window.dispatchEvent(new CustomEvent("reminder-snooze", { detail: p.id })); hidePeek(); }}>{tr("+10 мин")}</Btn>
                <Btn white onClick={hidePeek}><Check size={14} />{tr("Готово")}</Btn>
              </>
            }
          />
        </div>
      );
    case "done":
      return (
        <div className="h-full flex items-center justify-center gap-2.5 px-4">
          <span className="pop-in w-6 h-6 rounded-full bg-ok/20 text-ok flex items-center justify-center"><Check size={15} strokeWidth={3} /></span>
          <span className="text-[13px] font-medium truncate">{p.text}</span>
        </div>
      );
    case "error":
      return <Row icon={<AlertTriangle size={20} className="text-danger" />} title={p.title || tr("Ошибка")} sub={p.text} />;
    default:
      return <Row icon={<Check size={18} />} title={p.title || p.kind} sub={p.text} />;
  }
  void s;
}
