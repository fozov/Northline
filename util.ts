import { tr, locale } from "./i18n";
// Shared helpers: sounds, text tools, natural-language parsing, weather codes.

let ctx: AudioContext | null = null;
export function chime(kind: string = "gentle") {
  try {
    ctx ??= new AudioContext();
    const c = ctx;
    const notes =
      kind === "bell" ? [880, 1318.5, 1760] : kind === "digital" ? [1046.5, 0, 1046.5, 0, 1046.5] : kind === "soft" ? [523.25, 659.25] : [659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      if (!f) return;
      const t = c.currentTime + i * (kind === "digital" ? 0.12 : 0.18);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = kind === "digital" ? "square" : "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(kind === "digital" ? 0.06 : 0.22, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === "digital" ? 0.1 : 1.2));
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 1.3);
    });
  } catch {}
}

// ---------- keyboard layout swap (Раскладка) ----------
const EN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,./~QWERTYUIOP{}ASDFGHJKL:\"ZXCVBNM<>?@#$^&";
const RU = "ёйцукенгшщзхъфывапролджэячсмитьбю.ЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,\"№;:?";
const en2ru = new Map([...EN].map((c, i) => [c, RU[i]]));
const ru2en = new Map([...RU].map((c, i) => [c, EN[i]]));
export function swapLayout(s: string) {
  const cyr = (s.match(/[а-яё]/gi) || []).length;
  const lat = (s.match(/[a-z]/gi) || []).length;
  const map = cyr > lat ? ru2en : en2ru;
  return [...s].map((c) => map.get(c) ?? c).join("");
}

const TR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n",
  о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "",
  э: "e", ю: "yu", я: "ya",
};
export function translit(s: string) {
  return [...s]
    .map((c) => {
      const l = c.toLowerCase();
      const t = TR[l];
      if (t === undefined) return c;
      return c === l ? t : t.charAt(0).toUpperCase() + t.slice(1);
    })
    .join("");
}

export const b64enc = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
export const b64dec = (s: string) => {
  const t = s.trim().replace(/-/g, "+").replace(/_/g, "/");
  const p = t + "===".slice((t.length + 3) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(p), (c) => c.charCodeAt(0)));
};

// ---------- timer text: "15м пицца", "1ч 30м", "90с", "25 min focus" ----------
export function parseTimer(input: string): { ms: number; label: string } | null {
  let s = input.trim().toLowerCase();
  let ms = 0;
  const re = /(\d+(?:[.,]\d+)?)\s*(ч|час[а-я]*|h|hr|hours?|м|мин[а-я]*|m|min[a-z]*|с|сек[а-я]*|s|sec[a-z]*)?/g;
  let m: RegExpExecArray | null;
  let consumed = "";
  while ((m = re.exec(s))) {
    if (!m[0].trim()) {
      re.lastIndex++;
      continue;
    }
    const n = parseFloat(m[1].replace(",", "."));
    const u = m[2] || "м";
    if (/^(ч|час|h)/.test(u)) ms += n * 3600e3;
    else if (/^(с|сек|s)/.test(u)) ms += n * 1e3;
    else ms += n * 60e3;
    consumed += m[0];
    s = s.replace(m[0], " ");
    re.lastIndex = 0;
  }
  if (!ms) return null;
  const label = input
    .replace(/(\d+(?:[.,]\d+)?)\s*(ч|час[а-я]*|h|hr|hours?|м|мин[а-я]*|m|min[a-z]*|с|сек[а-я]*|s|sec[a-z]*)?/gi, "")
    .trim();
  return { ms, label };
}

