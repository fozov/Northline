import { useEffect, useRef } from "react";

export interface GlobePin {
  id: string;
  label: string;
  countryCode: string;
  lat: number;
  lon: number;
  active?: boolean;
  isMe?: boolean;
}

// Lightweight continent bounding polygons [lon, lat] for crisp GitHub-style dot-matrix landmass
const LAND_POLYS: [number, number][][] = [
  // North America
  [[-168, 66], [-140, 70], [-115, 70], [-92, 69], [-78, 62], [-64, 58], [-55, 51], [-66, 44], [-75, 36], [-81, 25], [-89, 21], [-97, 26], [-96, 18], [-83, 9], [-79, 8], [-88, 15], [-105, 20], [-115, 30], [-125, 48], [-148, 60]],
  // Greenland
  [[-56, 60], [-42, 60], [-20, 72], [-22, 82], [-58, 82], [-66, 76]],
  // South America
  [[-79, 9], [-62, 10], [-50, 1], [-35, -6], [-38, -14], [-43, -23], [-53, -34], [-65, -45], [-68, -55], [-74, -50], [-72, -30], [-81, -5]],
  // Europe (incl. Scandinavia, Iberia, Balkans)
  [[-9, 37], [-9, 43], [-2, 48], [6, 53], [10, 58], [5, 62], [18, 69], [30, 70], [42, 66], [42, 47], [29, 41], [24, 38], [16, 40], [10, 44], [3, 42], [-5, 36]],
  // UK & Ireland
  [[-10, 51], [-6, 58], [2, 53], [-1, 50]],
  // Africa
  [[-17, 15], [-13, 28], [-6, 35], [11, 37], [24, 32], [33, 31], [43, 12], [51, 11], [41, -4], [40, -16], [33, -26], [27, -33], [18, -34], [14, -22], [10, -4], [4, 6], [-8, 5], [-16, 11]],
  // Asia + Middle East + India + SE Asia
  [[27, 41], [42, 66], [62, 71], [95, 73], [130, 72], [165, 67], [174, 61], [158, 53], [141, 48], [132, 41], [122, 32], [120, 22], [108, 12], [103, 1], [98, 15], [90, 22], [80, 9], [72, 19], [66, 25], [56, 25], [48, 30], [36, 34]],
  // Japan
  [[130, 31], [136, 36], [145, 44], [140, 40], [135, 33]],
  // Australia
  [[114, -22], [124, -15], [136, -12], [145, -14], [153, -28], [149, -37], [138, -36], [129, -32], [115, -34]],
  // Indonesia / Borneo
  [[96, 4], [110, 2], [120, -6], [110, -8], [100, -4]],
];

function pointInPoly(lon: number, lat: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLand(lon: number, lat: number) {
  for (const poly of LAND_POLYS) {
    if (pointInPoly(lon, lat, poly)) return true;
  }
  return false;
}

// Precompute Fibonacci-sphere landmass dots once
const DOTS: { x: number; y: number; z: number }[] = (() => {
  const out: { x: number; y: number; z: number }[] = [];
  const N = 1550;
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = ga * i;
    const x = Math.cos(theta) * rad;
    const z = Math.sin(theta) * rad;
    const lat = (Math.asin(y) * 180) / Math.PI;
    const lon = (Math.atan2(z, x) * 180) / Math.PI;
    if (isLand(lon, lat)) out.push({ x, y, z });
  }
  return out;
})();

function toVec(lat: number, lon: number) {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return {
    x: Math.cos(la) * Math.cos(lo),
    y: Math.sin(la),
    z: Math.cos(la) * Math.sin(lo),
  };
}

function rotPt(p: { x: number; y: number; z: number }, ry: number, rx: number) {
  // Rotate around Y (longitude)
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const x1 = p.x * cy + p.z * sy;
  const z1 = -p.x * sy + p.z * cy;
  const y1 = p.y;
  // Rotate around X (latitude tilt)
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;
  return { x: x1, y: y2, z: z2 };
}

