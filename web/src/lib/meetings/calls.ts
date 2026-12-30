import type { WhoFields } from "../../components/crm/CompanyPicker";
import type { Crm } from "../crm/crm";
import { config, member, team } from "../brain/config";
import { dealChange } from "../crm/closing";
import { readable, today } from "../text/dates";
import { newFront, slugify } from "../docs/docs";
import { opFollowUp, opNewFollowUp, opUndoNewFollowUp } from "../crm/followUps";
import { newInteraction, opNewInteraction, opUndoInteraction } from "../crm/interactions";
import { companyById, dealById, ofCompany, personById } from "../tables/lookup";
import { addWho, late } from "../crm/newcomers";
import { Conflict, type Op } from "../github/saver";
import sample from "../brain/sampleCall.json";
import { COMPANIES, opEdit } from "../tables/tables";
import { opAnswered, type Question, type Ticks } from "./questions";
import { opNoSpelling, opSpelling, type Spelling, spellTurns } from "./spellings";
import { type Heard, type Known, type Mark, peopleKnown, termsOf, transcriptDoc, turnsOf } from "./transcript";
import { twinPath } from "../docs/twins";

// What a recorded call leaves in the brain, saved together: the transcript in archive/, its row in the contacts, and the
// follow-up to make the notes. The notes are made by the agent, with the skill meeting. The recording never goes in.

// What somebody has done with a recording until now. It is kept next to it in this browser.
export type Work = {
  heard: Heard | null;
  names: Record<string, string>;
  who: WhoFields;
  language: string;
  title: string;
  date: string;
  time: string;
  summary: string;
  owner: string;
  due: string;
  spellings?: Spelling[]; // the words that somebody has just corrected
  saved?: string; // the path of the transcript
  meeting?: string; // the page that was prepared for it
  notes?: boolean; // the notes of the sample are in
};

export const knownFor = (crm: Crm, who: WhoFields, me: string): Known[] => {
  const mine = [...team()].sort((a, b) => Number(b.id === me) - Number(a.id === me));
  const theirs = who.company_id ? ofCompany(crm.people, who.company_id) : [];
  return [...peopleKnown(mine, [...theirs]), ...(who.person.trim() ? [{ id: "", name: who.person.trim(), ours: false }] : [])];
};
export const wordsToKnow = (crm: Crm, who: WhoFields, spellings: Spelling[] = []): string[] => {
  const c = companyById(crm, who.company_id);
  return termsOf([config().company, ...(c ? [c.name, c.aliases] : [who.company]), ...(who.company_id ? ofCompany(crm.people, who.company_id).map((p) => p.name) : [who.person]), ...team().map((p) => p.name), ...spellings.map((s) => s.right)]);
};

export const channelOf = (kind: string) => (kind === "room" ? "meeting" : "call");
export const defaultSummary = (kind: string, seconds: number, person: string) =>
  `${kind === "room" ? "Recorded meeting" : "Recorded call"}${person ? ` with ${person}` : ""}${seconds ? `, ${Math.max(1, Math.round(seconds / 60))} min` : ""}`;

const freePath = (date: string, name: string, has: (path: string) => boolean) => {
  const base = `archive/${date}-transcript-${slugify(name || "call")}`;
  let path = `${base}.md`;
  for (let n = 2; has(path); n++) path = `${base}-${n}.md`;
  return path;
};
const opNewFile = (path: string, label: string, text: () => string): Op => ({
  path,
  label,
  apply: (now) => {
    if (now !== null) throw new Conflict("There is already a document with that name.");
    return text();
  },
});
const opGone = (path: string, label: string): Op => ({ path, label, apply: () => "" });