// ---------- reminders NLP (RU/EN) ----------
const WD_RU = ["воскресенье", "понедельник", "вторник", "сред", "четверг", "пятниц", "суббот"];
const WD_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export function parseReminder(input: string, now = new Date()): { at: number; text: string; repeat?: "daily" | "weekdays" | "weekly" } | null {
  let s = " " + input.trim() + " ";
  const low = () => s.toLowerCase();
  let repeat: "daily" | "weekdays" | "weekly" | undefined;
  let date = new Date(now);
  let timeSet = false;
  const cut = (re: RegExp) => (s = s.replace(re, " "));

  let m = low().match(/\s(?:через|in)\s+(\d+(?:[.,]\d+)?)?\s*(минут[а-я]*|мин|час[а-я]*|ч|секунд[а-я]*|сек|дн[а-я]*|день|minutes?|mins?|hours?|h|seconds?|days?)/);
  if (m) {
    const n = m[1] ? parseFloat(m[1].replace(",", ".")) : 1;
    const u = m[2];
    const mult = /^(час|ч|h)/.test(u) ? 3600e3 : /^(сек|second)/.test(u) ? 1e3 : /^(дн|день|day)/.test(u) ? 864e5 : 60e3;
    cut(new RegExp(m[0].trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    return { at: now.getTime() + n * mult, text: s.trim() || input.trim() };
  }
  if (/\s(каждый день|ежедневно|every day|daily)\s/i.test(s)) {
    repeat = "daily";
    cut(/\s(каждый день|ежедневно|every day|daily)\s/i);
  } else if (/\s(по будням|weekdays|on weekdays)\s/i.test(s)) {
    repeat = "weekdays";
    cut(/\s(по будням|weekdays|on weekdays)\s/i);
  }
  if (/\s(послезавтра)\s/i.test(s)) {
    date.setDate(date.getDate() + 2);
    cut(/\sпослезавтра\s/i);
  } else if (/\s(завтра|tomorrow)\s/i.test(s)) {
    date.setDate(date.getDate() + 1);
    cut(/\s(завтра|tomorrow)\s/i);
  } else if (/\s(сегодня|today)\s/i.test(s)) cut(/\s(сегодня|today)\s/i);

  const wd = WD_RU.findIndex((w) => low().includes(w)) ?? -1;
  const wdE = WD_EN.findIndex((w) => low().includes(w));
  const wdi = wd >= 0 ? wd : wdE;
  if (wdi >= 0) {
    if (/каждый|каждую|every/i.test(s)) repeat = "weekly";
    let diff = (wdi - date.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    date.setDate(date.getDate() + diff);
    cut(/\s(в|во|on|every|каждый|каждую)?\s*(воскресенье|понедельник|вторник|среду|среда|четверг|пятницу|пятница|субботу|суббота|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s/i);
  }
  m = low().match(/\s(?:в|at|к)?\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?/);
  if (!m) m = low().match(/\s(?:в|at)\s+(\d{1,2})\s*(?:час[а-я]*)?\s*(am|pm)?()/);
  if (m) {
    let h = parseInt(m[1]);
    const mi = m[2] && /^\d+$/.test(m[2]) ? parseInt(m[2]) : 0;
    const ap = (m[3] || (m[2] && !/^\d+$/.test(m[2]) ? m[2] : "")) as string;
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    date.setHours(h, mi, 0, 0);
    timeSet = true;
    s = s.replace(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
  }
  if (!timeSet && !repeat && wdi < 0 && date.getDate() === now.getDate()) return null;
  if (!timeSet) date.setHours(9, 0, 0, 0);
  if (date.getTime() <= now.getTime()) {
    date.setDate(date.getDate() + 1);
  }
  if (repeat === "weekdays") while (date.getDay() === 0 || date.getDay() === 6) date.setDate(date.getDate() + 1);
  return { at: date.getTime(), text: s.replace(/\s+/g, " ").trim() || input.trim(), repeat };
}

export function nextRepeat(at: number, repeat: string) {
  const d = new Date(at);
  do {
    d.setDate(d.getDate() + (repeat === "weekly" ? 7 : 1));
  } while (repeat === "weekdays" && (d.getDay() === 0 || d.getDay() === 6));
  return d.getTime();
}

// ---------- weather ----------
export type Sky = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "sleet" | "rain" | "snow" | "storm";
export function skyOf(symbol: string = ""): Sky {
  const s = symbol.replace(/_(day|night|polartwilight)$/, "");
  if (s.includes("thunder")) return "storm";
  if (s.includes("sleet")) return "sleet";
  if (s.includes("snow")) return "snow";
  if (s.includes("lightrain")) return "drizzle";
  if (s.includes("rain")) return "rain";
  if (s === "fog") return "fog";
  if (s === "cloudy") return "cloudy";
  if (s === "partlycloudy" || s === "fair") return "partly";
  return "clear";
}
export const SKY_RU: Record<Sky, string> = {
  clear: tr("Ясно"), partly: tr("Переменная облачность"), cloudy: tr("Облачно"), fog: tr("Туман"), drizzle: tr("Небольшой дождь"),
  sleet: tr("Мокрый снег"), rain: tr("Дождь"), snow: tr("Снег"), storm: tr("Гроза"),
};
export const windDir = (deg: number) => [tr("С"), tr("СВ"), tr("В"), tr("ЮВ"), tr("Ю"), tr("ЮЗ"), tr("З"), tr("СЗ")][Math.round(deg / 45) % 8];

/** Weighted accent colour from cover art (SPEC Er()). */
export function coverAccent(url: string): Promise<string> {
  return new Promise((res) => {
    if (!url) return res("");
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 24;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data;
      let r = 0, gg = 0, b = 0, wsum = 0;
      for (let i = 0; i < d.length; i += 4) {
        const mx = Math.max(d[i], d[i + 1], d[i + 2]);
        const mn = Math.min(d[i], d[i + 1], d[i + 2]);
        const sat = mx ? (mx - mn) / mx : 0;
        const w = 0.05 + sat * sat * (mx / 255);
        r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; wsum += w;
      }
      r /= wsum; gg /= wsum; b /= wsum;
      const L = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      if (L < 110) {
        const k = 110 / Math.max(L, 1);
        r = Math.min(255, r * k); gg = Math.min(255, gg * k); b = Math.min(255, b * k);
      }
      res(`rgb(${r | 0}, ${gg | 0}, ${b | 0})`);
    };
    img.onerror = () => res("");
    img.src = url;
  });
}

export function fuzzy(name: string, q: string): number {
  const n = name.toLowerCase();
  const s = q.toLowerCase().trim();
  if (!s) return 1;
  if (n === s) return 100;
  if (n.startsWith(s)) return 80 - n.length * 0.1;
  const words = n.split(/[\s\-_.]+/);
  if (words.some((w) => w.startsWith(s))) return 60;
  if (n.includes(s)) return 40;
  let i = 0;
  for (const c of n) if (c === s[i]) i++;
  return i === s.length ? 20 - n.length * 0.05 : -1;
}

export function calc(expr: string): number | null {
  const e = expr.replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**");
  if (!/^[\d\s+\-*/().%*]+$/.test(e) || !/\d/.test(e) || !/[+\-*/%^]/.test(expr)) return null;
  try {
    const v = Function(`"use strict";return (${e})`)();
    return typeof v === "number" && isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
