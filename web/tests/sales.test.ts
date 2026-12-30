import assert from "node:assert/strict";
import { before } from "node:test";
import type { Crm, Row } from "../src/lib/crm/crm";
import { company360 } from "../src/lib/crm/crm";
import { parseRows } from "../src/lib/tables/csv";
import { isOpenDeal } from "../src/lib/crm/deals";
import { isDraft } from "../src/lib/crm/interactions";
import type { Op } from "../src/lib/github/saver";
import { inPlay, known, liveRow, queueOf, sendingOf, settledAs, sourceOf, tally, timelineOf } from "../src/screens/salesLogic";
import { crmOf, onExample, text, useExample } from "./brain";

const DAY = "2027-03-16";
let crm: Crm;
before(async () => {
  useExample();
  crm = await crmOf();
});
// The same CRM after some changes, without touching the disk.
const after = (ops: Op[], from = new Map<string, string>()) => {
  for (const o of ops) from.set(o.path, o.apply(from.get(o.path) ?? text(o.path))!);
  const rows = (path: string, was: Row[]) => (from.has(path) ? parseRows(from.get(path)!) : was);
  return { files: from, crm: { ...crm, deals: rows("crm/deals.csv", crm.deals), interactions: rows("crm/interactions.csv", crm.interactions), followUps: rows("crm/follow-ups.csv", crm.followUps) } };
};

onExample("the queue of what is late has follow-ups and deals, with each company together", () => {
  const items = queueOf(crm, "overdue", "manolo", DAY);
  assert.ok(items.some((i) => i.kind === "todo"));
  // The step of a deal that a follow-up of the same day covers is one job. Without the follow-up, the deal is in the queue.
  const twice = crm.deals.find((d) => isOpenDeal(d) && d.owner === "manolo" && d.next_date < DAY && items.some((i) => i.kind === "todo" && i.row.company_id === d.company_id && i.row.due === d.next_date))!;
  assert.ok(twice && !items.some((i) => i.key === twice.deal_id));
  const alone = { ...crm, followUps: crm.followUps.filter((f) => f.company_id !== twice.company_id) };
  assert.ok(queueOf(alone, "overdue", "manolo", DAY).some((i) => i.key === twice.deal_id));
  for (const i of items) assert.ok((i.row.due ?? i.row.next_date) < DAY && i.row.owner === "manolo", i.key);
  const companies = items.map((i) => i.row.company_id || i.key);
  assert.equal(companies.filter((c, i) => c !== companies[i - 1]).length, new Set(companies).size);
  for (const i of queueOf(crm, "today", "manolo", DAY)) assert.equal(i.row.due ?? i.row.next_date, DAY);
});

onExample("sending a message settles its follow-up and its deal, and the undo brings everything back", () => {
  const draft = crm.interactions.find((i) => isDraft(i) && crm.deals.some((d) => d.company_id === i.company_id && isOpenDeal(d)))!;
  const queue = queueOf(crm, "overdue", "manolo", DAY).filter((i) => i.row.company_id === draft.company_id);
  const deal = crm.deals.find((d) => d.company_id === draft.company_id && isOpenDeal(d))!;
  queue.push({ key: deal.deal_id, kind: "deal", row: deal });
  assert.ok(queue.length > 1);
  const change = sendingOf(crm, draft, "manolo", "2027-03-19", queue.filter((i) => i.kind === "todo").map((i) => i.row));
  const sent = after(change.ops);
  for (const i of queue) {
    assert.equal(settledAs(crm, i), null);
    assert.equal(settledAs(sent.crm, i), i.kind === "todo" ? "done" : "waiting for them");
  }
  assert.equal(settledAs(sent.crm, { key: draft.interaction_id, kind: "draft", row: draft }), "sent");
  assert.equal(sent.crm.deals.find((d) => d.company_id === draft.company_id && isOpenDeal(d))!.next_date, "2027-03-19");
  const back = after(change.undo, sent.files).files;
  for (const [path, now] of back) assert.equal(now, text(path), path);
});

onExample("without a deal, the reminder of a message is a follow-up, and never means none", () => {
  const draft: Row = { ...crm.interactions.find(isDraft)!, company_id: "" };
  const without = { ...crm, deals: [] };
  assert.equal(sendingOf(without, draft, "manolo", null).ops.length, 1);
  const { ops } = sendingOf(without, draft, "manolo", "2027-03-19");
  const row = parseRows(ops[1].apply(text("crm/follow-ups.csv"))!).find((f) => f.source === draft.interaction_id && f.due === "2027-03-19")!;
  assert.deepEqual([row.due, row.owner, row.status], ["2027-03-19", "manolo", "waiting"]);
});

onExample("what is settled in the queue is counted by what happened", () => {
  assert.equal(tally(["done", null, "moved to Fri 19 Mar", "done", "moved to Mon 22 Mar"]), "2 done · 2 moved");
  assert.equal(liveRow(crm, { key: "F9999", kind: "todo", row: {} }), undefined);
});

onExample("in play are the companies where something goes on now", () => {
  const play = inPlay(crm, DAY);
  for (const d of crm.deals.filter(isOpenDeal)) assert.ok(play.has(d.company_id), d.deal_id);
  for (const id of play) assert.ok(known(crm).has(id), id);
  assert.ok(play.size < crm.companies.length);
});

onExample("the timeline has contacts, meetings and stages, the newest first", () => {
  const deal = crm.deals.find((d) => isOpenDeal(d) && crm.interactions.some((i) => i.company_id === d.company_id))!;
  const f = company360(crm, deal.company_id)!;
  const events = { [deal.deal_id]: [{ date: "2027-03-01T10:00:00Z", who: "Manolo", kind: "stage" as const, from: "contacted", to: "discovery", commit: "a" }, { date: "2027-03-02", who: "Manolo", kind: "move" as const, to: "us", commit: "b" }] };
  const items = timelineOf(f, events, DAY);
  assert.equal(items.length, f.interactions.length + f.meetings.length + 1);
  assert.deepEqual(items.map((i) => i.date), items.map((i) => i.date).sort().reverse());
  assert.equal(items.find((i) => i.kind === "stage")!.head, "Moves to Discovery");
  assert.equal(new Set(items.map((i) => i.key)).size, items.length);
});

onExample("the sources of one fair count together", () => {
  const from = (source: string) => sourceOf({ source });
  assert.equal(from("Restaurant fair in Lorient, 2026-10-15"), from("Restaurant fair in Lorient, 2026-10-14"));
  assert.equal(from("Orla Devane (C0030)"), "Orla Devane");
  assert.equal(from("Phoned us, 2027-02-23"), "Phoned us");
});
