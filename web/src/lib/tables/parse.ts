import { addDays, isDate, today } from "../text/dates";
import { noAccents } from "../docs/docs";
import { naturalDate } from "../text/naturalDate";

// What people type in a form, read once and in one way for all of them. Each reader gives the clean value, or says what is
// wrong in words that can go next to the field. Nothing is changed in silence.

export type Read<T = string> = { ok: true; value: T } | { ok: false; why: string };
const good = <T,>(value: T): Read<T> => ({ ok: true, value });
const bad = (why: string): { ok: false; why: string } => ({ ok: false, why });

// "3,640.50", "3.640,50", "3 640", "8k", "1.2m", "€ 640". A comma or a point with three figures after it separates thousands,
// unless the number starts with a zero or has more than three figures before it.
export const readNumber = (text: string, name = "It"): Read<number> => {
  const no = (why: string) => bad(`${name} ${why}`);
  let t = text.trim().toLowerCase().replace(/[€$£¥]|eur|usd|gbp/g, "").replace(/[\s\u00a0'’]/g, "");
  if (!t) return no("needs a number.");
  if (/^[-\u2212(]/.test(t)) return no("cannot be less than zero.");
  const times = t.endsWith("k") ? 1_000 : t.endsWith("m") ? 1_000_000 : 1;
  if (times > 1) t = t.slice(0, -1);
  if (!/^\d+([.,]\d+)*$/.test(t)) return no(`is not a number that can be read ("${text.trim()}"). Write it like 3640.50 or 8k.`);
  const marks = [...t.matchAll(/[.,]/g)].map((m) => m[0]);
  const last = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
  if (marks.length) {
    const after = t.length - last - 1;
    const kinds = new Set(marks);
    const thousands = kinds.size === 1 && (marks.length > 1 || (after === 3 && times === 1 && last <= 3 && !t.startsWith("0")));
    if (kinds.size === 2 && marks.filter((m) => m === t[last]).length > 1) return no(`is not a number that can be read ("${text.trim()}").`);
    const whole = (thousands ? t : t.slice(0, last)).split(/[.,]/);
    if (whole.length > 1 && (whole[0].length > 3 || whole.slice(1).some((g) => g.length !== 3))) return no(`is not a number that can be read ("${text.trim()}").`);
    t = thousands ? whole.join("") : `${whole.join("")}.${t.slice(last + 1)}`;
  }
  const n = Number(t) * times;
  return Number.isFinite(n) ? good(Math.round(n * 1e6) / 1e6) : no("is not a number.");
};
// "1.200" is 1200 for some and 1.2 for others. It is read as 1200, like everywhere here, and the person is told.
export const twoWays = (text: string): string | null => {
  const m = text.trim().replace(/^[€$£¥\s]+|(\s|[€$£¥]|eur|usd|gbp)+$/gi, "").match(/^([1-9]\d{0,2})[.,](\d{3})$/);
  return m && `"${text.trim()}" is read as ${m[1]},${m[2]}. If it is ${Number(`${m[1]}.${m[2]}`)}, write ${Number(`${m[1]}.${m[2]}`).toFixed(2)}.`;
};
// Money has two decimals at most, and is written as the tables have it: 3640 or 3640.50.
export const readMoney = (text: string, name = "The amount"): Read => {
  const n = readNumber(text, name);
  if (!n.ok) return n;
  const v = Math.round(n.value * 100) / 100;
  return good(Number.isInteger(v) ? String(v) : v.toFixed(2));
};

// A day, written as people say it. `warn` is something to look at and not a mistake.
export const readDay = (text: string, name = "The date"): Read => {
  const t = text.trim();
  const d = isDate(t) && new Date(`${t}T12:00:00Z`).toISOString().slice(0, 10) === t ? t : naturalDate(t, today());
  return d ? good(d) : bad(`${name} is not a day that can be read${t ? ` ("${t}")` : ""}.`);
};
export const dayWarning = (d: string, for_: "step" | "past"): string | null => {
  if (!isDate(d)) return null;
  const now = today();
  if (for_ === "step") return d < now ? "That day has passed." : d > addDays(now, 730) ? "That is more than two years from now." : null;
  return d > now ? "That day is in the future." : d < addDays(now, -730) ? "That is more than two years ago." : null;
};

export const readEmail = (text: string): Read => {
  const t = text.trim().replace(/^mailto:/i, "");
  if (!t) return good("");
  return /^[^\s@,;:<>"()]+@[^\s@,;:<>"()]+$/.test(t) && /^([\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}\p{N}-]{2,}$/u.test(t.split("@")[1]) && !/\.\.|^\.|\.@/.test(t) ? good(t) : bad(`"${t}" is not an email address. It looks like ana@example.com.`);
};
export const readPhone = (text: string): Read => {
  const t = text.trim();
  if (!t) return good("");
  const digits = t.replace(/\D/g, "");
  return /^\+?[\d\s().\-/]+(\s*(ext|x)\.?\s*\d+)?$/i.test(t) && digits.length >= 6 && digits.length <= 18 ? good(t) : bad(`"${t}" is not a phone number. It looks like +353 89 011 0123.`);
};

// "coop" and "Coop" are the same value, and "Cóop" too. Gives the one that is already in use.
const plain = (v: string) => noAccents(v).toLowerCase().replace(/\s+/g, " ").trim();
export const sameValue = (known: readonly string[], v: string): string | null => {
  const p = plain(v);
  return p ? known.find((k) => k === v.trim()) ?? known.find((k) => plain(k) === p) ?? null : null;
};
// One that is written almost like another one: "Irland" and "Ireland".
const distance = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
};
export const closeValue = (known: readonly string[], v: string): string | null => {
  const p = plain(v);
  if (p.length < 4) return null;
  return known.find((k) => k !== v && distance(plain(k), p) <= (p.length > 6 ? 2 : 1)) ?? null;
};
// The value to write in a column whose values are shared. A new one has to be said to be new.
export const readShared = (known: readonly string[], v: string): { value: string; fresh: boolean; close: string | null } => {
  const t = v.trim().replace(/\s+/g, " ");
  const same = sameValue(known, t);
  return { value: same ?? t, fresh: !!t && !same, close: t && !same ? closeValue(known, t) : null };
};
// "unknown, ask Gwenn" is somebody saying that nobody knows.
export const isUnknown = (v: string | undefined) => !v?.trim() || /^(unknown|not known|pending|nobody knows|\?+|tbd|n\/a)\b|^\?+$/i.test(v.trim());
