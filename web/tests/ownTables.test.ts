import assert from "node:assert/strict";
import { mkdtempSync, cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { configProblems, type Obj, readJson, writeJson } from "../src/lib/brain/brainJson";
import { checkOf, optionsOf } from "../src/lib/tables/columns";
import { parseConfig, setConfig } from "../src/lib/brain/config";
import { parseRows } from "../src/lib/tables/csv";
import { headerOf, newTable, opColumns, type OwnColumn, ownTables, pathOf, withoutTable, withTable } from "../src/lib/brain/ownTables";
import { readRows } from "../src/lib/tables/pastedTable";
import { opAdd, opEdit, opRemoveNew, tableAt } from "../src/lib/tables/tables";
import { crmOf, onExample, python, pythonAnswers, root, text } from "./brain";

// The tables that a company makes for itself: what the app writes and what scripts/tables.py writes is the same, byte by byte.

const copy = (work: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), "tables-"));
  try {
    for (const p of ["scripts", "crm", "routines", "settings", "meetings", "money", "playbooks", "tables", "files", "brand", "brain.json"]) if (existsSync(join(root, p))) cpSync(join(root, p), join(dir, p), { recursive: true });
    work(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const NAMES = ["Suppliers", "Proveedores de otoño", "2027 plan", "Ångström & sons", "On loan", "Candidates (sales)", "材料", "Sales"];
const COLS: Omit<OwnColumn, "id">[] = [
  { name: "Name", type: "text" }, { name: "State", type: "choice", options: ["Trying", "Regular, or not".replace(",", "")] }, { name: "Next order", type: "date" },
  { name: "Price", type: "number" }, { name: "Next Order!", type: "text" }, { name: "Paid", type: "yesno" }, { name: "Who looks after it", type: "who" }, { name: "Customer", type: "company" }, { name: "Contact", type: "person" }, { name: "Row id", type: "text" }, { name: "Owner", type: "text" },
];
const said = (c: Omit<OwnColumn, "id">) => `${c.name}:${c.type}${c.options ? `:${c.options.join(", ")}` : ""}`;

test("a new table is the same made in the app and with tables.py, whatever its name", () => copy((dir) => {
  for (const name of NAMES) {
    setConfig(parseConfig(text("brain.json", dir)));
    const has = existsSync(join(dir, "tables")) ? ownTables().map((t) => pathOf(t.id)) : [];
    if (ownTables().some((t) => t.name === name)) continue;
    const t = newTable(name, "What it is for", COLS, has);
    const before = text("brain.json", dir);
    const after = writeJson(before, withTable(readJson(before) as Obj, t));
    const answer = pythonAnswers(["scripts/tables.py", "new", name, "--about", "What it is for", ...COLS.flatMap((c) => ["--column", said(c)])], dir);
    assert.ok(existsSync(join(dir, pathOf(t.id))), `${name}: ${answer}`);
    assert.equal(text("brain.json", dir), after, name);
    assert.equal(text(pathOf(t.id), dir), headerOf(t), name);
  }
  assert.match(pythonAnswers(["scripts/validate.py"], dir), /^(- (?!.*(table|column)).*\n)*(OK)?/);
}));

onExample("the rows that the app writes pass the checks, and the ones of tables.py go on from them", () => copy((dir) => {
  const run = (...args: string[]) => pythonAnswers(["scripts/tables.py", ...args], dir);
  run("new", "Suppliers", "--column", "Name", "--column", "State:choice:Trying, Regular", "--column", "Next order:date", "--column", "Customer:company");
  setConfig(parseConfig(text("brain.json", dir)));
  const t = tableAt("tables/suppliers.csv")!;
  let csv: string | null = text(t.path, dir);
  const row = { name: 'Oak, "and" Sons', state: "Trying", next_order: "2027-04-02", company_id: "C0002" };
  const added = opAdd(t, row, "x").apply(csv);
  assert.equal(opRemoveNew(t, row, "x").apply(added), csv);
  csv = added;
  const [first] = parseRows(csv!);
  assert.equal(first.row_id, "SU0001");
  assert.throws(() => opEdit(t, first, { next_order: "soon" }, "x", checkOf(t)).apply(csv), /has to be a day/);
  assert.throws(() => opEdit(t, first, { name: "" }, "x", checkOf(t)).apply(csv), /cannot be empty/);
  csv = opEdit(t, first, { state: "Regular" }, "x", checkOf(t)).apply(csv);
  assert.deepEqual(optionsOf(t, "state")?.map((o) => o.v), ["Trying", "Regular"]);
  const fs = readFileSync(join(dir, t.path), "utf8");
  assert.equal(fs, headerOf(ownTables().find((x) => x.id === "suppliers")!));
  assert.equal(run("add", "suppliers", 'Name=Oak, "and" Sons', "state=regular", "Next order=2027-04-02", "Customer=Kerbrat").trim(), "SU0001");
  assert.equal(text(t.path, dir), csv);
  assert.match(run("add", "suppliers", "State=Trying"), /NOT ADDED/);
  assert.match(run("set", "SU0001", "Next order=soon"), /has to be a date/);
  assert.match(run("set", "SU0001", "State=Gone"), /can be Trying, Regular/);
  assert.equal(text(t.path, dir), csv);
  run("column", "suppliers", "Price:number");
  run("option", "suppliers", "State", "Left");
  run("set", "SU0001", "State=left", "Price=12.5");
  assert.equal(parseRows(text(t.path, dir))[0].price, "12.5");
  assert.equal(parseRows(text(t.path, dir))[0].state, "Left");
  assert.match(run("show", "suppliers", "--company", "C0002"), /1 of 1/);
}));

test("one more column goes at the end, and the rows that there were keep their bytes", () => {
  setConfig(parseConfig(text("brain.json")));
  const t = newTable("Wood", "", [{ name: "Name", type: "text" }], []);
  const old = 'row_id,name\nWO0001,"a ""b"", c"\nWO0002,d\n';
  assert.equal(opColumns({ ...t, columns: [...t.columns, { id: "price", name: "Price", type: "number" }] }, "x").apply(old), 'row_id,name,price\nWO0001,"a ""b"", c",\nWO0002,d,\n');
  assert.equal(opColumns(t, "x").apply(old), old);
});

test("a table that is described badly is refused with the same words by the app and by validate.py", () => copy((dir) => {
  const raw = JSON.parse(text("brain.json", dir)) as Obj;
  const good = { id: "w", name: "W", letters: "WO", columns: [{ id: "name", name: "Name", type: "text" }] };
  const bad: unknown[] = [
    "x", [{ id: "a b" }], [{ ...good, letters: "W" }], [good, { ...good, id: "v", name: "V" }], [{ ...good, columns: [] }], [{ ...good, columns: [{ id: "n", name: "N", type: "date" }] }],
    ...[{ id: "x", name: "X", type: "nothing" }, { id: "x", name: "X", type: "choice" }, { id: "row_id", name: "X", type: "text" }, { id: "x", name: "X", type: "company" }, { id: "owner", name: "X", type: "text" }, { id: "name", name: "Y", type: "text" }, { id: "x", name: "name", type: "text" }].map((c) => [{ ...good, columns: [...good.columns, c] }]),
    [{ ...good, view: { as: "map" } }], [{ ...good, view: { as: "board", by: "zzz" } }], [{ ...good, view: "board" }],
  ];
  const code = "import json,sys\nsys.path.insert(0,'scripts')\nfrom validate import check_config, FIELDS\nfrom common import parse, read\nprint(json.dumps([check_config(c, {t: parse(read(p))[0] for t,p in FIELDS.items()}) for c in json.loads(sys.stdin.read())]))";
  const all = bad.map((tables) => ({ ...raw, tables }) as Obj);
  const columns = { companies: [], people: [], deals: [] };
  const mine = all.map((c) => configProblems(c, columns).filter((w) => w.includes("Your own tables")));
  const theirs = JSON.parse(pythonWith(code, JSON.stringify(all), dir)) as string[][];
  mine.forEach((w, i) => assert.ok(w.length, JSON.stringify(bad[i])));
  assert.deepEqual(mine, theirs.map((ws) => ws.filter((w) => w.includes("Your own tables"))));
}));

test("removing a table leaves brain.json as it was before there was one", () => {
  const before = text("brain.json");
  const raw = readJson(before) as Obj;
  const none = (raw.tables as { id: string }[] | undefined ?? []).reduce((c, t) => withoutTable(c, t.id), raw);
  setConfig(parseConfig(JSON.stringify(none)));
  const t = newTable("Wood", "", [{ name: "Name", type: "text" }], []);
  const clean = writeJson(before, none);
  assert.equal(writeJson(writeJson(clean, withTable(none, t)), withoutTable(withTable(none, t), t.id)), clean);
});

onExample("what is pasted from a spreadsheet is read as what it is, and nothing is lost", async () => {
  setConfig(parseConfig(text("brain.json")));
  const crm = await crmOf();
  const [a, b] = crm.companies;
  const p = readRows(`Name\tState\tPrice\tNext order\tCustomer\tPaid\t\tCode\nOak, "and" Sons\tRegular\t1.200\t2 April 2027\t${a.name}\tyes\tx\t007\nPine\ttrying\t300\t2027-05-01\t${b.name}\tno\t\t12\nBeech\tregular\t12,5\t15/6/2027\t${a.name}\tYES\t\t\n\tTrying\t4\t3 May 2027\t${b.name}\t\t\t9\n`, crm);
  assert.deepEqual(p.columns.map((c) => [c.name, c.type]), [["Name", "text"], ["State", "choice"], ["Price", "number"], ["Next order", "date"], ["Customer", "company"], ["Paid", "yesno"], ["Column 7", "yesno"], ["Code", "text"]]);
  const t = newTable("Wood", "", p.columns, []);
  const rows = parseRows(headerOf(t) + p.records(t.columns, t.letters, headerOf(t)));
  assert.deepEqual(rows[0], { row_id: "WO0001", name: "Oak, \"and\" Sons".replace(/"/g, '"'), state: "Regular", price: "1200", next_order: "2027-04-02", company_id: a.company_id, paid: "yes", column_7: "yes", code: "007" });
  assert.equal(rows[2].price, "12.5");
  assert.equal(rows[2].next_order, "2027-06-15");
  assert.equal(rows[2].state, "Regular");
  assert.equal(rows[3].name, "Row 4");
  assert.ok(readRows("just one line", crm).error);
});


const pythonWith = (code: string, input: string, dir: string) => python(["-c", code], input, dir);
