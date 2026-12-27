import { tr, locale } from "../i18n";
import { useEffect, useState } from "react";
import { Copy, ExternalLink, FolderOpen, Play, Smartphone, X, ClipboardList } from "lucide-react";
import QRCode from "qrcode";
import { useIsland, st, type ShelfItem } from "../store";
import { call, fmtBytes, on } from "../ipc";

const DOC: Record<string, string> = {
  pdf: "#e5484d", doc: "#3e63dd", docx: "#3e63dd", xls: "#2f9e5b", xlsx: "#2f9e5b", csv: "#2f9e5b", ppt: "#f76b15", pptx: "#f76b15",
  zip: "#8b8d98", rar: "#8b8d98", "7z": "#8b8d98", mp3: "#c27a12", wav: "#c27a12", flac: "#c27a12", ogg: "#c27a12", txt: "#6e6e78", md: "#6e6e78",
};
const VIDEO = /^(mp4|mov|mkv|webm|avi)$/;

function tilt(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 80) / 10 - 4).toFixed(1);
}

function Card({ it, phoneOn, onSend, onPreview }: { it: ShelfItem; phoneOn: boolean; onSend: (p: string) => void; onPreview: (it: ShelfItem) => void }) {
  const remove = () => {
    useIsland.setState({ shelf: st().shelf.filter((x) => x.path !== it.path) });
    st().saveShelf();
  };
  if (it.kind === "text") {
    return (
      <div
        className="group relative w-[124px] shrink-0 flex flex-col items-center cursor-pointer"
        onClick={() => {
          call("clip_set_text", { text: it.text || "" });
          st().showPeek({ kind: "done", text: tr("Текст скопирован") });
        }}
        title={tr("Нажмите, чтобы скопировать текст")}
      >
        <div className="h-[96px] w-full flex items-end justify-center pb-[2px]">
          <div className="w-full h-[80px] rounded-xl bg-tile hover:bg-tile-hover border border-white/10 p-2.5 text-[11px] leading-snug text-ink-2 line-clamp-3 break-words overflow-hidden shadow">
            {it.text}
          </div>
        </div>
        <div className="mt-2 text-[10.5px] text-ink-3">{tr("Клик — копировать")}</div>
        <div className="absolute top-0 right-0 hidden group-hover:flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
          <button title={tr("Убрать с полки")} className="press w-6 h-6 rounded-md bg-black/65 flex items-center justify-center hover:text-danger" onClick={remove}><X size={12} /></button>
        </div>
      </div>
    );
  }
  let body: React.ReactNode;
  if (it.thumb) {
    body = (
      <div className="relative flex flex-col items-center">
        <div className="shelf-print cursor-zoom-in relative z-10" onClick={() => onPreview(it)} style={{ ["--tilt" as any]: `${tilt(it.name)}deg` }}>
          <img src={it.thumb} className="w-[74px] h-[58px] object-cover" />
        </div>
        {/* Glossy reflection underneath the photo on the shelf ledge (inspired by original island.exe) */}
        <div
          className="pointer-events-none select-none overflow-hidden w-[82px] h-[22px] -mt-[3px] opacity-35"
          style={{
            transform: `scaleY(-1) rotate(${tilt(it.name)}deg)`,
            maskImage: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)",
            filter: "blur(0.4px)",
          }}
        >
          <img src={it.thumb} className="w-[74px] h-[58px] object-cover mx-auto" />
        </div>
      </div>
    );
  } else if (VIDEO.test(it.ext)) {
    body = (
      <div className="w-[80px] h-[58px] rounded-md bg-[#1a1a1f] relative flex items-center justify-center shadow-lg" style={{ transform: `rotate(${tilt(it.name)}deg)` }}>
        <Play size={20} fill="white" className="text-white" />
        <span className="absolute bottom-1 right-1.5 text-[8px] font-bold text-white/60 uppercase">{it.ext}</span>
      </div>
    );
  } else if (DOC[it.ext]) {
    body = (
      <div className="w-[56px] h-[72px] rounded-[5px] bg-white relative shadow-lg p-1.5 flex flex-col gap-[3px]" style={{ transform: `rotate(${tilt(it.name)}deg)` }}>
        {[80, 95, 70, 90, 60].map((w, i) => <div key={i} className="h-[2px] bg-black/15 rounded" style={{ width: `${w}%` }} />)}
        <span className="absolute bottom-1.5 left-1.5 text-[10px] font-extrabold uppercase" style={{ color: DOC[it.ext] }}>{it.ext}</span>
      </div>
    );
  } else {
    body = it.icon ? <img src={it.icon} className="w-14 h-14" /> : <div className="w-14 h-14 rounded-lg bg-tile" />;
  }
  return (
    <div
      className="group relative w-[86px] shrink-0 flex flex-col items-center"
      onDoubleClick={() => call("open_path", { path: it.path })}
      title={`${it.name}\n${fmtBytes(it.size)}`}
    >
      <div className="h-[96px] flex items-end justify-center pb-[2px]">{body}</div>
      <div className="mt-2 text-[11px] text-center leading-tight line-clamp-2 break-all text-ink-2 w-full">{it.name}</div>
      <div className="absolute top-0 right-0 hidden group-hover:flex flex-col gap-1">
        {phoneOn && !it.dir && (
          <button title={tr("Отправить в Лови!")} className="press w-6 h-6 rounded-md bg-accent text-black flex items-center justify-center" onClick={() => onSend(it.path)}>
            <Smartphone size={12} />
          </button>
        )}
        <button title={tr("Открыть")} className="press w-6 h-6 rounded-md bg-black/65 flex items-center justify-center" onClick={() => call("open_path", { path: it.path })}><ExternalLink size={12} /></button>
        <button title={tr("Показать в папке")} className="press w-6 h-6 rounded-md bg-black/65 flex items-center justify-center" onClick={() => call("reveal_path", { path: it.path })}><FolderOpen size={12} /></button>
        <button title={tr("Убрать с полки")} className="press w-6 h-6 rounded-md bg-black/65 flex items-center justify-center hover:text-danger" onClick={remove}><X size={12} /></button>
      </div>
    </div>
  );
}

