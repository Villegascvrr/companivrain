import type { Crm, Row } from "../lib/crm/crm";
import { asTable, idOf, joinRecords, parseRecord, serializeRow, splitRecords } from "../lib/tables/csvRows";
import { isOpenDeal, stageText } from "../lib/crm/deals";
import { FOLDERS, isArchive, noAccents, sectionOf, stampFront } from "../lib/docs/docs";
import type { Doc } from "../lib/docs/library";
import { companyName, personById } from "../lib/tables/lookup";
import { merge3, mergeDoc } from "../lib/github/merge3";
import { aliasesOf, spaced, tokens } from "../lib/crm/names";
import { Conflict, type Op } from "../lib/github/saver";
import { closest, matched, termsOf } from "../lib/text/words";
import Papa from "papaparse";

// What the screens of documents work out, apart from what they show.

// ---------- The list ----------
// Tables, meetings, campaigns and the state of the company have their own place in the app.
const ELSEWHERE = /^(crm|meetings|campaigns|money)\/|^(STATE|README|CLAUDE)\.md$/;
export type DocGroup = { section: string; docs: { path: string; title: string }[] };
export const groupDocs = (docs: { path: string; title: string }[], q: string, archive: boolean): DocGroup[] => {
  const n = noAccents(q.trim());
  const out = new Map<string, DocGroup["docs"]>();
  for (const d of docs) {
    if (!d.path.endsWith(".md") || ELSEWHERE.test(d.path) || (isArchive(d.path) && !archive && !n)) continue;
    if (n && !noAccents(d.title).includes(n)) continue;
    const s = sectionOf(d.path);
    out.set(s, [...(out.get(s) ?? []), d]);
  }
  const order = Object.values(FOLDERS);
  const at = (s: string) => order.findIndex((f) => s === f || s.startsWith(`${f} ›`));
  return [...out]
    .sort(([a], [b]) => at(a) - at(b) || a.localeCompare(b))
    .map(([section, list]) => ({ section, docs: list.sort((a, b) => a.title.localeCompare(b.title)) }));
};

// ---------- Headings ----------
// Links name a heading in several ways (its text, or how GitHub writes it), so only letters and numbers are compared.
const bare = (s: string) => noAccents(s).replace(/[^\p{L}\p{N}]+/gu, "");
export const findHeading = (headings: string[], anchor: string): number => {
  const a = bare(anchor);
  if (!a) return -1;
  const all = headings.map(bare);
  const exact = all.indexOf(a);
  if (exact >= 0) return exact;
  const starts = all.findIndex((h) => h.startsWith(a));
  return starts >= 0 ? starts : all.findIndex((h) => h.includes(a));
};

// ---------- What a document names ----------
// By id, or by name when the name is long enough not to be an ordinary word.
export const companiesIn = (d: Pick<Doc, "body" | "words">, companies: Row[], people: Row[]): Row[] => {
  const ids = new Set(d.body.match(/\b[CP]\d{4,}\b/g) ?? []);
  const viaPerson = new Set(people.filter((p) => ids.has(p.person_id)).map((p) => p.company_id));
  return companies.filter((c) => ids.has(c.company_id) || viaPerson.has(c.company_id) || aliasesOf(c).some((a) => tokens(a).join("").length > 4 && d.words.includes(spaced(a))));
};

