import { resolveHoliday } from "../holiday";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

// Exact soft radial sprite cache from original snowSprite-C63ggUHS.js
function makeSpriteCache() {
  const map = new Map<number, HTMLCanvasElement>();
  return (radius: number) => {
    const r = Math.max(0.5, Math.round(radius * 4) / 4);
    const cached = map.get(r);
    if (cached) return cached;
    const c = document.createElement("canvas");
    const n = Math.ceil(r * 2 + 4);
    c.width = n;
    c.height = n;
    const g = c.getContext("2d")!;
    const mid = n / 2;
    const sh = g.createRadialGradient(mid, mid + r * 0.25, 0, mid, mid + r * 0.25, r + 1.5);
    sh.addColorStop(0, "rgba(0,0,0,0.22)");
    sh.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = sh;
    g.fillRect(0, 0, n, n);
    const fl = g.createRadialGradient(mid, mid, 0, mid, mid, r);
    fl.addColorStop(0, "rgba(255,255,255,1)");
    fl.addColorStop(0.55, "rgba(255,255,255,0.92)");
    fl.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fl;
    g.beginPath();
    g.arc(mid, mid, r, 0, Math.PI * 2);
    g.fill();
    map.set(r, c);
    return c;
  };
}

interface Flake {
  x: number;
  y: number;
  vy: number;
  sway: number;
  freq: number;
  phase: number;
  r: number;
  z: number;
  alpha: number;
}

const canvas = document.getElementById("c") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const sprite = makeSpriteCache();

let on = false;
let receivedConfig = false;
let amount = 100;
let fs = false;
let flakes: Flake[] = [];
let w = window.innerWidth;
let h = window.innerHeight;

function spawn(randY: boolean): Flake {
  const z = Math.random() ** 1.6;
  return {
    x: Math.random() * w,
    y: randY ? -10 - Math.random() * h : -10 - Math.random() * 30,
    vy: 18 + z * 52 + Math.random() * 6,
    sway: 5 + z * 16,
    freq: 0.12 + Math.random() * 0.3,
    phase: Math.random() * Math.PI * 2,
    r: 0.8 + z * 2.4 + Math.random() * 0.4,
    z,
    alpha: 0.35 + z * 0.6,
  };
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  w = window.innerWidth;
  h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener("resize", () => {
  resize();
  syncCount();
});

function syncCount() {
  const target = on && !fs ? Math.round((w * h) / 26000 * (Math.max(25, Math.min(300, amount)) / 100)) : 0;
  while (flakes.length < target) flakes.push(spawn(true));
  if (flakes.length > target) flakes.length = target;
}

listen<{ on: boolean; amount: number }>("snow:config", (e) => {
  receivedConfig = true;
  on = !!e.payload.on;
  amount = e.payload.amount || 100;
  syncCount();
});
listen<boolean>("fullscreen", (e) => {
  fs = !!e.payload;
  syncCount();
});
invoke<any>("settings_get").then((s) => {
  if (s && !receivedConfig) {
    on = !!s.snowScreen && s.holidayMotion !== false && s.animSpeed !== "off" && !matchMedia("(prefers-reduced-motion: reduce)").matches && ["newyear","winter","eve"].includes(resolveHoliday(s.holidaySchedule,s.holidayMode,new Date(),s.holidayRegion,s.holidayRegional));
    amount = s.snowAmount || 100;
  }
  syncCount();
});

let last = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  ctx.clearRect(0, 0, w, h);
  if (!flakes.length) return;
  const wind = 14 * Math.sin(t * 0.07) + 6 * Math.sin(t * 0.23 + 1.3);
  for (let i = 0; i < flakes.length; i++) {
    const f = flakes[i];
    f.y += f.vy * dt;
    f.x += wind * (0.35 + f.z * 0.65) * dt;
    if (f.x < -30) f.x += w + 60;
    if (f.x > w + 30) f.x -= w + 60;
    if (f.y > h + 20) flakes[i] = spawn(false);
    const drawX = f.x + f.sway * Math.sin(f.phase + t * f.freq * Math.PI * 2);
    const sp = sprite(f.r);
    ctx.globalAlpha = f.alpha;
    ctx.drawImage(sp, drawX - sp.width / 2, f.y - sp.height / 2);
  }
  ctx.globalAlpha = 1;
}
requestAnimationFrame(loop);
