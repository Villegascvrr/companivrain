import { type Channel, onConfig } from "../brain/config";
import type { Row } from "../tables/csv";
import { today } from "../text/dates";
import type { Op } from "../github/saver";
import { INTERACTIONS, oneLine, opAdd, opEdit, opPutBack, opRemove, opRemoveNew } from "../tables/tables";

// crm/interactions.csv: every call, message, meeting and visit, one row each. A message that is written and has not gone out
// is a draft. When somebody says that it went out, the same row becomes "out" with the real date.

// The channels of this company, from its settings. One that is not used any more is not offered and keeps its name.
export let CHANNELS: { id: string; t: string }[] = [];
// Channels where the message is text that can be written here and copied.
export let WRITTEN: string[] = [];
// Channels where both were there.
let MET = new Set<string>();
let known: Channel[] = [];
onConfig((c) => {
  known = c.channels;
  CHANNELS = known.filter((x) => !x.off).map((x) => ({ id: x.id, t: x.name }));
  WRITTEN = known.filter((x) => x.written).map((x) => x.id);
  MET = new Set(known.filter((x) => x.met).map((x) => x.id));
});
export const DIRECTIONS = [
  { id: "out", t: "We wrote or rang" },
  { id: "in", t: "They wrote or rang" },
  { id: "both", t: "We talked or met" },
  { id: "draft", t: "Written, not sent yet" },
] as const;
export const channelName = (id: string) => known.find((c) => c.id === id)?.name ?? (id || "No channel");
export const isMet = (channel: string) => MET.has(channel);
export const directionName = (id: string) => ({ out: "sent", in: "received", both: "talked", draft: "draft" })[id] ?? id;

export const isDraft = (i: Row) => i.direction === "draft";
// A draft that nobody sent in a week is not asked about any more (scripts/expire.py). It is still in the log, and it never went out.
export const waitsToGo = (i: Row) => isDraft(i) && !i.expired;
// The same message in the language of the team, for whoever reads it. It is never copied with the message.
export const translationOf = (i: Row) => (i.translation ?? "").replace(/ \/ /g, "\n");
// Paragraphs travel in one cell as " / ", as scripts/crm.py draft writes them.
export const toCell = (text: string) => text.trim().replace(/\s*\n\s*/g, " / ");
// The message itself, out of the note around it: DRAFT, not sent: "Hi..."
export const messageOf = (i: Row) => {
  const t = i.summary.replace(/^draft[^:"]*:\s*/i, "").trim();
  const quoted = t.match(/^"([\s\S]*)"$/)?.[1] ?? t;
  return quoted.replace(/ \/ /g, "\n");
};

export type NewInteraction = { company_id: string; person_id?: string; channel: string; direction: string; summary: string; date?: string; translation?: string };
export const newInteraction = (n: NewInteraction, by: string): Row => ({
  date: n.date || today(),
  company_id: n.company_id,
  person_id: n.person_id ?? "",
  channel: n.channel,
  direction: n.direction,
  summary: n.direction === "draft" ? toCell(n.summary) : oneLine(n.summary),
  by,
  ...(n.translation?.trim() && { translation: toCell(n.translation) }),
});
export const opNewInteraction = (row: Row, name = row.company_id): Op => opAdd(INTERACTIONS, row, `${directionName(row.direction)} ${row.channel} with ${name}`);
export const opUndoInteraction = (row: Row): Op => opRemoveNew(INTERACTIONS, row, "take back a contact");

const stillDraft = (_: Row, was: Row) => (isDraft(was) ? null : "That message is no longer a draft. Somebody else has changed it.");
// What went out is the message and not the note around it, so "DRAFT, not sent" goes. scripts/crm.py sent writes the same.
// `contacts` is the log. If they have spoken since it was written, `after` says that this goes behind (scripts/common.py, in_order).
const asSent = (i: Row, contacts: Row[] = []): Row => {
  const last = contacts.filter((c) => c.date === today() && !isDraft(c) && c.company_id === i.company_id).reduce((max, c) => (c.interaction_id > max ? c.interaction_id : max), "");
  return { direction: "out", date: today(), summary: toCell(messageOf(i)), ...(i.expired && { expired: "" }), ...(last > i.interaction_id && { after: last }) };
};
// As they happened. A draft keeps the number of the day it was written.
const late = (i: Row) => ((i.after ?? "") > (i.interaction_id ?? "") ? i.after : "");
export const inOrder = (a: Row, b: Row) =>
  a.date.localeCompare(b.date) || (late(a) || (a.interaction_id ?? "")).localeCompare(late(b) || (b.interaction_id ?? "")) || Number(!!late(a)) - Number(!!late(b));
export const opSent = (i: Row, contacts: Row[] = []): Op => opEdit(INTERACTIONS, i, asSent(i, contacts), `${i.interaction_id} went out`, stillDraft);
// One that was too old can still go: it waits again, from today.
export const opAgain = (i: Row): Op => opEdit(INTERACTIONS, i, { expired: "", date: today() }, `${i.interaction_id} can still go`, stillDraft);
export const opNotAgain = (i: Row): Op => opEdit(INTERACTIONS, { ...i, expired: "", date: today() }, { expired: i.expired, date: i.date }, `${i.interaction_id} is old again`);
export const opUnsent = (i: Row, contacts: Row[] = []): Op => opEdit(INTERACTIONS, { ...i, ...asSent(i, contacts) }, { after: i.after ?? "", direction: i.direction, date: i.date, summary: i.summary, ...(i.expired && { expired: i.expired }) }, `${i.interaction_id} had not gone out`);
// Its translation goes, because it was of the text before.
export const opEditDraft = (i: Row, text: string, translation = ""): Op => opEdit(INTERACTIONS, i, { summary: toCell(text), ...((i.translation ?? "") !== translation ? { translation } : {}) }, `edit the draft ${i.interaction_id}`, stillDraft);
// A draft that is not going to be sent never happened, so its row goes. It stays in the history of the file.
export const opDiscardDraft = (i: Row): Op => opRemove(INTERACTIONS, i.interaction_id, `discard the draft ${i.interaction_id}`);
export const opRestoreDraft = (i: Row): Op => opPutBack(INTERACTIONS, i, "bring back a draft");
