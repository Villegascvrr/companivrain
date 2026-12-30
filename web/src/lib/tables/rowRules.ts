import type { Row } from "./csv";
import { columnName } from "./columns";
import { dayWarning, readDay, readEmail, readMoney, readNumber, readPhone, readShared, twoWays } from "./parse";
import { COMPANIES, DEALS, EXPENSES, FOLLOW_UPS, INTERACTIONS, SUBSCRIPTIONS, type Table } from "./tables";

// The cells of a form, read and cleaned before they go in a table. One place says what each column takes, for every form.

const SHARED = new Map<Table, string[]>([[COMPANIES, ["type", "country", "region"]], [EXPENSES, ["category", "currency", "supplier"]], [SUBSCRIPTIONS, ["currency", "supplier"]]]);
export const isShared = (table: Table, col: string) => SHARED.get(table)?.includes(col) ?? false;
const DAYS = /^(date|due|opened|next_date|closed)$/;
const MONEY = /^(value_eur|amount|amount_eur)$/;
const PAST = new Map<Table, string[]>([[INTERACTIONS, ["date"]], [EXPENSES, ["date"]], [DEALS, ["opened", "closed"]]]);
const AHEAD = new Map<Table, string[]>([[FOLLOW_UPS, ["due"]], [DEALS, ["next_date"]]]);

export type Tidy = { row: Row; wrong: Record<string, string>; warn: string[] };
// `row` has the clean values. `wrong` says what cannot be saved, by column. `warn` is to look at, and saving again goes ahead.
// Only what has changed is looked at, so an old value does not stop an edit of something else.
export const tidyRow = (table: Table, row: Row, was: Row, all: Row[]): Tidy => {
  const out: Row = { ...row };
  const wrong: Record<string, string> = {};
  const warn: string[] = [];
  for (const c of Object.keys(row)) {
    const v = (row[c] ?? "").trim();
    if (v === (was[c] ?? "").trim()) continue;
    if (!v) {
      out[c] = "";
      continue;
    }
    const name = columnName(c);
    const read = DAYS.test(c) ? readDay(v, name) : c === "email" ? readEmail(v) : c === "phone" ? readPhone(v) : MONEY.test(c) ? readMoney(v, name) : null;
    if (read && !read.ok) wrong[c] = read.why;
    else if (read) out[c] = read.value;
    else out[c] = v;
    const either = MONEY.test(c) && twoWays(v);
    if (either) warn.push(either);
    const look = PAST.get(table)?.includes(c) ? "past" : AHEAD.get(table)?.includes(c) ? "step" : null;
    const day = look && !wrong[c] && dayWarning(out[c], look);
    if (day) warn.push(`${name}: ${day}`);
    if (isShared(table, c)) {
      const known = [...new Set(all.map((r) => r[c]).filter(Boolean))];
      const s = readShared(known, v);
      out[c] = c === "currency" ? s.value.toUpperCase() : s.value;
      if (c === "currency" && !/^[A-Z]{3}$/.test(out[c])) wrong[c] = "The currency is three letters, like EUR.";
      else if (!known.length) continue; // The first one is always new.
      else if (s.fresh && c !== "supplier" && (s.close || c !== "region")) warn.push(s.close ? `"${s.value}" is new, and there is already "${s.close}".` : `"${s.value}" is a new ${name.toLowerCase()}.`);
      else if (s.fresh && s.close) warn.push(`"${s.value}" is new, and there is already "${s.close}".`);
    }
  }
  return { row: out, wrong, warn };
};

// An amount in another currency and what it came to in ours. A rate that no usual currency has is a slip of the keyboard.
export const rateWarning = (amount: string, currency: string, ours: string, own: string): string | null => {
  const [a, b] = [readNumber(amount), readNumber(ours)];
  if (!a.ok || !b.ok || !a.value) return null;
  if (currency === own) return a.value === b.value ? null : `It was paid in ${own}, so both amounts have to be the same.`;
  const rate = b.value / a.value;
  const near: Record<string, [number, number]> = { "USD EUR": [0.6, 1.3], "GBP EUR": [0.9, 1.7], "CHF EUR": [0.7, 1.4], "EUR USD": [0.8, 1.7], "EUR GBP": [0.6, 1.1], "GBP USD": [1, 2.1], "USD GBP": [0.5, 1] };
  const [low, high] = near[`${currency} ${own}`] ?? [0.00001, 5];
  return rate < low || rate > high ? `The rate looks wrong: 1 ${currency} would be ${rate >= 1 ? Math.round(rate * 100) / 100 : Number(rate.toPrecision(2))} ${own}.` : null;
};
