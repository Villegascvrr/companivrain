import type { Row } from "../tables/csv";
import { team } from "../brain/config";
import type { Crm } from "./crm";
import { splitFront } from "../docs/docs";
import { channelName, directionName, isDraft, messageOf, translationOf } from "./interactions";
import type { Library } from "../docs/library";
import { noAccents } from "../docs/docs";
import { linesOf } from "../meetings/transcript";
import { recordedCalls } from "../docs/twins";
import { closest, matched, termsOf } from "../text/words";

// Everything that was said with a customer, in order: each turn of the recorded calls with its minute and its translation,
// the notes of the meetings, and the contacts. So that "when did they say the freezer was small?" has an answer.
// scripts/recordings.py said looks in the same places.

export type Side = "them" | "us" | "";
export type Said = { date: string; at: string; who: string; side: Side; text: string; twin: string; kind: "call" | "notes" | "contact"; path: string; title: string; company: string };

const NOTES = /^(#{2,3})\s+(?:\d+\.\s*)?what was said\s*$/im;
const linesOfNotes = (text: string): string[] => {
  const { body } = splitFront(text);
  const m = body.match(NOTES);
  if (!m) return [];
  const rest = body.slice(m.index! + m[0].length);
  const end = rest.search(new RegExp(`^#{1,${m[1].length}}\\s`, "m"));
  return (end < 0 ? rest : rest.slice(0, end)).split("\n").map((l) => l.replace(/^\s*(?:[-*]|\d+\.)\s+/, "").trim()).filter((l) => l && !/^(pending|it did not take place)/i.test(l) && !/^[|#]/.test(l));
};

export const everythingSaid = (crm: Crm, lib: Library, paths: string[]): Said[] => {
  const ours = new Set(team().map((p) => p.name));
  const out: Said[] = [];
  const calls = recordedCalls(paths, crm);
  for (const r of calls) {
    const text = lib.byPath.get(r.path)?.body ?? "";
    const twin = r.twins.map((t) => lib.byPath.get(t.path)?.body ?? "")[0] ?? "";
    const other = new Map(linesOf(twin).map((l) => [`${l.at} ${l.name}`, l.text]));
    for (const l of linesOf(text)) {
      const side: Side = ours.has(l.name) ? "us" : /^Voice \d+$/.test(l.name) ? "" : "them";
      out.push({ date: r.date, at: l.at, who: l.name, side, text: l.text, twin: other.get(`${l.at} ${l.name}`) ?? "", kind: "call", path: r.path, title: r.name, company: r.company?.company_id ?? "" });
    }
  }
  for (const m of crm.meetings) {
    const company = m.ids.find((i) => i.startsWith("C")) ?? "";
    for (const text of linesOfNotes(m.body)) out.push({ date: m.date, at: "", who: "", side: "", text, twin: "", kind: "notes", path: m.path, title: m.title, company });
  }
  const people = new Map(crm.people.map((p) => [p.person_id, p.name]));
  // A contact that only says where its call or its notes are would be the same thing twice.
  for (const i of crm.interactions as Row[])
    if (!isDraft(i) && !calls.some((r) => i.summary.includes(r.path)))
      out.push({ date: i.date, at: "", who: people.get(i.person_id) ?? "", side: i.direction === "in" ? "them" : i.direction === "out" ? "us" : "", text: messageOf(i), twin: translationOf(i), kind: "contact", path: i.interaction_id, title: `${channelName(i.channel)}, ${directionName(i.direction)}`, company: i.company_id });
  const order = { call: 0, notes: 1, contact: 2 };
  // The newest day first, and inside a call from the beginning to the end.
  return out.map((s, n) => ({ s, n })).sort((a, b) => b.s.date.localeCompare(a.s.date) || order[a.s.kind] - order[b.s.kind] || a.n - b.n).map((x) => x.s);
};

export const saidWith = (all: Said[], want: { company?: string; q?: string; them?: boolean; questions?: boolean }): Said[] => {
  const mine = all.filter((s) => (!want.company || s.company === want.company) && (!want.them || s.side === "them") && (!want.questions || (s.side === "them" && /\?/.test(s.text))));
  const terms = want.q?.trim() ? termsOf(want.q) : [];
  if (!terms.length) return mine;
  const rows = mine.map((s) => ({ s, hits: matched(noAccents(`${s.text} ${s.twin} ${s.who}`), terms) }));
  return closest(rows).map((r) => r.s);
};
