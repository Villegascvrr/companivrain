import { team } from "../brain/config";
import type { Crm } from "./crm";
import type { Row } from "../tables/csv";
import { addDays, isDate, shortDate } from "../text/dates";
import { buysAlready, fieldWord, isFirstStage, isOpenDeal, missing, nextStage, noStep, opDeal, pipelineId, stageText } from "./deals";
import { channelName, inOrder, newInteraction, opNewInteraction, waitsToGo } from "./interactions";
import { DRAFT_DAYS } from "../tables/checks";
import { readLocal, useLocal, writeLocal } from "../screen/local";
import { companyName, ofCompany, once, personById } from "../tables/lookup";
import { opHeld, opNotHeld, stateOf } from "../meetings/meetings";
import { draftOwner, NO_NEED, noNeedRow, unanswered } from "../gtm/messages";
import { opNewFollowUp, opUndoNewFollowUp } from "./followUps";
import { happened } from "./relation";
import { askedFor, sendingOf } from "../gtm/sending";
import type { Op } from "../github/saver";
import type { CapturePreset } from "../../components/base/events";

// The inbox of Today: what asks for something, worked out from the tables. Nobody writes these or closes them. Each one goes
// away by itself when its reason does. "Later" and "Discard" are kept in this browser, for each person.

export type Fix = { t: string; ops: Op[]; undo?: Op[] };
export type Suggestion = {
  // Changes with what causes it, so a new answer comes up again after the last one was discarded.
  key: string;
  kind: "answer" | "notes" | "step" | "first" | "drafts" | "mismatch";
  title: string;
  why: string;
  date: string; // the oldest first
  company_id?: string;
  // The row or the file that a comment about it goes to.
  about?: string;
  action: { t: string; href?: string; capture?: CapturePreset };
  fixes?: Fix[];
};

const noNeed = (i: Row, me: string, name?: string): Fix => {
  const row = noNeedRow(i, me, name);
  return { t: NO_NEED, ops: [opNewFollowUp(row)], undo: [opUndoNewFollowUp(row)] };
};
const wentOut = (crm: Crm, i: Row, me: string, day: string): Fix => {
  const { ops, undo } = sendingOf(crm, i, me, addDays(day, 3), askedFor(crm, i, day));
  return { t: "Yes, it went out", ops, undo };
};
const NOTES_DAYS = 14;
const FIRST_MESSAGE_DAYS = 7;
const short = (s: string, n = 110) => {
  const t = s.replace(/\s+/g, " ").trim().replace(/^"+|"+$/g, "");
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const order = inOrder;

// A deal in the first stage whose people have answered since it was opened, or with whom there has been a meeting. Whatever
// the stages of the company are called, it is not in the first one any more.
const pastFirst = (crm: Crm, d: Row, contacts: Row[], name: string): Pick<Suggestion, "key" | "kind" | "title" | "why" | "date" | "action" | "fixes"> | null => {
  const next = nextStage(d.stage);
  if (!next || next.closed) return null;
  const said = contacts.filter((i) => (i.direction === "in" || i.direction === "both") && i.date > d.opened).sort(order).pop();
  const ids = [d.company_id, ...ofCompany(crm.people, d.company_id).map((p) => p.person_id)];
  const met = crm.meetings.filter((m) => m.noted && !m.off && m.date > d.opened && m.ids.filter((id) => id.startsWith("C")).length <= 1 && m.ids.some((id) => ids.includes(id))).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!said && !met) return null;
  const gaps = missing(d, next.id);
  const undo = { ...d, stage: next.id };
  return {
    key: `mismatch:first:${d.deal_id}:${said?.interaction_id ?? met!.path}`,
    kind: "mismatch",
    date: said?.date ?? met!.date,
    title: `${name}: ${said ? "you have already spoken" : "you have already met"}, and the deal is still in ${stageText(d.stage)}`,
    why: `${said ? `${shortDate(said.date)}, ${channelName(said.channel)}. ${short(said.summary, 80)}` : `${met!.title}, on ${shortDate(met!.date)}.`}${gaps.length ? ` To move it to ${next.name} it needs ${gaps.map(fieldWord).join(", ")}.` : ""}`,
    action: gaps.length ? { t: "Fill in what it needs", href: `#/app/pipeline?d=${d.deal_id}` } : { t: "Open the company", href: `#/app/company/${d.company_id}` },
    ...(!gaps.length && { fixes: [{ t: `Move to ${next.name}`, ops: [opDeal(d, { stage: next.id })], undo: [opDeal(undo, { stage: d.stage })] }] }),
  };
};

