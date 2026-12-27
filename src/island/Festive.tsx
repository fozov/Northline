import { useEffect, useRef, useState } from "react";

export type HolidayMode = string;
export type GarlandMode = "off" | "blink" | "wave" | "music" | "chase" | "warm" | "twinkle";
export type GarlandStyle = "bottom" | "wrap";

export { Garland } from "./LightString";

/** The roof follows the island, while released snow falls in viewport coordinates. */
export function SnowCap({ expanded, trackRef }: { expanded: boolean; trackRef: React.RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<{
    cols: Float32Array;
    shed: { x: number; y: number; vx: number; vy: number; r: number; sway: number; phase: number; life: number; age: number }[];
    lastExp: boolean;
    roof: { left: number; width: number; y: number } | null;
  }>({
    cols: new Float32Array(56).fill(1.4),
    shed: [],
    lastExp: expanded,
    roof: null,
  });
  const live = useRef(expanded);
  live.current = expanded;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    // Fixed backing buffer centered on the island: NEVER reallocates `c.width` during spring resize,
    // which completely eliminates right-edge flashing / flicker while stretching!
    const CW = 840;
    const CH = 280;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(CW * dpr);
    c.height = Math.round(CH * dpr);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect) return;
      const exp = live.current;
      const viewport = c.getBoundingClientRect();
      const w = rect.width;
      const S = stateRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, CW, CH);

      const n = S.cols.length;
      const inset = Math.min(22, w * 0.11);
      const usableW = Math.max(40, w - inset * 2);
      const ox = rect.left - viewport.left + inset;
      const baseY = rect.top - viewport.top + 2;
      const roof = { left: ox, width: usableW, y: baseY };

      if (exp && !S.lastExp) {
        const origin = S.roof ?? roof;
        const dropCount = 32;
        for (let k = 0; k < dropCount; k++) {
          const u = (k + Math.random()) / dropCount;
          const idx = Math.min(n - 1, Math.floor(u * n));
          S.shed.push({
            x: origin.left + u * origin.width,
            y: origin.y - S.cols[idx] * 0.45,
            vx: (u - 0.5) * 75,
            vy: 22 + Math.random() * 25,
            r: 1.5 + Math.random() * 3.8,
            sway: 5 + Math.random() * 12,
            phase: Math.random() * Math.PI * 2,
            life: 1.0 + Math.random() * 1.35,
            age: 0,
          });
          S.cols[idx] = Math.max(0.8, S.cols[idx] * 0.65);
        }
      }
      S.lastExp = exp;
      S.roof = roof;

      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const edge = Math.pow(Math.sin(u * Math.PI), 0.72);
        const bump = 0.8 * Math.sin(u * Math.PI * 3.1) + 0.5 * Math.cos(u * Math.PI * 5.2);
        const target = Math.max(0.6, (2.2 + 5.2 * edge + bump * edge) * (exp ? 0.82 : 1.0));
        S.cols[i] += (target - S.cols[i]) * Math.min(1, dt * 0.85);
      }

      const grad = ctx.createLinearGradient(0, baseY - 10, 0, baseY + 2);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.75, "#edf4ff");
      grad.addColorStop(1, "rgba(210,228,255,0.92)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ox, baseY);
      for (let i = 0; i < n; i++) {
        const x = ox + (i / (n - 1)) * usableW;
        const y = baseY - S.cols[i];
        if (i === 0) ctx.lineTo(x, y);
        else {
          const px = ox + ((i - 1) / (n - 1)) * usableW;
          const py = baseY - S.cols[i - 1];
          ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        }
      }
      ctx.lineTo(ox + usableW, baseY);
      ctx.closePath();
      ctx.fill();

      for (let i = S.shed.length - 1; i >= 0; i--) {
        const f = S.shed[i];
        f.age += dt;
        if (f.age >= f.life) {
          S.shed.splice(i, 1);
          continue;
        }
        f.x += (f.vx + Math.sin(t * 2.5 + f.phase) * f.sway) * dt;
        f.y += f.vy * dt;
        f.vx *= 0.98;
        f.vy += 105 * dt;
        const a = Math.max(0, 1 - Math.pow(f.age / f.life, 1.3));
        ctx.globalAlpha = a * 0.72;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, f.r * 1.2, f.r, f.phase, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [trackRef]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-snow="roof"
      className="pointer-events-none select-none"
      style={{
        position: "absolute",
        left: "50%",
        transform: "translateX(-50%)",
        top: -12,
        width: 840,
        height: 280,
        zIndex: 36,
      }}
    />
  );
}

