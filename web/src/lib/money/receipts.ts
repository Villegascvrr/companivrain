import { memberName } from "../brain/config";
import type { Row } from "../tables/csv";
import { today } from "../text/dates";
import { opExpense, opReceipt } from "./money";
import { type NewFileOf } from "../docs/files";
import { Conflict, type Op, opFile } from "../github/saver";
import { INBOX, oneLine, opAdd, opEdit, opRemoveNew } from "../tables/tables";

// money/inbox.csv: the receipts that somebody sends from the app, from their phone most times. The file goes to files/, and
// the row waits until the agent reads it, writes the expense and answers. scripts/receipts.py is the other side.

export const STATES: Record<string, { t: string; cls: string }> = {
  new: { t: "waits for the agent", cls: "grey" },
  asked: { t: "has a question", cls: "amber" },
  done: { t: "written down", cls: "ok" },
  dropped: { t: "not needed", cls: "grey" },
};
export const isWaiting = (r: Row) => r.status === "new" || r.status === "asked";
export const expensesOf = (r: Row): string[] => (r.expenses ?? "").match(/\bE\d{4,}\b/g) ?? [];
// What a person has to answer, first. Then what waits, and then the rest, the last ones first.
export const inOrder = (rows: Row[], me: string) => {
  const place = (r: Row) => (r.status === "asked" ? (r.by === me ? 0 : 1) : r.status === "new" ? 2 : 3);
  return [...rows].sort((a, b) => place(a) - place(b) || b.date.localeCompare(a.date) || b.receipt_id.localeCompare(a.receipt_id));
};
export const answerer = (r: Row) => (r.answered_by === "agent" ? "The agent" : memberName(r.answered_by));
export const receiptOf = (inbox: Row[], expense: string) => inbox.find((r) => r.file && expensesOf(r).includes(expense));
const CARD = /\d(?:[ -]?\d){11,}/;
export const wrongNote = (note: string) => (CARD.test(note) ? "Leave out the number of the card or the account." : null);

const row = (file: string, note: string, me: string, rest: Row = {}): Row => ({ date: today(), by: me, file, note: oneLine(note), status: "new", answer: "", answered_by: "", answered_on: "", expenses: "", ...rest });
const label = (f: NewFileOf) => `receipt "${f.name || f.path.split("/").pop()}"`;
// The same photo sent twice is one file, and there it says who sent it before.
const once = (file: string) => (rows: Row[]) => {
  const same = rows.find((r) => r.file === file && r.status !== "dropped");
  if (same) throw new Conflict(`${memberName(same.by)} sent this same file on ${same.date}. It is ${same.receipt_id}.`);
};
export const sendReceipts = (files: NewFileOf[], note: string, me: string): { ops: Op[]; undo: Op[] } => {
  const rows = files.map((f) => row(f.path, note, me));
  return {
    ops: files.flatMap((f, i) => [opFile(f, label(f)), opAdd(INBOX, rows[i], `${label(f)} for the agent`, once(f.path))]),
    undo: rows.map((r) => opRemoveNew(INBOX, r, "take back a receipt")).reverse(),
  };
};
// The receipt of an expense that is already written: nothing is left for the agent.
export const attachReceipt = (f: NewFileOf, e: Row, me: string): { ops: Op[]; undo: Op[] } => {
  const added = row(f.path, `The receipt of "${e.what}"`, me, { status: "done", answered_by: me, answered_on: today(), expenses: e.expense_id });
  return {
    ops: [opFile(f, label(f)), opAdd(INBOX, added, `${label(f)} of ${e.expense_id}`, once(f.path)), opReceipt(e)],
    undo: [opExpense({ ...e, receipt: "yes" }, { receipt: e.receipt }, `${e.expense_id} has no receipt`), opRemoveNew(INBOX, added, "take back a receipt")],
  };
};
// An answer goes after what they said first, and the receipt waits for the agent again.
export const opAnswerAsked = (r: Row, text: string): Op =>
  opEdit(INBOX, r, { status: "new", note: [r.note, oneLine(text)].filter(Boolean).join(" | ") }, `answer to ${r.receipt_id}`, (now) => (now.status === "new" ? wrongNote(now.note) : "It already has another answer."));
export const opUnanswerAsked = (r: Row, text: string): Op => opEdit(INBOX, { ...r, status: "new", note: [r.note, oneLine(text)].filter(Boolean).join(" | ") }, { status: r.status, note: r.note }, `take back the answer to ${r.receipt_id}`);
export const opDropReceipt = (r: Row, me: string): Op => opEdit(INBOX, r, { status: "dropped", answer: "They took it back.", answered_by: me, answered_on: today() }, `take back ${r.receipt_id}`);
export const opUndrop = (r: Row, me: string): Op =>
  opEdit(INBOX, { ...r, status: "dropped", answer: "They took it back.", answered_by: me, answered_on: today() }, { status: r.status, answer: r.answer, answered_by: r.answered_by, answered_on: r.answered_on }, `${r.receipt_id} waits again`);
