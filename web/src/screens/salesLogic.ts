import { memberName } from "../lib/brain/config";
import type { Company360, Crm } from "../lib/crm/crm";
import type { Row } from "../lib/tables/csv";
import { addDays, isDate, today } from "../lib/text/dates";
import { isLost, isOpenDeal, stageText } from "../lib/crm/deals";
import { isOpen } from "../lib/crm/followUps";
import type { DealEvent } from "../lib/github/history";
import { channelName, isDraft, translationOf } from "../lib/crm/interactions";
import { dealById, ofCompany, once } from "../lib/tables/lookup";
import { draftsOf } from "../lib/gtm/messages";
import { dealsDue, pendingOf } from "../lib/crm/pending";
import { happened, type Next, nextOf } from "../lib/crm/relation";
import { dayText } from "../components/base/DateText";

export { askedFor, type Change, discardOf, sendingOf } from "../lib/gtm/sending";

// What the sales screens work out from the tables, apart from how they show it.

// ---------- The queue ----------
export const QUEUES = { overdue: "Overdue", today: "For today", tomorrow: "For tomorrow", send: "To send" } as const;
export type QueueId = keyof typeof QUEUES;
export const isQueue = (v: string | null): v is QueueId => !!v && v in QUEUES;
// `row` is how it was when the queue started. What it says now comes from `liveRow`.
export type QueueItem = { key: string; kind: "todo" | "deal" | "draft"; row: Row };

export const queueOf = (crm: Crm, of: QueueId, me: string, day: string): QueueItem[] => {
  if (of === "send") {
    // This person's first, and then the ones that belong to nobody.
    const drafts = draftsOf(crm, day).filter((d) => d.owner === me || !d.owner);
    return drafts.sort((a, b) => Number(b.owner === me) - Number(a.owner === me)).map((d) => ({ key: d.row.interaction_id, kind: "draft", row: d.row }));
  }
  const on = of === "today" ? day : of === "tomorrow" ? addDays(day, 1) : null;
  const todo: QueueItem[] = pendingOf(crm.followUps, me, day)
    .items.map((i) => i.row)
    .filter((f) => isDate(f.due) && (on ? f.due === on : f.due < day))
    .map((row) => ({ key: row.followup_id, kind: "todo", row }));
  const deals: QueueItem[] = dealsDue(crm, me, day, of === "tomorrow" ? 1 : of === "today" ? 0 : -1).filter((d) => !on || d.next_date === on).map((row) => ({ key: row.deal_id, kind: "deal", row }));
  // By date, with what belongs to one company together: its follow-up and its deal are settled at the same time.
  const date = (i: QueueItem) => i.row.due ?? i.row.next_date;
  const all = [...todo, ...deals].sort((a, b) => date(a).localeCompare(date(b)));
  const groups = new Map<string, QueueItem[]>();
  for (const i of all) {
    const at = i.row.company_id || i.key;
    groups.set(at, [...(groups.get(at) ?? []), i]);
  }
  return [...groups.values()].flat();
};

export const liveRow = (crm: Crm, i: QueueItem): Row | undefined =>
  i.kind === "deal" ? dealById(crm, i.key) : i.kind === "todo" ? once(crm.followUps, "by:followup_id", () => new Map(crm.followUps.map((f) => [f.followup_id, f]))).get(i.key) : once(crm.interactions, "by:interaction_id", () => new Map(crm.interactions.map((x) => [x.interaction_id, x]))).get(i.key);

// What has happened to it since the queue started, or null if it still waits. It is read from the tables, so an undo, a
// contact noted from somewhere else or another person's change count too.
export const settledAs = (crm: Crm, i: QueueItem): string | null => {
  const now = liveRow(crm, i);
  if (!now) return i.kind === "draft" ? "discarded" : "removed";
  if (i.kind === "draft") return isDraft(now) ? null : "sent";
  if (i.kind === "todo") return !isOpen(now) ? now.status : now.due !== i.row.due ? `moved to ${dayText(now.due)}` : now.status !== i.row.status ? now.status : null;
  if (isLost(now)) return "lost";
  if (!isOpenDeal(now)) return "won";
  if (now.their_move !== i.row.their_move) return now.their_move === "them" ? "waiting for them" : "our move";
  return now.next_date !== i.row.next_date ? `moved to ${dayText(now.next_date)}` : null;
};
export const tally = (settled: (string | null)[]) => {
  const n = new Map<string, number>();
  for (const s of settled) if (s) n.set(s.startsWith("moved") ? "moved" : s, (n.get(s.startsWith("moved") ? "moved" : s) ?? 0) + 1);
  return [...n].map(([k, v]) => `${v} ${k}`).join(" · ");
};

