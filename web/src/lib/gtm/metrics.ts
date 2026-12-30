import type { Crm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { addDays, daysBetween, isDate, mondayOf, today } from "../text/dates";
import { isBought, isLost, isOpenDeal, pipelineOf, placeOf, stages } from "../crm/deals";
import { once } from "../tables/lookup";
import { unanswered } from "./messages";
import { happened } from "../crm/relation";
import { inOrder } from "../crm/interactions";

// Numbers about how selling goes. They count companies and not messages, and every rate comes with how much it can be
// trusted: with few cases, the interval is wide and the app says that it is too few to tell.

export const MATURE_DAYS = 14; // A first message younger than this can still get an answer.
export const ENOUGH = 20; // Below this, a rate is too few to tell.

export const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;
export const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const p75 = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(0.75 * (xs.length - 1))] : null);

// Wilson interval at 95% for k out of n, as fractions.
const Z = 1.959964;
export type Rate = { k: number; n: number; p: number | null; low: number | null; high: number | null; enough: boolean };
export const rate = (k: number, n: number): Rate => {
  if (!n) return { k, n, p: null, low: null, high: null, enough: false };
  const p = k / n;
  const den = 1 + (Z * Z) / n;
  const centre = (p + (Z * Z) / (2 * n)) / den;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / den;
  return { k, n, p, low: Math.max(0, centre - half), high: Math.min(1, centre + half), enough: n >= ENOUGH };
};
export const percent = (x: number | null) => (x === null ? "" : `${Math.round(100 * x)}%`);
// How many cases in each group it takes to tell a rate from its double (two proportions, 5% error, 80% power).
export const neededForDouble = (p: number | null) => {
  if (!p || p >= 0.5) return null;
  const mid = 1.5 * p;
  const x = Z * Math.sqrt(2 * mid * (1 - mid)) + 0.841621 * Math.sqrt(p * (1 - p) + 2 * p * (1 - 2 * p));
  return Math.ceil((x * x) / (p * p));
};

const byDate = inOrder;
const threads = (rows: Row[]) => {
  const m = new Map<string, Row[]>();
  for (const r of [...rows].sort(byDate)) if (r.company_id && happened(r)) (m.get(r.company_id) ?? m.set(r.company_id, []).get(r.company_id)!).push(r);
  return m;
};

// The first message of a campaign. A company of a campaign is only here if it answered, so counting it with the others would
// say that everybody answers. The campaigns count theirs, with the ones who said nothing.
const FROM_CAMPAIGN = /^Message \d+ of \S+, Q\d+\.$/;
export const ofCampaign = (i: Row) => FROM_CAMPAIGN.test(i.summary);
// One row per company that we contacted: when, how, when it answered, and how far it got.
export type Contacted = { company_id: string; date: string; channel: string; answered: string | null; talked: boolean; reached: number; won: boolean; mature: boolean };
export const contactedOf = (crm: Crm, day: string): readonly Contacted[] => once(crm, `contacted:${day}`, () => contacted(crm, day));
const contacted = (crm: Crm, day: string): Contacted[] =>
  [...threads(crm.interactions)].flatMap(([company_id, rows]) => {
    const first = rows.find((r) => r.direction !== "in");
    if (!first || ofCampaign(rows[0])) return [];
    // A partner that says yes is not a customer that says yes.
    const deals = crm.deals.filter((d) => d.company_id === company_id && pipelineOf(d)?.customers !== false);
    // They wrote first: there was nothing to answer.
    const wroteFirst = rows[0].direction === "in";
    const answer = rows.find((r) => r.direction === "in" && r.date >= first.date && r !== rows[0]) ?? (wroteFirst ? rows[0] : undefined);
    const talked = rows.some((r) => r.direction === "both");
    return [{
      company_id, date: rows[0].date, channel: rows[0].channel, talked, answered: answer?.date ?? null, won: deals.some(isBought), mature: daysBetween(first.date, day) >= MATURE_DAYS,
      reached: Math.max(-1, ...deals.map(placeOf)),
    }];
  });