/** Moderate constant snowfall gently drifting from beneath the island pill. */
export function IslandSnow({ width, height, amount = 100 }: { width: number; height: number; amount?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ width, height, amount });
  live.current = { width, height, amount };

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    const flakes: { u: number; y: number; vy: number; sway: number; freq: number; phase: number; r: number }[] = [];
    const spawn = (randY = false) => ({
      u: Math.random(),
      y: randY ? Math.random() * 88 : Math.random() * 6,
      vy: 12 + Math.random() * 20,
      sway: 3 + Math.random() * 7,
      freq: 0.14 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2,
      r: 0.9 + Math.random() * 1.5,
    });

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 32) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const { width: w, amount: amt } = live.current;
      const cw = Math.max(120, Math.round(w + 48));
      const ch = 92;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.floor(cw * dpr) || c.height !== Math.floor(ch * dpr)) {
        c.width = cw * dpr;
        c.height = ch * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const target = Math.max(6, Math.min(48, Math.round(14 * (Math.max(25, Math.min(300, amt)) / 100))));
      while (flakes.length < target) flakes.push(spawn(true));
      if (flakes.length > target) flakes.length = target;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy * dt;
        if (f.y > ch - 4) flakes[i] = spawn(false);
        const fadeStart = ch * 0.52;
        const alpha = f.y <= fadeStart ? 0.85 : Math.max(0, 0.85 * ((ch - f.y) / (ch - fadeStart)));
        const dx = 24 + f.u * w + f.sway * Math.sin(f.phase + t * f.freq * Math.PI * 2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(dx, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-snow="ambient"
      className="pointer-events-none select-none"
      style={{
        position: "absolute",
        left: "50%",
        transform: "translateX(-50%)",
        top: height - 4,
        width: width + 48,
        height: 92,
        zIndex: 0,
      }}
    />
  );
}

/** 3 golden Maslenitsa pancakes tumbling playfully down when the island expands. */
export function FallingBlins({ trigger, width, height }: { trigger: number; width: number; height: number }) {
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (trigger > 0) setBurst(trigger);
  }, [trigger]);

  if (!burst) return null;
  const items = [
    { left: width * 0.22, delay: 0, rot: -24, dur: 1.5 },
    { left: width * 0.5, delay: 0.14, rot: 18, dur: 1.7 },
    { left: width * 0.78, delay: 0.26, rot: -16, dur: 1.6 },
  ];
  return (
    <div key={burst} className="pointer-events-none select-none absolute left-0 right-0" style={{ top: height - 10, height: 120, zIndex: 38 }}>
      <style>{`
        @keyframes blinFall {
          0% { opacity: 0; transform: translateY(-10px) rotate(0deg) scale(0.75); }
          15% { opacity: 1; }
          80% { opacity: 0.95; }
          100% { opacity: 0; transform: translateY(96px) rotate(var(--br, 24deg)) scale(0.95); }
        }
      `}</style>
      {items.map((it, i) => (
        <svg
          key={i}
          width="30"
          height="16"
          viewBox="0 0 30 16"
          style={{
            position: "absolute",
            left: it.left - 15,
            top: 0,
            ["--br" as any]: `${it.rot}deg`,
            animation: `blinFall ${it.dur}s cubic-bezier(0.25, 0.7, 0.35, 1) ${it.delay}s both`,
            filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.45))",
          }}
        >
          <ellipse cx="15" cy="10" rx="13.5" ry="4.5" fill="#c27a12" />
          <ellipse cx="15" cy="8.2" rx="13.2" ry="4.2" fill="#f59e0b" />
          <ellipse cx="13" cy="7.5" rx="5.5" ry="1.8" fill="#fef08a" opacity="0.65" />
          <rect x="12.5" y="4.8" width="5" height="2.6" rx="0.9" fill="#fef9c3" transform="rotate(-5 15 6)" />
        </svg>
      ))}
    </div>
  );
}

/** Cute animated Snowman (used on expanded New Year island AND as a selectable mascot). */
export function Snowman({ mood = "idle", beat = 0, size = 30 }: { mood?: string; beat?: number; size?: number }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      setT(now / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const sway = Math.sin(t * 2.2) * 3.5;
  const bounce = mood === "music" ? -beat * 2.5 : 0;
  const scarf = mood === "think" ? "#8ea2ff" : mood === "happy" ? "#5fe0a0" : mood === "attn" ? "#fcd34d" : "#ff5e57";
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" className="shrink-0 overflow-visible">
      <g transform={`translate(17 31) rotate(${sway.toFixed(1)}) translate(-17 ${(-31 + bounce).toFixed(1)})`}>
        <line x1="7" y1="20" x2="2" y2="15" stroke="#7c5230" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="27" y1="20" x2="32" y2="15" stroke="#7c5230" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="17" cy="24" r="7.5" fill="#f8fafc" />
        <circle cx="17" cy="23" r="1" fill="#1e293b" />
        <circle cx="17" cy="26.5" r="1" fill="#1e293b" />
        <circle cx="17" cy="13.5" r="5.5" fill="#ffffff" />
        <rect x="11.5" y="17.2" width="11" height="2.6" rx="1.3" fill={scarf} />
        <rect x="20" y="18.2" width="2.4" height="5.2" rx="1.1" fill={scarf} />
        <circle cx="15" cy="12.5" r="0.95" fill="#111827" />
        <circle cx="19" cy="12.5" r="0.95" fill="#111827" />
        <polygon points="17,13.6 22,14.8 17,15.5" fill="#f97316" />
        <polygon points="12.5,9 14,3.2 20,3.2 21.5,9" fill="#64748b" />
        <rect x="11.5" y="8.2" width="11" height="1.6" rx="0.8" fill="#475569" />
      </g>
    </svg>
  );
}

