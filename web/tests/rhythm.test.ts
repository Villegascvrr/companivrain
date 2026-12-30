import { before, test } from "node:test";
import assert from "node:assert/strict";
import { config, setConfig } from "../src/lib/brain/config";
import { parseRows } from "../src/lib/tables/csv";
import type { Crm } from "../src/lib/crm/crm";
import { opNote } from "../src/lib/meetings/meetings";
import { byMonth, owed, sum, withoutReceipt, wrongWithExpense } from "../src/lib/money/money";
import { findingsOf, goalOf, undoOf } from "../src/screens/rhythm";
import { crmOf, onExample, python, text, useExample } from "./brain";

const DAY = "2027-03-16";
let crm: Crm;
before(async () => {
  useExample();
  crm = await crmOf();
});

onExample("the goal is read from its sentence", () => {
  assert.deepEqual(goalOf(text("goals.md")), { text: "10 paying restaurants by 30 June 2027.", now: 4, target: 10 });
});

test("a goal that is not written, or has no count", () => {
  assert.equal(goalOf(text("blank/goals.md")), null);
  assert.equal(goalOf("# Goals\n\n## Bets\n\n**10 calls**"), null);
  assert.deepEqual(goalOf("## The goal\n\n**1,500 readers by June.** More."), { text: "1,500 readers by June.", now: null, target: null });
});

onExample("money adds up as scripts/money.py says", () => {
  const rows = parseRows(text("money/expenses.csv"));
  const said = python(["scripts/money.py"]);
  for (const m of byMonth(rows, DAY)) assert.match(said, new RegExp(`- ${m.month} +${Math.round(m.total)} `));
  for (const p of owed(rows)) assert.ok(said.includes(`- ${p.person} ${p.total.toFixed(2)} `), p.person);
  for (const e of withoutReceipt(rows)) assert.ok(said.includes(`- ${e.expense_id} `), e.expense_id);
  assert.equal(sum(rows).toFixed(2), "29858.65");
});

test("a company that does not work in euros can write its expenses", () => {
  const was = config();
  setConfig({ ...was, currency: "USD" });
  try {
    const e = { date: DAY, what: "Paper", supplier: "", category: "office", amount: "12.00", currency: "USD", amount_eur: "12.00", paid_by: "company", refund: "", receipt: "yes", notes: "" };
    assert.equal(wrongWithExpense(e), null);
    assert.match(wrongWithExpense({ ...e, amount_eur: "11.00" })!, /in USD/);
    assert.match(wrongWithExpense({ ...e, notes: "card 4111 1111 1111 1111" })!, /card/);
  } finally {
    setConfig(was);
  }
});

onExample("what the numbers say, with few companies", () => {
  const found = findingsOf(crm, DAY);
  const stuck = found.find((f) => f.id === "stage");
  assert.equal(stuck?.figure, "67% of 9");
  assert.deepEqual(findingsOf({ ...crm, companies: [], people: [], deals: [], interactions: [], followUps: [], byCompany: new Map(), byPerson: new Map() } as Crm, DAY), []);
  assert.ok(found.every((f) => f.href.startsWith("#/app/")));
});

test("notes of a meeting are taken back only if nobody has touched them", () => {
  const was = "---\ntitle: Call\nupdated: 2027-03-01\n---\n\n# Call\n\n## What was said\n\nHello.\n";
  const op = opNote("meetings/2027-03-01-call.md", "- One more thing", "manolo");
  const undo = undoOf(op, was);
  const written = op.apply(was);
  assert.match(written, /Hello\.\n\n- One more thing/);
  assert.equal(undo.apply(written), was);
  assert.throws(() => undo.apply(`${written}\nSomething else`), /has changed since/);
});
