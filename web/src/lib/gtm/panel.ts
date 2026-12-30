import { member, team } from "../brain/config";
import type { Crm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { addDays, mondayOf } from "../text/dates";
import { closedOn } from "../crm/closing";
import { isLost, isOpenDeal, isBought, RISKS, stageName, pipelineId, pipelines, stages, stepLate, total } from "../crm/deals";
import { once } from "../tables/lookup";
import { lastContacts, ofCampaign, rate } from "./metrics";
import { happened } from "../crm/relation";

// The figures of Numbers for a period and a person. They are defined here and not on the screen, so they can be tested.

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export type Bucket = { from: string; to: string; sent: number; received: number; talked: number };

// A contact that the agent wrote belongs to the owner of the deal.
const ownersOf = (deals: Row[]) => {
  const m = new Map<string, string>();
  for (const d of deals) if (isOpenDeal(d) || !m.has(d.company_id)) m.set(d.company_id, d.owner);
  return m;
};
const top = (xs: [string, number][], n: number): [string, number][] => (xs.length > n ? [...xs.slice(0, n), ["Others", xs.slice(n).reduce((s, x) => s + x[1], 0)]] : xs);

export const panelOf = (crm: Crm, day: string, period: Period, owner: string | null) => once(crm, `panel:${day}:${period}:${owner ?? ""}`, () => workOut(crm, day, period, owner));
const workOut = (crm: Crm, day: string, period: Period, owner: string | null) => {
  const owners = ownersOf(crm.deals);
  const whose = (i: Row) => (member(i.by) ? i.by : owners.get(i.company_id) ?? "");
  const mine = (who: string) => owner === null || who === owner;
  const real = crm.interactions.filter(happened);
  const contacts = real.filter((i) => mine(whose(i)));
  const deals = crm.deals.filter((d) => mine(d.owner));
  const from = addDays(day, 1 - period);
  const before = { from: addDays(from, -period), to: addDays(from, -1) };
  const within = (i: Row, a: string, b: string) => i.date >= a && i.date <= b;
  const count = (direction: string, a: string, b: string) => contacts.filter((i) => i.direction === direction && within(i, a, b)).length;

  const spoke = new Map<string, string>(); // the last day that each company said something
  for (const i of real) if ((i.direction === "in" || i.direction === "both") && i.date > (spoke.get(i.company_id) ?? "")) spoke.set(i.company_id, i.date);
  // Of the companies we wrote to in the period, how many said something after our first message in it.
  const answers = (a: string, b: string, channel?: string) => {
    const first = new Map<string, string>();
    for (const i of contacts) if (i.direction === "out" && !ofCampaign(i) && within(i, a, b) && (!channel || i.channel === channel) && i.date < (first.get(i.company_id) ?? "9")) first.set(i.company_id, i.date);
    return rate([...first].filter(([c, d]) => (spoke.get(c) ?? "") >= d).length, first.size);
  };

  const bucket = (a: string, b: string): Bucket => ({ from: a, to: b, sent: count("out", a, b), received: count("in", a, b), talked: count("both", a, b) });
  const buckets: Bucket[] = [];
  if (period <= 30) for (let d = from; d <= day; d = addDays(d, 1)) buckets.push(bucket(d, d));
  else for (let w = mondayOf(from); w <= day; w = addDays(w, 7)) buckets.push(bucket(w < from ? from : w, addDays(w, 6) < day ? addDays(w, 6) : day));

  const sentBy = new Map<string, number>();
  for (const i of contacts) if (i.direction === "out" && within(i, from, day)) sentBy.set(i.channel, (sentBy.get(i.channel) ?? 0) + 1);

  const last = lastContacts(crm.interactions);
  const open = deals.filter(isOpenDeal);
  // The same rules, one by one, as the counts over the Pipeline. A deal can be in more than one.
  const risk = (id: (typeof RISKS)[number]["id"]) => open.filter((d) => RISKS.find((r) => r.id === id)!.f(d, last.get(d.company_id)?.date));
  const [late, quiet, without] = [risk("late"), risk("quiet"), risk("no-step")];
  const well = open.filter((d) => ![late, quiet, without].some((g) => g.includes(d)));
  const ended = (is: (d: Row) => boolean, a: string, b: string) => deals.filter((d) => is(d) && closedOn(d) >= a && closedOn(d) <= b);

  const countBy = (col: string) => {
    const m = new Map<string, number>();
    for (const c of crm.companies) m.set(c[col]?.trim() || "No data", (m.get(c[col]?.trim() || "No data") ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const touched = new Set(real.map((i) => i.company_id));

  return {
    from,
    kpi: {
      open: open.length,
      openValue: total(open),
      // Values of different pipelines are not added up.
      openBy: pipelines().map((p) => ({ name: p.name, n: open.filter((d) => pipelineId(d) === p.id).length })),
      ourMove: open.filter((d) => d.their_move !== "them").length,
      won: deals.filter(isBought).length,
      wonNow: ended(isBought, from, day),
      wonBefore: ended(isBought, before.from, before.to).length,
      lostNow: ended(isLost, from, day).length,
      sent: count("out", from, day),
      sentBefore: count("out", before.from, before.to),
      received: count("in", from, day),
      receivedBefore: count("in", before.from, before.to),
      talked: count("both", from, day),
      talkedBefore: count("both", before.from, before.to),
      answers: answers(from, day),
      answersBefore: answers(before.from, before.to),
    },
    buckets,
    channels: [...sentBy].map(([channel, sent]) => ({ channel, sent, answers: answers(from, day, channel) })).sort((a, b) => b.sent - a.sent),
    health: { late, quiet, noStep: without, fine: well.length },
    stages: stages().map((s) => ({ id: s.id, name: stageName(s.id), pipeline: s.pipeline ?? "", closed: !!s.closed, deals: deals.filter((d) => d.stage === s.id) })),
    people: team().map((p) => {
      const ds = crm.deals.filter((d) => isOpenDeal(d) && d.owner === p.id);
      const is = real.filter((i) => whose(i) === p.id && within(i, from, day));
      return { person: p.id, open: ds.length, ourMove: ds.filter((d) => d.their_move !== "them").length, waiting: ds.filter((d) => d.their_move === "them").length, late: ds.filter(stepLate).length, sent: is.filter((i) => i.direction === "out").length, received: is.filter((i) => i.direction === "in").length };
    }),
    map: { total: crm.companies.length, touched: crm.companies.filter((c) => touched.has(c.company_id)).length, fit: countBy("fit"), countries: top(countBy("country"), 6), types: top(countBy("type"), 6) },
  };
};
export type Panel = ReturnType<typeof panelOf>;
