import { tr, locale } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const call = <T = any>(cmd: string, args?: Record<string, unknown>): Promise<T> =>
  invoke<T>(cmd, args).catch((e) => {
    console.warn(cmd, e);
    return null as T;
  });

export const on = <T = any>(ev: string, cb: (p: T) => void): (() => void) => {
  let un: UnlistenFn | null = null;
  let dead = false;
  listen<T>(ev, (e) => cb(e.payload)).then((u) => (dead ? u() : (un = u)));
  return () => {
    dead = true;
    un?.();
  };
};

export const kv = {
  get: <T = any>(key: string) => call<T>("kv_read", { key }),
  set: (key: string, value: unknown) => call("kv_write", { key, value }),
};

export const fmtBytes = (n: number) =>
  n < 1024 ? `${n}${tr(" Б")}` : n < 1048576 ? `${(n / 1024).toFixed(0)}${tr(" КБ")}` : n < 1073741824 ? `${(n / 1048576).toFixed(1)}${tr(" МБ")}` : `${(n / 1073741824).toFixed(2)}${tr(" ГБ")}`;

export const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
