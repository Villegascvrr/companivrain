import { addDays, isWeekend, nextMonday, weekday } from "./dates";
import { noAccents } from "../docs/docs";

// Dates as people say them: "tomorrow", "Monday", "in 3 days", "2 working days", "next week", "15 Oct", "15/10", "end of
// the month". Numbers go day first, unless there is no such day. Gives YYYY-MM-DD, or null.

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2 };

const iso = (y: number, m: number, d: number) => {
  const x = new Date(Date.UTC(y, m - 1, d, 12));
  return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
};
export const addWorkingDays = (from: string, n: number) => {
  let d = from;
  for (let k = 0; k < n; ) {
    d = addDays(d, 1);
    if (!isWeekend(d)) k++;
  }
  return d;
};
// The next time that day of the week comes. Never today.
const next = (from: string, day: number) => addDays(from, (day - weekday(from) + 7) % 7 || 7);
const dayNamed = (t: string) => (t.length < 3 ? -1 : DAYS.findIndex((d) => d.startsWith(t.replace(/^(tues|thur|thurs|weds)$/, (x) => ({ tues: "tue", thur: "thu", thurs: "thu", weds: "wed" })[x]!))));
const addMonths = (from: string, n: number) => {
  const [y, m, d] = from.split("-").map(Number);
  const at = m - 1 + n;
  for (let day = d; ; day--) {
    const r = iso(y + Math.floor(at / 12), (at % 12) + 1, day);
    if (r) return r;
  }
};

export const naturalDate = (text: string, today: string): string | null => {
  const t = noAccents(text).replace(/\s+/g, " ").trim().replace(/^(on|by|for|until|the) /, "").replace(/^the /, "");
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return iso(+t.slice(0, 4), +t.slice(5, 7), +t.slice(8, 10));
  if (t === "today") return today;
  if (t === "tomorrow" || t === "tom" || t === "tmr") return addDays(today, 1);
  if (t === "day after tomorrow") return addDays(today, 2);
  if (t === "next week") return nextMonday(today);
  if (t === "next month") return addMonths(`${today.slice(0, 7)}-01`, 1);
  if (/^end of (the |this )?month$/.test(t)) return addDays(addMonths(`${today.slice(0, 7)}-01`, 1), -1);
  if (/^end of (the |this )?week$/.test(t)) return weekday(today) === 5 ? today : next(today, 5);
  const day = dayNamed(t.replace(/^(next|this|coming) /, ""));
  if (day >= 0) return next(today, day);
  const m = t.match(/^(?:in )?(?:(?:a )?(couple) of|(\d+|[a-z]+)) (working |business )?(day|week|month)s?( from now)?$/);
  if (m) {
    const word = m[1] ?? m[2];
    const n = /^\d+$/.test(word) ? +word : NUMBERS[word];
    if (!n || n > 1000) return null;
    if (m[3]) return addWorkingDays(today, m[4] === "week" ? n * 5 : n);
    return m[4] === "day" ? addDays(today, n) : m[4] === "week" ? addDays(today, n * 7) : addMonths(today, n);
  }
  // "15/10", "15-10-2027", "15.10.27", and "10/15" when there is no month 15.
  const num = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
  // "15 oct", "15th of october 2027", "oct 15"
  const dm = t.match(/^(\d{1,2})(?:st|nd|rd|th)?(?: of)? ([a-z]{3,})(?:,? (\d{4}))?$/);
  const md = t.match(/^([a-z]{3,}) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/);
  const month = (w: string) => MONTHS.indexOf(w.slice(0, 3)) + 1;
  const p = num ? (+num[2] > 12 ? { d: +num[2], m: +num[1], y: num[3] } : { d: +num[1], m: +num[2], y: num[3] }) : dm ? { d: +dm[1], m: month(dm[2]), y: dm[3] } : md ? { d: +md[2], m: month(md[1]), y: md[3] } : null;
  if (!p || !p.m) return null;
  if (p.y) return iso(p.y.length === 2 ? 2000 + +p.y : +p.y, p.m, p.d);
  const y = +today.slice(0, 4);
  const thisYear = iso(y, p.m, p.d);
  // Without a year, the next time it comes. 29 February waits for a year that has it.
  if (thisYear && thisYear >= today) return thisYear;
  return iso(y + 1, p.m, p.d);
};
