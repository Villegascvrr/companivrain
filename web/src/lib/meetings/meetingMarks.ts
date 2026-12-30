import { memberName } from "../brain/config";

// Meeting mode: marks over a document while a meeting goes on (highlight, strike, underline, notes and messages). They
// never touch the file. A mark is held by the text it quotes and a little of what surrounds it, not by its position, so it
// survives small changes to the document.

export type MarkKind = "underline" | "strike" | "highlight" | "note" | "message";
export type Mark = { id: string; kind: MarkKind; by: string; at: number; quote?: string; before?: string; after?: string; note?: string };
export type MarkOp = { t: "put"; mark: Mark } | { t: "remove"; id: string } | { t: "clear" };

export const KINDS_ON_TEXT: MarkKind[] = ["underline", "strike", "highlight", "note"];
export const MAX_MARKS = 500;
const AROUND = 32;

export const applyMark = (marks: Mark[], op: MarkOp): Mark[] => {
  if (op.t === "clear") return [];
  const rest = marks.filter((m) => m.id !== (op.t === "remove" ? op.id : op.mark.id));
  return op.t === "remove" ? rest : [...rest, op.mark].slice(-MAX_MARKS);
};
export const newMarkId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const quoteAt = (text: string, start: number, end: number) => ({
  quote: text.slice(start, end),
  before: text.slice(Math.max(0, start - AROUND), start),
  after: text.slice(end, end + AROUND),
});
// Where the quote is now. If it is there more than once, the one with the most similar surroundings. -1 if it is gone.
export const findQuote = (text: string, m: Pick<Mark, "quote" | "before" | "after">): number => {
  const quote = m.quote ?? "";
  if (!quote) return -1;
  const before = m.before ?? "";
  const after = m.after ?? "";
  let best = -1;
  let points = -1;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) {
    let p = 0;
    for (let k = 1; k <= before.length && text[i - k] === before[before.length - k]; k++) p++;
    for (let k = 0; k < after.length && text[i + quote.length + k] === after[k]; k++) p++;
    if (p > points) [points, best] = [p, i];
  }
  return best;
};

// Everything that was marked, as text to give to the agent or to paste in the notes.
const SAID: Record<MarkKind, string> = { underline: "Underlined", strike: "Struck out", highlight: "Highlighted", note: "Note on", message: "Message" };
export const marksAsText = (title: string, marks: Mark[]) =>
  [
    `Marks from the meeting over "${title}"`,
    ...[...marks].sort((a, b) => a.at - b.at).map((m) => (m.kind === "message" ? `- ${memberName(m.by)}: ${m.note}` : `- ${SAID[m.kind]} by ${memberName(m.by)}: "${m.quote}"${m.note ? `. ${m.note}` : ""}`)),
  ].join("\n");
