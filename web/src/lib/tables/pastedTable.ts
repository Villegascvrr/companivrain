import Papa from "papaparse";
import type { Crm } from "../crm/crm";
import { serializeRow } from "./csvRows";
import { KEY, type OwnColumn, type OwnType } from "../brain/ownTypes";
import { readDay, readNumber } from "./parse";
import { sameName } from "../crm/names";

// The rows of a spreadsheet, pasted as they are. Each column is read as what all of its values are: days, numbers, yes or no,
// a short list, companies of the CRM, or words. What cannot be read as something better stays as words, and nothing is lost.

export type Pasted = { columns: { name: string; type: OwnType; options?: string[] }[]; n: number; odd?: string; error?: string; records: (cols: OwnColumn[], letters: string, header: string) => string };
const YES = /^(yes|y|true|x|✓|✔|1)$/i;
const NO = /^(no|n|false|0)$/i;
const none = (error: string): Pasted => ({ columns: [], n: 0, error, records: () => "" });
const clean = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export const readRows = (text: string, crm: Crm | null): Pasted => {
  const first = text.split(/\r?\n/)[0];
  const table = Papa.parse<string[]>(text.trim(), { delimiter: first.includes("\t") ? "\t" : first.split(";").length > first.split(",").length ? ";" : ",", skipEmptyLines: "greedy" });
  const [head, ...rows] = table.data.map((r) => r.map(clean));
  if (!head || head.length < 1 || !rows.length) return none("There has to be a line with the names of the columns, and at least one row under it.");
  const wide = Math.max(head.length, ...rows.map((r) => r.length));
  const at = Array.from({ length: wide }, (_, i) => i).filter((i) => head[i] || rows.some((r) => r[i]));
  const names: string[] = [];
  for (const i of at) {
    const base = head[i] || `Column ${i + 1}`;
    let name = base;
    for (let n = 2; names.some((x) => x.toLowerCase() === name.toLowerCase()); n++) name = `${base} ${n}`;
    names.push(name);
  }
  const companyOf = (v: string) => (crm ? sameName(crm.companies, v) : []);
  let company = false;
  const columns = at.map((i, k): { name: string; type: OwnType; options?: string[] } => {
    const name = names[k];
    const all = rows.map((r) => r[i] ?? "").filter(Boolean);
    const words = { name, type: "text" as const };
    if (!k || !all.length) return words;
    if (all.every((v) => YES.test(v) || NO.test(v)) && all.some((v) => /[a-z✓✔]/i.test(v))) return { name, type: "yesno" };
    if (all.every((v) => /^[-+€$£¥\d.,\s]+$/.test(v) && !/^0\d|^\+/.test(v) && readNumber(v).ok)) return { name, type: "number" };
    if (all.every((v) => /\d/.test(v) && /[a-z]{3}|\d[/.-]\d/i.test(v) && readDay(v).ok)) return { name, type: "date" };
    if (!company && all.every((v) => companyOf(v).length === 1)) {
      company = true;
      return { name, type: "company" };
    }
    const different = all.filter((v, n) => all.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === n);
    return different.length <= 8 && all.length >= different.length * 2 && different.every((v) => v.length <= 30 && !/[,;]/.test(v)) ? { name, type: "choice", options: different } : words;
  });
  const left = rows.filter((r) => !r[at[0]]).length;
  const cell = (c: OwnColumn | undefined, v: string) => {
    if (!c || !v) return "";
    if (c.type === "yesno") return YES.test(v) ? "yes" : NO.test(v) ? "no" : "";
    if (c.type === "number") { const n = readNumber(v); return n.ok ? String(n.value) : ""; }
    if (c.type === "date") { const d = readDay(v); return d.ok ? d.value : ""; }
    if (c.type === "company") return companyOf(v)[0]?.company_id ?? "";
    if (c.type === "choice") return c.options?.find((o) => o.toLowerCase() === v.toLowerCase()) ?? v;
    return c.type === "text" ? v : "";
  };
  return {
    columns,
    n: rows.length,
    odd: left ? `${left} without a name in the first column. They come in as "Row 3".` : undefined,
    // The columns are in the order they were pasted. One that was added by hand after them is empty.
    records: (cols, letters, header) => {
      const ids = header.trim().split(",");
      return rows.map((r, n) => {
        const said = Object.fromEntries(at.map((i, k) => [cols[k]?.id ?? "", cell(cols[k], r[i] ?? "")]));
        if (!said[cols[0].id]) said[cols[0].id] = `Row ${n + 1}`;
        return serializeRow(ids, { ...said, [KEY]: `${letters}${String(n + 1).padStart(4, "0")}` }, "\n");
      }).join("\n") + "\n";
    },
  };
};
