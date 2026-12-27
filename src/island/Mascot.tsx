import { tr, locale } from "../i18n";
import { useEffect, useRef, useState } from "react";
import type { Mood } from "../store";
import { SantaHat, Snowman, type HolidayMode } from "./Festive";

const MOOD_COLOR: Record<Mood, string> = {
  idle: "#ffffff",
  music: "#F0997B",
  think: "#AFA9EC",
  happy: "#97C459",
  eat: "#85B7EB",
  attn: "#EF9F27",
  sad: "#ff6b6b",
  sleep: "#5F5E5A",
};
export const moodColor = (m: Mood, accent?: string) => (m === "music" && accent ? accent : MOOD_COLOR[m]);

function useLook(cursor: { x: number; y: number } | null, cx: number, rx = 5.5, ry = 3.5) {
  if (!cursor) return { lx: 0, ly: 0 };
  const dx = cursor.x - cx;
  const dy = cursor.y - 15;
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(1, d / 260);
  return { lx: (dx / d) * rx * k, ly: (dy / d) * ry * k };
}

function useBlink() {
  const [b, setB] = useState(false);
  useEffect(() => {
    let t: number;
    const loop = () => {
      t = window.setTimeout(() => {
        setB(true);
        window.setTimeout(() => setB(false), 130);
        loop();
      }, 2400 + Math.random() * 3600);
    };
    loop();
    return () => clearTimeout(t);
  }, []);
  return b;
}