export const suggestionsOf = (crm: Crm, me: string, day: string): Suggestion[] => once(crm, `suggestions:${me}:${day}`, () => work(crm, me, day));
const work = (crm: Crm, me: string, day: string): Suggestion[] => {
  const out: Suggestion[] = [];
  const first = team()[0]?.id;
  // Whose company it is: the owner of its open deal, or who wrote to it last. With neither, the first person of the team.
  const ownerOf = (id: string) => crm.deals.find((d) => d.company_id === id && isOpenDeal(d))?.owner || [...ofCompany(crm.interactions, id)].filter((i) => i.direction === "out").sort(order).pop()?.by || first;
  const mine = (id: string) => ownerOf(id) === me;
  const open = crm.deals.filter((d) => isOpenDeal(d));

  // 1. They answered and nobody has said anything since.
  const talks = new Map<string, Row[]>();
  for (const i of crm.interactions) if (i.company_id) (talks.get(i.company_id) ?? talks.set(i.company_id, []).get(i.company_id)!).push(i);
  const waiting = new Set(unanswered(crm, day).map((x) => x.row.interaction_id));
  for (const [id, rows] of talks) {
    const all = [...rows].sort(order);
    const last = all.filter(happened).pop();
    if (!last || last.direction !== "in" || !waiting.has(last.interaction_id) || !mine(id)) continue;
    // If the deal says that it is their move, that is what comes up, further down.
    if (open.some((d) => d.company_id === id && d.their_move === "them")) continue;
    const person = personById(crm, last.person_id);
    out.push({
      key: `answer:${last.interaction_id}`, kind: "answer", about: last.interaction_id, company_id: id, date: last.date,
      title: `${person?.name ?? companyName(crm, id)} waits for an answer`,
      why: `${shortDate(last.date)}, ${channelName(last.channel)}${person ? `, ${companyName(crm, id)}` : ""}. ${short(last.summary)}`,
      action: { t: "Note the answer", capture: { company_id: id, person_id: last.person_id, channel: last.channel, direction: "out" } },
      fixes: [{ t: "Already answered", ops: [opNewInteraction(newInteraction({ company_id: id, person_id: last.person_id, channel: last.channel, direction: "out", summary: `Answered their message of ${shortDate(last.date)}. The text is not in the brain` }, me))] }, noNeed(last, me, person?.name)],
    });
  }

  // 2. A meeting of the last two weeks with nothing under "What was said".
  for (const m of crm.meetings) {
    if (stateOf(m, day) !== "no-notes" || m.date < addDays(day, -NOTES_DAYS)) continue;
    out.push({
      key: `notes:${m.path}`, kind: "notes", about: m.path, date: m.date,
      title: `Meeting without notes: ${m.title}`,
      why: `It was on ${shortDate(m.date)}. What was said is only in the head of whoever went.`,
      action: { t: "Write the notes", href: `#/app/edit/${m.path}` },
      fixes: [{ t: "It took place, no notes needed", ops: [opHeld(m.path, me)] }, { t: "It did not take place", ops: [opNotHeld(m.path, me)] }],
    });
  }

  for (const d of open.filter((x) => x.owner === me)) {
    const name = companyName(crm, d.company_id);
    const base = { about: d.deal_id, company_id: d.company_id };
    const contacts = ofCompany(crm.interactions, d.company_id).filter(happened);
    // The first stage is for deals that nobody has spoken to yet, so it needs no next step.
    if (isFirstStage(d.stage)) {
      const talked = !buysAlready(crm.deals, d.company_id) && pastFirst(crm, d, contacts, name);
      if (talked) out.push({ ...base, ...talked });
      else if (isDate(d.opened) && d.opened <= addDays(day, -FIRST_MESSAGE_DAYS) && !ofCompany(crm.interactions, d.company_id).length)
        out.push({ ...base, key: `first:${d.deal_id}`, kind: "first", date: d.opened, title: `${name}: chosen and not written to`, why: `It has been in ${stageText(d.stage)} since ${shortDate(d.opened)}, and there is no message sent or written.`, action: { t: "Note the first message", capture: { company_id: d.company_id, direction: "draft" } } });
      else if (noStep(d) && contacts.length)
        out.push({ ...base, key: `step:${d.deal_id}`, kind: "step", date: d.opened || day, title: `${name}: already contacted, with no next step`, why: `Still in ${stageText(d.stage)}. A deal with no next step goes cold and nobody notices.`, action: { t: "Decide the next step", href: `#/app/pipeline?d=${d.deal_id}` } });
    } else if (noStep(d))
      out.push({ ...base, key: `step:${d.deal_id}:${d.stage}`, kind: "step", date: d.opened || day, title: `${name}: deal with no next step`, why: `In ${stageText(d.stage)}${d.next_step ? `, "${short(d.next_step, 60)}" with no day` : ", with nothing written"}. A deal with no next step goes cold and nobody notices.`, action: { t: "Decide the next step", href: `#/app/pipeline?d=${d.deal_id}` } });
    // 3. The tables say two different things.
    const last = [...contacts].sort(order).pop();
    if (last?.direction === "in" && d.their_move === "them")
      out.push({ ...base, key: `mismatch:move:${d.deal_id}:${last.interaction_id}`, kind: "mismatch", date: last.date, title: `${name}: they spoke, and the deal says we are waiting for them`, why: `The last contact is theirs, on ${shortDate(last.date)}. ${short(last.summary, 80)}`, action: { t: "Open the company", href: `#/app/company/${d.company_id}` }, fixes: [{ t: "It is our move", ops: [opDeal(d, { their_move: "us" })] }] });
    const others = open.filter((x) => x.company_id === d.company_id && pipelineId(x) === pipelineId(d)); // a renewal and a sale go on together
    if (others.length > 1 && others[0] === d)
      out.push({ ...base, key: `mismatch:several:${others.map((o) => o.deal_id).join(",")}`, kind: "mismatch", date: d.opened || day, title: `${name}: ${others.length} open deals at the same time`, why: `${others.map((o) => `${o.deal_id}, ${short(o.name, 50)}`).join(" and ")}. Say which one goes on and close the other.`, action: { t: "Open the company", href: `#/app/company/${d.company_id}` } });
  }

  // 4. Messages written days ago. They went out and nobody said so, or they are not going to.
  const old = crm.interactions.filter((i) => waitsToGo(i) && i.date < addDays(day, -DRAFT_DAYS) && (draftOwner(crm, i) || first) === me).sort(order);
  if (old.length === 1)
    out.push({ key: `drafts:${old[0].interaction_id}`, kind: "drafts", date: old[0].date, about: old[0].interaction_id, company_id: old[0].company_id, title: `Did the message to ${personById(crm, old[0].person_id)?.name ?? companyName(crm, old[0].company_id)} go out?`, why: `Written on ${shortDate(old[0].date)}, and nobody has said that it was sent. What is not confirmed does not count.`, action: { t: "Look at it", href: "#/app/queue?of=send" }, fixes: [wentOut(crm, old[0], me, day)] });
  else if (old.length)
    out.push({ key: `drafts:${old.map((i) => i.interaction_id).join(",")}`, kind: "drafts", date: old[0].date, title: `${old.length} messages written more than ${DRAFT_DAYS} days ago and not confirmed`, why: `The oldest is from ${shortDate(old[0].date)}. They went out and nobody said so, or they are not going to.`, action: { t: "Go through them", href: "#/app/queue?of=send" } });

  return out.sort((a, b) => a.date.localeCompare(b.date));
};

// ---------- Later and discarded ----------
export type Aside = Record<string, { until?: string; discarded?: boolean }>;
const NONE: Aside = {};
export const useAside = (person: string) => useLocal<Aside>(`inbox-${person}`, NONE);
export const isShown = (s: Suggestion, aside: Aside, day: string) => {
  const a = aside[s.key];
  return !a || (!a.discarded && (!a.until || a.until <= day));
};
// Forgets what no longer comes up.
export const pruneAside = (person: string, alive: string[]) => {
  const now = readLocal<Aside>(`inbox-${person}`, NONE);
  const kept = Object.fromEntries(Object.entries(now).filter(([k]) => alive.includes(k)));
  if (Object.keys(kept).length !== Object.keys(now).length) writeLocal(`inbox-${person}`, kept);
};
