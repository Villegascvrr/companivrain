import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { idOf, joinRecords, nextId, parseRecord, serializeRow, splitRecords } from "../src/lib/tables/csvRows";
import { Conflict } from "../src/lib/github/saver";
import { COMPANIES, opAdd, opBatch, opEdit, opPutBack, opRemove, opRemoveNew, TABLES, undoChanges } from "../src/lib/tables/tables";
import { onExample, root, text } from "./brain";

const real = TABLES.filter((t) => existsSync(join(root, t.path)));
const rowsOf = (raw: string) => {
  const r = splitRecords(raw);
  return r.records.filter(Boolean).map((x) => parseRecord(r.header, x));
};

test("the tables of the example have the columns that the app writes", () => {
  assert.ok(real.length >= 5);
  for (const t of real) assert.equal(splitRecords(text(t.path)).header.split(",").slice(0, t.cols.length).join(","), t.cols.join(","), t.path); // more columns are welcome
});

test("splitting and joining leaves every byte in its place", () => {
  for (const t of real) assert.equal(joinRecords(splitRecords(text(t.path))), text(t.path), t.path);
  const odd = 'company_id,name,notes\r\nC0001,"A, B","two\r\nlines"\r\nC0002,"said ""no""",x\r\n';
  assert.equal(joinRecords(splitRecords(odd)), odd);
  assert.equal(splitRecords(odd).records.length, 2);
  const bare = "company_id,name\nC0001,A";
  assert.equal(joinRecords(splitRecords(bare)), bare);
});

test("a row read and written again is the same row", () => {
  for (const t of real) {
    const r = splitRecords(text(t.path));
    for (const record of r.records.filter(Boolean)) {
      const row = parseRecord(r.header, record);
      const written = serializeRow(r.header.split(","), row, r.nl);
      assert.deepEqual(parseRecord(r.header, written), row, t.path);
      // Somebody may have written quotes that were not needed. Nothing else can differ.
      assert.equal(written.replaceAll('"', ""), record.replaceAll('"', ""), t.path);
    }
  }
});

onExample("editing one cell changes one line", () => {
  for (const t of real) {
    const before = text(t.path);
    const n = Math.min(1, rowsOf(before).length - 1); // the second row, or the only one
    const row = rowsOf(before)[n];
    const col = t.cols.at(-1)!;
    const after = opEdit(t, row, { [col]: 'New, with "quotes"' }, "edit").apply(before);
    const [a, b] = [before.split("\n"), after.split("\n")];
    assert.equal(a.length, b.length);
    assert.deepEqual(a.flatMap((l, i) => (l === b[i] ? [] : [i])), [n + 1], t.path);
    assert.equal(opEdit(t, { ...row, [col]: 'New, with "quotes"' }, { [col]: row[col] }, "back").apply(after), before);
  }
});

onExample("two people can touch different cells of a row, and not the same one", () => {
  const before = text(COMPANIES.path);
  const row = rowsOf(before)[0];
  const theirs = opEdit(COMPANIES, row, { region: "Elsewhere" }, "theirs").apply(before);
  const both = rowsOf(opEdit(COMPANIES, row, { fit: "C" }, "ours").apply(theirs))[0];
  assert.equal(both.region, "Elsewhere");
  assert.equal(both.fit, "C");
  assert.throws(() => opEdit(COMPANIES, row, { region: "Nowhere" }, "ours").apply(theirs), Conflict);
  assert.equal(opEdit(COMPANIES, row, { region: "Elsewhere" }, "the same").apply(theirs), theirs);
});

onExample("a new row takes the next id, and everything can be undone", () => {
  const before = text(COMPANIES.path);
  const fresh = { name: "New, Ltd", type: "restaurant" };
  const added = opAdd(COMPANIES, fresh, "add").apply(before);
  const last = splitRecords(added).records.at(-1)!;
  assert.equal(idOf(last), nextId(splitRecords(before).records, "C"));
  assert.ok(added.startsWith(before));
  assert.equal(opRemoveNew(COMPANIES, fresh, "undo").apply(added), before);
  assert.equal(opAdd(COMPANIES, fresh, "first").apply(null), `${COMPANIES.cols.join(",")}\nC0001,"New, Ltd",,restaurant,,,,,,\n`);

  const rows = rowsOf(before);
  assert.equal(opPutBack(COMPANIES, rows[2], "back").apply(opRemove(COMPANIES, rows[2].company_id, "remove").apply(before)), before);
  const changes = rows.slice(0, 3).map((r) => ({ before: r, changes: { fit: "C", country: "Spain" } }));
  const batch = opBatch(COMPANIES, changes, "batch").apply(before);
  assert.deepEqual(rowsOf(batch).slice(0, 3).map((r) => r.fit + r.country), ["CSpain", "CSpain", "CSpain"]);
  assert.equal(opBatch(COMPANIES, undoChanges(changes), "undo").apply(batch), before);
});