export function DotGlobe({
  size,
  pins,
  focusLat,
  focusLon,
  onSelectPin,
  onClick,
}: {
  size: number;
  pins: GlobePin[];
  focusLat?: number;
  focusLon?: number;
  onSelectPin?: (id: string) => void;
  onClick?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rotRef = useRef({ ry: -1.35, rx: 0.55, targetRy: -1.35, targetRx: 0.55, vx: 0, dragging: false, moved: false, lx: 0, ly: 0 });
  const projectedPins = useRef<{ id: string; sx: number; sy: number }[]>([]);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  useEffect(() => {
    if (focusLat !== undefined && focusLon !== undefined && !rotRef.current.dragging) {
      // Orient camera so (focusLat, focusLon) faces forward (+z)
      rotRef.current.targetRy = Math.PI / 2 - (focusLon * Math.PI) / 180;
      rotRef.current.targetRx = (focusLat * Math.PI) / 180;
    }
  }, [focusLat, focusLon]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const R = rotRef.current;
      if (!R.dragging) {
        if (Math.abs(R.targetRy - R.ry) > 0.002) R.ry += (R.targetRy - R.ry) * 0.07;
        else R.targetRy += 0.0018;
        R.rx += (R.targetRx - R.rx) * 0.07;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== size * dpr || c.height !== size * dpr) {
        c.width = size * dpr;
        c.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const rad = size * 0.43;

      // Subtle atmospheric halo
      const halo = ctx.createRadialGradient(cx, cy, rad * 0.72, cx, cy, rad * 1.15);
      halo.addColorStop(0, "rgba(100,150,255,0.16)");
      halo.addColorStop(0.7, "rgba(80,140,255,0.06)");
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, rad * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Sphere base
      const sph = ctx.createRadialGradient(cx - rad * 0.25, cy - rad * 0.3, rad * 0.1, cx, cy, rad);
      sph.addColorStop(0, "rgba(38,54,90,0.55)");
      sph.addColorStop(1, "rgba(9,13,24,0.85)");
      ctx.fillStyle = sph;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(142,162,255,0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Subtle latitude grid lines
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      for (const lat of [-45, 0, 45]) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 10) {
          const p = rotPt(toVec(lat, lon), R.ry, R.rx);
          if (p.z > 0) {
            const sx = cx + p.x * rad;
            const sy = cy - p.y * rad;
            if (!started) { ctx.moveTo(sx, sy); started = true; }
            else ctx.lineTo(sx, sy);
          } else started = false;
        }
        ctx.stroke();
      }

      // GitHub-style landmass dots
      for (let i = 0; i < DOTS.length; i++) {
        const p = rotPt(DOTS[i], R.ry, R.rx);
        if (p.z < -0.1) continue;
        const depth = (p.z + 0.1) / 1.1;
        ctx.fillStyle = `rgba(176, 200, 255, ${(0.12 + depth * 0.62).toFixed(2)})`;
        const dr = (0.75 + depth * 0.95) * (size / 180);
        ctx.beginPath();
        ctx.arc(cx + p.x * rad, cy - p.y * rad, Math.max(0.7, dr), 0, Math.PI * 2);
        ctx.fill();
      }

      // Connection arc between mePin and activePin
      const me = pinsRef.current.find((p) => p.isMe);
      const act = pinsRef.current.find((p) => p.active);
      if (me && act && !me.active) {
        const a = toVec(me.lat, me.lon);
        const b = toVec(act.lat, act.lon);
        ctx.strokeStyle = "rgba(95,224,160,0.85)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let started = false;
        for (let t = 0; t <= 1; t += 0.05) {
          const lx = a.x * (1 - t) + b.x * t;
          const ly = a.y * (1 - t) + b.y * t;
          const lz = a.z * (1 - t) + b.z * t;
          const len = Math.hypot(lx, ly, lz) || 1;
          const lift = 1 + Math.sin(t * Math.PI) * 0.22;
          const rp = rotPt({ x: (lx / len) * lift, y: (ly / len) * lift, z: (lz / len) * lift }, R.ry, R.rx);
          if (rp.z > -0.15) {
            const sx = cx + rp.x * rad;
            const sy = cy - rp.y * rad;
            if (!started) { ctx.moveTo(sx, sy); started = true; }
            else ctx.lineTo(sx, sy);
          } else started = false;
        }
        ctx.stroke();
      }

      // Pins
      const nextHit: { id: string; sx: number; sy: number }[] = [];
      for (const pin of pinsRef.current) {
        const p = rotPt(toVec(pin.lat, pin.lon), R.ry, R.rx);
        if (p.z < 0.02) continue;
        const sx = cx + p.x * rad;
        const sy = cy - p.y * rad;
        const color = pin.active ? "#5fe0a0" : pin.isMe ? "#38bdf8" : "#ff9f0a";
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.26;
        ctx.beginPath();
        ctx.arc(sx, sy, pin.active ? 9 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, pin.active ? 3.8 : 2.8, 0, Math.PI * 2);
        ctx.fill();
        if (size >= 135 && pin.countryCode && pin.countryCode !== "GL") {
          ctx.font = "600 9.5px Segoe UI, sans-serif";
          ctx.fillStyle = "#fff";
          ctx.fillText(pin.countryCode, sx + 5, sy - 4);
        }
        if (!pin.isMe) nextHit.push({ id: pin.id, sx, sy });
      }
      projectedPins.current = nextHit;
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size, cursor: "grab", touchAction: "none" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        rotRef.current.dragging = true;
        rotRef.current.moved = false;
        rotRef.current.lx = e.clientX;
        rotRef.current.ly = e.clientY;
      }}
      onPointerMove={(e) => {
        if (!rotRef.current.dragging) return;
        const dx = e.clientX - rotRef.current.lx;
        const dy = e.clientY - rotRef.current.ly;
        if (Math.abs(dx) + Math.abs(dy) > 3) rotRef.current.moved = true;
        rotRef.current.ry += dx * 0.012;
        rotRef.current.targetRy = rotRef.current.ry;
        rotRef.current.rx = Math.max(-1.2, Math.min(1.2, rotRef.current.rx + dy * 0.01));
        rotRef.current.targetRx = rotRef.current.rx;
        rotRef.current.lx = e.clientX;
        rotRef.current.ly = e.clientY;
      }}
      onPointerUp={(e) => {
        const wasMoved = rotRef.current.moved;
        rotRef.current.dragging = false;
        if (!wasMoved) {
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const hit = projectedPins.current.find((p) => Math.hypot(p.sx - mx, p.sy - my) <= 13);
          if (hit && onSelectPin) onSelectPin(hit.id);
          else onClick?.();
        }
      }}
    />
  );
}