/** Two crisp white pill eyes inside the island (`eyes`, kind `face`) that smoothly track the cursor anywhere on screen. */
export function Eyes({ mood, cursor, cx, beat, holiday = "off" }: { mood: Mood; cursor: { x: number; y: number } | null; cx: number; beat: number; holiday?: HolidayMode }) {
  const blink = useBlink();
  const { lx, ly } = useLook(cursor, cx, 5.5, 3.4);
  const sleep = mood === "sleep";
  const happy = mood === "happy" || mood === "eat";
  const sad = mood === "sad";
  const attn = mood === "attn";
  const h = sleep ? 2.5 : blink ? 2 : happy ? 5 : attn ? 14 : 12.5;
  const bob = mood === "music" ? -beat * 2 : 0;
  const fill = mood === "think" ? "#c4b5fd" : "var(--ink)";
  const eye = (x: number) =>
    happy ? (
      <path
        d={`M${x - 5.5},${16.5 + bob} Q${x},${8.5 + bob} ${x + 5.5},${16.5 + bob}`}
        stroke={fill}
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        style={{ transform: `translate(${lx * 0.5}px, ${ly * 0.4}px)`, transition: "transform 120ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
      />
    ) : (
      <rect
        x={x - 3.6}
        y={15 - h / 2 + bob + (sad ? 1 : 0)}
        width={7.2}
        height={h}
        rx={3.6}
        fill={fill}
        style={{
          transform: `translate(${lx}px, ${ly}px)`,
          transition: "transform 115ms cubic-bezier(0.2, 0.8, 0.2, 1), height 90ms ease, y 90ms ease",
          filter: mood === "idle" ? "drop-shadow(0 0 3px rgba(255,255,255,0.22))" : undefined,
        }}
      />
    );
  return (
    <svg width="68" height="30" viewBox="0 0 68 30" className="shrink-0 overflow-visible">
      {eye(23)}
      {eye(45)}
      {holiday === "maslenitsa" && (
        <g style={{ transform: `translateY(${bob * 0.5}px)` }}>
          {/* Wide golden blin draped across the top of the eyes, drooping at the sides */}
          <path d="M11,11 Q34,2 57,11 C59.5,12 58.5,15.5 55.5,14.8 Q49,13 45,14.5 Q34,11.5 23,14.5 Q19,13 12.5,14.8 C9.5,15.5 8.5,12 11,11 Z" fill="#d97706" />
          <path d="M12,10.2 Q34,2.8 56,10.2 C57.6,10.8 56.8,13.6 54.4,13 Q48,11.5 45,13 Q34,10 23,13 Q20,11.5 13.6,13 C11.2,13.6 10.4,10.8 12,10.2 Z" fill="#fbbf24" />
          <ellipse cx="29" cy="8.2" rx="6" ry="1.4" fill="#fef08a" opacity="0.6" />
          <rect x="33" y="4.8" width="6.5" height="3" rx="1" fill="#fef9c3" transform="rotate(-7 36 6.3)" />
        </g>
      )}
      {holiday === "newyear" && (
        <g>
          <SantaHat x={34} y={5} scale={0.92} rot={-6} />
          <circle cx="11" cy="8" r="1.4" fill="#fde047" opacity="0.9" />
          <circle cx="57" cy="9" r="1.1" fill="#ffffff" opacity="0.85" />
          <circle cx="55" cy="23" r="1" fill="#7dd3fc" opacity="0.8" />
        </g>
      )}
      {sad && (
        <>
          <path d="M16,6 L27,9.5" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
          <path d="M52,6 L41,9.5" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {sleep && (
        <text x="56" y="10" fontSize="8" fill="var(--ink-3)" className="tabular">
          z
        </text>
      )}
    </svg>
  );
}

/** Gemini-style glowing white 4-point star with cute dark pill eyes that smoothly track the cursor. */
export function Gemini({ mood, cursor, cx, beat, holiday = "off" }: { mood: Mood; cursor: { x: number; y: number } | null; cx: number; beat: number; holiday?: HolidayMode }) {
  const blink = useBlink();
  const { lx, ly } = useLook(cursor, cx, 2.8, 2.2);
  const [t, setT] = useState(0);
  useEffect(() => {
    let r = 0;
    const loop = (ts: number) => {
      setT(ts);
      r = requestAnimationFrame(loop);
    };
    r = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(r);
  }, []);
  const sleep = mood === "sleep";
  const happy = mood === "happy" || mood === "eat";
  const attn = mood === "attn";
  const starFill = mood === "think" ? "#e0e7ff" : mood === "sad" ? "#fecaca" : "#ffffff";
  const aura = mood === "think" ? "rgba(165,180,252,0.75)" : mood === "attn" ? "rgba(252,211,77,0.65)" : "rgba(255,255,255,0.45)";
  const scale = 1 + (mood === "music" ? beat * 0.14 : Math.sin(t / 1200) * 0.035);
  const rot = mood === "think" ? Math.sin(t / 350) * 8 : Math.sin(t / 2200) * 2.5;
  const eyeH = sleep ? 1.2 : blink ? 1.0 : attn ? 5.2 : 4.4;
  return (
    <svg width="32" height="30" viewBox="0 0 32 30" className="shrink-0 overflow-visible">
      <g
        transform={`translate(16 15) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(3)}) translate(-16 -15)`}
        style={{ filter: `drop-shadow(0 0 5px ${aura})` }}
      >
        <path
          d="M16,1 Q17.2,12.2 30,15 Q17.2,17.8 16,29 Q14.8,17.8 2,15 Q14.8,12.2 16,1 Z"
          fill={starFill}
        />
        {happy ? (
          <>
            <path d={`M11.3,15.6 Q13.1,12.6 14.9,15.6`} stroke="#111115" strokeWidth="1.5" fill="none" strokeLinecap="round" style={{ transform: `translate(${lx * 0.6}px, ${ly * 0.5}px)`, transition: "transform 115ms cubic-bezier(0.2, 0.8, 0.2, 1)" }} />
            <path d={`M17.1,15.6 Q18.9,12.6 20.7,15.6`} stroke="#111115" strokeWidth="1.5" fill="none" strokeLinecap="round" style={{ transform: `translate(${lx * 0.6}px, ${ly * 0.5}px)`, transition: "transform 115ms cubic-bezier(0.2, 0.8, 0.2, 1)" }} />
          </>
        ) : (
          <>
            <rect
              x={12.0}
              y={15 - eyeH / 2}
              width={2.6}
              height={eyeH}
              rx={1.3}
              fill="#111115"
              style={{ transform: `translate(${lx}px, ${ly}px)`, transition: "transform 115ms cubic-bezier(0.2, 0.8, 0.2, 1), height 90ms ease" }}
            />
            <rect
              x={17.4}
              y={15 - eyeH / 2}
              width={2.6}
              height={eyeH}
              rx={1.3}
              fill="#111115"
              style={{ transform: `translate(${lx}px, ${ly}px)`, transition: "transform 115ms cubic-bezier(0.2, 0.8, 0.2, 1), height 90ms ease" }}
            />
          </>
        )}
        {/* Holiday accessories anchored to the star itself */}
        {holiday === "newyear" && <SantaHat x={17} y={4.5} scale={0.62} rot={18} />}
        {holiday === "maslenitsa" && (
          <g transform="translate(23.5 11.5) rotate(26)">
            <ellipse cx="0" cy="0.8" rx="6.5" ry="2.6" fill="#d97706" />
            <ellipse cx="0" cy="-0.3" rx="6.3" ry="2.3" fill="#fbbf24" />
            <rect x="-1.8" y="-2.2" width="3.6" height="1.8" rx="0.6" fill="#fef9c3" />
          </g>
        )}
      </g>
      {sleep && (
        <text x="25" y="8" fontSize="6.5" fill="var(--ink-3)">
          z
        </text>
      )}
    </svg>
  );
}

const PIX = [
  "..X.....X..",
  "...X...X...",
  "..XXXXXXX..",
  ".XX.XXX.XX.",
  "XXXXXXXXXXX",
  "X.XXXXXXX.X",
  "X.X.....X.X",
  "...XX.XX...",
];
/** 8-bit hero on an 11×8 matrix (`pixel`). */
export function Pixel({ mood, beat, holiday = "off" }: { mood: Mood; beat: number; holiday?: HolidayMode }) {
  const [f, setF] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setF((x) => x + 1), mood === "sleep" ? 900 : 380);
    return () => clearInterval(t);
  }, [mood]);
  const col = { idle: "#D97757", music: "#D97757", think: "#8ea2ff", happy: "#5fe0a0", eat: "#5fe0a0", attn: "#fcd34d", sad: "#ff6b6b", sleep: "#8b8d98" }[mood];
  const rows = PIX.map((r, i) => (i === 7 && f % 2 ? "..XX...XX.." : r));
  const jump = mood === "happy" ? (f % 2 ? -2 : 0) : mood === "music" ? -beat * 2 : 0;
  return (
    <svg width="34" height="26" viewBox="0 0 34 26" className="shrink-0 overflow-visible">
      <g transform={`translate(0 ${jump + 1})`}>
        {rows.flatMap((r, y) =>
          [...r].map((c, x) => (c === "X" ? <rect key={`${x}-${y}`} x={x * 3 + 0.5} y={y * 3} width={3} height={3} fill={col} /> : null)),
        )}
        {/* Blin tucked snugly BETWEEN the two pixel ears */}
        {holiday === "maslenitsa" && (
          <g transform="translate(17 5)">
            <ellipse cx="0" cy="1" rx="7.2" ry="2.5" fill="#d97706" />
            <ellipse cx="0" cy="0" rx="7" ry="2.2" fill="#fbbf24" />
            <rect x="-2" y="-1.8" width="4" height="1.8" rx="0.6" fill="#fef9c3" />
          </g>
        )}
        {/* Santa hat perched on one ear */}
        {holiday === "newyear" && <SantaHat x={25.5} y={2} scale={0.56} rot={20} />}
      </g>
      {mood === "sleep" && (
        <text x="27" y="8" fontSize="7" fill="var(--ink-3)">
          Z
        </text>
      )}
    </svg>
  );
}

/** Living flame (`spark`). New Year: cozy brick fireplace! Maslenitsa: heating a frying pan! */
export function Spark({ mood, beat, holiday = "off" }: { mood: Mood; beat: number; holiday?: HolidayMode }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    let r = 0;
    const loop = (ts: number) => {
      setT(ts);
      r = requestAnimationFrame(loop);
    };
    r = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(r);
  }, []);
  const col = moodColor(mood === "idle" ? "music" : mood);
  const s = 1 + beat * 0.25 + Math.sin(t / 180) * 0.06;
  const sway = Math.sin(t / 260) * 1.6;
  if (holiday === "newyear") {
    return (
      <svg width="32" height="28" viewBox="0 0 32 28" className="shrink-0 overflow-visible">
        {/* Cozy brick New Year fireplace */}
        <rect x="2" y="4" width="28" height="22" rx="2" fill="#7c2d12" stroke="#451a03" strokeWidth="1" />
        {/* Mantel */}
        <rect x="0.5" y="2.5" width="31" height="4" rx="1.2" fill="#92400e" />
        {/* Little green garland / holly on mantel */}
        <path d="M3,6.5 Q10,9.5 16,6.8 Q22,9.5 29,6.5" fill="none" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" />
        <circle cx="9" cy="8" r="1.2" fill="#ef4444" />
        <circle cx="23" cy="8" r="1.2" fill="#facc15" />
        {/* Mini stocking */}
        <path d="M25.5,6.8 L25.5,12.5 L28,12.5 L28,14.5 L24,14.5 L24,6.8 Z" fill="#ef4444" />
        <rect x="23.6" y="6.3" width="2.4" height="1.6" rx="0.6" fill="#f8fafc" />
        {/* Hearth opening */}
        <path d="M7,26 L7,14 Q16,9 25,14 L25,26 Z" fill="#1c1917" />
        {/* Logs */}
        <rect x="9.5" y="21.5" width="13" height="3.2" rx="1.4" fill="#5c2d0c" transform="rotate(-7 16 23)" />
        <rect x="10" y="22" width="12" height="3" rx="1.3" fill="#713f12" transform="rotate(8 16 23.5)" />
        {/* Animated Spark flame inside fireplace */}
        <g transform={`translate(16 22.5) scale(${(s * 0.72).toFixed(2)}) translate(-16 -22.5)`}>
          <path d={`M16,10 C${19 + sway},14 21,17 20,20 C19.2,22 17.6,23 16,23 C14.4,23 12.8,22 12,20 C11,17 ${13 + sway},14 16,10 Z`} fill="#fb923c" />
          <path d={`M16,14.5 C${17.5 + sway / 2},17 18.2,18.6 17.8,20.5 C17.3,21.8 16.7,22.4 16,22.4 C15.3,22.4 14.7,21.8 14.2,20.5 C13.8,18.6 ${14.5 + sway / 2},17 16,14.5 Z`} fill="#fef08a" />
        </g>
        {/* Hearth base */}
        <rect x="1" y="25" width="30" height="2.6" rx="1" fill="#44403c" />
      </svg>
    );
  }
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" className="shrink-0 overflow-visible">
      <g transform={`translate(13 23) scale(${s}) translate(-13 -23)`}>
        <path d={`M13,3 C${17 + sway},9 20,13 19,17 C18,21 15.5,23 13,23 C10.5,23 8,21 7,17 C6,13 ${9 + sway},9 13,3 Z`} fill={col} opacity="0.95" />
        <path d={`M13,11 C${15 + sway / 2},14 16,16 15.5,18.5 C15,20.5 14,21.5 13,21.5 C12,21.5 11,20.5 10.5,18.5 C10,16 ${11 + sway / 2},14 13,11 Z`} fill="#fff" opacity="0.7" />
      </g>
      {holiday === "maslenitsa" && (
        <g transform="translate(13 4)">
          <rect x="-10" y="-1" width="20" height="2.6" rx="1.2" fill="#334155" />
          <ellipse cx="0" cy="-1.6" rx="8.5" ry="2.2" fill="#f59e0b" />
          <rect x="-2" y="-3.2" width="4" height="1.6" rx="0.6" fill="#fef9c3" />
        </g>
      )}
    </svg>
  );
}