// ---------- Search in the tables ----------
export type RowHit = { kind: string; title: string; text: string; date: string; href: string };
export const searchRows = (crm: Crm, q: string): RowHit[] => {
  const terms = termsOf(q);
  if (!terms.length) return [];
  const out: { hits: number; hit: RowHit }[] = [];
  const add = (words: (string | undefined)[], hit: RowHit) => {
    const text = noAccents(words.filter(Boolean).join(" "));
    out.push({ hits: matched(text, terms), hit });
  };
  const page = (id: string, otherwise: string) => (id ? `#/app/company/${id}` : otherwise);
  const of = (id: string) => (id ? companyName(crm, id) : "");
  for (const c of crm.companies) add([c.name, c.aliases, c.type, c.country, c.region, c.size, c.source, c.notes, c.company_id], { kind: "Company", title: c.name, text: [c.region, c.notes].filter(Boolean).join(". "), date: "", href: page(c.company_id, "") });
  for (const p of crm.people) add([p.name, p.aliases, p.role, p.email, p.prefers, p.notes, p.person_id, of(p.company_id)], { kind: "Person", title: p.name, text: [p.role, of(p.company_id), p.notes].filter(Boolean).join(". "), date: "", href: page(p.company_id, "#/app/people") });
  for (const d of crm.deals) add([d.name, d.next_step, d.lost_reason, d.decision_maker, d.deal_id, of(d.company_id)], { kind: "Deal", title: `${of(d.company_id)}, ${d.name}`, text: [stageText(d.stage), isOpenDeal(d) ? d.next_step : d.lost_reason].filter(Boolean).join(". "), date: d.next_date, href: `#/app/pipeline?d=${d.deal_id}` });
  const byDate = (rows: Row[], col: string) => [...rows].sort((a, b) => b[col].localeCompare(a[col]));
  for (const f of byDate(crm.followUps, "due")) add([f.what, f.source, f.followup_id, of(f.company_id)], { kind: "To do", title: of(f.company_id) || "No company", text: f.what, date: f.due, href: page(f.company_id, "#/app/todo") });
  for (const i of byDate(crm.interactions, "date")) {
    const who = personById(crm, i.person_id)?.name;
    add([i.summary, i.interaction_id, who, of(i.company_id)], { kind: "Contact", title: [who, of(i.company_id)].filter(Boolean).join(", "), text: i.summary, date: i.date, href: page(i.company_id, "#/app/contacts") });
  }
  return closest(out).map((x) => x.hit);
};

// ---------- Tables as text ----------
// What would break a table when it is written by hand, or null.
export const csvProblem = (text: string): string | null => {
  const { data, errors } = Papa.parse<string[]>(asTable(text).trim(), { skipEmptyLines: true, delimiter: /^[^,\n]*\t/.test(text) ? "\t" : ",", newline: "\n" });
  if (errors.some((e) => e.type === "Quotes")) return "There is a quote that is not closed.";
  const n = data[0]?.length ?? 0;
  const bad = data.findIndex((r) => r.length !== n);
  return bad < 0 ? null : `Row ${bad + 1} ("${data[bad][0].slice(0, 30)}") has ${data[bad].length} cells and the table has ${n}. A text with commas goes between quotes.`;
};

// ---------- What changed in a table ----------
export type RowEdit = { id: string; kind: "new" | "gone" | "changed"; row: Row; cells: { col: string; was: string; now: string }[] };
// Row by row, for a table with ids. Null if it has none or its columns changed, and then it is compared as text.
export const rowEdits = (before: string, after: string): RowEdit[] | null => {
  const [a, b] = [splitRecords(before), splitRecords(after)];
  const named = ({ records }: typeof a) => {
    const ids = records.filter(Boolean).map(idOf);
    return ids.every((id) => id && !id.startsWith('"')) && new Set(ids).size === ids.length;
  };
  if (a.header !== b.header || !/^\w*id,/.test(a.header) || !named(a) || !named(b)) return null;
  const was = new Map(a.records.map((r) => [idOf(r), r]));
  const is = new Map(b.records.map((r) => [idOf(r), r]));
  const row = (r: string) => parseRecord(a.header, r);
  const out: RowEdit[] = [];
  for (const [id, r] of is) {
    const old = was.get(id);
    if (!id || old === r) continue;
    const now = row(r);
    if (old === undefined) out.push({ id, kind: "new", row: now, cells: Object.entries(now).slice(1).filter(([, v]) => v).map(([col, v]) => ({ col, was: "", now: v })) });
    else {
      const then = row(old);
      out.push({ id, kind: "changed", row: now, cells: Object.keys(now).filter((c) => now[c] !== then[c]).map((col) => ({ col, was: then[col] ?? "", now: now[col] })) });
    }
  }
  for (const [id, r] of was) if (id && !is.has(id)) out.push({ id, kind: "gone", row: row(r), cells: [] });
  return out;
};

