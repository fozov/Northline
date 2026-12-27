import { create } from "zustand";
import { DEFAULTS, type Settings } from "./defaults";
import { call, kv } from "./ipc";

export type Tab = "home" | "clipboard" | "shelf" | "text" | "chat" | "timer" | "note" | "weather" | "controls";
export type Mood = "idle" | "music" | "think" | "happy" | "eat" | "attn" | "sad" | "sleep";

export interface Media {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  seekable: boolean;
  app: string;
  cover: string;
  at: number; // local timestamp when positionMs was sampled
}
export interface Peek {
  kind: string;
  [k: string]: any;
}
export interface ShelfItem {
  path: string;
  name: string;
  ext: string;
  size: number;
  dir: boolean;
  kind?: "file" | "text";
  text?: string;
  icon?: string;
  thumb?: string;
}
export interface LaunchItem {
  id: string;
  name: string;
  target: string;
  icon?: string;
  kind: "app" | "url" | "folder" | "file";
}
export interface Reminder {
  id: string;
  text: string;
  at: number;
  repeat?: "daily" | "weekdays" | "weekly";
  fired?: boolean;
}
export interface Timer {
  label: string;
  total: number;
  endAt: number; // when running
  left: number; // when paused
  running: boolean;
}

// Peek sizes & base timeouts (SPEC §2.1.5)
export const PEEK: Record<string, [number, number, number]> = {
  screenshot: [430, 100, 5000],
  recorded: [430, 100, 8000],
  copied: [360, 60, 1800],
  ocr: [400, 60, 3500],
  qr: [400, 60, 6000],
  color: [380, 88, 5000],
  volume: [340, 46, 1500],
  layout: [110, 34, 900],
  caps: [230, 40, 1400],
  micMuted: [270, 52, 1600],
  chat: [420, 60, 6000],
  reminder: [460, 68, 600000],
  timer: [400, 64, 600000],
  weather: [330, 62, 7000],
  shelf: [340, 60, 2200],
  launcher: [340, 60, 2200],
  done: [340, 52, 1500],
  error: [400, 64, 4000],
  media: [380, 60, 3000],
};
const CRITICAL = new Set(["timer", "reminder"]);

export const peekSize = (p: Peek): [number, number] => {
  if (p.kind === "done") return [Math.max(280, Math.min(460, Math.round(120 + String(p.text ?? "").length * 7.5))), 52];
  const s = PEEK[p.kind] ?? [340, 60];
  return [s[0], s[1]];
};

interface State {
  s: Settings;
  ready: boolean;
  expanded: boolean;
  openedBy: "hover" | "click" | "hotkey" | null;
  entered: boolean;
  tab: Tab;
  palette: boolean;
  pinned: boolean;
  holdOpen: number;
  dragOver: string[] | null;
  peek: Peek | null;
  peekHover: boolean;
  fullscreen: boolean;
  tucked: boolean;
  media: Media | null;
  volume: { level: number; muted: boolean };
  battery: { present: boolean; percent: number; charging: boolean } | null;
  layout: string;
  caps: boolean;
  shelf: ShelfItem[];
  launcher: LaunchItem[];
  timer: Timer | null;
  reminders: Reminder[];
  weather: any;
  aiBusy: boolean;
  textDraft: string | null;
  mood: Mood | null;
  cursor: { x: number; y: number } | null;
  set: (p: Partial<State>) => void;
  setS: (p: Partial<Settings>) => void;
  open: (by: "hover" | "click" | "hotkey", tab?: Tab) => void;
  close: () => void;
  showPeek: (p: Peek) => void;
  hidePeek: () => void;
  addShelf: (paths: string[]) => Promise<void>;
  saveShelf: () => void;
  saveLauncher: () => void;
}

let peekTimer: number | undefined;

export const useIsland = create<State>((set, get) => ({
  s: { ...DEFAULTS },
  ready: false,
  expanded: false,
  openedBy: null,
  entered: false,
  tab: "home",
  palette: false,
  pinned: false,
  holdOpen: 0,
  dragOver: null,
  peek: null,
  peekHover: false,
  fullscreen: false,
  tucked: false,
  media: null,
  volume: { level: 0, muted: false },
  battery: null,
  layout: "",
  caps: false,
  shelf: [],
  launcher: [],
  timer: null,
  reminders: [],
  weather: null,
  aiBusy: false,
  textDraft: null,
  mood: null,
  cursor: null,
  set: (p) => set(p),
  setS: (p) => {
    set({ s: { ...get().s, ...p } });
    call("settings_set", { patch: p });
  },
  open: (by, tab) => {
    set({ expanded: true, palette: false, openedBy: by, entered: by !== "hotkey", ...(tab ? { tab } : {}) });
    if (by !== "hover") call("island_focus");
  },
  close: () => {
    const wasFocused = get().openedBy !== "hover";
    set({ expanded: false, palette: false, openedBy: null, entered: false, pinned: false, holdOpen: 0 });
    if (wasFocused) call("island_blur");
  },
  showPeek: (p) => {
    clearTimeout(peekTimer);
    const base = PEEK[p.kind]?.[2] ?? 3000;
    const mult = CRITICAL.has(p.kind) ? 1 : { short: 0.6, normal: 1, long: 2 }[get().s.cardTime] ?? 1;
    set({ peek: p });
    const schedule = (ms: number) => {
      peekTimer = window.setTimeout(() => {
        if (get().peekHover) return schedule(600);
        if (get().peek === p) set({ peek: null });
      }, ms);
    };
    schedule(base * mult);
  },
  hidePeek: () => {
    clearTimeout(peekTimer);
    set({ peek: null });
  },
  addShelf: async (paths) => {
    const cur = get().shelf;
    const add: ShelfItem[] = [];
    for (const p of paths) {
      if (cur.some((x) => x.path === p) || add.some((x) => x.path === p)) continue;
      const info = await call<ShelfItem>("file_info", { path: p });
      if (!info) continue;
      info.icon = await call<string>("file_icon", { path: p });
      if (/^(png|jpe?g|webp|gif|bmp)$/.test(info.ext)) info.thumb = await call<string>("image_thumb", { path: p });
      add.push(info);
    }
    if (!add.length) return;
    set({ shelf: [...cur, ...add], mood: "eat" });
    get().saveShelf();
    get().showPeek({ kind: "shelf", count: add.length, name: add[0].name });
  },
  saveShelf: () => kv.set("shelf", get().shelf.map(({ thumb, icon, ...r }) => r)),
  saveLauncher: () => kv.set("launcher", get().launcher.map(({ icon, ...r }) => r)),
}));

export const st = () => useIsland.getState();
