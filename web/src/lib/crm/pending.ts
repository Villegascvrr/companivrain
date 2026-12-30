import type { Crm } from "./crm";
import type { Row } from "../tables/csv";
import { addDays, isDate } from "../text/dates";
import { isOpenDeal } from "./deals";
import { isOld, isOpen, KINDS, type Kind, kindOf } from "./followUps";
import { once } from "../tables/lookup";

// One count of what is pending for the whole app: Today, the sidebar, To do, the queue and the phone.

export type Slot = "overdue" | "today" | "week" | "later" | "none";
export const SLOTS: { id: Slot; t: string; cls: string }[] = [
  { id: "overdue", t: "Overdue", cls: "late" },
  { id: "today", t: "Today", cls: "today" },
  { id: "week", t: "Next 7 days", cls: "" },
  { id: "later", t: "Later", cls: "" },
  { id: "none", t: "No date", cls: "" },
];
export const slotOf = (f: Row, day: string): Slot => (!isDate(f.due) ? "none" : f.due < day ? "overdue" : f.due === day ? "today" : f.due <= addDays(day, 7) ? "week" : "later");

export type Item = { row: Row; kind: Kind; slot: Slot };
export type KindGroup = { kind: Kind; t: string; items: Item[]; bySlot: Record<Slot, Item[]> };
export type Pending = {
  items: Item[]; // what counts, by date
  byKind: KindGroup[];
  old: Item[];
  n: { total: number; overdue: number; today: number; week: number; old: number };
};
// Somebody's, or everybody's with null, or "nobody" for the rows whose owner is not in brain.json.
export type Whose = string | null;

export const pendingOf = (rows: Row[], whose: Whose, day: string, team: string[] = []): Pending => once(rows, `pending:${whose}:${day}`, () => count(rows, whose, day, team));
const count = (rows: Row[], whose: Whose, day: string, team: string[]): Pending => {
  const items: Item[] = [];
  const old: Item[] = [];
  for (const row of rows) {
    if (!isOpen(row) || (whose === "nobody" ? team.includes(row.owner) : whose !== null && row.owner !== whose)) continue;
    // What they have to do only counts when its day has come.
    (isOld(row, day) ? old : items).push({ row, kind: kindOf(row), slot: slotOf(row, day) });
  }
  const byDate = (a: Item, b: Item) => (a.row.due || "9").localeCompare(b.row.due || "9");
  items.sort(byDate);
  old.sort((a, b) => byDate(b, a));
  const byKind = KINDS.map((k) => {
    const its = items.filter((i) => i.kind === k.id);
    const bySlot: Record<Slot, Item[]> = { overdue: [], today: [], week: [], later: [], none: [] };
    for (const i of its) bySlot[i.slot].push(i);
    bySlot.overdue.reverse(); // yesterday's weighs more than the one of last week
    return { kind: k.id, t: k.t, items: its, bySlot };
  }).filter((g) => g.items.length > 0);
  const n = (s: Slot) => items.filter((i) => i.slot === s).length;
  return { items, byKind, old, n: { total: items.length, overdue: n("overdue"), today: n("today"), week: n("week"), old: old.length } };
};
export const sideCount = (p: Pending) => ({ n: p.n.overdue + p.n.today, late: p.n.overdue > 0 });

// ---------- The steps of the deals ----------
// The step of an open deal is work of its day like a follow-up. When the move is theirs, the day is when we remind them, so it
// only counts once it has come. A follow-up of the same company for the same day is the same job, and it is counted once.
// scripts/radar.py has the same rule.
// Nobody said whose move it is: then it is ours.
const theirs = (d: Row) => d.their_move === "them";
const steps = (crm: Crm, day: string) =>
  once(crm, `steps:${day}`, () => {
    const covered = new Set(crm.followUps.filter(isOpen).map((f) => `${f.due} ${f.company_id}`));
    return crm.deals.filter((d) => isOpenDeal(d) && isDate(d.next_date) && (!theirs(d) || d.next_date <= day) && !covered.has(`${d.next_date} ${d.company_id}`));
  });
// "Remind them", when the move of the deal is theirs and its day has come.
export const toRemind = (d: Row, day: string) => isOpenDeal(d) && theirs(d) && isDate(d.next_date) && d.next_date <= day;
export const stepText = (d: Row, day: string) => (toRemind(d, day) ? `Remind them. ${d.next_step}`.trim() : d.next_step);
// Deals of a person, or of everybody with null, whose step is for a day up to `ahead` days from now.
export const dealsDue = (crm: Crm, owner: string | null, day: string, ahead = 0) =>
  steps(crm, day).filter((d) => (owner === null || d.owner === owner) && d.next_date <= addDays(day, ahead)).sort((a, b) => a.next_date.localeCompare(b.next_date));

// How many jobs a person has, or everybody with null: follow-ups and steps of deals, each job once. Every page that says how
// much is late or for today says these.
export type Jobs = { late: number; today: number; tomorrow: number; todo: { late: number; today: number }; deals: { late: number; today: number } };
export const jobsOf = (crm: Crm, whose: string | null, day: string): Jobs => {
  const p = pendingOf(crm.followUps, whose, day);
  const deals = dealsDue(crm, whose, day, 1);
  const on = (d: string) => deals.filter((x) => x.next_date === d).length;
  const lateDeals = deals.filter((d) => d.next_date < day).length;
  const next = addDays(day, 1);
  return {
    late: p.n.overdue + lateDeals,
    today: p.n.today + on(day),
    tomorrow: p.items.filter((i) => i.row.due === next).length + on(next),
    todo: { late: p.n.overdue, today: p.n.today },
    deals: { late: lateDeals, today: on(day) },
  };
};

// What has to be looked at on a day, the same list as scripts/radar.py: the open follow-ups, the ones we were waiting for
// and did not come, and the next steps of deals that no follow-up covers.
export type Due = { date: string; owner: string; company_id: string; text: string; id: string };
export const radar = (crm: Crm, day: string, owner?: string, days = 3): Due[] => {
  const from = (f: Row, text: string): Due => ({ date: f.due, owner: f.owner, company_id: f.company_id, text, id: f.followup_id });
  const out = crm.followUps.filter((f) => f.status === "open").map((f) => from(f, f.what));
  out.push(...crm.followUps.filter((f) => f.status === "waiting" && f.due <= day).map((f) => from(f, `Still waiting for them. ${f.what}`)));
  for (const d of steps(crm, day)) out.push({ date: d.next_date, owner: d.owner, company_id: d.company_id, text: stepText(d, day), id: d.deal_id });
  const last = addDays(day, days);
  return out.filter((o) => o.date <= last && (!owner || o.owner === owner)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
};
