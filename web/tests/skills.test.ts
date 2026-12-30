// The selling skills: the app and scripts/works.py count the same, and a proposed change is answered once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { today } from "../src/lib/text/dates";
import { companyById } from "../src/lib/tables/lookup";
import { answersTo, CHANGES_PATH, changesOf, opsOfAnswer, proposalsOf } from "../src/lib/docs/learnings";
import { contactedOf, splitBy } from "../src/lib/gtm/metrics";
import { crmOf, onExample, pythonSays, text, useExample } from "./brain";

onExample("the app and scripts/works.py count the same answers", async () => {
  useExample();
  const crm = await crmOf();
  const old = contactedOf(crm, today()).filter((c) => c.mature);
  const said = pythonSays(["scripts/works.py", "--count", "answered"]);
  const of = (title: string) => (said.split(`BY ${title}\n`)[1] ?? "").split("\n\n")[0].trim().split("\n").map((l) => l.match(/^- (.+): (\d+) of (\d+), (\d+)% \((\d+) to (\d+)\)/)!.slice(1));
  const ways: [string, (c: (typeof old)[number]) => string][] = [["CHANNEL", (c) => c.channel], ["COUNTRY", (c) => companyById(crm, c.company_id)?.country ?? ""], ["TYPE", (c) => companyById(crm, c.company_id)?.type ?? ""]];
  for (const [title, keyOf] of ways) {
    const ours = splitBy(old, keyOf).map((r) => [r.key, r.answered.k, r.n, r.answered.p! * 100, r.answered.low! * 100, r.answered.high! * 100].map((x) => (typeof x === "number" ? String(Math.round(x)) : x)));
    assert.deepEqual(new Set(of(title).map(String)), new Set(ours.map(String)), title);
  }
});

test("a proposed change is a row of the page, and nothing else is", () => {
  const page = "# C\n\n## Proposed\n\nText.\n\n| Id | The change | What we saw | Evidence | Where |\n|---|---|---|---|---|\n| `fairs-first` | Go to fairs | 4 of 5: all of them | `moved channel=event` | playbooks/outreach.md |\n| | No id | x | none | |\n\n## No\n\n| Id | The change | Who, when | Why |\n|---|---|---|---|\n| `old` | Old one | ana | no |\n";
  const all = changesOf(page);
  assert.deepEqual(all.map((p) => [p.id, p.title, p.about, p.kind]), [["change-fairs-first", "Go to fairs", CHANGES_PATH, "admin"]]);
  assert.match(all[0].task, /playbooks\/outreach\.md, with the skill correct/);
  assert.deepEqual(changesOf(""), []);
  assert.deepEqual(changesOf(text("blank/playbooks/changes.md")), []);
});

onExample("a yes leaves a task and the answer, a no leaves the answer, and none is asked twice", async () => {
  useExample();
  const crm = await crmOf();
  const changes = text(CHANGES_PATH);
  const [first] = proposalsOf(crm, today(), changes);
  assert.ok(first.id.startsWith("change-"));
  assert.equal(proposalsOf(crm, today()).some((p) => p.id.startsWith("change-")), false);
  const [answer, task] = opsOfAnswer(first, "approved", "manolo");
  const table = answer.apply("proposal_id,date,action,decision,by,note\n");
  assert.match(table, new RegExp(`L0001,2027-03-16,${first.id},approved,manolo`));
  assert.match(task.apply(text("crm/follow-ups.csv")), /2027-03-17,manolo,,.*with the skill correct.*,admin,open,playbooks\/changes\.md\n$/);
  assert.equal(opsOfAnswer(first, "rejected", "manolo").length, 1);
  assert.ok(answersTo([{ proposal_id: "L0001", date: "2027-03-16", action: first.id, decision: "approved", by: "manolo", note: "" }]).has(first.id));
});
