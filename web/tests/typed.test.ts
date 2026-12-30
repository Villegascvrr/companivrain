// What people type in a field, and what GitHub or a broken file answers, in one way and with words that help.
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { BrokenBrain, openConfig } from "../src/lib/brain/brainFile";
import { checkOf, optionsOf } from "../src/lib/tables/columns";
import type { Row } from "../src/lib/tables/csv";
import { limitOf } from "../src/lib/github/github";
import { amountOf, opNewExpense } from "../src/lib/money/money";
import { readMoney, readNumber, twoWays } from "../src/lib/tables/parse";
import { Conflict } from "../src/lib/github/saver";
import { COMMENTS, DEALS, EXPENSES, FOLLOW_UPS, INTERACTIONS, PEOPLE, SUBSCRIPTIONS, type Table, VIEWS } from "../src/lib/tables/tables";
import { meetingDoc, type NewMeeting } from "../src/lib/docs/templates";
import { crmOf, onExample, pythonAnswers, text, useExample, withCopy } from "./brain";
import { serializeRow } from "../src/lib/tables/csvRows";

before(() => useExample());

test("an amount is read in one way, and the person is told when it has two", () => {
  const of = (t: string) => { const r = readNumber(t); return r.ok ? r.value : null; };
  for (const [t, n] of [["1.200", 1200], ["1,200", 1200], ["1,200.50", 1200.5], ["1.200,50", 1200.5], ["1200,5", 1200.5], ["3640.50", 3640.5], ["1.234.567", 1234567], ["0.125", 0.125], ["8k", 8000], ["€ 1 200", 1200]] as const) assert.equal(of(t), n, t);
  for (const t of ["", "abc", "1.2.3", "12.34.567", "1,200,50.1", "-5"]) assert.equal(of(t), null, t);
  assert.match(twoWays("1.200")!, /read as 1,200.*write 1\.20/);
  assert.match(twoWays("€1,200")!, /1,200/);
  for (const t of ["1200", "1,200.50", "1.20", "0.125", "1.234.567", ""]) assert.equal(twoWays(t), null, t);
  assert.deepEqual(readMoney("1.200"), { ok: true, value: "1200" });
  // What is already in a table is not guessed: it is a number or it is not.
  assert.equal(amountOf("1200.50"), 1200.5);
  assert.ok(Number.isNaN(amountOf("1,200")) && Number.isNaN(amountOf("0x10")) && Number.isNaN(amountOf("1e3")));
  const e = { date: "2027-03-01", what: "Ropes", supplier: "", category: "travel", amount: "1.200", currency: "EUR", amount_eur: "1,200", paid_by: "company", refund: "", receipt: "yes", notes: "" };
  assert.match(opNewExpense(e).apply(text(EXPENSES.path)), /Ropes.*1200\.00,EUR,1200\.00/);
  assert.throws(() => opNewExpense({ ...e, amount: "a lot" }).apply(text(EXPENSES.path)), Conflict);
});

// A good row of each table, and what a person could write wrong in it.
const WRONG: [Table, string, string][] = [
  [EXPENSES, "date", "2027-02-30"], [EXPENSES, "refund", "maybe"], [EXPENSES, "receipt", "perhaps"], [EXPENSES, "paid_by", "nobody"], [EXPENSES, "amount", "1,200"],
  [SUBSCRIPTIONS, "every", "week"], [SUBSCRIPTIONS, "status", "paused"], [SUBSCRIPTIONS, "owner", "nobody"], [SUBSCRIPTIONS, "next_date", "soon"],
  [DEALS, "stage", "nowhere"], [DEALS, "owner", "nobody"], [DEALS, "opened", "yesterday"], [DEALS, "their_move", "both"], [DEALS, "value_eur", "1,200"],
  [FOLLOW_UPS, "due", "2027-13-01"], [FOLLOW_UPS, "status", "later"], [FOLLOW_UPS, "owner", ""],
  [INTERACTIONS, "date", ""], [INTERACTIONS, "channel", "pigeon"], [INTERACTIONS, "direction", "up"], [INTERACTIONS, "by", "nobody"],
  [COMMENTS, "status", "closed"], [VIEWS, "link", "javascript:alert(1)"],
];
onExample("what validate.py refuses in a cell, the app refuses before", async () => {
  const crm = await crmOf();
  const { parseRows } = await import("../src/lib/tables/csv");
  const goods = new Map<Table, Row>();
  for (const [t] of WRONG) {
    let raw = "";
    try { raw = text(t.path); } catch { /* the example has no such table */ }
    const row = (await parseRows(raw)).find((r) => checkOf(t)(r, {}) === null);
    goods.set(t, row ?? (t === VIEWS ? { view_id: "V0001", name: "A", link: "#/app/people", owner: "", created: "2027-03-16" } : { comment_id: "K0001", date: "2027-03-16", by: "manolo", about: "", text: "x", status: "open" }));
  }
  assert.ok(crm.companies.length);
  const headOf = (t: Table) => { try { return text(t.path).split("\n", 1)[0].split(","); } catch { return t.cols; } };
  await withCopy((dir) => {
    WRONG.forEach(([t, col, v], i) => {
      const good = goods.get(t)!, bad = { ...good, [t.cols[0]]: `${t.letter}9${i}00`, [col]: v };
      assert.equal(checkOf(t)(good, {}), null, `${t.path} ${JSON.stringify(good)}`);
      assert.ok(checkOf(t)(bad, {}), `the app accepts ${col} "${v}" in ${t.path}`);
      if ([INTERACTIONS, COMMENTS].includes(t)) assert.equal(checkOf(t)({ ...bad, notes: "x" }, bad), null, `${col}: what was already wrong stops another change`);
    });
    for (const [t] of new Map(WRONG.map((w) => [w[0], w]))) {
      const rows = WRONG.flatMap(([x, col, v], i) => (x === t ? [serializeRow(headOf(t), { ...goods.get(t)!, [t.cols[0]]: `${t.letter}9${i}00`, [col]: v }, "\n")] : []));
      try { text(t.path, dir); } catch { mkdirSync(dirname(join(dir, t.path)), { recursive: true }); appendFileSync(join(dir, t.path), `${headOf(t).join(",")}\n`); }
      appendFileSync(join(dir, t.path), rows.map((r) => `${r}\n`).join(""));
    }
    const says = pythonAnswers(["scripts/validate.py"], dir);
    WRONG.forEach(([t, col], i) => assert.ok(says.includes(`${t.letter}9${i}00`), `validate.py says nothing of ${col} in ${t.path}:\n${says}`));
  });
});

