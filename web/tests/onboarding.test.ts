import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { briefOf } from "../src/lib/crm/brief";
import type { Crm } from "../src/lib/crm/crm";
import { splitRecords } from "../src/lib/tables/csvRows";
import { PAGES } from "../src/lib/screen/help";
import { DECISIONS_PATH, parseDecisions } from "../src/lib/docs/learnings";
import { readMeeting } from "../src/lib/meetings/meetings";
import { opsOfList, planOf, readSheet } from "../src/lib/tables/pasteList";
import { stepsOf } from "../src/lib/brain/startHere";
import { meetingDoc } from "../src/lib/docs/templates";
import { tourOf } from "../src/lib/screen/tour";
import { crmOf, onExample, pythonSays, root, text, useExample, withCopy } from "./brain";

let crm: Crm;
before(async () => {
  useExample();
  crm = await crmOf();
});
const nothing = (): Crm => ({ ...crm, companies: [], people: [], interactions: [], deals: [], followUps: [], meetings: [] });

test("every page of the app has its help", () => {
  const app = readFileSync(join(root, "web/src/App.tsx"), "utf8");
  const block = app.slice(app.indexOf("const SCREENS"), app.indexOf("};", app.indexOf("const SCREENS")));
  const views = [...block.matchAll(/^\s+"?([\w-]+)"?:/gm)].map((m) => m[1]);
  assert.ok(views.length > 15);
  for (const v of views) assert.ok(PAGES[v]?.what && PAGES[v].do, `lib/screen/help.ts has nothing about "${v}"`);
});

test("the columns of a pasted list are guessed, with titles or without them", () => {
  const cells = readSheet("Customer\tContact name\tE-mail\tCity\tColour\nCorner Bakery\tAna Ruiz\tana@example.com\tSeville\tred\n\nBlue Door\t\t\tCadiz\t")!;
  assert.deepEqual(cells.map, ["name", "person", "email", "region", ""]);
  assert.equal(cells.rows.length, 2);
  const bare = readSheet('"Corner Bakery, SL",ana@example.com,+353 89 011 0000\nBlue Door,bo@example.com,')!;
  assert.equal(bare.header, null);
  assert.deepEqual(bare.map, ["name", "email", "phone"]);
  assert.equal(bare.rows[0][0], "Corner Bakery, SL");
  assert.deepEqual(readSheet("Corner Bakery\nBlue Door")!.map, ["name"]);
  assert.deepEqual(readSheet("name;country\nCorner Bakery;Spain")!.map, ["name", "country"]);
  assert.equal(readSheet("  "), null);
});

test("a list says what is repeated, and what does not fit goes to the notes", () => {
  const sheet = readSheet("company,contact,email,fit\nCorner Bakery,Ana Ruiz,ana@example.com,a\ncorner bakery,Ana Ruiz,ana@example.com,a\nCorner Bakery,Luis Pons,,\n,Nobody,,\nBlue Door,,,high")!;
  const plan = planOf(sheet, nothing(), "2027-03-16");
  assert.deepEqual(plan.map((p) => p.state), ["new", "repeated", "person", "empty", "new"]);
  assert.equal(plan[0].company.fit, "A");
  assert.equal(plan[4].company.fit, "");
  assert.equal(plan[4].company.notes, "Fit in the list: high");
  const work = opsOfList(plan);
  assert.deepEqual([work.companies, work.people], [2, 2]);
});

