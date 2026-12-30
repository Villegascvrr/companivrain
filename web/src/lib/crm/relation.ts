import { member } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, isDate } from "../text/dates";
import { isBought, isOpenDeal } from "./deals";
import { isOpen } from "./followUps";
import { inOrder, isMet } from "./interactions";

// How close we are to a company or a person. Worked out from crm/interactions.csv and never written by hand: first, last
// and next contact, who carries it, and how strong it is.

export const LEVELS = [
  { n: 0, t: "No contact", d: "Nothing on record" },
  { n: 1, t: "No answer", d: "Only we have written" },
  { n: 2, t: "Cold", d: "They answered or met us, and the last contact was more than 30 days ago" },
  { n: 3, t: "Active", d: "They answer or meet us, and there was contact in the last 30 days" },
  { n: 4, t: "Strong", d: "We met in the last 45 days and it was not the first time that we heard from them, or they answered three times or more in the last 60" },
] as const;

// The next thing with somebody. `row` is what holds the date, to be able to do it or move it from wherever it is shown.
export type Next = { date: string; what: string; kind?: "deal" | "todo" | "meeting"; row?: Row; late?: boolean };
// The first thing that is open, also when its day has passed: a step that nobody did is still the next one. On the same day a
// follow-up goes before the deal, because it says the same with more detail.
export const firstOf = (next: Next[], day: string): Next | null => {
  const n = next.filter((x) => isDate(x.date)).sort((a, b) => a.date.localeCompare(b.date) || Number(a.kind === "deal") - Number(b.kind === "deal"))[0];
  return n ? { ...n, late: n.date < day } : null;
};
export const nextOf = (deals: readonly Row[], followUps: readonly Row[], day: string, meetings: Next[] = []) =>
  firstOf([
    ...deals.filter(isOpenDeal).map((row): Next => ({ date: row.next_date, what: row.next_step, kind: "deal", row })),
    ...followUps.filter(isOpen).map((row): Next => ({ date: row.due, what: row.what, kind: "todo", row })),
    ...meetings,
  ], day);

export type Relation = { level: number; label: string; first: string; last: string; lastBy: string; lastChannel: string; next: Next | null; carries: string; answers: number; sent: number; met: number; customer: boolean };

// Anything where both were there counts as having met.
export const isMeeting = (i: Row) => i.direction === "both" || isMet(i.channel);
export const happened = (i: Row) => isDate(i.date) && i.direction !== "draft";

// Somebody who has bought is a customer. How long ago we spoke is in the date, and it is not "Cold".
export const CUSTOMER = "Customer";
export const relationOf = (contacts: readonly Row[], day: string, next: Next | null = null, customer = false): Relation => {
  const real = contacts.filter((c) => happened(c) && c.date <= day).sort(inOrder);
  const last = real[real.length - 1];
  const met = real.filter(isMeeting);
  const answers = real.filter((c) => c.direction === "in" && !isMeeting(c));
  const ago = (n: number) => addDays(day, -n);
  let level = 0;
  if (real.length) {
    level = !answers.length && !met.length ? 1 : last.date < ago(30) ? 2 : 3;
    // One first call is a beginning, and not a strong relation.
    if (level >= 2 && ((met.length + answers.length > 1 && met.some((c) => c.date >= ago(45))) || answers.filter((c) => c.date >= ago(60)).length >= 3)) level = 4;
  }
  const by = new Map<string, number>();
  for (const c of real) if (member(c.by)) by.set(c.by, (by.get(c.by) ?? 0) + 1);
  return {
    level,
    label: customer ? CUSTOMER : LEVELS[level].t,
    first: real[0]?.date ?? "",
    last: last?.date ?? "",
    lastBy: last?.by ?? "",
    lastChannel: last?.channel ?? "",
    next,
    carries: [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "",
    answers: answers.length,
    sent: real.filter((c) => c.direction === "out").length,
    met: met.length,
    customer,
  };
};

// For the tables: one relation per company and per person.
export const relationsOf = (interactions: Row[], deals: Row[], day: string, followUps: Row[] = []) => {
  const group = (rows: Row[], col: string) => {
    const m = new Map<string, Row[]>();
    for (const r of rows) if (r[col]) (m.get(r[col]) ?? m.set(r[col], []).get(r[col])!).push(r);
    return m;
  };
  const byCompany = group(interactions, "company_id");
  const byPerson = group(interactions, "person_id");
  const dealsBy = group(deals, "company_id");
  const todoBy = group(followUps, "company_id");
  const cache = new Map<string, Relation>();
  const kept = (id: string, make: () => Relation) => cache.get(id) ?? cache.set(id, make()).get(id)!;
  return {
    company: (id: string) => {
      const ds = dealsBy.get(id) ?? [];
      return kept(id, () => relationOf(byCompany.get(id) ?? [], day, nextOf(ds, todoBy.get(id) ?? [], day), ds.some(isBought)));
    },
    person: (id: string) => kept(id, () => relationOf(byPerson.get(id) ?? [], day)),
  };
};
