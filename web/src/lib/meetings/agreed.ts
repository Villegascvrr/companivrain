import { team } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, isDate, today } from "../text/dates";
import { splitFront } from "../docs/docs";
import { clean } from "../crm/followUps";
import { aliasesOf, spaced, tokens } from "../crm/names";
import { naturalDate } from "../text/naturalDate";

// What a meeting left agreed, out of its table (## Agreed, or ## Commitments): what, who and by when. Each row can become a
// follow-up. And what the meeting said, for its row in the contacts.

export type Agreed = { what: string; who: string; by: string; owner: string; theirs: boolean; due: string; done: boolean };
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const section = (body: string, name: RegExp) => {
  const lines = body.split("\n");
  const at = lines.findIndex((l) => name.test(l));
  if (at < 0) return [];
  const end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l));
  return lines.slice(at + 1, end < 0 ? undefined : end);
};
const none = (v: string) => !v || /^(pending|-|–|nobody|n\/a)$/i.test(v);

// `day` is the one of the meeting, so "Friday" is the Friday after it.
export const agreedIn = (text: string, day: string, me: string): Agreed[] => {
  const rows = section(splitFront(text).body, /^##\s+(\d+\.\s*)?(agreed|commitments|what was agreed|next steps)\s*$/i).filter((l) => l.trim().startsWith("|"));
  return rows.slice(2).map(cellsOf).filter((c) => !none(c[0] ?? "")).map(([what, who = "", by = ""]) => {
    const names = tokens(who);
    const ours = team().filter((p) => names.includes(p.id.toLowerCase()) || names.includes(tokens(p.name)[0]));
    const written = by.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    const due = isDate(written) ? written : none(by) ? "" : naturalDate(by.replace(/[.,;].*$/, "").replace(/^(by|on|before)\s+/i, ""), day) ?? "";
    return { what, who: none(who) ? "" : who, by, owner: ours[0]?.id ?? me, theirs: !none(who) && !ours.length, due, done: /\b(done|sent|paid|she did|he did|they did)\b/i.test(by) };
  });
};
export const followUpOf = (a: Agreed, company_id: string, source: string): Row =>
  clean({ due: isDate(a.due) ? a.due : addDays(today(), 7), owner: a.owner, company_id, what: a.theirs && a.who && !tokens(a.what).includes(tokens(a.who)[0] ?? "") ? `${a.who}: ${a.what}` : a.what, kind: /\b(call|ring|phone)\b/i.test(a.what) ? "call" : "email", status: a.theirs ? "waiting" : "open", source });

// One or two lines for the contact: what it changes, or how what was said begins.
export const gistOf = (text: string, max = 280): string => {
  const { body } = splitFront(text);
  const said = [/^##\s+(\d+\.\s*)?what this changes\s*$/i, /^##\s+(\d+\.\s*)?what was said\s*$/i].map((n) => section(body, n).map((l) => l.replace(/^\s*([-*]|\d+\.)\s+/, "").replace(/\*\*|__|`/g, "").trim()).filter((l) => l && !l.startsWith("|") && !none(l))).find((x) => x.length) ?? [];
  let out = "";
  for (const l of said) {
    if (out && out.length + l.length > max) break;
    out = out ? `${out} ${l}` : l.slice(0, max);
  }
  return out;
};

// Whose meeting it is: the company in its title, or the only one that it names by id. A meeting of the team has none.
export const companyOfMeeting = (m: { ids: string[]; text: string; title: string }, companies: Row[], people: Row[]): Row | undefined => {
  const t = spaced(m.text);
  const inTitle = companies.filter((c) => aliasesOf(c).some((a) => tokens(a).length > 0 && t.includes(spaced(a))));
  const byId = m.ids.map((x) => companies.find((c) => c.company_id === x) ?? companies.find((c) => c.company_id === people.find((p) => p.person_id === x)?.company_id)).filter((c): c is Row => !!c);
  return inTitle.find((c) => byId.includes(c)) ?? inTitle.sort((a, b) => b.name.length - a.name.length)[0] ?? (new Set(byId).size === 1 ? byId[0] : undefined);
};
// Is this meeting already a row in the contacts?
export const notedIn = (interactions: readonly Row[], date: string) => interactions.find((i) => i.date === date && (i.direction === "both" || ["meeting", "visit"].includes(i.channel)));