onExample("a pasted list goes in as the scripts want it, and can be taken back", () =>
  withCopy((dir) => {
    const known = crm.companies[0];
    const sheet = readSheet(`Company,Contact,Email,Country\nCorner Bakery,Ana Ruiz,ana@example.com,Spain\n${known.name},Somebody New,,\n${known.name},,,\nBlue Door,,,Portugal`)!;
    const plan = planOf(sheet, crm, "2027-03-16");
    assert.deepEqual(plan.map((p) => p.state), ["new", "person", "here", "new"]);
    const before = ["crm/companies.csv", "crm/people.csv"].map((p) => text(p, dir));
    const work = opsOfList(plan);
    const says = pythonSays(["scripts/validate.py"], dir);
    for (const o of work.ops) writeFileSync(join(dir, o.path), o.apply(text(o.path, dir)));
    const rows = splitRecords(text("crm/people.csv", dir)).records.filter((r) => r.trim());
    assert.ok(rows.at(-1)!.includes(`,${known.company_id},`), "the person goes to the company that was there");
    assert.equal(pythonSays(["scripts/validate.py"], dir), says, "the scripts find nothing new to say");
    for (const o of work.undo) writeFileSync(join(dir, o.path), o.apply(text(o.path, dir)));
    assert.deepEqual(["crm/companies.csv", "crm/people.csv"].map((p) => text(p, dir)), before);
  }));

onExample("the preparation of a meeting has what the brain knows, and keeps its own hour", () => {
  const decisions = parseDecisions(text(DECISIONS_PATH));
  for (const c of crm.companies) {
    const b = briefOf(crm, c.company_id, "", decisions);
    assert.ok(b.known && b.questions.length, c.name);
    const doc = meetingDoc({ kind: "prepare", company: c.name, companyId: c.company_id, person: "", topic: "Trial", date: "2027-03-20", time: "11:15", place: "Phone", ours: "", known: b.known, questions: b.questions }, "manolo");
    const m = readMeeting(doc.path, doc.text);
    assert.equal(m.time, "11:15");
    assert.equal(m.noted, false);
    assert.ok(m.ids.includes(c.company_id));
    assert.ok(doc.text.includes("## What we know"));
  }
});

test("the first steps are ticked by what is in the files", () => {
  const done = (x: Partial<Parameters<typeof stepsOf>[0]>) => stepsOf({ goals: "", company: "", crm: nothing(), people: 1, paths: [], ...x }).filter((s) => s.done).map((s) => s.id);
  assert.deepEqual(done({}), []);
  assert.deepEqual(done({ goals: "# Goals\n\n## The goal\n\nunknown yet\n" }), []);
  assert.deepEqual(done({ goals: "# Goals\n\n## The goal\n\nTen customers by June.\n", people: 2 }), ["goal", "team"]);
  if (crm.companies.length && crm.interactions.length) assert.ok(done({ crm }).includes("company") && done({ crm }).includes("call"));
});

onExample("the tour has its two ways and nine stops in a brain with nothing and in one that is full, without a name of its own", () => {
  for (const c of [nothing(), crm]) {
    const { ways } = tourOf(c, "manolo");
    assert.deepEqual(Object.values(ways).map((w) => w.stops.length), [5, 4]);
    for (const s of Object.values(ways).flatMap((w) => w.stops)) assert.ok(s.d.length <= 250 && !/undefined|NaN|\bnull\b/.test(s.t + s.d), s.d);
  }
  const sources = ["lib/screen/tour.ts", "lib/screen/help.ts", "lib/brain/startHere.ts", "components/frame/ExampleBand.tsx", "screens/Help.tsx"].map((p) => readFileSync(join(root, "web/src", p), "utf8")).join("\n");
  for (const n of [JSON.parse(text("brain.json")).company as string, ...crm.companies.map((c) => c.name)]) assert.ok(!sources.includes(n), n);
});

onExample("the button of a page says that it copies, and the form of the public page says what each box is", () => {
  const guide = text("web/src/components/first/Guide.tsx");
  assert.match(guide, /label="Copy a question" title="[^"]*to paste in Claude Code"/);
  assert.match(guide, /The agent is not in this page/);
  assert.doesNotMatch(guide, /Ask the agent/);
  const form = text("web/src/site/Yours.tsx");
  for (const label of ["Name", "Email", "What they do"]) assert.match(form, new RegExp(`<label>${label}<input required`), label);
  assert.match(form, /Still needed: /);
});
