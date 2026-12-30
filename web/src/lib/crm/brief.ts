import type { Crm } from "./crm";
import { readable } from "../text/dates";
import { money, isOpenDeal, stageText } from "./deals";
import { noAccents, plainText, slugify } from "../docs/docs";
import { isOpen } from "./followUps";
import { channelName, directionName, isDraft } from "./interactions";
import type { Decision } from "../docs/learnings";
import { companyById, ofCompany, personById } from "../tables/lookup";
import { openWith } from "../meetings/questions";
import { has, termsOf } from "../text/words";

// What the brain already knows of a company, to begin the preparation of a meeting with it. Every line comes from a row or
// a document. What is missing becomes a question.

const day = (d: string) => readable(d, { day: "numeric", month: "long", year: "numeric" });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const flat = (s: string) => plainText(s).replace(/\s+/g, " ").trim();
const dot = (s: string) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);
// The first hour that a meeting document names is the hour of the meeting, so the ones in here are written with a dot.
const noHour = (s: string) => s.replace(/\b(\d{1,2}):(\d{2})\b/g, "$1.$2");

// Decisions that name the company, or that are about something they have asked lately.
export const decisionsFor = (crm: Crm, id: string, decisions: Decision[], max = 3): Decision[] => {
  const c = companyById(crm, id);
  if (!c) return [];
  const lately = [...ofCompany(crm.interactions, id).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map((i) => i.summary), ...ofCompany(crm.deals, id).filter(isOpenDeal).map((d) => d.next_step), ...ofCompany(crm.followUps, id).filter(isOpen).map((f) => f.what)];
  const said = noAccents(lately.join(" "));
  const own = noAccents(`${c.name} ${c.region} ${c.country}`);
  return decisions
    .filter((d) => !d.reversed)
    .map((d) => {
      const about = termsOf(d.title).filter((t) => t[0].length > 4 && !own.includes(t[0]) && has(said, t)).length;
      return { d, n: about * 2 + (d.body.includes(id) || noAccents(d.body).includes(noAccents(c.name)) ? 1 : 0) };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.d.date.localeCompare(a.d.date))
    .slice(0, max)
    .map((x) => x.d);
};

export type Brief = { known: string; questions: string[] };
export const briefOf = (crm: Crm, id: string, person_id: string, decisions: Decision[]): Brief => {
  const c = companyById(crm, id);
  const questions: string[] = [];
  if (!c) return { known: "", questions: ["How do you do this today, and what bothers you about it?", "Who else would have a say in this?", "What do we do next, and on which day?"] };
  const deal = ofCompany(crm.deals, id).filter(isOpenDeal)[0];
  const person = personById(crm, person_id);
  const contacts = ofCompany(crm.interactions, id).filter((i) => !isDraft(i)).sort((a, b) => (b.date + b.interaction_id).localeCompare(a.date + a.interaction_id));
  const pending = ofCompany(crm.followUps, id).filter(isOpen).sort((a, b) => a.due.localeCompare(b.due));
  const before = crm.meetings.filter((m) => m.ids.includes(id) && m.noted).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const lines: string[] = [];
  const add = (t: string, text: string) => text && lines.push(`- **${t}.** ${noHour(dot(capital(flat(text))))}`);

  add("Who they are", [[c.type, c.region, c.country].filter(Boolean).join(", "), c.size, c.fit && `Fit ${c.fit}`, c.notes].filter(Boolean).join(". "));
  if (person) add("Who you meet", [`${person.name}${person.role ? `, ${person.role}` : ""}`, person.prefers && `Prefers ${person.prefers}`, person.notes].filter(Boolean).join(". "));
  if (deal) {
    add("The deal", [`${deal.name}, in ${stageText(deal.stage)}`, deal.value_eur && money(deal.value_eur), deal.their_move === "them" ? "They have to move" : "We have to move", deal.next_step && `Next step: ${deal.next_step}`].filter(Boolean).join(". "));
    add("Who decides", personById(crm, deal.decision_maker)?.name ?? (deal.decision_maker || "Nobody has written it down"));
  } else lines.push("- **The deal.** None is open with them.");
  if (contacts.length) lines.push("- **What was said last.**", ...contacts.slice(0, 3).map((i) => `  - ${day(i.date)}, ${channelName(i.channel).toLowerCase()}, ${directionName(i.direction)}: ${noHour(dot(flat(i.summary)))}`));
  else lines.push("- **What was said last.** Nothing is noted.");
  if (pending.length) lines.push("- **Still pending.**", ...pending.slice(0, 4).map((f) => `  - ${day(f.due)}${f.status === "waiting" ? ", waiting for them" : ""}: ${noHour(dot(flat(f.what)))}`));
  const last = openWith(crm, id);
  if (last?.open.length) lines.push("- **Left open last time.**", ...last.open.map((t) => `  - ${noHour(dot(flat(t)))}`));
  if (before.length) lines.push("- **Earlier meetings.**", ...before.map((m) => `  - [${m.title}](${m.path.replace(/^meetings\//, "")})${m.cites.map((c) => `, and [what was said, word for word](../${c})`).join("")}`));
  const ruled = decisionsFor(crm, id, decisions);
  if (ruled.length) lines.push("- **Decided already.**", ...ruled.map((d) => `  - [${d.title.replace(/[[\]]/g, "")}](../decisions.md#${slugify(`${d.date} ${d.title}`)}), ${day(d.date)}`));

  // What was left open goes first. A point of the notes is not written as a question, so it says what it is.
  for (const t of last?.open.slice(0, 4) ?? []) questions.push(/\?$/.test(t) ? flat(t) : `Still open: ${flat(t)}`);
  if (!deal) questions.push("How do you do this today, and what bothers you about it?");
  if (deal && !deal.value_eur) questions.push("How many would you need, and for when?");
  if (!deal?.decision_maker) questions.push("Besides you, who has a say in this?");
  if (deal?.value_eur) questions.push("What has to happen for you to say yes, and by when?");
  if (pending.some((f) => f.status === "waiting")) questions.push(`Where are we with what we were waiting for? (${flat(pending.find((f) => f.status === "waiting")!.what).slice(0, 90)})`);
  questions.push("What do we do next, and on which day?");
  return { known: lines.join("\n"), questions };
};

export const finishPrompt = (path: string) =>
  `Use the skill prepare to finish ${path}. The app has filled "What we know" from the CRM. Run python3 scripts/recordings.py before with the id of the company, and read every call and its notes. Check "What we know" against them and the last messages, look outside for what is missing, and tell me first what we could gain from this meeting. When I say yes, write the goal, what we offer them, the questions and what not to say, in that same document. Take out every "pending" that is left.`;
