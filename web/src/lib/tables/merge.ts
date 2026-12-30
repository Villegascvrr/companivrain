import type { Crm, Row } from "../crm/crm";
import { isOwn, ownAt } from "../brain/ownTables";
import { joinRecords, parseRecord, serializeRow, splitRecords } from "./csvRows";
import { colsOf } from "../brain/fields";
import { ofCompany, ofPerson } from "./lookup";
import { aliasesOf } from "../crm/names";
import type { Op } from "../github/saver";
import { BUYERS, COMMENTS, COMPANIES, DEALS, FACTS, FOLLOW_UPS, FORECASTS, INTERACTIONS, keyOf, oneLine, opEdit, opPutBack, opRemove, PEOPLE, type Table } from "./tables";

// Two rows that are the same company, or the same person, made into one, and a row that was noted by mistake taken away.
// Every other table that names the row is changed in the same save, and the undo puts each cell back.

export type Two = { ops: Op[]; undo: Op[] };
export const QUEUE = /^campaigns\/[^/]+\/queue\.csv$/;

// Writes `to` where a column says `from`, in any table. The undo only touches the rows that were changed, since the other
// ones already said it before.
const repoint = (path: string, col: string, from: string, to: string, label: string, only: (r: Row) => boolean = () => true): { op: Op; undo: Op } => {
  const touched = new Set<string>();
  const rewrite = (was: string, now: string, pick: (id: string, r: Row) => boolean) => (text: string | null) => {
    if (text === null) return "";
    const r = splitRecords(text);
    const cols = r.header.split(",");
    if (!cols.includes(col)) return text;
    r.records = r.records.map((x) => {
      if (!x.includes(was)) return x;
      const row = parseRecord(r.header, x);
      if (row[col] !== was || !pick(row[cols[0]], row)) return x;
      return serializeRow(cols, { ...row, [col]: now }, r.nl);
    });
    return joinRecords(r);
  };
  return {
    op: { path, label, apply: (text) => (touched.clear(), rewrite(from, to, (id, r) => only(r) && !!touched.add(id))(text)) },
    undo: { path, label: `undo ${label}`, apply: rewrite(to, from, (id) => touched.has(id)) },
  };
};

const joined = (a: string, b: string) => (!b || a.includes(b) ? a : !a ? b : `${a} ${b}`);
// What the row that stays says at the end: what was chosen, its gaps filled in with the other one, both names, and the id of
// the one that goes, so that what names it in a document still finds it.
export const mergedRow = (table: Table, keep: Row, drop: Row, chosen: Row = {}): Row => {
  const key = keyOf(table);
  const out: Row = {};
  for (const c of colsOf(table)) if (c !== key) out[c] = oneLine(chosen[c] ?? (keep[c] || drop[c] || ""));
  if (chosen.notes === undefined) out.notes = joined(keep.notes ?? "", drop.notes ?? "");
  const names = [...aliasesOf(keep), ...aliasesOf(drop), drop[key]].filter((n) => n !== out.name);
  out.aliases = [...new Map(names.map((n) => [n.toLowerCase(), n])).values()].join("; ");
  return out;
};

export const mergeOf = (crm: Crm, table: typeof COMPANIES | typeof PEOPLE, keep: Row, drop: Row, chosen: Row, paths: string[]): Two => {
  const key = keyOf(table);
  const [k, d] = [keep[key], drop[key]];
  const label = `join ${d} into ${k}`;
  const row = mergedRow(table, keep, drop, chosen);
  const changes = Object.fromEntries(Object.entries(row).filter(([c, v]) => v !== (keep[c] ?? "")));
  const has = new Set(paths);
  const tables = (table === COMPANIES ? [PEOPLE, DEALS, INTERACTIONS, FOLLOW_UPS, FACTS] : [INTERACTIONS, BUYERS, FACTS]).map((t) => t.path);
  const moves = [...tables, ...paths.filter((p) => QUEUE.test(p) || ownAt(p)?.columns.some((c) => c.id === key))].filter((p) => has.has(p)).map((p) => repoint(p, key, d, k, label));
  if (has.has(COMMENTS.path)) moves.push(repoint(COMMENTS.path, "where", d, k, label));
  // Who decides is written by name. It follows the person to the name that stays.
  if (table === PEOPLE && drop.name !== row.name && has.has(DEALS.path) && crm.deals.some((x) => x.decision_maker === drop.name)) {
    const theirs = new Set([keep.company_id, drop.company_id]);
    moves.push(repoint(DEALS.path, "decision_maker", drop.name, row.name, label, (r) => theirs.has(r.company_id)));
  }
  const edits = Object.keys(changes).length > 0;
  const back = Object.fromEntries(Object.keys(changes).map((c) => [c, keep[c] ?? ""]));
  return {
    ops: [...(edits ? [opEdit(table, keep, changes, label)] : []), opRemove(table, d, label), ...moves.map((m) => m.op)],
    undo: [opPutBack(table, drop, `undo ${label}`), ...(edits ? [opEdit(table, { ...keep, ...changes }, back, `undo ${label}`)] : []), ...moves.map((m) => m.undo)],
  };
};

