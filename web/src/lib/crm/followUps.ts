import { onConfig } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, isDate } from "../text/dates";
import { FOLLOW_UPS, oneLine, opAdd, opBatch, opEdit, opRemoveNew, type RowChange, undoChanges } from "../tables/tables";
import type { Op } from "../github/saver";

// crm/follow-ups.csv: everything with a date and an owner, one row each.

export const STATUSES = [
  { id: "open", t: "Ours to do" },
  { id: "waiting", t: "Waiting for them" },
  { id: "done", t: "Done" },
  { id: "dropped", t: "Dropped" },
] as const;
// The kinds of this company, from its settings. One that is not used any more stays while something has it.
export type Kind = string;
export let KINDS: { id: Kind; t: string; d: string; off?: boolean }[] = [];
let written = new Set<string>();
onConfig((c) => {
  KINDS = c.kinds.map((k) => ({ id: k.id, t: k.name, d: k.about ?? "", ...(k.off && { off: true }) }));
  written = new Set(c.channels.filter((x) => x.written).map((x) => x.id));
});
// A campaign writes the channel as the kind, and what is written is a message. Anything else nobody knows is Admin.
export const kindOf = (f: Row): Kind => (KINDS.some((k) => k.id === f.kind) ? f.kind : written.has(f.kind) ? "email" : "admin");
export const kindName = (id: string) => KINDS.find((k) => k.id === id)?.t ?? id;
// The ones to choose from. `now` is the one it has, which is always there.
export const kindsFor = (now = "") => KINDS.filter((k) => !k.off || k.id === now);

export const isOpen = (f: Row) => f.status === "open" || f.status === "waiting";
export const OLD_DAYS = 14;
// Overdue for so long that it needs a decision and not a reminder.
export const isOld = (f: Row, day: string) => isOpen(f) && isDate(f.due) && f.due < addDays(day, -OLD_DAYS);

export const clean = (f: Row): Row => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, oneLine(v ?? "")]));
export const wrongWith = (f: Row): string | null => {
  if (!isDate(f.due)) return "It needs a day.";
  if (!f.owner) return "It needs an owner.";
  if (!STATUSES.some((s) => s.id === f.status)) return "That status does not exist.";
  if (!f.what?.trim()) return "Say what has to be done.";
  return null;
};

export const opNewFollowUp = (f: Row): Op => opAdd(FOLLOW_UPS, clean(f), `new follow-up "${short(f.what)}"`);
export const opUndoNewFollowUp = (f: Row): Op => opRemoveNew(FOLLOW_UPS, clean(f), "take back a follow-up");
export const opFollowUp = (f: Row, changes: Row, label?: string): Op => opEdit(FOLLOW_UPS, f, clean(changes), label ?? `${labelOf(changes)} "${short(f.what)}"`, wrongWith);
export const opFollowUps = (rows: RowChange[], label: string): Op => opBatch(FOLLOW_UPS, rows, label, wrongWith);
export const opUndoFollowUps = (rows: RowChange[]): Op => opBatch(FOLLOW_UPS, undoChanges(rows), "undo a change in follow-ups");

const short = (t: string) => (t.length > 50 ? `${t.slice(0, 49).replace(/\s+\S*$/, "")}…` : t);
const labelOf = (c: Row) => (c.status === "done" ? "done" : c.status === "dropped" ? "drop" : c.status ? "reopen" : c.due ? `move to ${c.due}` : "edit");
