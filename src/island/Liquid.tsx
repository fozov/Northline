import { useEffect, useRef } from "react";
import type { Mood } from "../store";
import { moodColor } from "./Mascot";

const N = 90;
const EAR = 14;

/**
 * Ferrofluid island (SPEC §2.3.2): 90 nodes along the bottom edge integrated with a 1D wave equation,
 * 8 Euler sub-steps per frame, mood-driven target profile, magnetic pull to the cursor, inertial slosh.
 */
export function Liquid(props: {
  w: number;
  h: number;
  mood: Mood;
  cursor: { x: number; y: number } | null; // relative to island centre-x / top
  notch: boolean;
  accent?: string;
  beat: number;
  bands?: number[];
}) {
  const pathRef = useRef<SVGPathElement>(null);
  const rimRef = useRef<SVGPathElement>(null);
  const dropRef = useRef<SVGCircleElement>(null);
  const live = useRef(props);
  live.current = props;
  const sim = useRef({ p: new Float32Array(N), v: new Float32Array(N), hgt: new Float32Array(N), lastH: 0, lastDh: 0, moodAt: 0, mood: "idle" as Mood, nextBlip: 0, blipX: 0, blipAt: -1e9 });

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const P = live.current;
      const S = sim.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { w, h } = P;
      const r = Math.min(h / 2, h > 60 ? 32 : 26);
      if (S.mood !== P.mood) {
        S.mood = P.mood;
        S.moodAt = now;
      }
      const age = now - S.moodAt;
      const sharp = (P.mood === "music" || P.mood === "attn" || P.mood === "sad") && h < 60;
      const TENSION = sharp ? 80 : 700;
      const SPRING = sharp ? 420 : P.mood === "sleep" ? 40 : 70;
      const DAMP = sharp ? 30 : 6;
      const xs = (i: number) => -w / 2 + r + (i / (N - 1)) * (w - 2 * r);
      const env = (i: number) => Math.pow(Math.sin((Math.PI * i) / (N - 1)), 0.7);
      // target profile
      if (now > S.nextBlip) {
        S.nextBlip = now + 3600;
        S.blipX = (Math.random() - 0.5) * (w - 2 * r);
        S.blipAt = now;
      }
      for (let i = 0; i < N; i++) {
        const x = xs(i);
        let t = 0;
        switch (P.mood) {
          case "music": {
            const tooth = i % 7;
            const s = 1 - Math.abs(tooth - 3) / 3.5;
            const band = P.bands?.length ? P.bands[Math.floor((i / N) * P.bands.length)] ?? 0 : 0.5 + 0.5 * Math.sin(now / 90 + i * 0.7);
            t = s * s * Math.min(30, 0.9 * h) * (0.25 + 0.75 * Math.max(P.beat, band * 0.8));
            break;
          }
          case "think":
            t = 4 * Math.sin(0.32 * i - now / 130);
            break;
          case "happy":
            t = 18 * Math.min(1, age / 520) * Math.exp(-((x / 26) ** 2)) * (age < 1400 ? 1 : 0.2);
            break;
          case "eat":
            t = age < 700 ? -10 * Math.exp(-((x / 40) ** 2)) : 0;
            break;
          case "attn":
          case "sad": {
            const s = 1 - Math.abs((i % 5) - 2) / 2.5;
            t = (10 + 3 * Math.sin(now / 30 + i)) * s * s * 0.6;
            break;
          }
          case "sleep":
            t = 10 * env(i) ** 2 + 1.2 * Math.sin(now / 1500);
            break;
          default: {
            t = 2.5 * Math.sin(0.12 * i + now / 1100);
            const ba = now - S.blipAt;
            if (ba < 500) t += 6 * Math.sin((ba / 500) * Math.PI) * Math.exp(-(((x - S.blipX) / 16) ** 2));
          }
        }
        const c = P.cursor;
        if (c && c.y > 0.6 * h && Math.abs(c.x) < w / 2 + 60) {
          t += 22 * Math.exp(-Math.max(0, c.y - h) / 140) * Math.exp(-(((x - c.x) / 40) ** 2));
        }
        S.hgt[i] = t * env(i);
      }
      // slosh from height change
      const dh = dt > 0 ? (h - S.lastH) / dt : 0;
      const acc = Math.max(-140, Math.min(140, -(dh - S.lastDh) * 0.45));
      S.lastH = h;
      S.lastDh = dh;
      const sub = dt / 8;
      const lo = -Math.min(25, 0.45 * h);
      for (let k = 0; k < 8; k++) {
        for (let i = 1; i < N - 1; i++) {
          S.v[i] += (TENSION * (S.p[i - 1] + S.p[i + 1] - 2 * S.p[i]) - SPRING * (S.p[i] - S.hgt[i]) - DAMP * S.v[i]) * sub + (k === 0 ? acc * env(i) * 0.02 : 0);
        }
        for (let i = 1; i < N - 1; i++) S.p[i] = Math.max(lo, Math.min(50, S.p[i] + S.v[i] * sub));
      }
      // build path (origin: island top-left at (EAR, 0))
      const ox = EAR + w / 2;
      const X = (x: number) => (ox + x).toFixed(2);
      let d = P.notch ? `M${EAR},0 ` : `M${EAR + r},0 `;
      if (P.notch) d += `L${EAR},${h - r} `;
      else d += `A${r},${r} 0 0 0 ${EAR},${r} L${EAR},${h - r} `;
      d += `A${r},${r} 0 0 0 ${EAR + r},${h + S.p[0]} `;
      let rim = `M${X(xs(0))},${(h + S.p[0] - 2.2).toFixed(2)} `;
      for (let i = 0; i < N - 1; i++) {
        const mx = (xs(i) + xs(i + 1)) / 2;
        const my = h + (S.p[i] + S.p[i + 1]) / 2;
        const seg = `Q${X(xs(i))},${(h + S.p[i]).toFixed(2)} ${X(mx)},${my.toFixed(2)} `;
        d += seg;
        rim += `Q${X(xs(i))},${(h + S.p[i] - 2.2).toFixed(2)} ${X(mx)},${(my - 2.2).toFixed(2)} `;
      }
      d += `L${EAR + w - r},${h + S.p[N - 1]} A${r},${r} 0 0 0 ${EAR + w},${h - r} `;
      if (P.notch) d += `L${EAR + w},0 Z`;
      else d += `L${EAR + w},${r} A${r},${r} 0 0 0 ${EAR + w - r},0 Z`;
      pathRef.current?.setAttribute("d", d);
      rimRef.current?.setAttribute("d", rim);
      rimRef.current?.setAttribute("stroke", P.mood === "idle" ? "var(--liquid-rim)" : moodColor(P.mood, P.accent));
      // happy: droplet that detaches and comes back
      if (dropRef.current) {
        const show = P.mood === "happy" && age > 520 && age < 1520;
        const tt = (age - 520) / 1000;
        const y = h + 8 + (tt < 0.5 ? tt * 2 * 22 : (1 - tt) * 2 * 22);
        dropRef.current.setAttribute("cy", String(y));
        dropRef.current.setAttribute("cx", String(ox));
        dropRef.current.setAttribute("r", show ? String(Math.min(7, 0.22 * h)) : "0");
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <svg
      className="absolute pointer-events-none"
      style={{ left: -EAR, top: 0, overflow: "visible" }}
      width={props.w + 2 * EAR}
      height={props.h + 60}
    >
      <path ref={pathRef} fill="var(--island)" />
      <path ref={rimRef} fill="none" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
      <circle ref={dropRef} r="0" fill="var(--island)" />
    </svg>
  );
}