// The page that was prepared for the call, with the questions that were ticked in it.
export type Prepared = { path: string; questions: Question[]; ticks: Ticks };
export type Leaves = { path: string; ops: Op[]; undo: Op[] };
export const leavesOf = (w: Work, kind: string, marks: Mark[], crm: Crm, me: string, has: (path: string) => boolean, more: { spellings?: Spelling[]; prepared?: Prepared | null } = {}): Leaves => {
  const company = companyById(crm, w.who.company_id)?.name ?? w.who.company.trim();
  const fresh = w.spellings ?? [];
  const { turns, used } = spellTurns(turnsOf(w.heard?.words ?? []), [...(more.spellings ?? []), ...fresh]);
  const asked = more.prepared && Object.keys(more.prepared.ticks).length ? more.prepared : null;
  const isSample = kind === "sample";
  const path = freePath(w.date, company, has);
  const added = addWho({ company_id: w.who.company_id, person_id: w.who.person_id, company: company && !w.who.company_id ? { name: company, source: `A call on ${w.date}` } : undefined, person: w.who.person.trim() ? { name: w.who.person, role: w.who.role } : undefined });
  const title = [company, w.title.trim()].filter(Boolean).join(", ") || "Call";
  const ourIds = team().filter((p) => Object.values(w.names).includes(p.name)).map((p) => p.id);
  const text = () => {
    const theirs = crm.people.filter((p) => p.company_id === w.who.company_id && Object.values(w.names).includes(p.name)).map((p) => p.person_id);
    const people = [...new Set([...ourIds, ...theirs, added.ids.person_id])].filter(Boolean);
    return transcriptDoc(turns, { title, date: w.date, made_by: `turned into text by ${w.heard?.made_by ?? "nobody"}`, sample: isSample, names: w.names, company: added.ids.company_id, people, language: w.language, seconds: w.heard?.seconds, spelt: used, marks, by: Object.values(w.names).some(Boolean) ? member(me)?.name.split(" ")[0] : undefined });
  };
  const contact = () => newInteraction({ company_id: added.ids.company_id, person_id: added.ids.person_id, channel: channelOf(kind), direction: "both", date: w.date, summary: `${w.summary.trim().replace(/[.\s]+$/, "")}. ${path}` }, me);
  const todo = () => ({ due: w.due, owner: w.owner, company_id: added.ids.company_id, what: `Make the notes of the call of ${readable(w.date, { day: "numeric", month: "long" })} with ${company}`, kind: "meeting", status: "open", source: path });
  return {
    path,
    ops: [
      ...added.ops,
      opNewFile(path, `transcript of the call with ${company}`, text),
      late("crm/interactions.csv", `call with ${company}`, () => opNewInteraction(contact(), company)),
      late("crm/follow-ups.csv", "make the notes of the call", () => opNewFollowUp(todo())),
      ...(asked ? [opAnswered(asked.path, asked.questions, asked.ticks, me)] : []),
      ...fresh.map((s) => opSpelling(s, me)),
    ],
    undo: [
      ...fresh.map((s) => opNoSpelling(s.heard)),
      ...(asked ? [opAnswered(asked.path, asked.questions, asked.ticks, me, true)] : []),
      late("crm/follow-ups.csv", "take back a follow-up", () => opUndoNewFollowUp(todo())),
      late("crm/interactions.csv", "take back a contact", () => opUndoInteraction(contact())),
      opGone(path, "take back a transcript"),
      ...added.undo,
    ],
  };
};

// ---- The sample of the example company
export const SAMPLE = sample;
const named = (t: string) => t.replace("{company}", config().company);
export const sampleHeard = (): Heard => ({
  made_by: "the sample call of the example",
  language: sample.language,
  seconds: sample.seconds,
  words: sample.lines.map((l) => ({ text: named(l.text), start: l.start, end: l.end, type: "word", speaker_id: `speaker_${l.voice}` })),
});
export const sampleTwin = (path: string, original: string) => {
  let i = 0;
  const [head, turns] = original.replace(/^---[\s\S]*?\n---\n/, "").split(/^## Turn by turn$/m);
  const title = head.match(/^# (.+)$/m)?.[1] ?? "Transcript";
  return `${newFront(`${title}, in English`, `${path}, the sample call`).replace("status: live", "status: archived\nlanguage: en")}\n# ${title}, in English\n\nThis comes with the sample. In your brain the agent writes it, turn by turn, with the same minutes as the [original in French](${path.split("/").pop()}).\n\n## Turn by turn${turns.replace(/^(\*\*\[[^\]]+\] [^*]+:\*\* ).*$/gm, (_, who: string) => `${who}${named(sample.lines[i++]?.en ?? "")}`)}`;
};
// What the skill meeting would do with it: the translation, the notes, the deal and the follow-ups. One save, one undo.
export const sampleNotes = (path: string, original: string, crm: Crm): { ops: Op[]; undo: Op[] } => {
  const twin = twinPath(path, "en");
  const notes = `${newFront(sample.notes_title, `${path}, the sample call`)}\n# ${sample.notes_title}\n\n${sample.notes.join("\n").replace("{transcript}", path.split("/").pop()!)}\n`;
  const ops = [opNewFile(twin, "translation of the call", () => sampleTwin(path, original)), opNewFile(sample.notes_path, "notes of the call", () => notes)];
  const undo = [opGone(sample.notes_path, "take back the notes"), opGone(twin, "take back a translation")];
  const deal = dealById(crm, sample.deal_id);
  if (deal) {
    const c = dealChange(deal, sample.deal);
    ops.push(...c.ops);
    undo.push(...c.undo);
  }
  for (const f of crm.followUps.filter((x) => x.status === "open" && (x.source === path || x.followup_id === sample.closes))) {
    ops.push(opFollowUp(f, { status: "done" }));
    undo.push(opFollowUp({ ...f, status: "done" }, { status: "open" }));
  }
  for (const f of sample.follow_ups) {
    ops.push(opNewFollowUp({ ...f, source: sample.notes_path }));
    undo.push(opUndoNewFollowUp({ ...f, source: sample.notes_path }));
  }
  const firm = companyById(crm, sample.company_id);
  if (firm) {
    ops.push(opEdit(COMPANIES, firm, { size: sample.size }, `size of ${firm.name}`));
    undo.push(opEdit(COMPANIES, { ...firm, size: sample.size }, { size: firm.size }, `undo the size of ${firm.name}`));
  }
  return { ops, undo };
};
export const sampleWho = (crm: Crm): WhoFields => ({ company_id: sample.company_id, person_id: personById(crm, sample.person_id) ? sample.person_id : "", company: "", person: "", role: "" });
export const canSample = (crm: Crm) => config().example && !!companyById(crm, sample.company_id) && today() >= sample.date;