// Takes one save back from a file and leaves what others have done since. A file that the save created goes away, with what
// others have added to it since if it is a table.
export const ALREADY = "It is already undone.";
// In a table it goes cell by cell, so what somebody else did in the row of next door, or in another cell, is not in the way.
const tableBack = (before: string, after: string, now: string): string | null => {
  const edits = rowEdits(before, after);
  const [r, was, is] = [splitRecords(now), splitRecords(before), splitRecords(after)];
  if (!edits || r.header !== was.header) return null;
  const cols = r.header.split(",");
  const find = (from: typeof r, id: string) => from.records.findIndex((x) => idOf(x) === id);
  let done = 0;
  const clash = () => new Conflict("The same cells have changed since. Open the row and look at it.");
  for (const e of edits) {
    const at = find(r, e.id);
    if (e.kind === "new") {
      if (at < 0) continue;
      if (r.records[at] !== is.records[find(is, e.id)]) throw clash();
      r.records.splice(at, 1);
      done++;
    } else if (e.kind === "gone") {
      if (at >= 0) continue;
      const order = was.records.map(idOf);
      const later = new Set(order.slice(order.indexOf(e.id) + 1));
      const next = r.records.findIndex((x) => later.has(idOf(x)));
      r.records.splice(next < 0 ? r.records.length : next, 0, was.records[find(was, e.id)]);
      done++;
    } else {
      if (at < 0) throw clash();
      const row = parseRecord(r.header, r.records[at]);
      if (e.cells.some((c) => row[c.col] !== c.now && row[c.col] !== c.was)) throw clash();
      const left = e.cells.filter((c) => row[c.col] === c.now && c.now !== c.was);
      if (!left.length) continue;
      const back = { ...row, ...Object.fromEntries(left.map((c) => [c.col, c.was])) };
      const old = was.records[find(was, e.id)];
      // The bytes of before when nothing else has changed in the row.
      r.records[at] = JSON.stringify(parseRecord(r.header, old)) === JSON.stringify(back) ? old : serializeRow(cols, back, r.nl);
      done++;
    }
  }
  if (edits.length && !done) throw new Conflict(ALREADY);
  return joinRecords(r);
};
export const opTakeBack = (path: string, before: string | null, after: string, person: string, label: string): Op => ({
  path,
  label: `undo ${label}`,
  apply: (now) => {
    if (now === null) {
      if (after === "" && before) return before;
      throw new Conflict(before === null ? ALREADY : "The file is no longer there.");
    }
    if (now === after) return before ?? "";
    if (now === before) throw new Conflict(ALREADY);
    if (before === null) {
      if (path.endsWith(".md")) throw new Conflict("It has been changed since it was created. Open it and look at its versions.");
      const mine = new Set(splitRecords(after).records);
      const r = splitRecords(now);
      const left = r.records.filter((x) => x.trim() && !mine.has(x));
      if (left.length === r.records.filter((x) => x.trim()).length) throw new Conflict(ALREADY);
      return left.length ? joinRecords({ ...r, records: left }) : "";
    }
    const doc = path.endsWith(".md");
    const rows = path.endsWith(".csv") ? tableBack(before, after, now) : null;
    if (rows !== null) return rows;
    const text = doc ? mergeDoc(after, before, now) : merge3(after, before, now);
    if (text === null) throw new Conflict("The same lines have changed since. Open the file and look at its versions.");
    if (text === now) throw new Conflict(ALREADY);
    return doc ? stampFront(text, person) : text;
  },
});
// Is a save still there? It is tried on the text of now, so an undo, or the undo of an undo, is seen as it is.
export type Standing = "there" | "undone" | "changed";
export const standingOf = (f: { path: string; before: string | null; after: string }, now: string | null): Standing => {
  try {
    opTakeBack(f.path, f.before, f.after, "", "").apply(now || null);
    return "there";
  } catch (e) {
    return (e as Error).message === ALREADY ? "undone" : "changed";
  }
};
