import { tr, locale } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { call } from "../ipc";

export function Overlay() {
  const [frame, setFrame] = useState<{ image: string; w: number; h: number; mode: string } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [cur, setCur] = useState({ x: 0, y: 0 });
  const [patch, setPatch] = useState<string[]>([]);
  const down = useRef(false);

  useEffect(() => {
    call<any>("capture_frame").then((f) => {
      if (f) {
        setFrame(f);
        requestAnimationFrame(() => call("capture_show"));
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") call("capture_cancel");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!frame) return null;

  const scaleX = frame.w / window.innerWidth;
  const scaleY = frame.h / window.innerHeight;
  const toImg = (cx: number, cy: number) => ({ x: Math.round(cx * scaleX), y: Math.round(cy * scaleY) });

  const rect = drag
    ? {
        x: Math.min(drag.x0, drag.x1),
        y: Math.min(drag.y0, drag.y1),
        w: Math.abs(drag.x1 - drag.x0),
        h: Math.abs(drag.y1 - drag.y0),
      }
    : null;

  const centerHex = patch[60] || "#000000";

  return (
    <div
      className="fixed inset-0 select-none overflow-hidden"
      style={{ cursor: "crosshair" }}
      onContextMenu={(e) => {
        e.preventDefault();
        call("capture_cancel");
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        const p = toImg(e.clientX, e.clientY);
        if (frame.mode === "color") {
          call("capture_finish", { x: p.x, y: p.y, w: 1, h: 1 });
          return;
        }
        down.current = true;
        setDrag({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
      }}
      onMouseMove={(e) => {
        setCur({ x: e.clientX, y: e.clientY });
        if (frame.mode === "color") {
          const p = toImg(e.clientX, e.clientY);
          call<string[]>("color_patch", { x: p.x, y: p.y }).then((arr) => arr && setPatch(arr));
        }
        if (down.current && drag) setDrag({ ...drag, x1: e.clientX, y1: e.clientY });
      }}
      onMouseUp={() => {
        if (!down.current || !drag) return;
        down.current = false;
        const a = toImg(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1));
        const b = toImg(Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1));
        call("capture_finish", { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y });
      }}
    >
      <img src={frame.image} draggable={false} className="w-full h-full object-fill pointer-events-none" />
      <div className="fixed inset-0 pointer-events-none" style={{ background: frame.mode === "color" ? "transparent" : "rgba(0,0,0,0.35)" }} />

      {rect && rect.w > 1 && rect.h > 1 && (
        <div
          className="fixed pointer-events-none"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.w,
            height: rect.h,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.35), 0 0 0 2px #8ea2ff",
          }}
        >
          <span className="absolute -top-6 left-0 text-[11px] tabular bg-black/80 text-white px-1.5 py-0.5 rounded">
            {Math.round(rect.w * scaleX)} × {Math.round(rect.h * scaleY)}
          </span>
        </div>
      )}

      {frame.mode === "color" && patch.length === 121 && (
        <div
          className="fixed pointer-events-none rounded-xl overflow-hidden shadow-2xl border border-white/30 bg-black"
          style={{
            left: Math.min(window.innerWidth - 130, cur.x + 20),
            top: Math.min(window.innerHeight - 150, cur.y + 20),
            width: 110,
          }}
        >
          <div className="grid grid-cols-11 w-[110px] h-[110px]">
            {patch.map((c, i) => (
              <div key={i} style={{ background: c, outline: i === 60 ? "1.5px solid #fff" : undefined, zIndex: i === 60 ? 2 : 0 }} />
            ))}
          </div>
          <div className="text-[11px] text-center py-1 font-mono text-white">{centerHex.toUpperCase()}</div>
        </div>
      )}

      <div className="fixed top-4 left-1/2 -translate-x-1/2 pointer-events-none bg-black/75 text-white/90 text-[12px] px-3 py-1.5 rounded-full">
        {frame.mode === "color"
          ? tr("Клик — скопировать цвет · Esc — отмена")
          : frame.mode === "record_gif"
            ? tr("Выделите область для записи GIF · Esc или ПКМ — отмена")
            : frame.mode === "record_video"
              ? tr("Выделите область для записи видео · Esc или ПКМ — отмена")
              : tr("Выделите область · Esc или ПКМ — отмена")}
      </div>
    </div>
  );
}
