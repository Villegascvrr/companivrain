import { type Field, type FieldType, onConfig } from "./config";
import { cut, noAccents } from "../docs/docs";
import type { Obj } from "./brainJson";
import type { Op } from "../github/saver";
import { joinRecords, splitRecords } from "../tables/csvRows";
import { FIXED, KEY, type OwnColumn, type OwnTable, type OwnType } from "./ownTypes";
import { setOwnTables, type Table } from "../tables/tables";

// The tables that a company makes for itself: machines, samples, candidates. Each one is a CSV in tables/, and brain.json says
// what each column is, so the app, the scripts and an agent read it the same way. scripts/tables.py does the same as this file,
// and tests/ownTables.test.ts compares both.

export * from "./ownTypes";

// ---------- The ones there are ----------
let known: { own: OwnTable; table: Table }[] = [];
export const pathOf = (id: string) => `tables/${id}.csv`;
export const liveColumns = (t: OwnTable) => t.columns.filter((c) => !c.off);
onConfig((c) => {
  const list = Array.isArray(c.tables) ? c.tables.filter((t) => t?.id && Array.isArray(t.columns)) : [];
  known = list.map((own) => ({ own, table: { path: pathOf(own.id), letter: own.letters, cols: [KEY, ...own.columns.map((x) => x.id)] } }));
  setOwnTables(known.map((k) => k.table));
});
export const ownTables = (): OwnTable[] => known.map((k) => k.own);
export const ownAt = (path: string) => known.find((k) => k.table.path === path)?.own;
export const isOwn = (t: Table) => known.some((k) => k.table === t);
// The columns whose values are read and checked like the fields of a company.
export const ownFieldsAt = (path: string): Field[] | null => {
  const t = ownAt(path);
  return t ? liveColumns(t).filter((c) => !FIXED[c.type]).map((c) => ({ id: c.id, name: c.name, type: c.type as FieldType, options: c.options, ask: true })) : null;
};
export const ownColumn = (path: string, col: string) => ownAt(path)?.columns.find((c) => c.id === col);
// The columns that a board can be made of, and the days of a calendar.
export const boardColumns = (t: OwnTable) => liveColumns(t).filter((c) => ["choice", "yesno", "who"].includes(c.type));
export const dayColumns = (t: OwnTable) => liveColumns(t).filter((c) => c.type === "date");

// ---------- A new one ----------
export const columnId = (name: string, type: OwnType, taken: string[]) => {
  const fixed = FIXED[type];
  if (fixed) return fixed;
  const base = cut(noAccents(name).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")) || "item";
  for (let i = 1, id = base; ; id = `${base}_${++i}`) if (![KEY, ...Object.values(FIXED), ...taken].includes(id)) return id;
};
// The two letters of the ids of its rows: the first ones of its name that nobody uses.
export const lettersFor = (name: string, taken: string[]) => {
  const words = columnId(name, "text", []).toUpperCase().replace(/[^A-Z_]/g, "").split("_").filter(Boolean);
  const all = words.join("");
  const first = [words.length > 1 ? words[0][0] + words[1][0] : "", ...[...all.slice(1)].map((c) => (all[0] ?? "") + c)];
  for (const x of [...first, ...Array.from({ length: 676 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)))]) if (x.length === 2 && !taken.includes(x)) return x;
  return "ZZ";
};
export const newTable = (name: string, about: string, columns: Omit<OwnColumn, "id">[], has: string[]): OwnTable => {
  const others = ownTables();
  const base = columnId(name, "text", []);
  let id = base;
  for (let i = 2; others.some((t) => t.id === id) || has.includes(pathOf(id)); i++) id = `${base}_${i}`;
  const out: OwnColumn[] = [];
  for (const c of columns) {
    const { name: n, type, options } = c;
    out.push({ id: columnId(n, type, out.map((x) => x.id)), name: n.trim(), type, ...(type === "choice" && { options: (options ?? []).map((o) => o.trim()).filter(Boolean) }) });
  }
  const by = out.find((c) => c.type === "choice")?.id;
  return { id, name: name.trim(), ...(about.trim() && { about: about.trim() }), letters: lettersFor(name, others.map((t) => t.letters)), columns: out, ...(by && { view: { as: "board", by } }) };
};
export const headerOf = (t: OwnTable) => `${[KEY, ...t.columns.map((c) => c.id)].join(",")}\n`;

const listOf = (raw: Obj) => (Array.isArray(raw.tables) ? raw.tables : []) as unknown as OwnTable[];
export const withTable = (raw: Obj, t: OwnTable): Obj => ({ ...raw, tables: (listOf(raw).some((x) => x.id === t.id) ? listOf(raw).map((x) => (x.id === t.id ? t : x)) : [...listOf(raw), t]) as unknown as Obj[] });
export const withoutTable = (raw: Obj, id: string): Obj => {
  const { tables: _, ...rest } = raw;
  const left = listOf(raw).filter((t) => t.id !== id);
  return left.length ? { ...raw, tables: left as unknown as Obj[] } : rest;
};
// The file of a table with the columns that its description says. The ones it has stay, with what they say.
export const opColumns = (t: OwnTable, label: string): Op => ({
  path: pathOf(t.id),
  label,
  apply: (text) => {
    const r = splitRecords(text ?? headerOf(t));
    const more = t.columns.map((c) => c.id).filter((c) => !r.header.split(",").includes(c));
    if (!more.length) return text ?? headerOf(t);
    return joinRecords({ ...r, header: [r.header, ...more].join(","), records: r.records.map((x) => (x.trim() ? x + ",".repeat(more.length) : x)) });
  },
});
