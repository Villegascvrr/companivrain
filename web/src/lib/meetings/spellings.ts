import { parseRows, type Row } from "../tables/csv";
import { today } from "../text/dates";
import { type Op, Conflict } from "../github/saver";
import type { Turn } from "./transcript";

// Names and words of the trade that a machine writes wrong. Somebody corrects one once, it goes to context/spellings.csv,
// and every call after that comes out right: they are given to whoever listens, and what still comes out wrong is replaced.
// scripts/recordings.py does the same, and a test compares them.

export const SPELLINGS = "context/spellings.csv";
const HEADER = "heard,right,by,date";
export type Spelling = { heard: string; right: string };
export const spellingsOf = (text: string | null | undefined): (Spelling & Row)[] => parseRows(text ?? "").filter((r) => r.heard && r.right) as (Spelling & Row)[];

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const finder = (heard: string) => new RegExp(`(?<![\\p{L}\\p{N}_])${escaped(heard)}(?![\\p{L}\\p{N}_])`, "giu");
// The longest first, so that "Coop de Penfool" goes before "Penfool".
const inOrder = (list: Spelling[]) => [...list].sort((a, b) => b.heard.length - a.heard.length);
export const spelled = (text: string, list: Spelling[]): string => inOrder(list).reduce((t, s) => t.replace(finder(s.heard), () => s.right), text);
// The turns as they should read, and which corrections were needed.
export const spellTurns = (turns: Turn[], list: Spelling[]): { turns: Turn[]; used: Spelling[] } => {
  const used = inOrder(list).filter((s) => turns.some((t) => { const x = t.text.match(finder(s.heard)); return x?.some((w) => w !== s.right); }));
  return { turns: used.length ? turns.map((t) => ({ ...t, text: spelled(t.text, used) })) : turns, used };
};

const NOTE = /^Written right from context\/spellings\.csv: (.+)\.$/m;
export const speltNote = (used: Spelling[]) => `Written right from ${SPELLINGS}: ${used.map((s) => `"${s.heard}" is ${s.right}`).join(", ")}.`;

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const clean = (v: string) => v.replace(/\s+/g, " ").trim();
export const opSpelling = (s: Spelling, person: string): Op => ({
  path: SPELLINGS,
  label: `write ${clean(s.right)} well`,
  apply: (text) => {
    const now = text?.trim() ? text.replace(/\n*$/, "\n") : `${HEADER}\n`;
    const [heard, right] = [clean(s.heard), clean(s.right)];
    const there = spellingsOf(now).find((x) => x.heard.toLowerCase() === heard.toLowerCase());
    if (there?.right === right) return now;
    if (there) throw new Conflict(`"${there.heard}" is already written as "${there.right}". Take that one away first.`);
    return `${now}${[heard, right, person, today()].map(cell).join(",")}\n`;
  },
});
export const opNoSpelling = (heard: string): Op => ({
  path: SPELLINGS,
  label: `leave "${clean(heard)}" as it is heard`,
  apply: (text) => {
    const lines = (text ?? `${HEADER}\n`).split("\n");
    const at = lines.findIndex((l, i) => i > 0 && l.trim() && spellingsOf(`${HEADER}\n${l}`)[0]?.heard.toLowerCase() === clean(heard).toLowerCase());
    if (at > 0) lines.splice(at, 1);
    return lines.join("\n");
  },
});
// In a call that is already saved: its text, and the translation of it.
export const opRewrite = (path: string, s: Spelling, words: string): Op => ({
  path,
  label: `write ${words} well in a call`,
  apply: (text) => {
    if (text === null) throw new Conflict("That call is no longer there.");
    // Neither the header nor the links are touched, and the document says what was changed in it.
    const at = text.search(/^## Turn by turn\s*$/m);
    if (at < 0) return text;
    const turns = spelled(text.slice(at), [s]);
    if (turns === text.slice(at)) return text;
    const head = text.slice(0, at);
    const said = speltNote([s]);
    const noted = NOTE.test(head) ? head.replace(NOTE, (_, was: string) => said.replace(": ", `: ${was}, `)) : head.replace(/^(?=## )/m, () => `${said}\n\n`);
    return (/^## /m.test(head) || NOTE.test(head) ? noted : `${head}${said}\n\n`) + turns;
  },
});
// Leaves a document as it was, if nobody has touched it since.
export const opBack = (op: Op, was: string): Op => {
  const written = op.apply(was);
  return {
    path: op.path,
    label: "take back a correction",
    apply: (text) => {
      if (text !== written) throw new Conflict("That call has changed since. Correct it in the document.");
      return was;
    },
  };
};