/** Golden Maslenitsa pancake stack with melting butter pat and gentle steam. */
export function BlinStack({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 32" className="shrink-0 overflow-visible">
      <ellipse cx="17" cy="26.5" rx="13" ry="3.2" fill="rgba(255,255,255,0.22)" />
      <ellipse cx="17" cy="23.5" rx="11" ry="3.6" fill="#c27a12" />
      <ellipse cx="17" cy="21" rx="11" ry="3.6" fill="#d98c1e" />
      <ellipse cx="17" cy="18.5" rx="11" ry="3.6" fill="#eab308" />
      <ellipse cx="17" cy="16" rx="11" ry="3.6" fill="#f59e0b" />
      <ellipse cx="17" cy="14" rx="10.8" ry="3.4" fill="#fbbf24" />
      <ellipse cx="15" cy="13.5" rx="4.5" ry="1.4" fill="#fef08a" opacity="0.65" />
      <rect x="14.2" y="10.5" width="5.8" height="3.2" rx="1" fill="#fef9c3" transform="rotate(-6 17 12)" />
      <path d="M12,8 Q10.5,5 12,2.5" stroke="rgba(255,248,214,0.6)" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M21,8.5 Q22.5,5.5 21,3" stroke="rgba(255,248,214,0.55)" strokeWidth="1.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Tiny golden blin hat that rests on top of a mascot during Maslenitsa. */
export function BlinHat({ width = 22 }: { width?: number }) {
  return (
    <svg
      width={width}
      height={11}
      viewBox="0 0 26 12"
      className="pointer-events-none select-none overflow-visible"
      style={{ position: "absolute", top: -5, left: "50%", transform: "translateX(-50%)", zIndex: 5 }}
    >
      <ellipse cx="13" cy="8.2" rx="12" ry="3.2" fill="#d97706" />
      <ellipse cx="13" cy="6.6" rx="11.5" ry="3.0" fill="#fbbf24" />
      <rect x="10.8" y="3.8" width="4.4" height="2.4" rx="0.8" fill="#fef9c3" />
    </svg>
  );
}

/** Animated Maslenitsa frying pan where a golden pancake sizzles and flips cleanly. */
export function FryingPan({ size = 34 }: { size?: number }) {
  return (
    <svg width={size * 1.25} height={size} viewBox="0 0 46 34" className="shrink-0 overflow-visible pointer-events-none select-none">
      <style>{`
        @keyframes panFlip {
          0%, 55%, 100% { transform: translate(0px, 0px) rotate(0deg) scaleY(1); }
          66% { transform: translate(0px, -11px) rotate(95deg) scaleY(0.8); }
          78% { transform: translate(0px, -13px) rotate(185deg) scaleY(0.95); }
          90% { transform: translate(0px, -2px) rotate(355deg) scaleY(0.95); }
        }
        @keyframes panTilt {
          0%, 52%, 85%, 100% { transform: rotate(0deg); }
          60% { transform: rotate(-9deg); }
          72% { transform: rotate(4deg); }
        }
        @keyframes panSteam {
          0% { opacity: 0; transform: translateY(2px); }
          40% { opacity: 0.7; }
          100% { opacity: 0; transform: translateY(-7px); }
        }
      `}</style>
      {/* Gentle steam */}
      <g style={{ transformOrigin: "17px 14px", animation: "panSteam 1.9s ease-out infinite" }}>
        <path d="M12,13 Q10.5,10 12,7" stroke="rgba(255,248,214,0.65)" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <path d="M22,12.5 Q23.5,9.5 22,6.5" stroke="rgba(255,248,214,0.55)" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>
      {/* Flipping golden blin */}
      <g style={{ transformOrigin: "17px 18px", animation: "panFlip 3.2s cubic-bezier(0.32, 0.72, 0.25, 1) infinite" }}>
        <ellipse cx="17" cy="18.6" rx="10.2" ry="3.2" fill="#c27a12" />
        <ellipse cx="17" cy="17.2" rx="10" ry="3" fill="#f59e0b" />
        <ellipse cx="15" cy="16.6" rx="4" ry="1.2" fill="#fef08a" opacity="0.7" />
        <rect x="14.6" y="14.4" width="4.5" height="2" rx="0.7" fill="#fef9c3" transform="rotate(-6 17 15.4)" />
      </g>
      {/* Cast-iron skillet & handle */}
      <g style={{ transformOrigin: "30px 22px", animation: "panTilt 3.2s ease-in-out infinite" }}>
        <rect x="29" y="18.8" width="14" height="3.2" rx="1.6" fill="#475569" transform="rotate(-10 29 20)" />
        <ellipse cx="17" cy="21" rx="13.2" ry="4.4" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
        <path d="M4.2,21 L6.4,26.2 Q17,29.5 27.6,26.2 L29.8,21 Z" fill="#0f172a" />
        <ellipse cx="17" cy="21.4" rx="11.2" ry="3" fill="#1e293b" />
      </g>
    </svg>
  );
}

/** Tiny SVG Santa hat helper positioned via transform. */
export function SantaHat({ x = 0, y = 0, scale = 1, rot = 0 }: { x?: number; y?: number; scale?: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
      <path d="M-8,1 C-7,-9 2,-13 9,-5 C11,-3 12,0 11,1 Z" fill="#ef4444" />
      <path d="M6,-8 C9,-9 12,-5 11.5,-2" fill="none" stroke="#dc2626" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="-9.5" y="-0.5" width="19" height="4.2" rx="2.1" fill="#f8fafc" />
      <circle cx="11.8" cy="-1.6" r="2.6" fill="#f8fafc" />
    </g>
  );
}

/** Cute animated tiny tank badge for February 23. */
export function TankIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 28" className="shrink-0 overflow-visible">
      <rect x="4" y="16" width="28" height="8" rx="4" fill="#3f6212" />
      <circle cx="9" cy="20" r="2" fill="#84cc16" />
      <circle cx="15" cy="20" r="2" fill="#84cc16" />
      <circle cx="21" cy="20" r="2" fill="#84cc16" />
      <circle cx="27" cy="20" r="2" fill="#84cc16" />
      <rect x="9" y="11" width="16" height="6" rx="2.5" fill="#4d7c0f" />
      <rect x="23" y="12.5" width="11" height="2.6" rx="1" fill="#65a30d" />
      <polygon points="17,3 18.4,6 21.6,6.3 19.2,8.4 19.9,11.5 17,9.8 14.1,11.5 14.8,8.4 12.4,6.3 15.6,6" fill="#facc15" />
    </svg>
  );
}

