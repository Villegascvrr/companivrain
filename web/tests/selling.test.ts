import assert from "node:assert/strict";
import { before, test } from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { changesOf } from "../src/components/base/useKeptDraft";
import { buildGraph } from "../src/graph/data";
import { agreedIn, companyOfMeeting, followUpOf, gistOf } from "../src/lib/meetings/agreed";
import { closedOn, dealChange, lostReasons } from "../src/lib/crm/closing";
import { company360, type Crm, standingOf } from "../src/lib/crm/crm";
import { parseRows } from "../src/lib/tables/csv";
import { addDays, today } from "../src/lib/text/dates";
import { isLost, isOpenDeal, isWon, RISKS } from "../src/lib/crm/deals";
import { inOrder, isDraft, opSent, opUnsent } from "../src/lib/crm/interactions";
import { lastContacts, ourResponseTimes } from "../src/lib/gtm/metrics";
import { unanswered } from "../src/lib/gtm/messages";
import { panelOf } from "../src/lib/gtm/panel";
import { closeValue, dayWarning, isUnknown, readDay, readEmail, readMoney, readPhone, sameValue } from "../src/lib/tables/parse";
import { dealsDue, jobsOf, pendingOf, radar } from "../src/lib/crm/pending";
import { preparedDoc } from "../src/lib/crm/prepare";
import { rateWarning, tidyRow } from "../src/lib/tables/rowRules";
import { COMPANIES, DEALS, EXPENSES, opPutBack, opRemove } from "../src/lib/tables/tables";
import { besideOf, namesAtRest } from "../src/screens/work/graph";
import { crmOf, onExample, python, text, useExample, withCopy } from "./brain";

// The rules that every page of selling shares, and the same ones in the scripts.

const DAY = "2027-03-16";
let crm: Crm;
before(async () => {
  useExample();
  crm = await crmOf();
});

test("numbers are read as people write them, and what is not a number is said", () => {
  const money = (t: string) => { const r = readMoney(t); return r.ok ? r.value : null; };
  for (const [t, v] of [["3640", "3640"], ["3,640.50", "3640.50"], ["3.640,50", "3640.50"], ["3 640", "3640"], ["8k", "8000"], ["1.2m", "1200000"], ["€ 640", "640"], ["0.125", "0.13"], ["12,5", "12.50"]]) assert.equal(money(t), v, t);
  for (const t of ["", "-5", "eight", "1.2.3", "3,64,0", "12a"]) assert.equal(money(t), null, t);
});
onExample("days, emails and phones", () => {
  useExample();
  assert.deepEqual(readDay("tomorrow"), { ok: true, value: "2027-03-17" });
  assert.ok(!readDay("2027-02-30").ok && !readDay("whenever").ok);
  assert.ok(dayWarning("2027-03-01", "step") && !dayWarning("2027-03-20", "step") && dayWarning("2027-03-20", "past"));
  assert.ok(readEmail("ana@example.com").ok && !readEmail("ana@example").ok && !readEmail("ana example.com").ok);
  assert.ok(readPhone("+353 89 011 0123").ok && !readPhone("call her").ok);
});
test("a value that only differs in its capitals is the one there is, and one that is almost the same is asked about", () => {
  assert.equal(sameValue(["restaurant", "coop"], "Restaurant"), "restaurant");
  assert.equal(closeValue(["Ireland"], "Irland"), "Ireland");
  const rows = [{ company_id: "C0001", type: "restaurant", country: "Ireland" }];
  assert.equal(tidyRow(COMPANIES, { type: "RESTAURANT" }, {}, rows).row.type, "restaurant");
  assert.equal(tidyRow(COMPANIES, { type: "Restaurantt" }, {}, rows).warn.length, 1);
  assert.equal(tidyRow(COMPANIES, { type: "restaurant" }, {}, []).warn.length, 0);
  assert.ok(tidyRow(DEALS, { value_eur: "lots" }, { value_eur: "" }, []).wrong.value_eur);
  assert.deepEqual(tidyRow(DEALS, { value_eur: "lots" }, { value_eur: "lots" }, []).wrong, {}); // what was there does not stop another edit
  assert.ok(isUnknown("unknown, ask Gwenn") && isUnknown(" ") && !isUnknown("Gwenn"));
  assert.ok(rateWarning("100", "USD", "920", "EUR") && !rateWarning("100", "USD", "92", "EUR"));
});
test("a form keeps only what was changed", () => {
  assert.deepEqual(changesOf({ a: "1", b: "" }, { a: "1", b: "x" }), { b: "x" });
});

