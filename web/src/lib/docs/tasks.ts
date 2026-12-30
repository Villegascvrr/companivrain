import { plainText, splitFront, stampFront } from "./docs";
import { Conflict, type Op } from "../github/saver";

// The boxes to tick of a document: "- [ ] Call the lab". Ticking one while reading changes one character of one line. The line
// is found again in the text of that moment by what it says, so somebody writing above it changes nothing.

const TASK = /^((?:\s|>)*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])(\][ \t]+)(.*)$/;
export type Task = { line: string; nth: number; text: string; done: boolean; same: number }; // same: how many above say the same words

const wordsOf = (t: string) => plainText(t).slice(0, 300);
const linesOf = (text: string) => text.split(/\r?\n/);
// The task written in a line of a text, counted from 1, or null.
export const taskAt = (text: string, n: number): Task | null => {
  const lines = linesOf(text);
  const line = lines[n - 1] ?? "";
  const m = line.match(TASK);
  if (!m) return null;
  const said = wordsOf(m[4]);
  return { line, nth: lines.slice(0, n - 1).filter((l) => l === line).length, text: said, done: m[2] !== " ", same: lines.slice(0, n - 1).filter((l) => { const o = l.match(TASK); return !!o && wordsOf(o[4]) === said; }).length };
};
export const tasksOf = (body: string) => linesOf(body).flatMap((_, i) => taskAt(body, i + 1) ?? []);
const flip = (line: string, done: boolean) => line.replace(TASK, (_, a: string, _b, c: string, d: string) => `${a}${done ? "x" : " "}${c}${d}`);

// Changes the box of a line. `find` says which one, on the newest text.
const opLine = (path: string, find: (lines: string[]) => number, done: boolean, person: string, label: string, missing: string | null): Op => ({
  path,
  label,
  apply: (now) => {
    if (now === null) {
      if (missing === null) return "";
      throw new Conflict("This document is not there any more.");
    }
    const { raw } = splitFront(now);
    const lines = now.slice(raw.length).split("\n");
    const i = find(lines.map((l) => l.replace(/\r$/, "")));
    if (i < 0) {
      if (missing === null) return now;
      throw new Conflict(missing);
    }
    const line = flip(lines[i], done);
    if (line === lines[i]) return now;
    lines[i] = line;
    return stampFront(raw + lines.join("\n"), person);
  },
});
const short = (t: string) => (t.length > 50 ? `${t.slice(0, 49).replace(/\s+\S*$/, "")}…` : t);
export const opTick = (path: string, t: Task, done: boolean, person: string): Op => {
  // Taking it back also works: the line can be as it was, or as it was left.
  const said = [t.line, flip(t.line, true), flip(t.line, false)];
  return opLine(path, (lines) => {
    for (const s of said) {
      const all = lines.flatMap((l, i) => (l === s ? [i] : []));
      if (all.length) return all[Math.min(t.nth, all.length - 1)];
    }
    return -1;
  }, done, person, `${done ? "tick" : "untick"} "${short(t.text)}"`, "This line has changed since. Look at it again.");
};

// ---------- A box that is also a follow-up ----------
// What ties them is where the follow-up says it comes from: the document and the words of the box.
// Two boxes that say the same are told apart by their order: "notes/plan.md: pending #2".
export const sourceOf = (path: string, t: Pick<Task, "text"> & { same?: number }) => `${path}: ${t.text}${t.same ? ` #${t.same + 1}` : ""}`;
export const fromSource = (source: string) => {
  const m = source.match(/^(\S+\.md): (.+)$/);
  return m && { path: m[1], text: m[2] };
};
// Ticks the box that a follow-up came from, if it is still there. If not, nothing is wrong: the follow-up is what counts.
export const opTickSource = (source: string, done: boolean, person: string): Op[] => {
  const s = fromSource(source);
  if (!s) return [];
  const find = (lines: string[]) => {
    const said = lines.map((l) => { const m = l.match(TASK); return m && wordsOf(m[4]); });
    const nth = s.text.match(/^(.*) #(\d+)$/);
    const i = said.indexOf(s.text);
    return i >= 0 || !nth ? i : said.flatMap((t, k) => (t === nth[1] ? [k] : []))[Number(nth[2]) - 1] ?? -1;
  };
  return [opLine(s.path, find, done, person, `${done ? "tick" : "untick"} "${short(s.text)}"`, null)];
};