// ---------- Companies ----------
// The ones we have had something to do with: a deal, a contact, written or not sent yet, or a follow-up that is open.
export const known = (crm: Crm) =>
  once(crm, "known", () => new Set([...crm.deals, ...crm.interactions, ...crm.followUps.filter(isOpen)].map((r) => r.company_id).filter(Boolean)));
// The ones where something goes on now: an open deal, something to do, or a contact not long ago.
export const RECENT_DAYS = 60;
export const inPlay = (crm: Crm, day: string) =>
  once(crm, `in-play:${day}`, () => {
    const since = addDays(day, -RECENT_DAYS);
    return new Set([...crm.deals.filter(isOpenDeal), ...crm.followUps.filter(isOpen), ...crm.interactions.filter((i) => i.date >= since || isDraft(i))].map((r) => r.company_id).filter(Boolean));
  });
// The deal that speaks for a company: the open one, or the last one it had.
export const dealFor = (crm: Crm, id: string): Row | undefined => {
  const all = ofCompany(crm.deals, id);
  return all.find(isOpenDeal) ?? all[all.length - 1];
};
// The last contact of each company and of each person, by id.
export const lastContacts = (crm: Crm) =>
  once(crm.interactions, "last-contacts", () => {
    const last = new Map<string, Row>();
    for (const i of crm.interactions) if (happened(i)) for (const id of [i.company_id, i.person_id]) if (id && (last.get(id)?.date ?? "") <= i.date) last.set(id, i);
    return last;
  });
// What comes next with a company: the first thing that is open, or the step of a deal that nobody gave a day.
export const nextStepOf = (crm: Crm, id: string): Next | null =>
  once(crm, `next:${id}:${today()}`, () => {
    const deals = ofCompany(crm.deals, id);
    const d = deals.find((x) => isOpenDeal(x) && x.next_step);
    return nextOf(deals, ofCompany(crm.followUps, id), today()) ?? (d ? { date: "", what: d.next_step, kind: "deal", row: d } : null);
  });

// Where a company came from, without the day or the ids, so the ones from one fair count together.
export const sourceOf = (company: Row | undefined) => (company?.source ?? "").replace(/\s*\([A-Z]\d{4,}\)/g, "").replace(/,\s*(\d{4}-\d{2}-\d{2}|Q\d+).*$/, "").trim();

// ---------- Everything that happened with a company ----------
export type Happening = { key: string; date: string; at?: string; kind: "in" | "out" | "both" | "draft" | "meet" | "stage"; head: string; tail: string; body: string; translation?: string; path?: string; comment?: string };
export const timelineOf = (f: Company360, history: Record<string, DealEvent[]> | null, day: string): Happening[] => {
  const out: Happening[] = [];
  for (const d of f.deals)
    for (const e of history?.[d.deal_id] ?? []) {
      if (e.kind === "move") continue;
      out.push({ key: `${d.deal_id}-${e.kind}-${e.commit}`, date: e.date.slice(0, 10), at: e.date, kind: "stage", head: e.kind === "opened" ? (e.to ? `Deal opened in ${stageText(e.to)}` : "Deal opened") : `Moves to ${stageText(e.to)}`, tail: [e.from && `from ${stageText(e.from)}`, e.who].filter(Boolean).join(" · "), body: [d.name, e.to === d.stage && isLost(d) && [d.lost_kind, d.lost_reason].filter(Boolean).join(". ")].filter(Boolean).join(". ") });
    }
  const names = new Map(f.people.map((p) => [p.person_id, p.name]));
  for (const i of f.interactions) {
    const kind = isDraft(i) ? "draft" : i.direction === "in" ? "in" : i.direction === "both" ? "both" : "out";
    const who = names.get(i.person_id) ?? (kind === "in" ? "They" : f.company.name);
    const head = { draft: `Written for ${who}, not sent`, in: `From ${who}`, both: `With ${who}`, out: `To ${who}` }[kind];
    out.push({ key: i.interaction_id, date: i.date, kind, head, tail: [channelName(i.channel), i.by && memberName(i.by)].filter(Boolean).join(" · "), body: i.summary, translation: translationOf(i), comment: i.interaction_id });
  }
  for (const m of f.meetings) out.push({ key: m.path, date: m.date, kind: "meet", head: m.date >= day && !m.noted ? "Meeting ahead" : m.noted ? "Meeting" : "Meeting, with no notes yet", tail: m.time ? `at ${m.time}` : "", body: m.title, path: m.path });
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? "").localeCompare(a.at ?? "") || b.key.localeCompare(a.key));
};