export function ShelfTab() {
  const shelf = useIsland((x) => x.shelf);
  const [phone, setPhone] = useState<any>({ running: false, url: "", offered: [] });
  const [qr, setQr] = useState("");
  const [preview, setPreview] = useState<ShelfItem | null>(null);

  const pinText = async () => {
    const t = (await call<string>("clip_current_text"))?.trim();
    if (!t) return;
    const item: ShelfItem = {
      path: `text:${Date.now()}`,
      name: t.slice(0, 24),
      ext: "txt",
      size: t.length,
      dir: false,
      kind: "text",
      text: t,
    };
    useIsland.setState({ shelf: [item, ...st().shelf] });
    st().saveShelf();
    st().showPeek({ kind: "done", text: tr("Текст закреплён на полке") });
  };

  const sync = (d: any) => {
    if (!d) return;
    setPhone(d);
    if (d.running && d.url) {
      QRCode.toDataURL(d.url, { width: 188, margin: 1, color: { dark: "#000000", light: "#ffffff" } })
        .then(setQr)
        .catch(() => {});
    } else {
      setQr("");
    }
  };

  useEffect(() => {
    call<any>("phone_status").then(sync);
    return on<any>("phone:changed", sync);
  }, []);

  const toggle = async () => {
    if (phone.running) sync(await call("phone_stop"));
    else sync(await call("phone_start"));
  };

  const offerFile = async (path: string) => {
    sync(await call("phone_offer", { path }));
    st().showPeek({ kind: "done", text: tr("Отправлено в Лови!") });
  };

  const offerClip = async () => {
    const t = await call<string>("clip_current_text");
    if (!t) return;
    sync(await call("phone_offer_text", { text: t }));
    st().showPeek({ kind: "done", text: tr("Текст отправлен в Лови!") });
  };

  const offerAll = async () => {
    for (const it of shelf) {
      if (!it.dir) await call("phone_offer", { path: it.path });
    }
    sync(await call("phone_status"));
    st().showPeek({ kind: "done", text: tr("Все файлы в Лови!") });
  };

  return (
    <div className="h-full flex gap-3.5 min-w-0">
      {/* Left: Лови! Wi-Fi phone companion */}
      <div className="w-[196px] shrink-0 tile p-3 flex flex-col items-center gap-2">
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <svg width="16" height="16" viewBox="0 0 32 32" style={{ filter: phone.running ? "drop-shadow(0 0 4px rgba(255,255,255,0.65))" : undefined }}>
              <path d="M16,1 Q17.2,12.2 30,15 Q17.2,17.8 16,29 Q14.8,17.8 2,15 Q14.8,12.2 16,1 Z" fill={phone.running ? "#ffffff" : "rgba(255,255,255,0.4)"} />
              <rect x="12.2" y="13.2" width="2.4" height="3.8" rx="1.2" fill="#0b0b10" />
              <rect x="17.4" y="13.2" width="2.4" height="3.8" rx="1.2" fill="#0b0b10" />
            </svg>
            <span className="text-[13px] font-semibold">{tr("Лови!")}</span>
          </div>
          <span className={`text-[10.5px] font-medium ${phone.running ? "text-ok" : "text-ink-3"}`}>
            {phone.running ? tr("онлайн") : tr("выкл")}
          </span>
        </div>

        {phone.running ? (
          <>
            {qr && (
              <div className="bg-white rounded-xl p-1.5 shadow">
                <img src={qr} className="w-[82px] h-[82px] block rounded-md" />
              </div>
            )}
            <div className="w-full flex items-center gap-1 bg-black/25 rounded-lg px-2 py-1">
              <span className="text-[10px] font-mono text-ink-2 truncate flex-1">{phone.url.replace(/^http:\/\//, "")}</span>
              <button title={tr("Копировать ссылку")} className="press text-ink-3 hover:text-ink" onClick={() => { call("clip_set_text", { text: phone.url }); st().showPeek({ kind: "done", text: tr("Ссылка скопирована") }); }}>
                <Copy size={11} />
              </button>
              <button title={tr("Открыть в браузере")} className="press text-ink-3 hover:text-ink" onClick={() => call("open_url", { url: phone.url })}>
                <ExternalLink size={11} />
              </button>
            </div>
            {phone.firewall === false && (
              <button
                onClick={async () => sync(await call("phone_firewall_allow"))}
                className="press w-full h-6 rounded-lg bg-[#ffb340]/20 text-[#ffb340] text-[10.5px] font-medium"
                title={tr("Без этого Windows может блокировать подключение с телефона")}
              >
                {tr("Разрешить в брандмауэре")}
              </button>
            )}
            <div className="w-full flex gap-1.5">
              <button title={tr("Отправить буфер на телефон")} onClick={offerClip} className="tile-btn flex-1 h-7 text-[11px] flex items-center justify-center gap-1">
                <ClipboardList size={11} />{tr("Буфер")}
              </button>
              {shelf.length > 0 && (
                <button title={tr("Отправить все файлы полки")} onClick={offerAll} className="tile-btn flex-1 h-7 text-[11px] flex items-center justify-center gap-1">
                  {tr("Все")}
                </button>
              )}
            </div>
            <button onClick={toggle} className="press w-full h-7 rounded-lg bg-danger/20 text-danger text-[11.5px] font-medium mt-auto">
              {tr("Остановить")}
            </button>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-center px-1">
            <div className="text-[11.5px] text-ink-2 leading-snug">
              {tr("Локальный сайт для обмена фото, видео, файлами и текстом с телефоном по Wi-Fi.")}
            </div>
            <button onClick={toggle} className="press w-full h-9 rounded-xl bg-accent text-black text-[12.5px] font-semibold">
              {tr("Запустить Лови!")}
            </button>
          </div>
        )}
      </div>

      {/* Right: Shelf files */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center justify-between mb-1">
          <div className="text-[11.5px] text-ink-3">
            {shelf.length ? `${shelf.length}${tr(" на полке · двойной клик — открыть")}` : tr("Полка файлов")}
          </div>
          <div className="flex items-center gap-2">
            <button className="press text-[11.5px] text-ink-2 hover:text-ink" onClick={pinText}>
              {tr("+ Текст из буфера")}
            </button>
            {shelf.length > 0 && (
              <button className="press text-[11.5px] text-ink-3 hover:text-danger" onClick={() => { useIsland.setState({ shelf: [] }); st().saveShelf(); }}>
                {tr("Очистить")}
              </button>
            )}
          </div>
        </div>
        {preview && (
          <div className="absolute inset-0 z-40 bg-black/85 backdrop-blur-md rounded-2xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[12px]">
              <span className="truncate font-medium">{preview.name}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button className="press h-6 px-2 rounded-md bg-white/15 hover:bg-white/25" onClick={() => call("open_path", { path: preview.path })}>{tr("Открыть")}</button>
                <button className="press h-6 px-2 rounded-md bg-white/15 hover:bg-white/25" onClick={() => call("reveal_path", { path: preview.path })}>{tr("Папка")}</button>
                <button className="press w-6 h-6 rounded-md bg-white/15 hover:bg-white/25 flex items-center justify-center" onClick={() => setPreview(null)}><X size={13} /></button>
              </div>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center">
              <img src={preview.thumb} className="max-w-full max-h-full rounded-xl object-contain" />
            </div>
          </div>
        )}
        <div className="relative flex-1 min-w-0">
          <div className="absolute left-0 right-0 top-[118px] h-[3px] rounded-full" style={{ background: "linear-gradient(90deg, transparent, var(--tile-hover) 8%, var(--tile-hover) 92%, transparent)" }} />
          {shelf.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-ink-3 text-[12.5px] gap-1 pb-8 text-center">
              <div>{tr("Перетащите файлы на остров — они полежат здесь")}</div>
              <div className="text-[11px]">{tr("Или пришлите с телефона через «Лови!»")}</div>
            </div>
          ) : (
            <div className="flex gap-2.5 overflow-x-auto scroll-x-hide pt-[20px] h-full" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
              {shelf.map((it) => (
                <Card key={it.path} it={it} phoneOn={phone.running} onSend={offerFile} onPreview={setPreview} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
