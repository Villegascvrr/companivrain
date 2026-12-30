import Papa from "papaparse";
import type { Row } from "./csv";

// Editing a row of a table without touching the rest of the file: the others keep their exact bytes, quotes included.

export type Records = { header: string; records: string[]; nl: string; trailing: string };

// The line break of a file is the one of its first line. A \r\n inside one quoted cell says nothing about the rest.
export const lineBreakOf = (raw: string) => {
  const i = raw.indexOf("\n");
  return i > 0 && raw[i - 1] === "\r" ? "\r\n" : "\n";
};

const cellsOf = (text: string, delimiter: string) => Papa.parse<string[]>(text.trimEnd(), { delimiter, newline: "\n" }).data;
const saysSomething = (row: string[]) => row.some((c) => c.trim());
// The text of a table as we write them, whoever saved it: with commas, and with nothing before the first column. as_table() of
// scripts/common.py does the same, and tests/spreadsheets.json has the files that both read.
// Excel puts a mark at the start. In the countries that write 3,50 it separates the cells with ";", and when somebody opens one of
// our tables there with two clicks, each row is one cell for it, and it saves that cell with its quotes twice.
const seen = new Map<string, string>(); // a table can be long, and it is asked for at every change
export const asTable = (raw: string): string => {
  const text = raw.startsWith("\ufeff") ? raw.slice(1) : raw;
  const head = text.slice(0, (text.indexOf("\n") + 1 || text.length + 1) - 1);
  const [comma, semi] = [head.includes(","), head.includes(";")];
  if (!text.startsWith('"') && comma && !semi && !text.includes('\n"')) return text;
  let out = seen.get(text);
  if (out === undefined) {
    out = rewritten(text, head, comma, semi);
    if (seen.size > 8) seen.delete(seen.keys().next().value!);
    seen.set(text, out);
  }
  return out;
};
const rewritten = (text: string, head: string, comma: boolean, semi: boolean): string => {
  const lines = text.replace(/\r\n/g, "\n");
  const dump = (rows: string[][]) => rows.filter(saysSomething).map((r) => `${r.map(quote).join(",")}\n`).join("");
  const quoted = text.startsWith('"');
  if (quoted || !comma) {
    const sep = head.split(";").length > head.split(",").length ? ";" : ",";
    return sep === ";" || quoted ? dump(cellsOf(lines, sep)) : text;
  }
  // A cell that has a line that starts with a quote, and nothing else.
  if (!semi && cellsOf(lines, ",").filter(saysSomething).every((r) => r.length > 1)) return text;
  return dump(cellsOf(cellsOf(lines, ";").map((r) => r.join(";").replace(/;+$/, "")).join("\n"), ","));
};

// Is a quoted cell still open at the end of this line? Like the readers of CSV, a quote only opens a cell at its start, and
// inside of it two of them are one that is written.
const openAfter = (line: string, open: boolean) => {
  if (!line.includes('"')) return open;
  let i = 0;
  for (;;) {
    if (!open) {
      if (line[i] === '"') [open, i] = [true, i + 1];
      else {
        const comma = line.indexOf(",", i);
        if (comma < 0) return false;
        i = comma + 1;
        continue;
      }
    }
    const end = line.indexOf('"', i);
    if (end < 0) return true;
    if (line[end + 1] === '"') i = end + 2;
    else {
      open = false;
      const comma = line.indexOf(",", end + 1);
      if (comma < 0) return false;
      i = comma + 1;
    }
  }
};

// A record goes on while a quoted cell is open. What a line looks like says nothing: a note can have a line that starts with
// C0001 and a comma.
export const splitRecords = (given: string): Records => {
  const raw = asTable(given);
  const nl = lineBreakOf(raw);
  const trailing = raw.endsWith(nl) ? nl : "";
  const records: string[] = [];
  let open = false;
  for (const l of (trailing ? raw.slice(0, -nl.length) : raw).split("\n")) {
    // A file whose lines end in two ways gets the one of its first line, outside the cells.
    const line = l.endsWith("\r") && !openAfter(l.slice(0, -1), open) ? l.slice(0, -1) : l;
    // An empty line between two rows stays with the one before it.
    if (!open && (line || !records.length)) records.push(line);
    else records[records.length - 1] += (open ? "\n" : nl) + line;
    open = openAfter(line, open);
  }
  const [header = "", ...rest] = records;
  return { header, records: rest, nl, trailing };
};
export const joinRecords = (r: Records) => [r.header, ...r.records].join(r.nl) + r.trailing;

// Quotes only where they are needed, like QUOTE_MINIMAL in Python's csv.
const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const serializeRow = (cols: string[], row: Row, nl = "\n") => cols.map((c) => quote((row[c] ?? "").replace(/\r?\n/g, nl))).join(",");

export const idOf = (record: string) => record.split(",", 1)[0];
// `also` are ids that no row has any more and that something still names, so they are not given again.
export const nextId = (records: string[], letter: string, also: string[] = []) => {
  let max = 0;
  for (const r of records) {
    const m = idOf(r).match(/^([A-Z]+)(\d+)$/);
    if (m) [letter, max] = [m[1], Math.max(max, Number(m[2]))];
  }
  for (const id of also) if (id.startsWith(letter)) max = Math.max(max, Number(id.slice(letter.length)) || 0);
  return `${letter}${String(max + 1).padStart(4, "0")}`;
};

export const parseRecord = (header: string, record: string): Row =>
  Papa.parse<Row>(`${header}\n${record}`, { header: true, skipEmptyLines: true, delimiter: ",", newline: "\n" }).data[0] ?? {};

// A whole table. The comma and the ends of the rows are said and not guessed, since one odd cell could make the guess wrong.
export const parseTable = (raw: string) => {
  const r = splitRecords(raw);
  const text = [r.header, ...r.records].join("\n");
  const t = Papa.parse<Row>(text.trim(), { header: true, skipEmptyLines: true, delimiter: ",", newline: "\n" });
  // A row with fewer cells than columns has the last ones empty, and no screen has to think of it.
  const few = t.errors.filter((e) => e.code === "TooFewFields");
  for (const e of few) for (const c of t.meta.fields ?? []) t.data[e.row!][c] ??= "";
  return t;
};