/** Kitty face with ears, whiskers and bell (`cat`). */
export function Cat({ mood, cursor, cx, holiday = "off" }: { mood: Mood; cursor: { x: number; y: number } | null; cx: number; holiday?: HolidayMode }) {
  const blink = useBlink();
  const { lx } = useLook(cursor, cx);
  const c = moodColor(mood === "idle" ? "eat" : mood);
  const closed = blink || mood === "sleep" || mood === "happy";
  return (
    <svg width="34" height="28" viewBox="0 0 34 28" className="shrink-0 overflow-visible">
      <path d="M5,10 L8,2 L13,7 L21,7 L26,2 L29,10 Q31,24 17,25 Q3,24 5,10 Z" fill="var(--ink)" />
      {closed ? (
        <>
          <path d="M10,14 q2.5,-2 5,0" stroke="#000" strokeWidth="1.6" fill="none" />
          <path d="M19,14 q2.5,-2 5,0" stroke="#000" strokeWidth="1.6" fill="none" />
        </>
      ) : (
        <>
          <ellipse cx={12.5 + lx * 0.6} cy="14" rx="1.8" ry="2.6" fill="#000" />
          <ellipse cx={21.5 + lx * 0.6} cy="14" rx="1.8" ry="2.6" fill="#000" />
        </>
      )}
      <path d="M16,18 L18,18 L17,19.3 Z" fill="#e88" />
      {holiday === "newyear" ? (
        <>
          {/* Cozy red holiday scarf with dangling tail & golden bell */}
          <path d="M7,22 Q17,26 27,22 L27,24.5 Q17,28 7,24.5 Z" fill="#ef4444" />
          <rect x="20.5" y="23.8" width="3.2" height="5" rx="1.2" fill="#dc2626" />
          <circle cx="17" cy="25.5" r="2.2" fill="#facc15" />
          <SantaHat x={17} y={6.8} scale={0.72} rot={-12} />
        </>
      ) : (
        <circle cx="17" cy="25.5" r="2" fill={c} />
      )}
      {holiday === "maslenitsa" && (
        <g transform="translate(17 6.5)">
          <ellipse cx="0" cy="0.8" rx="6.8" ry="2.2" fill="#d97706" />
          <ellipse cx="0" cy="-0.2" rx="6.5" ry="2" fill="#fbbf24" />
          <rect x="-1.8" y="-1.8" width="3.6" height="1.6" rx="0.6" fill="#fef9c3" />
        </g>
      )}
    </svg>
  );
}

