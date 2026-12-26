import { peekSize, type Tab } from "./store";

export type Mode =
  | "drop"
  | "palette"
  | "expanded"
  | "liveRecording"
  | "peek"
  | "liveMedia"
  | "liveShelf"
  | "liveStatus"
  | "idle";

// widget widths (SPEC §2.1.3)
export interface Widgets {
  clock: number; // 0 | 38 | 58
  battery: number; // 0 | 50
  weather: number; // 0 | 56
  timer: number;
  left: number; // layout/caps/shelf badges
  right: number; // status indicators
}

const k = (a: number, b: number) => (b > 0 ? a + (a > 0 ? 8 : 0) + b : a);

export const timerWidth = (text: string, labelPx = 0) => {
  const digits = text.replace(/[^0-9]/g, "").length;
  const seps = digits > 5 ? 2 : 1;
  return 19 + Math.ceil((digits - seps) * 7.2 + seps * 3.6) + (labelPx > 0 ? labelPx + 5 : 0);
};

/** Resting pill size `ot()` for idle / liveStatus / liveShelf. */
export const restSize = (w: Widgets, face: boolean, slotW = 0): [number, number] => {
  const leftWing = k(k(w.left, w.clock), w.timer);
  const rightWing = k(k(w.right, w.battery), w.weather);
  if (face) {
    const wing = Math.max(leftWing, rightWing);
    return [Math.max(156, 70 + 2 * (wing + (wing ? 10 : 0))), 32];
  }
  if (slotW > 0) {
    const wing = Math.max(leftWing, rightWing);
    return [Math.max(164, 28 + slotW + 2 * (wing + (wing ? 10 : 0))), 34];
  }
  if (Math.abs(leftWing - rightWing) <= 40) {
    return [Math.max(150, 26 + 2 * Math.max(leftWing, rightWing)), 30];
  }
  const parts = [leftWing, rightWing].filter((x) => x > 0);
  return [Math.max(150, 26 + parts.reduce((a, b) => a + b, 0) + (parts.length - 1) * 10), 30];
};

export const mediaSize = (pill: string, w: Widgets, lyricLen: number, seekable: boolean, lyricsInPlayer: boolean): [number, number] => {
  const extra = k(k(w.clock, w.battery), w.weather);
  switch (pill) {
    case "title":
      return [420, 44];
    case "lyrics":
      return [Math.min(680, Math.max(420, 110 + lyricLen * 7.4)), 44];
    case "player":
      return [Math.max(360, 228 + extra) + (lyricsInPlayer ? 268 : 0), seekable ? 140 : 118];
    default:
      return [Math.max(268, 180 + extra + (extra ? 16 : 0)), 32];
  }
};

export const expandedSize = (tab: Tab, home: { player: boolean; compact: boolean; tools: boolean; launcher: boolean; lyrics: boolean; volume: boolean }, vh: number, webTall = false): [number, number] => {
  if (tab === "note" || tab === "weather") return [680, 420];
  if (tab === "timer") return [640, 290];
  if (tab === "chat") return [680, webTall ? Math.max(420, Math.min(780, vh - 60, Math.floor((vh - 2) / 1.1))) : 420];
  if (tab !== "home") return [680, 336];
  // home: header 56 + body + bottom 20 (10 tool tiles live in right column)
  let body = home.player ? (home.compact ? 150 : 220) : 150;
  if (home.volume) body += 38 + 8;
  if (home.launcher) body += 54 + 10;
  const h = Math.max(220, Math.min(392, 56 + body + 20));
  const w = home.tools ? 680 : home.player ? (home.lyrics ? 600 : home.compact ? 520 : 480) : 520;
  return [w, h];
};

export const paletteSize = (rows: number, ai: boolean): [number, number] =>
  ai ? [640, 330] : [640, 56 + Math.min(7, rows) * 42 + (rows > 0 ? 8 : 0)];

export const dropSize = (zones: number): [number, number] => [Math.max(340, Math.min(640, zones * 156 + 24)), 108];

export { peekSize };

/** Quantise to an even physical pixel to avoid sub-pixel shimmer (SPEC lt()). */
export const q = (v: number) => {
  const d = window.devicePixelRatio || 1;
  return (2 * Math.round((v * d) / 2)) / d;
};

export const radiusFor = (h: number, big: boolean) => Math.min(h / 2, big ? 24 : 22);
