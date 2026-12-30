import Papa from "papaparse";
import { parseTable } from "./csvRows";

export type Row = Record<string, string>;
type Parsed = { data: Row[]; fields: string[]; open?: boolean }; // open: a quote that nobody closed

// One text is parsed once, however many screens ask for it. A new version of a table is another text.
const cache = new Map<string, Parsed>();
export const parseCsv = (text: string): Parsed => {
  let hit = cache.get(text);
  if (hit) cache.delete(text);
  else {
    const r = parseTable(text);
    hit = { data: r.data, fields: r.meta.fields ?? [], ...(r.errors.some((e) => e.code === "MissingQuotes") && { open: true }) };
  }
  cache.set(text, hit);
  if (cache.size > 16) cache.delete(cache.keys().next().value!);
  return hit;
};
export const forgetCsv = () => cache.clear();
export const parseRows = (text: string) => parseCsv(text).data;

// A spreadsheet runs a cell that starts like a formula. An apostrophe in front makes it a text, and is not shown. A plain
// number or a phone is not touched.
export const asText = (v: string) => (/^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d\s().,/-]*\d[\d\s().,/-]*$/.test(v) ? `'${v}` : v);
export const csvFor = (cols: string[], rows: Row[]) => Papa.unparse({ fields: cols, data: rows.map((r) => cols.map((c) => asText(r[c] ?? ""))) });
// A table as it is in the brain, on its way to a spreadsheet.
export const tableAsText = (text: string) => { const { data, fields } = parseCsv(text); return csvFor(fields, data); };
export const downloadCsv = (name: string, cols: string[], rows: Row[]) => {
  const csv = csvFor(cols, rows);
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
