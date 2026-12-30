import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseRows } from "../src/lib/tables/csv";
import { changesIn, notAnswered, opAnswerChange, opUnanswer, type Proposal, proposalsOf } from "../src/lib/docs/learnings";
import { today } from "../src/lib/text/dates";
import { COMPANIES, DEALS, DECISIONS, INTERACTIONS, opAdd, opEdit } from "../src/lib/tables/tables";
import { crmOf, onExample, pythonAnswers, pythonSays, root, text, useExample, withCopy } from "./brain";

const both = async (dir = root) => {
  useExample(dir);
  const crm = await crmOf(dir);
  const all = proposalsOf(crm, today());
  const open = notAnswered(all, parseRows(text(DECISIONS.path, dir)), crm);
  const say = (p: Proposal) => `- ${p.why} (${p.about})`;
  const [asked, refused = ""] = pythonSays(["scripts/crm.py", "check"], dir).split("\nA person has already said no");
  const lines = (t: string) => t.split("\n").filter((l) => l.startsWith("- "));
  return { ours: open.map(say), theirs: lines(asked), noOurs: all.filter((p) => !open.includes(p)).map(say), noTheirs: lines(refused) };
};

onExample("the app and scripts/crm.py check say the same about the example", async () => {
  const { ours, theirs } = await both();
  assert.ok(theirs.length > 0);
  assert.deepEqual(ours, theirs);
});

onExample("and the same about a CRM with every mistake", () =>
  withCopy(async (dir) => {
    const crm = await crmOf(dir);
    const put = (path: string, change: (t: string) => string) => writeFileSync(join(dir, path), change(text(path, dir)));
    const deal = (stage: string) => crm.deals.find((d) => d.stage === stage)!;
    const day = today();
    put(DEALS.path, (t) => {
      t = opEdit(DEALS, deal("pilot"), { next_date: "", next_step: "" }, "").apply(t);
      t = opEdit(DEALS, deal("proposal"), { value_eur: "", decision_maker: "" }, "").apply(t);
      t = opAdd(DEALS, { ...deal("discovery"), name: "The same again" }, "").apply(t);
      return opAdd(DEALS, { company_id: "C0099", name: "Nobody spoke", stage: "discovery", owner: "tom", their_move: "us", next_step: "Ring", next_date: day }, "").apply(t);
    });
    put(COMPANIES.path, (t) => {
      const { company_id: _, ...first } = crm.companies[0];
      return opAdd(COMPANIES, { ...first, name: first.name.toUpperCase() }, "").apply(t);
    });
    put(INTERACTIONS.path, (t) => {
      const d = crm.deals.find((x) => x.stage === "proposal")!;
      t = opAdd(INTERACTIONS, { date: day, company_id: d.company_id, channel: "email", direction: "in", summary: "Yes", by: "manolo" }, "").apply(t);
      return opAdd(INTERACTIONS, { date: "2027-01-02", company_id: "C0002", channel: "email", direction: "draft", summary: "DRAFT, not sent: Hi", by: "agent" }, "").apply(t);
    });
    const { ours, theirs } = await both(dir);
    assert.ok(theirs.length > 12, theirs.join("\n"));
    assert.deepEqual(ours, theirs);
  }));

onExample("a no holds in the app and in the scripts, with its reason, until something new happens", () =>
  withCopy(async (dir) => {
    const put = (path: string, change: (t: string) => string) => writeFileSync(join(dir, path), change(text(path, dir)));
    const before = await both(dir);
    const crm = await crmOf(dir);
    const quiet = proposalsOf(crm, today()).filter((p) => p.kind === "quiet" && before.ours.some((l) => l.includes(p.about)));
    const late = proposalsOf(crm, today()).find((p) => p.kind === "late")!;
    const no = (action: string, date: string) => put(DECISIONS.path, (t) => opAdd(DECISIONS, { date, action, decision: "rejected", by: "manolo", note: "He asked us to wait" }, "").apply(t));
    no(quiet[0].id, today());
    no(late.id, today());
    let now = await both(dir);
    assert.deepEqual(now.ours, now.theirs);
    assert.equal(now.ours.length, before.ours.length - 2);
    assert.equal(now.noTheirs.length, now.noOurs.length);
    assert.ok(now.noTheirs.some((l) => l.includes(quiet[0].about) && l.endsWith('Manolo said no on 2027-03-16: "He asked us to wait"')), now.noTheirs.join());

    // A no from January, and a contact since then that is old again: it is another question.
    const [, other] = quiet;
    const last = crm.interactions.filter((i) => i.company_id === other.company_id && i.direction !== "draft").map((i) => i.date).sort().at(-1)!;
    no(other.id, "2026-01-10");
    now = await both(dir);
    assert.deepEqual(now.ours, now.theirs);
    assert.ok(now.ours.some((l) => l.includes(other.about)), `the contact of ${last} came after the no`);
  }));

onExample("a stage that is not there any more and an owner who has left have something to propose", () =>
  withCopy(async (dir) => {
    const c = JSON.parse(text("brain.json", dir));
    c.people[1].left = "2027-03-01";
    c.pipelines[0].stages = c.pipelines[0].stages.filter((s: { id: string }) => s.id !== "pilot");
    writeFileSync(join(dir, "brain.json"), JSON.stringify(c));
    useExample(dir);
    const kinds = proposalsOf(await crmOf(dir), today()).filter((p) => p.title && p.task).map((p) => p.kind);
    assert.ok(kinds.includes("stage") && kinds.includes("owner"));
    useExample();
  }));

onExample("a yes or a no given in the app is what the scripts read, and it can be taken back", () =>
  withCopy((dir) => {
    const before = text(DECISIONS.path, dir);
    const row = changesIn(parseRows(before)).find((r) => r.decision === "proposed")!;
    const after = opAnswerChange(row, "rejected", "bea", "Not this\nspring").apply(before)!;
    writeFileSync(join(dir, DECISIONS.path), after);
    assert.match(pythonSays(["scripts/proposals.py", "list"], dir), new RegExp(`${row.proposal_id} .*said no on 2027-03-16: "Not this spring"`));
    assert.match(pythonAnswers(["scripts/proposals.py", "add", row.title, "--why", "Once more"], dir), /NOT ADDED.*Not this spring/);
    assert.equal(opUnanswer(row, "bea", "rejected", "Not this\nspring").apply(after), before);
  }));