/** Robot with screen face and blinking antenna (`bot`). */
export function Bot({ mood, holiday = "off" }: { mood: Mood; holiday?: HolidayMode }) {
  const blink = useBlink();
  const c = holiday === "newyear" ? "#22c55e" : moodColor(mood === "idle" ? "think" : mood);
  return (
    <svg width="30" height="28" viewBox="0 0 30 28" className="shrink-0 overflow-visible">
      <line x1="15" y1="2" x2="15" y2="6" stroke="var(--ink-2)" strokeWidth="1.5" />
      <circle cx="15" cy="2.5" r="2" fill={holiday === "newyear" ? "#ef4444" : c} className={mood === "think" ? "rec-dot" : ""} />
      <rect x="4" y="6" width="22" height="18" rx="5" fill="var(--ink)" />
      <rect x="7" y="9" width="16" height="11" rx="3" fill="#0b0b10" />
      {mood === "happy" ? (
        <path d="M10,15 q2,-3 4,0 M16,15 q2,-3 4,0" stroke={c} strokeWidth="1.5" fill="none" />
      ) : (
        <>
          <rect x="10" y={blink ? 14 : 12} width="3" height={blink ? 1 : 4} rx="1" fill={c} />
          <rect x="17" y={blink ? 14 : 12} width="3" height={blink ? 1 : 4} rx="1" fill={c} />
        </>
      )}
      {holiday === "newyear" && <SantaHat x={20.5} y={6.5} scale={0.58} rot={16} />}
      {holiday === "maslenitsa" && (
        <g transform="translate(15 5.6)">
          <ellipse cx="0" cy="0.8" rx="8.2" ry="2.4" fill="#d97706" />
          <ellipse cx="0" cy="-0.3" rx="8" ry="2.2" fill="#fbbf24" />
          <rect x="-2.2" y="-2" width="4.4" height="1.7" rx="0.6" fill="#fef9c3" />
        </g>
      )}
    </svg>
  );
}