/** Cute spring bouquet for March 8. */
export function BouquetIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" className="shrink-0 overflow-visible">
      <polygon points="17,31 10,16 24,16" fill="#f9a8d4" opacity="0.85" />
      <circle cx="12" cy="13" r="4.5" fill="#f472b6" />
      <circle cx="22" cy="13" r="4.5" fill="#fb7185" />
      <circle cx="17" cy="9" r="5" fill="#fda4af" />
      <circle cx="12" cy="13" r="1.8" fill="#fef08a" />
      <circle cx="22" cy="13" r="1.8" fill="#fef08a" />
      <circle cx="17" cy="9" r="2" fill="#fef08a" />
    </svg>
  );
}

/** Full-window ambient falling snow (or golden/pastel sparks) for the Settings window. */
export function SettingsBackdrop({ mode }: { mode: "newyear" | "maslenitsa" | "feb23" | "mar8" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let w = window.innerWidth;
    let h = window.innerHeight;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const count = mode === "newyear" ? 50 : 30;
    const parts = Array.from({ length: count }).map(() => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vy: 14 + Math.random() * 26,
      sway: 6 + Math.random() * 14,
      freq: 0.14 + Math.random() * 0.25,
      phase: Math.random() * Math.PI * 2,
      r: mode === "newyear" ? 1.2 + Math.random() * 2.1 : 1.7 + Math.random() * 2.6,
      a: 0.25 + Math.random() * 0.5,
    }));

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 32) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.y += p.vy * dt;
        if (p.y > h + 10) {
          p.y = -10;
          p.x = Math.random() * w;
        }
        const dx = p.x + p.sway * Math.sin(p.phase + t * p.freq * Math.PI * 2);
        ctx.globalAlpha = p.a;
        ctx.fillStyle = mode === "newyear" ? "#ffffff" : mode === "mar8" ? "#f9a8d4" : mode === "feb23" ? "#a3e635" : "#fbbf24";
        ctx.beginPath();
        ctx.arc(dx, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [mode]);

  return (
    <canvas
      ref={ref}
      className="fixed inset-0 pointer-events-none select-none"
      style={{ zIndex: 40, opacity: 0.8 }}
    />
  );
}
