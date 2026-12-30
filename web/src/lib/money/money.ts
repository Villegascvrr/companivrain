import { config } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, isDate, today } from "../text/dates";
import { readNumber } from "../tables/parse";
import { Conflict, type Op } from "../github/saver";
import { EXPENSES, oneLine, opAdd, opEdit, SUBSCRIPTIONS } from "../tables/tables";

// money/expenses.csv is the book, one row per payment. money/subscriptions.csv is what repeats. The totals are the same as
// in scripts/money.py.

export const COMPANY = "company"; // paid_by when the company paid
export const REFUNDS = [
  { id: "", t: "Nothing to give back" },
  { id: "pending", t: "To give back" },
  { id: "done", t: "Given back" },
] as const;
export const EVERY = ["month", "year"] as const;
export const SUBSCRIPTION_STATUS = ["active", "cancelled"] as const;

const eur = (e: Row) => Number(e.amount_eur) || 0;
export const sum = (rows: Row[]) => rows.reduce((s, e) => s + eur(e), 0);
// An amount as the tables have it. What people type goes through parse.ts, which is where it can be read in several ways.
export const amountOf = (text: string) => (/^-?\d{1,15}(\.\d+)?$/.test(text.trim()) ? Number(text) : NaN);

export type NewExpense = { date: string; what: string; supplier: string; category: string; amount: string; currency: string; amount_eur: string; paid_by: string; refund: string; receipt: string; notes: string };
const CARD = /\d(?:[ -]?\d){11,}/;
export const wrongWithExpense = (e: Row): string | null => {
  if (!isDate(e.date)) return "It needs the day of the payment.";
  if (!e.what?.trim()) return "Say what was bought.";
  if (!e.category?.trim()) return "It needs a category.";
  // An expense written by mistake is not deleted. It stays at 0, with the reason.
  const voided = [e.amount, e.amount_eur].every((x) => x?.trim() && amountOf(x) === 0);
  if (voided) return e.notes?.trim() ? null : "Say in the notes why it is at zero.";
  if (!(amountOf(e.amount ?? "") > 0)) return "The amount has to be a number above zero.";
  if (!/^[A-Z]{3}$/.test(e.currency ?? "")) return "The currency is a code of three letters.";
  if (!(amountOf(e.amount_eur ?? "") > 0)) return `It needs the amount in ${config().currency}.`;
  if (e.currency === config().currency && amountOf(e.amount) !== amountOf(e.amount_eur)) return `An expense in ${config().currency} has the same amount twice.`;
  if (!e.paid_by) return "Say who paid.";
  if (CARD.test(`${e.what} ${e.notes}`)) return "Leave out the number of the card or the account.";
  return null;
};
const cleanExpense = (e: Row): Row => {
  const row = Object.fromEntries(Object.entries(e).map(([k, v]) => [k, oneLine(v)]));
  for (const k of ["amount", "amount_eur"]) {
    const read = row[k] ? readNumber(row[k]) : null;
    if (read?.ok) row[k] = read.value.toFixed(2);
  }
  return row;
};
// A new row passes the same check as a change.
const checked = (row: Row, check: (r: Row) => string | null) => () => {
  const wrong = check(row);
  if (wrong) throw new Conflict(wrong);
};
export const opNewExpense = (e: NewExpense): Op => opAdd(EXPENSES, cleanExpense(e), `expense "${oneLine(e.what)}"`, checked(cleanExpense(e), wrongWithExpense));
export const opExpense = (e: Row, changes: Row, label = `edit ${e.expense_id}`): Op => opEdit(EXPENSES, e, cleanExpense(changes), label, wrongWithExpense);
export const opReceipt = (e: Row): Op => opExpense(e, { receipt: "yes" }, `receipt of ${e.expense_id}`);