/** Springy jelly blob (`blob`). */
export function Blob({ mood, beat, holiday = "off" }: { mood: Mood; beat: number; holiday?: HolidayMode }) {
  const blink = useBlink();
  const c = moodColor(mood === "idle" ? "happy" : mood);
  const sq = 1 + beat * 0.18;
  return (
    <svg width="32" height="28" viewBox="0 0 32 28" className="shrink-0 overflow-visible">
      <g transform={`translate(16 26) scale(${1 / sq + 0.15} ${sq - 0.1}) translate(-16 -26)`}>
        <path d="M4,24 Q3,6 16,5 Q29,6 28,24 Q16,27 4,24 Z" fill={c} />
        <ellipse cx="12" cy="15" rx="1.8" ry={blink ? 0.4 : 2.4} fill="#111" />
        <ellipse cx="20" cy="15" rx="1.8" ry={blink ? 0.4 : 2.4} fill="#111" />
        <ellipse cx="9" cy="19" rx="2.2" ry="1.2" fill="#ff8fa3" opacity="0.6" />
        <ellipse cx="23" cy="19" rx="2.2" ry="1.2" fill="#ff8fa3" opacity="0.6" />
        {holiday === "newyear" && <SantaHat x={16} y={6} scale={0.76} rot={-10} />}
        {holiday === "maslenitsa" && (
          <g transform="translate(16 5.5)">
            <ellipse cx="0" cy="0.8" rx="9" ry="2.6" fill="#d97706" />
            <ellipse cx="0" cy="-0.4" rx="8.8" ry="2.3" fill="#fbbf24" />
            <rect x="-2.4" y="-2.2" width="4.8" height="1.9" rx="0.7" fill="#fef9c3" />
          </g>
        )}
      </g>
    </svg>
  );
}