const many = (n: number, one: string, more: string) => (n ? [`${n} ${n === 1 ? one : more}`] : []);
// What hangs from a row. A row with something else on it cannot go without leaving that pointing nowhere.
const inOwn = (crm: Crm, key: string, id: string) => Object.entries(crm.own ?? {}).flatMap(([path, rows]) => many(rows.filter((r) => r[key] === id).length, `row in ${ownAt(path)?.name}`, `rows in ${ownAt(path)?.name}`));
export const hangsFrom = (crm: Crm, table: Table, row: Row): string[] => {
  if (table === COMPANIES) {
    const id = row.company_id;
    return [...many(ofCompany(crm.people, id).length, "person", "people"), ...many(ofCompany(crm.deals, id).length, "deal", "deals"), ...many(ofCompany(crm.interactions, id).length, "contact", "contacts"), ...many(ofCompany(crm.followUps, id).length, "follow-up", "follow-ups"), ...inOwn(crm, "company_id", id)];
  }
  return table === PEOPLE ? [...many(ofPerson(crm.interactions, row.person_id).length, "contact", "contacts"), ...many(ofPerson(crm.buyers, row.person_id).length, "part in a deal", "parts in deals"), ...inOwn(crm, "person_id", row.person_id)] : [];
};
export const removable = (table: Table) => [COMPANIES, PEOPLE, DEALS, INTERACTIONS, FOLLOW_UPS].includes(table) || isOwn(table);
// `queues` are the queues of the campaigns, which can name a company or a person too.
export const inQueue = (table: Table, id: string, queues: Row[]) => (table === COMPANIES ? queues.some((q) => q.company_id === id) : table === PEOPLE ? queues.some((q) => q.person_id === id) : false);
// Its open corrections and what we know of it go with it, and with a deal who is who in it and what was forecast, because they would point to a row that is not there.
export const removeOf = (crm: Crm, table: Table, row: Row): Two => {
  const id = row[keyOf(table)];
  const notes = crm.comments.filter((c) => c.where === id);
  const facts = table === COMPANIES || table === PEOPLE ? crm.facts.filter((f) => f[keyOf(table)] === id) : [];
  const parts = table !== DEALS ? [] : ([[BUYERS, crm.buyers], [FORECASTS, crm.forecasts]] as [Table, Row[]][]).flatMap(([t, rows]) => rows.filter((r) => r.deal_id === id).map((r) => [t, r] as const));
  return {
    ops: [opRemove(table, id, `remove ${id}, noted by mistake`), ...notes.map((c) => opRemove(COMMENTS, c.comment_id, `remove the correction of ${id}`)), ...parts.map(([t, r]) => opRemove(t, r[keyOf(t)], `remove what hung from ${id}`)), ...facts.map((f) => opRemove(FACTS, f.fact_id, `remove what we knew of ${id}`))],
    undo: [opPutBack(table, row, `bring back ${id}`), ...notes.map((c) => opPutBack(COMMENTS, c, `bring back the correction of ${id}`)), ...parts.map(([t, r]) => opPutBack(t, r, `bring back what hung from ${id}`)), ...facts.map((f) => opPutBack(FACTS, f, `bring back what we knew of ${id}`))],
  };
};
