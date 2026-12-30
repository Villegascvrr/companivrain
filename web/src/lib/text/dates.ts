import { config } from "../brain/config";

const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
// A day that exists. The browser reads the 30th of February as the 2nd of March.
// It is asked for every row of every table, and there are few days, so what it said is kept.
const days = new Map<string, boolean>();
export const isDate = (d: string | undefined): d is string => {
  if (!d) return false;
  let is = days.get(d);
  if (is === undefined) {
    is = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(at(d)) && iso(at(d)) === d;
    if (days.size < 20_000) days.set(d, is);
  }
  return is;
};

// brain.json can fix the day, as the example does. If not, the day where the team is, the same for somebody who travels.
export const today = () => config().today ?? dayAt(Date.now());
const clocks = new Map<string, Intl.DateTimeFormat>();
const dayAt = (moment: number) => {
  const timeZone = config().timezone;
  try {
    if (!timeZone) return new Date(moment).toLocaleDateString("sv-SE");
    let f = clocks.get(timeZone);
    if (!f) clocks.set(timeZone, (f = new Intl.DateTimeFormat("sv-SE", { timeZone })));
    return f.format(moment);
  } catch {
    return new Date(moment).toLocaleDateString("sv-SE"); // a zone that this browser does not know
  }
};
// The moment it is, on the day of the company. An example that lives on a fixed day can fix the hour too.
export const now = () => (config().today ? new Date(`${config().today}T${config().now ? `${config().now}:00` : new Date().toTimeString().slice(0, 8)}`) : new Date());
export const addDays = (d: string, n: number) => iso(at(d) + n * DAY);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);
export const daysSince = (d: string | undefined) => (isDate(d) ? daysBetween(d, today()) : null);
export const weekday = (d: string) => new Date(at(d)).getUTCDay();
export const nextMonday = (d: string) => addDays(d, (8 - weekday(d)) % 7 || 7);
export const mondayOf = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
export const isWeekend = (d: string) => weekday(d) === 0 || weekday(d) === 6;

const formats = new Map<string, Intl.DateTimeFormat>();
export const readable = (d: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => {
  if (!isDate(d)) return d;
  const key = JSON.stringify(options);
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" })));
  return f.format(at(d));
};
// "16 Mar", with the year only when it is not this one.
export const shortDate = (d: string) => readable(d, { day: "numeric", month: "short", ...(isDate(d) && d.slice(0, 4) !== today().slice(0, 4) ? { year: "numeric" } : {}) });

// The day of a moment, where the browser is. For commits, which carry an hour.
export const dayOf = (moment: string) => (isDate(moment) ? moment : new Date(moment).toLocaleDateString("sv-SE"));