onExample("the work of the day is the same list as in scripts/radar.py, for everybody and for each person", () => {
  const theirs = (owner: string | null, days: number) =>
    (JSON.parse(python(["-c", `import sys, json\nsys.path.insert(0, "scripts")\nimport radar\nprint(json.dumps([[o[0], o[4], o[3]] for o in radar.due(${owner ? `"${owner}"` : "None"}, ${days})]))`])) as string[][]).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  for (const who of [null, "manolo", "tom", "bea"]) for (const days of [0, 3, 40]) assert.deepEqual(radar(crm, DAY, who ?? undefined, days).map((d) => [d.date, d.id, d.text]), theirs(who, days), `${who} ${days}`);
});
onExample("a deal that waits for them comes back on its day, and a job with a follow-up is counted once", () => {
  const waiting = crm.deals.find((d) => isOpenDeal(d) && d.their_move === "them" && d.next_date > DAY)!;
  const alone = { ...crm, followUps: [] };
  assert.ok(!dealsDue(alone, null, DAY, 90).includes(waiting) && dealsDue(alone, null, waiting.next_date).includes(waiting));
  const covered = { ...crm, followUps: [{ followup_id: "F9999", due: waiting.next_date, company_id: waiting.company_id, owner: "manolo", what: "x", status: "open" }] };
  assert.ok(!dealsDue(covered, null, waiting.next_date).includes(waiting));
  const jobs = jobsOf(crm, null, DAY);
  assert.equal(jobs.late, pendingOf(crm.followUps, null, DAY).n.overdue + dealsDue(crm, null, addDays(DAY, -1)).length);
});
onExample("each count is the same on every page", () => {
  assert.equal(ourResponseTimes(crm, DAY).total.waiting, unanswered(crm, DAY).length);
  const open = crm.deals.filter(isOpenDeal);
  const last = lastContacts(crm.interactions);
  const p = panelOf(crm, DAY, 30, null);
  const count = (id: string) => open.filter((d) => RISKS.find((r) => r.id === id)!.f(d, last.get(d.company_id)?.date)).length;
  assert.deepEqual([p.health.late.length, p.health.quiet.length, p.health.noStep.length], [count("late"), count("quiet"), count("no-step")]);
  assert.equal(p.kpi.ourMove, open.filter((d) => d.their_move !== "them").length);
  // On the move: the companies with an open deal of ours to move are the ones of the board.
  const ours = crm.companies.filter((c) => crm.deals.some((d) => d.company_id === c.company_id && isOpenDeal(d)) && standingOf(company360(crm, c.company_id)!, DAY).id === "us");
  assert.equal(ours.length, new Set(open.filter((d) => d.their_move !== "them").map((d) => d.company_id)).size);
  // The goal and the deals of the example agree.
  assert.equal(Number(text("goals.md").match(/Today: (\d+)/)![1]), crm.deals.filter(isWon).length);
});

onExample("losing a deal writes the same in the app and in crm.py, and the undo gives the text back", async () => {
  const deal = crm.deals.find((d) => isOpenDeal(d) && d.next_step)!;
  const changes = { stage: "lost", lost_reason: "Too dear for them", lost_kind: lostReasons()[0] };
  const { ops, undo } = dealChange(deal, changes);
  const after = ops[0].apply(text("crm/deals.csv"));
  const row = parseRows(after).find((d) => d.deal_id === deal.deal_id)!;
  assert.ok(isLost(row) && row.closed === DAY && row.lost_from === deal.stage && !row.next_step && !row.next_date);
  assert.equal(closedOn(row), DAY);
  assert.equal(undo[0].apply(after), text("crm/deals.csv"));
  await withCopy((dir) => {
    python(["scripts/crm.py", "move", deal.deal_id, "lost", "--reason", changes.lost_reason, "--kind", changes.lost_kind], "", dir);
    assert.deepEqual(parseRows(text("crm/deals.csv", dir)).find((d) => d.deal_id === deal.deal_id), row);
    // Opened again, nothing of the end is left.
    python(["scripts/crm.py", "move", deal.deal_id, deal.stage, "--next", deal.next_step, "--date", deal.next_date || DAY, "--value", deal.value_eur || "1"], "", dir);
    const again = parseRows(text("crm/deals.csv", dir)).find((d) => d.deal_id === deal.deal_id)!;
    assert.deepEqual([again.closed, again.lost_from, again.lost_kind, again.lost_reason], ["", "", "", ""]);
  });
});
onExample("a message that went out no longer says draft, in the app and in crm.py", async () => {
  const draft = crm.interactions.find(isDraft)!;
  const after = opSent(draft).apply(text("crm/interactions.csv"));
  const row = parseRows(after).find((i) => i.interaction_id === draft.interaction_id)!;
  assert.ok(!/draft/i.test(row.summary) && row.direction === "out");
  await withCopy((dir) => {
    python(["scripts/crm.py", "sent", draft.interaction_id], "", dir);
    writeFileSync(join(dir, "ours.csv"), after);
    assert.equal(text("crm/interactions.csv", dir), after);
  });
});

