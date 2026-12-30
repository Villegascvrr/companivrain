import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { asTable, joinRecords, parseTable, splitRecords } from "../src/lib/tables/csvRows";
import { parseRows } from "../src/lib/tables/csv";
import { Conflict } from "../src/lib/github/saver";
import { INTERACTIONS, opAdd, opEdit, opRemove } from "../src/lib/tables/tables";
import { root } from "./brain";

// A table that somebody opened in Excel and saved. tests/test_odd.py reads the same files, so the app and the scripts say the same.
const { rows, saved_by, broken } = JSON.parse(readFileSync(join(root, "tests/spreadsheets.json"), "utf8")) as { rows: string[][]; saved_by: { name: string; text: string }[]; broken: { name: string; text: string }[] };
const lines = (s: string) => s.replace(/\r\n/g, "\n");
const cells = (text: string) => { const t = parseTable(text); return [t.meta.fields!, ...t.data.map((r) => t.meta.fields!.map((f) => lines(r[f])))]; };

test("each way of saving a table says the same", () => {
  for (const s of saved_by) assert.deepEqual(cells(s.text), rows, s.name);
});

test("a table that is ours is not touched, with a cell whose line starts with a quote", () => {
  const ours = 'company_id,name,notes\nC0001,A,"He said:\n""yes"""\n';
  assert.equal(asTable(ours), ours);
  assert.equal(joinRecords(splitRecords(ours)), ours);
  assert.equal(asTable("only\none\n"), "only\none\n");
});

test("a row is added, changed and removed, and none loses its id", () => {
  for (const s of saved_by) {
    const before = parseRows(s.text)[1];
    let text = opEdit(INTERACTIONS, before, { summary: "Changed" }, "x").apply(s.text);
    text = opAdd(INTERACTIONS, { date: "2027-01-16", summary: "New", by: "ana" }, "x").apply(text);
    text = opRemove(INTERACTIONS, "I0005", "x").apply(text);
    assert.ok(text.startsWith("interaction_id,date,"), s.name);
    assert.deepEqual(parseRows(text).map((r) => [r.interaction_id, r.summary]), [["I0001", "Price is fine"], ["I0002", "Changed"], ["I0003", "Señora Peña, año nuevo"], ["I0004", parseRows(s.text)[3].summary], ["I0006", "New"]], s.name);
  }
});

test("a table whose first column is not its id is refused with its name, and nothing is written", () => {
  for (const s of broken)
    for (const op of [opAdd(INTERACTIONS, { summary: "New" }, "x"), opEdit(INTERACTIONS, { interaction_id: "I0002", summary: "" }, { summary: "Changed" }, "x")])
      assert.throws(() => op.apply(s.text), (e: Error) => e instanceof Conflict && e.message.includes("crm/interactions.csv"), s.name);
});

test("a row that ends too soon has its last cells empty", () => {
  assert.deepEqual(parseRows("company_id,name,notes\nC0001,A\n"), [{ company_id: "C0001", name: "A", notes: "" }]);
});
