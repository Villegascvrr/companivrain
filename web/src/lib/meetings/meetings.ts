import { today } from "../text/dates";
import { splitFront, stampFront, titleOf } from "../docs/docs";
import { Conflict, type Op } from "../github/saver";
import { citedIn, languageCode } from "../docs/twins";

// meetings/YYYY-MM-DD-company-topic.md. The same file is the preparation before the day and the record after it. Its section
// "What was said" is empty until somebody tells what happened. The same one in another language, x.fr.md, is not another
// meeting (lib/docs/twins.ts).

export type Meeting = { path: string; date: string; slug: string; title: string; time: string | null; goal: string | null; noted: boolean; off: boolean; ids: string[]; text: string; body: string; cites: string[]; spokenIn: string };
export const MEETING = /^meetings\/(\d{4}-\d{2}-\d{2})-(?!.*\.[a-z]{2}\.md$)(.+)\.md$/;
const SAID = /^(#{2,3})\s+(?:\d+\.\s*)?what was said\s*$/im;

const OFF = /^it did not take place\b/i;

const sectionAfter = (body: string, heading: RegExp) => {
  const m = body.match(heading);
  if (!m) return null;
  const rest = body.slice(m.index! + m[0].length);
  const end = rest.search(new RegExp(`^#{1,${m[1].length}}\\s`, "m"));
  return (end < 0 ? rest : rest.slice(0, end)).trim();
};

export const readMeeting = (path: string, text: string): Meeting => {
  const [, date, slug] = path.match(MEETING)!;
  const { body, fields } = splitFront(text);
  const said = sectionAfter(body, SAID);
  const goal = sectionAfter(body, /^(##)\s+(?:\d+\.\s*)?goal\s*$/im);
  // The hour is in the lines about when it is, near the top.
  const time = body.slice(0, 900).match(/\b([01]?\d|2[0-3]):[0-5]\d\b/)?.[0] ?? null;
  return { path, date, slug, title: titleOf(path, text), time, goal: goal && !/^pending\b/i.test(goal) ? goal.split("\n")[0].replace(/^[-*]\s+/, "") : null, noted: said === null || said !== "", off: OFF.test(said ?? ""), ids: [...new Set(body.match(/\b[CP]\d{4,}\b/g) ?? [])], text: `${slug.replace(/-/g, " ")} ${titleOf(path, text)}`, body, cites: citedIn(text), spokenIn: languageCode(fields.spoken_in ?? "") };
};
export type MeetingState = "coming" | "held" | "no-notes";
export const stateOf = (m: Meeting, day = today()): MeetingState => (m.date >= day && !(m.noted && m.goal === null && m.date === day) ? "coming" : m.noted ? "held" : "no-notes");

// Writes under "What was said". For the notes of a meeting, or to say that it did not take place.
export const opNote = (path: string, note: string, person: string): Op => ({
  path,
  label: `notes of ${path.split("/").pop()}`,
  apply: (text) => {
    if (text === null) throw new Conflict("That meeting is no longer there.");
    const m = text.match(SAID);
    if (!m) return stampFront(`${text.trimEnd()}\n\n## What was said\n\n${note.trim()}\n`, person);
    const at = m.index! + m[0].length;
    const rest = text.slice(at);
    const end = rest.search(new RegExp(`^#{1,${m[1].length}}\\s`, "m"));
    const was = (end < 0 ? rest : rest.slice(0, end)).trim();
    return stampFront(`${text.slice(0, at)}\n\n${was ? `${was}\n\n` : ""}${note.trim()}\n${end < 0 ? "" : `\n${rest.slice(end)}`}`, person);
  },
});
// It happened and there is nothing to write down. It stops asking for its notes.
export const opHeld = (path: string, person: string) => opNote(path, `It took place, and it needs no notes (${person}, ${today()}).`, person);
export const opNotHeld = (path: string, person: string) => opNote(path, `It did not take place (${person}, ${today()}).`, person);
