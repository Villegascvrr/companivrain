import { idOf, joinRecords, nextId, parseRecord, serializeRow, splitRecords } from "./csvRows";
import type { Row } from "./csv";
import { Conflict, type Op } from "../github/saver";

// Every table of the brain, and the operations on its rows. An operation runs on the newest text of the file and not on the
// copy that was on the screen, so two people can touch different rows of the same table, or different cells of one row.

// `later` are columns that a table gets the first time somebody writes in them. A file from before does not have them.
export type Table = { path: string; letter: string; cols: string[]; later?: string[] };
const table = (path: string, letter: string, cols: string, later = ""): Table => ({ path, letter, cols: cols.split(","), later: later.split(",").filter(Boolean) });

export const COMPANIES = table("crm/companies.csv", "C", "company_id,name,aliases,type,country,region,size,fit,source,notes", "segments");
export const PEOPLE = table("crm/people.csv", "P", "person_id,name,aliases,company_id,role,email,phone,prefers,notes", "written_in");
export const DEALS = table("crm/deals.csv", "D", "deal_id,company_id,name,stage,value_eur,owner,their_move,next_step,next_date,decision_maker,lost_reason,opened", "closed,lost_from,lost_kind,ended,ended_why,pipeline");
export const INTERACTIONS = table("crm/interactions.csv", "I", "interaction_id,date,company_id,person_id,channel,direction,summary,by", "translation,expired,source,after");
export const FOLLOW_UPS = table("crm/follow-ups.csv", "F", "followup_id,due,owner,company_id,what,kind,status,source");
// These start with the first row that somebody saves from the app.
export const COMMENTS = table("crm/comments.csv", "N", "comment_id,date,by,where,quote,comment,status", "answer,answered_by,answered_on");
export const VIEWS = table("crm/views.csv", "V", "view_id,name,link,owner,created");
// Written by itself when a deal changes stage (stageHistory.ts).
export const STAGE_HISTORY = table("crm/stage-history.csv", "M", "move_id,date,deal_id,from,to,by");
// Who is who in a deal, what is being tested, and what somebody said would close. Claude Code writes them, and the app shows them.
export const BUYERS = table("crm/buyers.csv", "G", "buyer_id,deal_id,person_id,who,role,stance,why,checked");
export const EXPERIMENTS = table("crm/experiments.csv", "Y", "experiment_id,name,kind,hypothesis,group_a,group_b,count,size,starts,decide_by,status,result,learned,owner");
export const FORECASTS = table("crm/forecasts.csv", "J", "forecast_id,date,until,deal_id,call,value_eur,why,by");
export const DECISIONS = table("crm/proposals.csv", "L", "proposal_id,date,action,decision,by,note", "title,why,file,answered");
export const EXPENSES = table("money/expenses.csv", "E", "expense_id,date,what,supplier,category,amount,currency,amount_eur,paid_by,refund,receipt,notes");
export const SUBSCRIPTIONS = table("money/subscriptions.csv", "S", "subscription_id,name,supplier,amount,currency,every,next_date,owner,status,notes");
export const INBOX = table("money/inbox.csv", "B", "receipt_id,date,by,file,note,status,answer,answered_by,answered_on,expenses");
// Where each thing we know of a company comes from, its day and how sure we are (scripts/facts.py).
export const FACTS = table("crm/facts.csv", "K", "fact_id,date,company_id,person_id,field,value,sure,source,quote,by,over");
// The places where we have looked for customers, also the dead ends (scripts/sources.py).
export const SOURCES = table("crm/sources.csv", "H", "source_id,date,by,name,match,link,looked_for,found,kept,minutes,verdict,again_on,notes", "segment");
// How things are done here, and who has met each one (scripts/ways.py writes the second one).
export const WAYS = table("playbooks/ways.csv", "W", "way_id,date,by,rule,words,why,when,for,page,replaces,old,changed,status,decided_by");
export const WAYS_SEEN = "playbooks/ways-seen.csv";
export const TABLES = [COMPANIES, PEOPLE, DEALS, INTERACTIONS, FOLLOW_UPS, COMMENTS, VIEWS, DECISIONS, EXPENSES, SUBSCRIPTIONS, INBOX, STAGE_HISTORY, WAYS, FACTS, SOURCES];
// The tables that the company made come from brain.json (lib/brain/ownTables.ts).
let own: Table[] = [];
export const setOwnTables = (ts: Table[]) => void (own = ts);
export const tableAt = (path: string) => TABLES.find((t) => t.path === path) ?? own.find((t) => t.path === path);
export const keyOf = (t: Table) => t.cols[0];

// One line, no spaces at the ends.
export const oneLine = (v: string) => v.replace(/\s*\r?\n\s*/g, " ").trim();
export const human = (col: string) => col.replace(/_eur$/, "").replace(/_id$/, "").replace(/_/g, " ");
const words = (cols: string[]) => cols.map(human).join(", ");

