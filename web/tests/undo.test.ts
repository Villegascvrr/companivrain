import assert from "node:assert/strict";
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Crm } from "../src/lib/crm/crm";
import { mergeOf, removeOf } from "../src/lib/tables/merge";
import type { Op } from "../src/lib/github/saver";
import { opTakeBack, standingOf } from "../src/screens/docs";
import { COMPANIES, DEALS, INTERACTIONS, opAdd, PEOPLE } from "../src/lib/tables/tables";
import { crmOf, onExample, python, pythonSays, root, text, useExample, withCopy } from "./brain";

// A change is taken back whole, two rows of the same company become one, and a row noted by mistake goes away.

const applied = (ops: Op[], from = new Map<string, string>()) => {
  const texts = new Map(from);
  for (const o of ops) texts.set(o.path, o.apply(texts.get(o.path) ?? text(o.path)));
  return texts;
};
const PATHS = ["crm/companies.csv", "crm/people.csv", "crm/deals.csv", "crm/interactions.csv", "crm/comments.csv", "crm/facts.csv", "crm/buyers.csv", "crm/forecasts.csv", "crm/follow-ups.csv", "campaigns/2026-11-16-first-winter/queue.csv", "campaigns/2027-03-08-spring-menus/queue.csv"];
// It is written on a copy of the example, and the script that checks the tables reads it.
const accepted = (texts: Map<string, string>) =>
  withCopy((dir) => {
    cpSync(join(root, "campaigns"), join(dir, "campaigns"), { recursive: true });
    for (const [p, t] of texts) writeFileSync(join(dir, p), t);
    const said = pythonSays(["-c", `import sys\nsys.path.insert(0, "scripts")\nimport validate\nprint("\\n".join(str(e) for e in validate.tables()))`], dir);
    assert.equal(said.trim(), "");
  });
const parse = (t: string, id: string) => t.split("\n").find((l) => l.startsWith(`${id},`))!;
const load = async (): Promise<Crm> => (useExample(), crmOf());

test("taking back a change of a file gives the text of before, and only once", () => {
  const before = "id,name\nC0001,A\nC0002,B\n";
  const after = "id,name\nC0001,A\nC0002,Bee\n";
  assert.equal(standingOf({ path: "crm/x.csv", before, after }, after), "there");
  const now = "id,name\nC0001,Ay\nC0002,Bee\n";
  const back = opTakeBack("crm/x.csv", before, after, "manolo", "edit").apply(now);
  assert.equal(back, "id,name\nC0001,Ay\nC0002,B\n");
  assert.equal(standingOf({ path: "crm/x.csv", before, after }, back), "undone");
  assert.equal(standingOf({ path: "crm/x.csv", before, after }, "id,name\nC0001,A\nC0002,Cee\n"), "changed");
});

test("a file that a change created goes away, and taking that back brings it again", () => {
  const f = { path: "notes/new.md", before: null, after: "---\ntitle: New\n---\nHello\n" };
  assert.equal(standingOf(f, f.after), "there");
  assert.equal(opTakeBack(f.path, f.before, f.after, "manolo", "new").apply(f.after), "");
  assert.equal(standingOf(f, null), "undone");
  assert.equal(standingOf(f, `${f.after}More\n`), "changed");
  assert.equal(opTakeBack(f.path, f.after, "", "manolo", "undo").apply(null), f.after);
});

test("a table that a change created keeps the rows that others added since", () => {
  const after = "comment_id,t\nK0001,mine\n";
  assert.equal(opTakeBack("crm/comments.csv", null, after, "manolo", "c").apply("comment_id,t\nK0001,mine\nK0002,theirs\n"), "comment_id,t\nK0002,theirs\n");
});

onExample("two companies become one everywhere, validate.py takes it, and the undo gives back the same files", async () => {
  const crm = await load();
  const [keep, drop] = ["C0014", "C0023"].map((id) => crm.companies.find((c) => c.company_id === id)!);
  const two = mergeOf(crm, COMPANIES, keep, drop, {}, PATHS);
  const after = applied(two.ops);
  for (const [p, t] of after) if (p !== "crm/companies.csv") assert.ok(!t.split(/[,\n]/).includes("C0023"), p);
  const row = parse(after.get("crm/companies.csv")!, "C0014");
  assert.ok(row.includes("C0023") && row.includes(drop.name));
  await accepted(after);
  for (const [p, t] of applied(two.undo, after)) assert.equal(t, text(p), p);
});

onExample("two people become one, with who decides", async () => {
  const crm = await load();
  const people = crm.people.filter((p) => p.company_id === "C0014");
  const [keep, drop] = [people[1], people[0]];
  const two = mergeOf(crm, PEOPLE, keep, drop, {}, PATHS);
  const after = applied(two.ops);
  assert.ok(parse(after.get("crm/deals.csv")!, "D0014").includes(keep.name));
  await accepted(after);
  for (const [p, t] of applied(two.undo, after)) assert.equal(t, text(p), p);
});

onExample("a contact noted by mistake goes away and comes back in its place", async () => {
  const crm = await load();
  const two = removeOf(crm, INTERACTIONS, crm.interactions[10]);
  const after = applied(two.ops);
  assert.notEqual(after.get("crm/interactions.csv"), text("crm/interactions.csv"));
  await accepted(after);
  for (const [p, t] of applied(two.undo, after)) assert.equal(t, text(p), p);
});

onExample("a company noted by mistake takes with it what we know of it, and both come back", async () => {
  const crm = await load();
  const two = removeOf(crm, COMPANIES, crm.companies.find((c) => c.company_id === "C0023")!);
  const after = applied(two.ops);
  assert.ok(!after.get("crm/facts.csv")!.includes(",C0023,"));
  assert.ok(applied(two.undo, after).get("crm/facts.csv")!.includes(",C0023,"));
});

onExample("the id of a company that was joined to another is not given again, in the app and in crm.py", async () => {
  const crm = await load();
  const last = [...crm.companies].sort((a, b) => b.company_id.localeCompare(a.company_id))[0];
  const after = applied(mergeOf(crm, COMPANIES, crm.companies[0], last, {}, PATHS).ops);
  const raw = after.get("crm/companies.csv")!;
  const ours = opAdd(COMPANIES, { name: "Another" }, "new").apply(raw).trim().split("\n").at(-1)!.split(",")[0];
  assert.ok(ours > last.company_id);
  await withCopy((dir) => {
    writeFileSync(join(dir, "crm/companies.csv"), raw);
    assert.equal(python(["scripts/crm.py", "next-id", "companies"], "", dir).trim(), ours);
  });
});

onExample("a deal noted by mistake takes who is who in it and what was forecast, and all of it comes back", async () => {
  const crm = await load();
  const two = removeOf(crm, DEALS, crm.deals.find((d) => d.deal_id === "D0002")!);
  const after = applied(two.ops);
  for (const p of ["crm/buyers.csv", "crm/forecasts.csv"]) assert.ok(text(p).includes("D0002") && !after.get(p)!.includes("D0002"), p);
  for (const [p, t] of applied(two.undo, after)) assert.equal(t, text(p), p);
});