const KAO: Record<Mood, string> = {
  idle: "(・ω・)",
  music: "(♪´▽`)",
  think: "(・_・?)",
  happy: "(＾▽＾)",
  eat: "(っ˘ڡ˘ς)",
  attn: "(°ロ°)!",
  sad: "(╥﹏╥)",
  sleep: "(－_－) zzZ",
};
export function Kao({ mood, holiday = "off" }: { mood: Mood; holiday?: HolidayMode }) {
  const prefix = holiday === "newyear" ? "❄" : holiday === "maslenitsa" ? "☀" : "";
  return <span className="text-[12px] whitespace-nowrap text-ink-2 shrink-0">{prefix}{KAO[mood]}</span>;
}

/** Newton's cradle (`cradle`) – balls click on the beat. */
export function Cradle({ beat, mood, holiday = "off" }: { beat: number; mood: Mood; holiday?: HolidayMode }) {
  const ref = useRef(0);
  const [t, setT] = useState(0);
  useEffect(() => {
    let r = 0;
    const loop = (ts: number) => {
      ref.current = ts;
      setT(ts);
      r = requestAnimationFrame(loop);
    };
    r = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(r);
  }, []);
  const amp = mood === "sleep" ? 0 : mood === "music" ? 0.35 + beat * 0.3 : 0.35;
  const ph = Math.sin(t / 260);
  const a1 = ph < 0 ? ph * amp : 0;
  const a5 = ph > 0 ? ph * amp : 0;
  const ball = (x: number, a: number, i: number) => {
    const px = x + Math.sin(a) * 14;
    const py = 3 + Math.cos(a) * 14;
    const fill = holiday === "newyear" ? (i % 2 === 0 ? "#ef4444" : "#facc15") : holiday === "maslenitsa" ? "#f59e0b" : "var(--ink)";
    return (
      <g key={i}>
        <line x1={x} y1="3" x2={px} y2={py} stroke="var(--ink-3)" strokeWidth="0.8" />
        <circle cx={px} cy={py} r="3.2" fill={fill} />
      </g>
    );
  };
  return (
    <svg width="40" height="24" viewBox="0 0 40 24" className="shrink-0">
      <line x1="4" y1="3" x2="36" y2="3" stroke="var(--ink-2)" strokeWidth="1.2" />
      {[8, 14.5, 20, 25.5, 32].map((x, i) => ball(x, i === 0 ? a1 : i === 4 ? a5 : 0, i))}
    </svg>
  );
}

export const CHARACTERS: { id: string; name: string; group: string }[] = [
  { id: "liquid", name: tr("Жидкий остров"), group: tr("Сам остров") },
  { id: "eyes", name: tr("Глазки"), group: tr("Сам остров") },
  { id: "none", name: tr("Без персонажа"), group: tr("Сам остров") },
  { id:"orbit", name:tr("Виток"), group:tr("Персонажи") },
  { id:"fennec", name:tr("Фенек"), group:tr("Персонажи") },
  { id:"sprig", name:tr("Росток"), group:tr("Персонажи") },
  { id: "snowman", name: tr("Снеговичок"), group: tr("Праздничные") },
  { id: "gemini", name: "Gemini", group: tr("Персонажи") },
  { id: "pixel", name: tr("Пиксель"), group: tr("Персонажи") },
  { id: "spark", name: tr("Искра"), group: tr("Персонажи") },
  { id: "bot", name: tr("Бот"), group: tr("Персонажи") },
  { id: "cat", name: tr("Котик"), group: tr("Персонажи") },
  { id: "blob", name: tr("Капля"), group: tr("Персонажи") },
  { id: "kao", name: tr("Каомодзи"), group: tr("Персонажи") },
  { id: "cradle", name: tr("Маятник Ньютона"), group: tr("Предметы") },
];