// The first column of a table is its id. Without it, a row would be written with none, or over another one.
const isFirst = (path: string, key: string, header: string) => {
  if (header.split(",")[0] !== key) throw new Conflict(`The first column of ${path} is not ${key}, so nothing can be written in it. Somebody has changed that table by hand. Your agent can put it right.`);
};
export const hasIds = (path: string, text: string) => {
  const t = tableAt(path);
  if (t && text) isFirst(path, keyOf(t), splitRecords(text.slice(0, 2000)).header);
};
const edit = (t: Table, label: string, change: (r: ReturnType<typeof splitRecords>, cols: string[]) => void): Op => ({
  path: t.path,
  label,
  apply: (text) => {
    const r = splitRecords(text ?? `${t.cols.join(",")}\n`);
    const cols = r.header.split(",");
    isFirst(t.path, keyOf(t), r.header);
    change(r, cols);
    return joinRecords(r);
  },
});
// Adds the columns that are going to be written and the file does not have. Every other row only gets its empty cells.
export const grow = (t: Table, r: ReturnType<typeof splitRecords>, cols: string[], row: Row) => {
  const fresh = (t.later ?? []).filter((c) => !cols.includes(c) && row[c]);
  if (!fresh.length) return cols;
  r.header += `,${fresh.join(",")}`;
  r.records = r.records.map((x) => (x.trim() ? x + ",".repeat(fresh.length) : x));
  return [...cols, ...fresh];
};
const find = (r: ReturnType<typeof splitRecords>, id: string) => {
  const i = r.records.findIndex((x) => idOf(x) === id);
  if (i < 0) throw new Conflict(`${id} is no longer there. Somebody has removed it.`);
  return i;
};

// When two rows are merged, the one that stays keeps the id of the other one among its aliases.
const merged = (r: ReturnType<typeof splitRecords>, cols: string[]) => (cols.includes("aliases") ? r.records.flatMap((x) => (/[A-Z]\d{4,}/.test(x) ? parseRecord(r.header, x).aliases?.match(/\b[A-Z]\d{4,}\b/g) ?? [] : [])) : []);

// A new row at the end, with the next free id of the text it lands on.
export const opAdd = (t: Table, row: Row, label: string, guard?: (records: Row[]) => void): Op =>
  edit(t, label, (r, cols) => {
    guard?.(r.records.filter(Boolean).map((x) => parseRecord(r.header, x)));
    r.records = r.records.filter((x) => x.trim());
    cols = grow(t, r, cols, row);
    r.records.push(serializeRow(cols, { ...row, [cols[0]]: nextId(r.records, t.letter, merged(r, cols)) }, r.nl));
    r.trailing = r.nl;
  });

// Gets the row that would be left and the one there was. Says what is wrong with it, or null.
export type Check = (row: Row, was: Row) => string | null;
// Some cells of a row. `before` is the row as it was on the screen: a cell that somebody else has changed since is not
// overwritten, unless it already says the same.
// `also` gives the cells that follow from the change, worked out on the row as it is in the file.
export const opEdit = (t: Table, before: Row, changes: Row, label: string, check?: Check, also?: (row: Row, was: Row) => Row): Op =>
  edit(t, label, (r, cols) => {
    const id = before[keyOf(t)];
    const i = find(r, id);
    const now = parseRecord(r.header, r.records[i]);
    const touched = Object.keys(changes).filter((k) => (cols.includes(k) || t.later?.includes(k)) && (changes[k] ?? "") !== (before[k] ?? ""));
    const clash = touched.filter((k) => (now[k] ?? "") !== (before[k] ?? "") && (now[k] ?? "") !== (changes[k] ?? ""));
    if (clash.length) throw new Conflict(`Somebody else changed ${words(clash)} of ${id} while you were editing. Open it again.`);
    const row: Row = { ...now, ...Object.fromEntries(touched.map((k) => [k, changes[k] ?? ""])) };
    Object.assign(row, also?.(row, now));
    const wrong = check?.(row, now);
    if (wrong) throw new Conflict(wrong);
    if (!touched.length) return;
    cols = grow(t, r, cols, row);
    r.records[i] = serializeRow(cols, row, r.nl);
  });

export type RowChange = { before: Row; changes: Row };
// Many rows in one save. All or nothing: if one has changed since it was selected, nothing is written.
export const opBatch = (t: Table, rows: RowChange[], label: string, check?: Check): Op => ({
  path: t.path,
  label,
  apply: (text) => rows.reduce<string | null>((cur, c) => opEdit(t, c.before, c.changes, label, check).apply(cur), text) ?? "",
});
export const undoChanges = (rows: RowChange[]): RowChange[] =>
  rows.map((c) => ({ before: { ...c.before, ...c.changes }, changes: Object.fromEntries(Object.keys(c.changes).map((k) => [k, c.before[k] ?? ""])) }));

// Undoing a new row. It is found by what it says, because the id could have changed when it was saved.
export const opRemoveNew = (t: Table, row: Row, label: string): Op =>
  edit(t, label, (r) => {
    const cells = t.cols.slice(1);
    for (let i = r.records.length - 1; i >= 0; i--) {
      const now = parseRecord(r.header, r.records[i]);
      if (cells.every((c) => (now[c] ?? "") === (row[c] ?? ""))) return void r.records.splice(i, 1);
    }
    throw new Conflict("It cannot be undone, the row has changed since.");
  });
export const opRemove = (t: Table, id: string, label: string): Op => edit(t, label, (r) => void r.records.splice(find(r, id), 1));
// Puts a removed row back in its place, with the id it had.
export const opPutBack = (t: Table, row: Row, label: string): Op =>
  edit(t, label, (r, cols) => {
    const id = row[keyOf(t)];
    if (r.records.some((x) => idOf(x) === id)) throw new Conflict(`${id} is already there.`);
    cols = grow(t, r, cols, row);
    const i = r.records.findIndex((x) => idOf(x) > id);
    r.records.splice(i < 0 ? r.records.length : i, 0, serializeRow(cols, row, r.nl));
  });