test("the lists of every table are the ones of the brain", () => {
  assert.deepEqual(optionsOf(EXPENSES, "receipt")!.map((o) => o.v), ["yes", "missing"]);
  assert.ok(optionsOf(EXPENSES, "paid_by")!.some((o) => o.v === "company"));
  assert.equal(optionsOf(PEOPLE, "name"), null);
});

test("a limit of GitHub is known by what it says, and until when", () => {
  const now = Date.UTC(2027, 2, 16);
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  assert.equal(limitOf(403, h({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(now / 1000 + 600) }), "", now), now + 600_000);
  assert.equal(limitOf(403, h({ "retry-after": "30" }), "", now), now + 30_000);
  assert.equal(limitOf(429, h({}), "", now), now + 60_000);
  assert.equal(limitOf(403, h({}), "You have exceeded a secondary rate limit", now), now + 60_000);
  assert.equal(limitOf(403, h({ "x-ratelimit-remaining": "4000" }), "Resource not accessible", now), null, "a token that cannot write is another thing");
  assert.equal(limitOf(404, h({}), "", now), null);
});

test("a brain.json that is broken says where and what to do", () => {
  const says = (t: string) => { try { openConfig(t); return ""; } catch (e) { assert.ok(e instanceof BrokenBrain, String(e)); return e.message; } };
  assert.match(says('{\n "company": "A",\n "people": [\n}'), /line 4/);
  assert.match(says('{\n "company": "A"\n "what": "B"\n}'), /line 3 and the one above/);
  assert.match(says('{\n "company": "A,\n "what": "B"\n}'), /line 2 /);
  assert.match(says(""), /empty/);
  assert.match(says("[]"), /start with \{/);
  assert.match(says('{"company":"A","people":{"id":"a"}}'), /"people".*list/);
  for (const t of ["{", "null", "3", '{"people":[null]}', '{"stages":[{}]}']) assert.doesNotMatch(says(t), /undefined|is not a function|Unexpected/, t);
  assert.equal(openConfig(`\ufeff${text("brain.json")}`).company, openConfig(text("brain.json")).company);
});

test("the preparation and the notes of the same day can both be there", () => {
  const m: NewMeeting = { kind: "prepare", company: "Acme", companyId: "C0001", person: "", topic: "Prices", date: "2027-03-16", time: "", place: "", ours: "" };
  assert.equal(meetingDoc(m, "manolo").path, meetingDoc({ ...m, kind: "notes" }, "manolo").path, "the same meeting has the same document, and the form offers the other one");
  const form = text("web/src/screens/create/MeetingForm.tsx");
  assert.match(form, /-notes\.md/);
  assert.match(form, /-preparation\.md/);
});

test("a policy that the build writes lets the app speak to GitHub, to ElevenLabs for the recordings, to the service of the rates, and to nobody else", () => {
  const config = text("web/vite.config.ts");
  assert.match(config, /connect-src 'self' https:\/\/api\.github\.com https:\/\/api\.elevenlabs\.io https:\/\/api\.frankfurter\.dev;/);
  assert.match(config, /script-src 'self';/);
  for (const [, url] of text("web/src/lib/github/github.ts").matchAll(/["`](https:\/\/[^/"`]+)/g)) assert.equal(url, "https://api.github.com");
  // Each of the other hosts is used by one file: the rate of a day, and the text of a recording with the key of whoever made it.
  assert.match(text("web/src/lib/money/rates.ts"), /https:\/\/api\.frankfurter\.dev/);
  assert.match(text("web/src/lib/meetings/scribe.ts"), /https:\/\/api\.elevenlabs\.io/);
});