export function Mascot({ id, mood, cursor, cx, beat, holiday = "off" }: { id: string; mood: Mood; cursor: { x: number; y: number } | null; cx: number; beat: number; holiday?: HolidayMode }) {
  switch (id) {
    case "orbit": case "fennec": case "sprig":
      return <Companion {...{id,mood,cursor,cx,beat,holiday}}/>;
    case "snowman":
      return <Snowman mood={mood} beat={beat} size={28} />;
    case "gemini":
      return <Gemini mood={mood} cursor={cursor} cx={cx} beat={beat} holiday={holiday} />;
    case "pixel":
      return <Pixel mood={mood} beat={beat} holiday={holiday} />;
    case "spark":
      return <Spark mood={mood} beat={beat} holiday={holiday} />;
    case "cat":
      return <Cat mood={mood} cursor={cursor} cx={cx} holiday={holiday} />;
    case "bot":
      return <Bot mood={mood} holiday={holiday} />;
    case "blob":
      return <Blob mood={mood} beat={beat} holiday={holiday} />;
    case "kao":
      return <Kao mood={mood} holiday={holiday} />;
    case "cradle":
      return <Cradle mood={mood} beat={beat} holiday={holiday} />;
    default:
      return null;
  }
}

function Companion({id,mood,cursor,cx,beat,holiday}:Parameters<typeof Mascot>[0]) {
  const {lx,ly}=useLook(cursor,cx,2.4,1.6);
  const closed=useBlink() || mood==="sleep";
  const fox=id==="fennec", plant=id==="sprig";
  return <svg viewBox="0 0 36 34" width="31" height="29" aria-hidden="true" style={{overflow:"visible"}}>
    <g transform={"translate(0 "+(mood==="music"?-beat*1.7:0)+")"}>
      {fox ? <>
        <path d="M5 19Q1 12 3 2Q10 3 14 10Q18 9 22 10Q26 3 33 2Q35 12 31 19Q31 28 18 32Q5 28 5 19Z" fill="#ff984b" stroke="#ffe0a6"/>
        <path d="M6 6L11 12L7 15ZM30 6L25 12L29 15Z" fill="#993c42"/>
        <path d="M4 20Q13 19 18 25Q23 19 32 20Q30 29 18 32Q6 29 4 20" fill="#ffefda"/>
        <path d="M15 25H21Q18 31 15 25" fill="#3c2233"/>
      </> : plant ? <>
        <path d="M18 15Q2 14 4 2Q17 2 18 12Q18 1 32 2Q32 13 18 15" fill="#7ade90" stroke="#d3ffb0"/>
        <path d="M18 17V10L26 6M18 11L10 6" fill="none" stroke="#166f50" strokeWidth="1.7"/>
        <path d="M4 23Q3 12 18 12Q33 12 32 23Q32 32 18 32Q4 32 4 23" fill="#bff299" stroke="#e6ffcb"/>
        <path d="M7 25h3m16 0h3" stroke="#ff8f7e" strokeWidth="2.4" strokeLinecap="round"/>
      </> : <>
        <path d="M18 2Q25 1 28 8Q36 10 34 19Q35 26 27 28Q23 35 15 31Q6 33 5 25Q-2 20 3 13Q3 6 11 6Q14 2 18 2Z" fill="#171c2b" stroke="#cadbf6" strokeWidth="1.5"/>
        {[0,60,120,180,240,300].map(angle=><path key={angle} d="M9 10Q16 3 24 11" fill="none" stroke="#63728b" strokeWidth="1.35" transform={"rotate("+angle+" 18 17)"}/>)}
      </>}
      <g transform={"translate("+lx+" "+(ly+(plant?4:fox?1:0))+")"} fill={plant||fox?"#172531":"#f4fcff"}>
        {[13,23].map(x=><rect key={x} x={x-1.9} y={closed?16:13.6} width="3.8" height={closed?1.4:7} rx="1.9"/>)}
        {mood==="happy"&&<path d="M15 22q3 3 6 0" fill="none" stroke={plant||fox?"#172531":"white"}/>}
      </g>
      {holiday==="newyear"&&<path d="M8 7Q16 -6 28 3L31 7Q19 3 8 9" fill="#f35b5d" stroke="#fff"/>}
    </g>
  </svg>
}
