// A table is split into rows in one way, in the app and in Python, whatever somebody writes in a cell.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asText, csvFor, parseRows, tableAsText } from "../src/lib/tables/csv";
import { joinRecords, parseTable, splitRecords } from "../src/lib/tables/csvRows";
import { COMPANIES, opAdd, opEdit } from "../src/lib/tables/tables";
import { python } from "./brain";

const READ = "import sys,json;sys.path.insert(0,'scripts');from common import parse;h,r=parse(sys.stdin.buffer.read().decode());print(json.dumps([h,r]))";
const HARD = [
  'id,name,notes\nC0001,One,"first line\nC0001, second line\nI0002,third"\nC0002,Two,plain\n',
  'id,name,notes\nC0001,12" pipe,a "word" inside\nC0002,"He said ""yes"", twice",\n',
  'id,"a\nheader",notes\nQ0012-1,x,"a\n\nb"\nana@example.com,y,\n',
  'id,name,notes\nC0001,"one\ttab; semicolon;",a|b\nC0002,é 会议 Встреча,\n',
];

test("the rows are the ones that Python reads, and writing them back changes no byte", () => {
  for (const raw of HARD) {
    const [header, rows] = JSON.parse(python(["-c", READ], raw)) as [string[], string[][]];
    const { data, meta } = parseTable(raw);
    assert.deepEqual(meta.fields, header);
    assert.deepEqual(data.map((r) => header.map((h) => r[h])), rows);
    assert.equal(joinRecords(splitRecords(raw)), raw);
    assert.equal(joinRecords(splitRecords(raw.replace(/\n/g, "\r\n"))), raw.replace(/\n/g, "\r\n"));
  }
});

test("a note with a line that looks like a row does not break the table on the next edit", async () => {
  const notes = "What they said\nC0001, second line\nI0001,third";
  const start = `${COMPANIES.cols.join(",")}\nC0001,One,,,,,,,,\nC0002,Two,,,,,,,,\n`;
  const one = (await parseRows(start))[0];
  const first = opEdit(COMPANIES, one, { notes }, "").apply(start);
  const two = (await parseRows(first))[1];
  const last = opAdd(COMPANIES, { name: "Three" }, "").apply(opEdit(COMPANIES, two, { fit: "A" }, "").apply(first));
  const rows = await parseRows(last);
  assert.deepEqual(rows.map((r) => [r.company_id, r.name, r.fit]), [["C0001", "One", ""], ["C0002", "Two", "A"], ["C0003", "Three", ""]]);
  assert.equal(rows[0].notes, notes);
});

test("a big table is split in no time", () => {
  const raw = `id,notes\n${Array.from({ length: 20_000 }, (_, i) => `C${i},"a, ""b""\nand more"`).join("\n")}\n`;
  const from = performance.now();
  assert.equal(splitRecords(raw).records.length, 20_000);
  assert.ok(performance.now() - from < 1500);
});

test("an export opens in a spreadsheet as text and not as a formula", () => {
  for (const v of ["=1+1", "+cmd|x", "-2+3+A1", "@SUM(A1)", "\t=1"]) assert.equal(asText(v), `'${v}`);
  for (const v of ["-5", "+353 89 011 0123", "3640.50", "a = b", ""]) assert.equal(asText(v), v);
  assert.equal(csvFor(["a", "b"], [{ a: "=1+1", b: "x" }]), "a,b\r\n'=1+1,x");
  assert.equal(tableAsText('a,b\n"=HYPERLINK(""https://x.example"",""Open"")",+353 87 123\n'), `a,b\r\n"'=HYPERLINK(""https://x.example"",""Open"")",+353 87 123`);
});