// Rates of answer by whatever one wants to compare: channel, country, type, fit, source.
export type Split = { key: string; n: number; answered: Rate; talked: number; won: number };
export const splitBy = (rows: readonly Contacted[], keyOf: (c: Contacted) => string): Split[] => {
  const groups = new Map<string, Contacted[]>();
  for (const r of rows) {
    const k = keyOf(r) || "no data";
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  return [...groups]
    .map(([key, rs]) => ({ key, n: rs.length, answered: rate(rs.filter((r) => r.answered || r.talked).length, rs.length), talked: rs.filter((r) => r.talked).length, won: rs.filter((r) => r.won).length }))
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
};

// Companies answered by day 1, 3, 7..., one line per month of first contact. A point counts only the companies old enough.
export const CURVE_DAYS = [1, 3, 7, 14, 21, 30];
export const answerCurves = (rows: readonly Contacted[], day: string) => {
  const months = [...new Set(rows.map((r) => r.date.slice(0, 7)))].sort();
  return months.map((month) => {
    const rs = rows.filter((r) => r.date.startsWith(month));
    return {
      month,
      n: rs.length,
      points: CURVE_DAYS.flatMap((d) => {
        const old = rs.filter((r) => daysBetween(r.date, day) >= d);
        return old.length === rs.length ? [{ day: d, ...rate(old.filter((r) => r.answered && daysBetween(r.date, r.answered) <= d).length, old.length) }] : [];
      }),
    };
  });
};

// Days from the first message of each of their turns to our next one, by the owner of the deal.
// `waiting` are the messages that nobody has answered, the same ones as in Messages.
export const ourResponseTimes = (crm: Crm, day = today()) => once(crm, `response:${day}`, () => responseTimes(crm, day));
const responseTimes = (crm: Crm, day: string) => {
  const owner = new Map<string, string>();
  for (const d of crm.deals) if (!owner.has(d.company_id) || isOpenDeal(d)) owner.set(d.company_id, d.owner);
  const by = new Map<string, { days: number[]; waiting: number }>();
  for (const [company, rows] of threads(crm.interactions)) {
    const who = owner.get(company);
    if (!who) continue;
    const m = by.get(who) ?? by.set(who, { days: [], waiting: 0 }).get(who)!;
    let theirs: string | null = null;
    for (const r of rows) {
      if (r.direction === "in") theirs ??= r.date;
      else if (theirs) {
        m.days.push(daysBetween(theirs, r.date));
        theirs = null;
      }
    }
  }
  const open = unanswered(crm, day);
  for (const x of open) if (x.owner) (by.get(x.owner) ?? by.set(x.owner, { days: [], waiting: 0 }).get(x.owner)!).waiting++;
  const people = [...by].sort(([a], [b]) => a.localeCompare(b)).map(([person, m]) => ({ person, n: m.days.length, median: median(m.days), p75: p75(m.days), sameDay: m.days.filter((d) => d === 0).length, waiting: m.waiting }));
  const all = [...by.values()].flatMap((m) => m.days);
  return { people, total: { n: all.length, median: median(all), p75: p75(all), waiting: open.length } };
};

// How old the open deals are and how long since anybody spoke. Twice the median of the stage, or two weeks in silence, is slow.
export const ageing = (crm: Crm, day: string) => {
  const last = lastContacts(crm.interactions);
  const rows = crm.deals.filter((d) => isOpenDeal(d) && isDate(d.opened)).map((d) => {
    const seen = last.get(d.company_id)?.date;
    return { deal: d, age: daysBetween(d.opened, day), silent: seen ? daysBetween(seen, day) : null };
  });
  const middle = new Map(stages().map((s) => [s.id, median(rows.filter((r) => r.deal.stage === s.id).map((r) => r.age))]));
  return rows
    .map((r) => ({ ...r, median: middle.get(r.deal.stage) ?? null, slow: (!!middle.get(r.deal.stage) && r.age > 2 * middle.get(r.deal.stage)!) || (r.silent ?? 0) > MATURE_DAYS }))
    .sort((a, b) => b.age - a.age);
};

export const lossReasons = (deals: Row[]) => {
  const m = new Map<string, Row[]>();
  for (const d of deals.filter(isLost)) {
    const why = d.lost_kind?.trim() || d.lost_reason?.trim() || "No reason written";
    m.set(why, [...(m.get(why) ?? []), d]);
  }
  return [...m].map(([reason, ds]) => ({ reason, deals: ds })).sort((a, b) => b.deals.length - a.deals.length);
};

// The last real contact with each company. A draft is not one.
export const lastContacts = (interactions: Row[]) => {
  const m = new Map<string, Row>();
  for (const i of interactions) if (happened(i) && i.company_id && byDate(m.get(i.company_id) ?? { date: "", interaction_id: "" }, i) < 0) m.set(i.company_id, i);
  return m;
};

// Contacts per week, from Monday, for the last `n` weeks.
export const weekly = (interactions: Row[], day: string, n = 12) =>
  Array.from({ length: n }, (_, i) => addDays(mondayOf(day), -7 * (n - 1 - i))).map((from) => {
    const to = addDays(from, 6);
    const rows = interactions.filter((i) => happened(i) && i.date >= from && i.date <= to);
    const count = (d: string) => rows.filter((r) => r.direction === d).length;
    return { from, to, sent: count("out"), received: count("in"), talked: count("both") };
  });
