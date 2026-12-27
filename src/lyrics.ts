import { create } from "zustand";
import { call } from "./ipc";

export interface Line {
  ms: number;
  text: string;
}
interface L {
  key: string;
  lines: Line[];
  plain: string;
  instrumental: boolean;
  load: (title: string, artist: string, dur: number) => void;
}

export const useLyrics = create<L>((set, get) => ({
  key: "",
  lines: [],
  plain: "",
  instrumental: false,
  load: async (title, artist, dur) => {
    const key = `${title}|${artist}`;
    if (get().key === key) return;
    set({ key, lines: [], plain: "", instrumental: false });
    const r = await call<any>("lyrics_get", { title, artist, durationMs: dur });
    if (get().key !== key || !r) return;
    const lines: Line[] = [];
    for (const raw of String(r.syncedLyrics || "").split("\n")) {
      const m = raw.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
      if (m) lines.push({ ms: (parseInt(m[1]) * 60 + parseFloat(m[2])) * 1000, text: m[3].trim() });
    }
    set({ lines, plain: r.plainLyrics || "", instrumental: !!r.instrumental });
  },
}));

export const lineIndex = (lines: Line[], pos: number) => {
  let i = -1;
  for (let k = 0; k < lines.length; k++) if (lines[k].ms <= pos + 250) i = k;
  return i;
};
