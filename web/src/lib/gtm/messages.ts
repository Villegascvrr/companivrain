import { mailHref } from "../text/address";
import type { Crm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { addDays, daysBetween, today } from "../text/dates";
import { isOpenDeal } from "../crm/deals";
import { member } from "../brain/config";
import { clean } from "../crm/followUps";
import { blocks, type Problem, splitSubject } from "./guard";
import type { For } from "./guardAbout";
import { isDraft, messageOf, waitsToGo } from "../crm/interactions";
import { companyById, ofCompany, once, personById } from "../tables/lookup";

// Messages that are written and have not gone out, each one checked with the rules of playbooks/guard.json. The app never
// sends anything: somebody copies the text, sends it from their own account and says that it went out.

export type Draft = { row: Row; text: string; company?: Row; person?: Row; owner: string; days: number; problems: Problem[]; blocked: boolean };

// Whose draft it is: whoever wrote it, or the owner of the deal when the agent did. Nobody knows, if there is no deal.
export const draftOwner = (crm: Crm, i: Row) => (member(i.by) ? i.by : crm.deals.find((d) => d.company_id === i.company_id && isOpenDeal(d))?.owner ?? "");

export type CheckText = (text: string, channel: string, to: For) => Problem[];
export const draftTo = (row: Row): For => ({ person: row.person_id, company: row.company_id, draft: row.interaction_id });
export const draftsOf = (crm: Crm, day: string, check?: CheckText | null): Draft[] =>
  crm.interactions
    .filter(waitsToGo)
    .map((row) => {
      const text = messageOf(row);
      const problems = check ? check(text, row.channel, draftTo(row)) : [];
      return { row, text, company: companyById(crm, row.company_id), person: personById(crm, row.person_id), owner: draftOwner(crm, row), days: daysBetween(row.date, day), problems, blocked: blocks(problems) };
    })
    .sort((a, b) => a.row.date.localeCompare(b.row.date));

// What came in lately, newest first, and what was done with it. There is one rule for what still waits for an answer, and
// Messages, Numbers and Today use it: nothing of ours after it, no answer written and waiting to go out, and nobody has said
// that it needs none.
export const ANSWER_DAYS = 21; // After three weeks nobody answers: it is decided on the page of the company.
export type State = "waiting" | "written" | "answered" | "no-need";
export type Incoming = { row: Row; company?: Row; person?: Row; owner: string; state: State; answer?: Row };
// "No answer needed" is a follow-up that nobody has to do, with the message it is about as its source.
export const NO_NEED = "No answer needed";
export const isNoNeed = (f: Row) => f.status === "dropped" && f.what.startsWith(NO_NEED) && !!f.source;
export const noNeedRow = (i: Row, me: string, name = ""): Row => clean({ due: today(), owner: me, company_id: i.company_id, what: `${NO_NEED}${name ? ` for ${name}` : ""}`, kind: "email", status: "dropped", source: i.interaction_id });

const later = (a: Row, b: Row) => a.date > b.date || (a.date === b.date && a.interaction_id > b.interaction_id);
export const incoming = (crm: Crm, day: string, days = ANSWER_DAYS): Incoming[] =>
  once(crm, `incoming:${day}:${days}`, () => {
    const settled = new Set(crm.followUps.filter(isNoNeed).map((f) => f.source));
    const rows = crm.interactions.filter((i) => i.direction === "in" && i.date >= addDays(day, -days) && i.date <= day).sort((a, b) => (later(a, b) ? -1 : 1));
    return rows.map((row) => {
      const after = ofCompany(crm.interactions, row.company_id).filter((i) => row.company_id && i.direction !== "in" && !(isDraft(i) && !waitsToGo(i)) && later(i, row));
      const real = after.find((i) => !isDraft(i));
      const state: State = real ? "answered" : settled.has(row.interaction_id) ? "no-need" : after.length ? "written" : "waiting";
      return { row, company: companyById(crm, row.company_id), person: personById(crm, row.person_id), owner: ownerOf(crm, row.company_id), state, answer: real ?? after[0] };
    });
  });
// Whose company it is: the owner of its open deal, or of the last one it had, or who wrote to it last.
export const ownerOf = (crm: Crm, id: string): string => {
  const deals = ofCompany(crm.deals, id);
  const deal = deals.find(isOpenDeal) ?? deals[deals.length - 1];
  return deal?.owner || [...ofCompany(crm.interactions, id)].filter((i) => i.direction === "out" && member(i.by)).sort((a, b) => (later(a, b) ? -1 : 1))[0]?.by || "";
};
// The ones that wait for an answer, of a person or of everybody. What belongs to nobody is everybody's.
export const unanswered = (crm: Crm, day: string, whose: string | null = null) => incoming(crm, day).filter((x) => x.state === "waiting" && (whose === null || x.owner === whose || !x.owner));

// Where to send it from, with the text already in place when the channel allows it.
export const openIn = (channel: string, text: string, person?: Row): { t: string; href: string } | null => {
  const body = encodeURIComponent(text);
  if (channel === "email" && person?.email) return { t: "Open in your mail", href: mailHref(person.email, splitSubject(text)) };
  const phone = person?.phone?.replace(/[^\d]/g, "");
  if (channel === "whatsapp" && phone) return { t: "Open in WhatsApp", href: `https://wa.me/${phone}?text=${body}` };
  return null;
};
