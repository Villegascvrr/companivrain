import type { Crm } from "../crm/crm";
import { daysBetween, today } from "../text/dates";
import { stampFront } from "../docs/docs";
import { type Meeting, stateOf } from "./meetings";
import { Conflict, type Op } from "../github/saver";
import { teamLanguage } from "../brain/config";
import { languageName, twinPath } from "../docs/twins";

// The questions of a meeting go round: they are written before it, ticked while it goes on, and what nobody answered is
// where the preparation of the next one begins. In the document they are a list with boxes, and an answered one can have
// the minute of the recording at its end:
//
//   ## Questions
//   - [x] Did the board say yes? (00:41)
//   - [ ] How many a week would you want after the tasting?
//
// scripts/recordings.py reads the same, and a test compares them.

export type Question = { text: string; box: boolean; done: boolean; at: string };
const ITEM = /^(?:[-*]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+?)(?:\s+\(((?:\d+:)?\d{2}:\d{2})\))?\s*$/;
const HEAD = (name: string) => new RegExp(`^(#{2,3})\\s+(?:\\d+\\.\\s*)?${name}\\s*$`, "i");
const PENDING = /^(?:pending|nothing|none)\b[.\s]*$/i;

// The lines of a section: from its heading to the next one of the same level.
const range = (lines: string[], name: string): [number, number] | null => {
  const from = lines.findIndex((l) => HEAD(name).test(l));
  if (from < 0) return null;
  const level = lines[from].match(/^#+/)![0].length;
  const end = lines.findIndex((l, i) => i > from && new RegExp(`^#{1,${level}}\\s`).test(l));
  return [from + 1, end < 0 ? lines.length : end];
};
const items = (text: string, name: string): { line: number; q: Question }[] => {
  const lines = text.split("\n");
  const r = range(lines, name);
  if (!r) return [];
  return lines.slice(r[0], r[1]).flatMap((l, i) => {
    const m = l.match(ITEM);
    return m && !PENDING.test(m[2]) ? [{ line: r[0] + i, q: { text: m[2], box: m[1] !== undefined, done: /x/i.test(m[1] ?? ""), at: m[3] ?? "" } }] : [];
  });
};
export const questionsOf = (text: string): Question[] => items(text, "questions").map((x) => x.q);

// What a meeting left without an answer: its boxes without a tick, and what its notes say under "Not answered".
export const leftOpen = (text: string): string[] => {
  const asked = questionsOf(text).filter((q) => q.box && !q.done).map((q) => q.text);
  return [...new Set([...asked, ...items(text, "not answered").map((x) => x.q.text)])];
};
// The last meeting that says what it left open. One that only has a few lines of notes does not close what was open before.
export const openWith = (crm: Crm, id: string, day = today()): { from: Meeting; open: string[] } | null => {
  const from = crm.meetings
    .filter((m) => m.ids.includes(id) && m.noted && !m.off && m.date <= day && (questionsOf(m.body).some((q) => q.box) || /^#{2,3}\s+(?:\d+\.\s*)?not answered\s*$/im.test(m.body)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.path.localeCompare(a.path))[0];
  return from ? { from, open: leftOpen(from.body) } : null;
};

// The page that was prepared for a call with this company: the nearest one, of the same week, that has no notes yet.
export const preparedFor = (crm: Crm, id: string, day = today()): Meeting | null =>
  (id &&
    crm.meetings
      .filter((m) => m.ids.includes(id) && !m.off && (stateOf(m, day) === "coming" || !m.noted) && Math.abs(daysBetween(day, m.date)) <= 7)
      .sort((a, b) => Math.abs(daysBetween(day, a.date)) - Math.abs(daysBetween(day, b.date)))[0]) ||
  null;

// ---- The ticks. They live in this browser until somebody saves the call or the notes, one for each question by its place,
// so the page in the other language has the same ones.
export type Ticks = Record<string, string>; // the place of the question -> its minute, or "" when nothing was recording
export const NO_TICKS: Ticks = {};
export const ticksKey = (path: string) => `meeting-ticks-${path}`;
export const opAnswered = (path: string, was: Question[], ticks: Ticks, person: string, off = false): Op => ({
  path,
  label: off ? "take back the answered questions" : "the questions that were answered",
  apply: (text) => {
    if (text === null) throw new Conflict("The page of that meeting is no longer there.");
    const lines = text.split("\n");
    const now = items(text, "questions");
    for (const [i, at] of Object.entries(ticks)) {
      const x = now[Number(i)];
      if (!x || x.q.text !== was[Number(i)]?.text) throw new Conflict("Somebody changed the questions of that meeting. Open it and tick them there.");
      lines[x.line] = `- [${off ? " " : "x"}] ${x.q.text}${at && !off ? ` (${at})` : ""}`;
    }
    // The ones without a tick get their empty box, because that is what the next preparation looks for.
    now.forEach((x, i) => {
      if (!(i in ticks) && !x.q.box) lines[x.line] = `- [ ] ${x.q.text}`;
    });
    return stampFront(lines.join("\n"), person);
  },
});

// What to ask the agent once the transcript is there. The language is null when nobody has looked.
export const notesPrompt = (path: string, language: string | null, prepared = "") => {
  const mine = languageName(teamLanguage());
  const theirs = languageName(language ?? "") || "their language";
  return [
    `Make the notes of the recorded call in ${path}, with the skill meeting.`,
    prepared && `It was prepared in ${prepared}, so complete that page and do not make another one. Its ticked questions were answered in the call, at the minute that it says: write each answer under its question. Say which ones stayed open, and compare what happened with the goal.`,
    language !== "" && language !== teamLanguage() && `${language === null ? `If it is not in ${mine}, first` : `It is in ${theirs}. First`} write its translation into ${mine} in ${twinPath(path, teamLanguage())}, turn by turn, with the same minutes. Write the notes in ${mine}, and keep the exact words of the customer in ${theirs} for each price, date and promise, with what they mean next to them.`,
    "When they are done, close the follow-up that asks for them.",
  ].filter(Boolean).join(" ");
};