onExample("a draft that goes out after they spoke is the last word, in the app and in crm.py", async () => {
  await withCopy((dir) => {
    const draft = crm.interactions.find((i) => isDraft(i) && i.company_id)!;
    python(["scripts/crm.py", "log", "--company", draft.company_id, "--channel", "email", "--direction", "in", "--by", "manolo", "They ask for the price"], "", dir);
    const before = text("crm/interactions.csv", dir);
    const rows = parseRows(before);
    const asked = rows[rows.length - 1];
    // The day of the computer and the day of the example are not the same, so what they said is put on the day of the page.
    const log = rows.map((r) => (r === asked ? { ...r, date: today() } : r));
    const after = opSent(draft, log).apply(before);
    const sent = parseRows(after).find((r) => r.interaction_id === draft.interaction_id)!;
    assert.equal(sent.after, asked.interaction_id);
    assert.ok(inOrder(sent, { ...asked, date: sent.date }) > 0);
    const back = parseRows(opUnsent(draft, log).apply(after)).find((r) => r.interaction_id === draft.interaction_id)!;
    assert.deepEqual([back.direction, back.date, back.summary, back.after ?? ""], [draft.direction, draft.date, draft.summary, draft.after ?? ""]);
  });
});

onExample("what a meeting agreed becomes follow-ups", () => {
  useExample();
  const doc = "---\ntitle: Acme, first call\n---\n## What was said\n\n- They have ten chairs. **Old ones.**\n- They want ten more.\n\n## Agreed\n\n| What | Who | By when |\n|---|---|---|\n| Send the price | Manolo | Friday |\n| Count the chairs | Ana | 2027-03-20 |\n| pending | | |\n";
  const rows = agreedIn(doc, DAY, "tom");
  assert.deepEqual(rows.map((r) => [r.what, r.owner, r.theirs, r.due]), [["Send the price", "manolo", false, "2027-03-19"], ["Count the chairs", "tom", true, "2027-03-20"]]);
  assert.equal(followUpOf(rows[1], "C0001", "x").status, "waiting");
  assert.equal(followUpOf(rows[1], "C0001", "x").what, "Ana: Count the chairs");
  assert.equal(gistOf(doc), "They have ten chairs. Old ones. They want ten more.");
});
onExample("a meeting belongs to the company of its title, and one of the team to nobody", () => {
  const of = (slug: string) => companyOfMeeting(crm.meetings.find((m) => m.path.includes(slug))!, crm.companies, crm.people)?.company_id;
  assert.equal(of("kerbrat"), "C0002");
  for (const m of crm.meetings.filter((m) => /^(weekly|team)/i.test(m.title))) assert.equal(companyOfMeeting(m, crm.companies, crm.people), undefined, m.path);
});
onExample("a prepared meeting starts with what the CRM knows", () => {
  const f = company360(crm, "C0001")!;
  const doc = preparedDoc(f, crm, { person: "Maeve Tierney", topic: "the quote", date: "2027-03-18", time: "11:00", place: "Video call", ours: "Manolo" }, "A yes to six a week", "manolo");
  assert.match(doc.path, /^meetings\/2027-03-18-.+\.md$/);
  assert.ok(doc.text.includes("A yes to six a week") && doc.text.includes("Six chuletones a week") && doc.text.includes("## Where we are"));
});

test("a dot of the graph is explained by what it is joined to", () => {
  const g = buildGraph({ "crm/companies.csv": "company_id,name,aliases,type,region,country,fit\nC0001,Acme Chairs,,shop,,,A\n", "crm/people.csv": "person_id,company_id,name,role\nP0001,C0001,Ana Ruiz,Owner\n" }, { today: DAY });
  assert.deepEqual(besideOf(g, "C0001").map((x) => [x.t, x.items.map((i) => i.n.name)]), [["Who works here", ["Ana Ruiz"]]]);
  assert.deepEqual(besideOf(g, "nobody"), []);
  assert.equal(namesAtRest(g.nodes, 1).size, 1);
});

onExample("an expense noted twice can be taken away, and put back as it was", () => {
  const before = text(EXPENSES.path);
  const e = parseRows(before)[3];
  const without = opRemove(EXPENSES, e.expense_id, "remove it").apply(before);
  assert.equal(parseRows(without).some((x) => x.expense_id === e.expense_id), false);
  assert.equal(opPutBack(EXPENSES, e, "put it back").apply(without), before);
});
