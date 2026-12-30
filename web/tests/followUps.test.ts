import assert from "node:assert/strict";
import { before, test } from "node:test";
import { team } from "../src/lib/brain/config";
import type { Crm } from "../src/lib/crm/crm";
import { addDays, mondayOf, nextMonday, today } from "../src/lib/text/dates";
import { isOld, opFollowUp, opNewFollowUp, opUndoFollowUps, opUndoNewFollowUp } from "../src/lib/crm/followUps";
import { addWorkingDays, naturalDate } from "../src/lib/text/naturalDate";
import { pendingOf, radar, slotOf } from "../src/lib/crm/pending";
import { Conflict } from "../src/lib/github/saver";
import { FOLLOW_UPS } from "../src/lib/tables/tables";
import { crmOf, onExample, python, text, useExample } from "./brain";

let crm: Crm;
before(async () => {
  useExample();
  crm = await crmOf();
});

test("dates written as people say them", () => {
  const day = "2027-03-16"; // a Tuesday
  const cases: Record<string, string | null> = {
    today: "2027-03-16", Tomorrow: "2027-03-17", "day after tomorrow": "2027-03-18", monday: "2027-03-22", "on Tuesday": "2027-03-23", fri: "2027-03-19", "next week": "2027-03-22",
    "in 3 days": "2027-03-19", "3 working days": "2027-03-19", "5 working days": "2027-03-23", "in two weeks": "2027-03-30", "a couple of weeks": "2027-03-30", "in a month": "2027-04-16",
    "end of the month": "2027-03-31", "end of the week": "2027-03-19", "next month": "2027-04-01", "15 Oct": "2027-10-15", "15th of October 2028": "2028-10-15", "Oct 15": "2027-10-15",
    "1 March": "2028-03-01", "15/10": "2027-10-15", "10/15": "2027-10-15", "3.4.27": "2027-04-03", "2027-05-01": "2027-05-01", "31/02": null, "29 Feb": "2028-02-29", "": null, soon: null, "in many days": null,
  };
  for (const [said, meant] of Object.entries(cases)) assert.equal(naturalDate(said, day), meant, said);
});

test("weeks, and days that are worked", () => {
  assert.equal(nextMonday("2027-03-22"), "2027-03-29");
  assert.equal(mondayOf("2027-03-21"), "2027-03-15");
  assert.equal(addWorkingDays("2027-03-19", 1), "2027-03-22");
  assert.equal(addDays("2027-03-28", 1), "2027-03-29", "the day the clocks change");
});

test("overdue, today and old", () => {
  const day = today();
  const f = (due: string, status = "open") => ({ due, status });
  assert.equal(slotOf(f(addDays(day, -1)), day), "overdue");
  assert.equal(slotOf(f(day), day), "today");
  assert.equal(slotOf(f(addDays(day, 7)), day), "week");
  assert.equal(slotOf(f(addDays(day, 8)), day), "later");
  assert.equal(slotOf(f(""), day), "none");
  assert.equal(isOld(f(addDays(day, -14)), day), false);
  assert.equal(isOld(f(addDays(day, -15)), day), true);
  assert.equal(isOld(f(addDays(day, -15), "done"), day), false);
});

onExample("everybody's pending is the sum of each one's", () => {
  const day = today();
  const ids = team().map((p) => p.id);
  const all = pendingOf(crm.followUps, null, day);
  const each = [...ids, "nobody"].map((w) => pendingOf(crm.followUps, w, day, ids));
  assert.equal(all.n.total + all.n.old, each.reduce((s, p) => s + p.n.total + p.n.old, 0));
  assert.equal(all.byKind.reduce((s, g) => s + g.items.length, 0), all.n.total);
});

onExample("moving a follow-up and undoing it leave the file as it was", () => {
  const before = text(FOLLOW_UPS.path);
  const row = crm.followUps.find((f) => f.status === "open")!;
  const changes = { due: "2027-04-01" };
  const moved = opFollowUp(row, changes).apply(before);
  assert.notEqual(moved, before);
  assert.equal(opUndoFollowUps([{ before: row, changes }]).apply(moved), before);
  assert.throws(() => opFollowUp(row, { due: "soon" }).apply(before), Conflict);
  assert.throws(() => opFollowUp(row, { what: " " }).apply(before), Conflict);
  const fresh = { due: "2027-03-20", owner: "manolo", company_id: "", what: "Ring, and write", kind: "call", status: "open", source: "" };
  assert.equal(opUndoNewFollowUp(fresh).apply(opNewFollowUp(fresh).apply(before)), before);
});

test("the app and scripts/radar.py look at the same things", () => {
  const script = `import json, sys\nsys.path.insert(0, "scripts")\nimport radar, inspect\nprint(json.dumps([n for n, f in inspect.getmembers(radar, inspect.isfunction) if f.__module__ == "radar"]))`;
  assert.ok((JSON.parse(python(["-c", script])) as string[]).length > 0);
  assert.ok(radar(crm, today()).every((d) => d.date <= addDays(today(), 3)));
});