export const wrongWithSubscription = (s: Row): string | null => {
  if (!s.name?.trim()) return "It needs a name.";
  if (!(amountOf(s.amount ?? "") > 0)) return "The amount has to be a number above zero.";
  if (!/^[A-Z]{3}$/.test(s.currency ?? "")) return "The currency is a code of three letters.";
  if (!(EVERY as readonly string[]).includes(s.every)) return "It repeats every month or every year.";
  if (s.status === "active" && !isDate(s.next_date)) return "An active one needs the day of the next charge.";
  if (!s.owner) return "It needs an owner.";
  return null;
};
export const opNewSubscription = (s: Row): Op => opAdd(SUBSCRIPTIONS, cleanExpense(s), `subscription "${oneLine(s.name)}"`, checked(cleanExpense(s), wrongWithSubscription));
export const opSubscription = (s: Row, changes: Row): Op => opEdit(SUBSCRIPTIONS, s, cleanExpense(changes), `edit ${s.subscription_id}`, wrongWithSubscription);

// ---------- Totals ----------
export const groupBy = (rows: Row[], key: (e: Row) => string) => {
  const m = new Map<string, { total: number; n: number }>();
  for (const e of rows) {
    const k = key(e) || "No data";
    const g = m.get(k) ?? m.set(k, { total: 0, n: 0 }).get(k)!;
    g.total += eur(e);
    g.n++;
  }
  return [...m].map(([k, g]) => ({ key: k, ...g })).sort((a, b) => b.total - a.total);
};
export const categoriesOf = (rows: Row[]) => groupBy(rows, (e) => e.category).map((g) => g.key);

const monthAfter = (m: string) => {
  const [y, n] = m.split("-").map(Number);
  return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`;
};
// Every month from the first expense to this one, with what went to each category.
export const byMonth = (rows: Row[], day = today()) => {
  const dates = rows.map((e) => e.date.slice(0, 7)).filter(Boolean).sort();
  const out: { month: string; total: number; categories: Record<string, number> }[] = [];
  if (!dates.length) return out;
  const last = [day.slice(0, 7), dates[dates.length - 1]].sort()[1];
  for (let month = dates[0]; month <= last && out.length < 120; month = monthAfter(month)) {
    const own = rows.filter((e) => e.date.startsWith(month));
    out.push({ month, total: sum(own), categories: Object.fromEntries(groupBy(own, (e) => e.category).map((g) => [g.key, g.total])) });
  }
  return out;
};

export const renewals = (subs: Row[], days = 30, day = today()) =>
  subs.filter((s) => s.status === "active" && s.next_date && s.next_date <= addDays(day, days)).sort((a, b) => a.next_date.localeCompare(b.next_date));
export const owed = (rows: Row[]) => groupBy(rows.filter((e) => e.refund === "pending"), (e) => e.paid_by).map((g) => ({ person: g.key, total: g.total, n: g.n }));
export const withoutReceipt = (rows: Row[]) => rows.filter((e) => e.receipt === "missing");

// A subscription in a month. Its cost in the currency of brain.json comes from the last payment that quotes its id in the notes.
export const perMonth = (s: Row) => (Number(s.amount) || 0) / (s.every === "year" ? 12 : 1);
export const eurosOf = (s: Row, expenses: Row[]): number | null => {
  if (s.currency === config().currency) return Number(s.amount) || 0;
  const paid = expenses.filter((e) => e.notes?.includes(s.subscription_id) && Number(e.amount) > 0).sort((a, b) => b.date.localeCompare(a.date))[0];
  return paid ? (Number(s.amount) * eur(paid)) / Number(paid.amount) : null;
};
export const fixedPerMonth = (subs: Row[], expenses: Row[]) => {
  const active = subs.filter((s) => s.status === "active");
  const unknown = active.filter((s) => eurosOf(s, expenses) === null);
  return { n: active.length, unknown, total: active.reduce((t, s) => t + (eurosOf(s, expenses) ?? 0) / (s.every === "year" ? 12 : 1), 0) };
};
// What each person has paid from their own pocket, and what is still to give back.
export const paidBy = (rows: Row[]) =>
  groupBy(rows, (e) => e.paid_by).map((g) => ({ person: g.key, total: g.total, n: g.n, pending: sum(rows.filter((e) => e.paid_by === g.key && e.refund === "pending")) }));
