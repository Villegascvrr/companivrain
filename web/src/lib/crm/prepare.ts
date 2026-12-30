import type { Company360, Crm } from "./crm";
import { readable, shortDate, today } from "../text/dates";
import { isOpenDeal, money, stageText } from "./deals";
import { isOpen } from "./followUps";
import { channelName, directionName, isDraft } from "./interactions";
import { memberName } from "../brain/config";
import { happened } from "./relation";
import { meetingDoc, type NewDoc, type NewMeeting } from "../docs/templates";

// The preparation of a meeting with what the CRM already knows: the deal, the last contacts and what is open. What nobody
// knows still says "pending".

const line = (t: string) => t.replace(/\s*\n\s*/g, " ").trim();
export const preparedDoc = (f: Company360, crm: Crm, m: Omit<NewMeeting, "kind" | "company" | "companyId">, goal: string, by: string): NewDoc => {
  const doc = meetingDoc({ ...m, kind: "prepare", company: f.company.name, companyId: f.company.company_id }, by);
  const deals = f.deals.filter(isOpenDeal);
  const contacts = f.interactions.filter((i) => happened(i) && !isDraft(i)).slice(0, 3);
  const open = f.followUps.filter(isOpen);
  const who = f.people.find((p) => p.name === m.person.trim());
  const names = new Map(crm.people.map((p) => [p.person_id, p.name]));
  const parts = [
    ...deals.map((d) => `- **${line(d.name)}** (${d.deal_id}). ${stageText(d.stage)}${d.value_eur ? `, ${money(d.value_eur)}` : ""}. ${d.next_step ? `Next: ${line(d.next_step)}` : "No next step"}${d.next_date ? `, ${readable(d.next_date)}` : ""}.${d.decision_maker ? ` ${d.decision_maker} decides.` : ""}`),
    who && (who.role || who.prefers) ? `- ${who.name}${who.role ? `, ${line(who.role)}` : ""}.${who.prefers ? ` Prefers ${line(who.prefers)}.` : ""}` : "",
    ...contacts.map((i) => `- ${shortDate(i.date)}, ${channelName(i.channel).toLowerCase()} ${directionName(i.direction)}${names.has(i.person_id) ? `, ${names.get(i.person_id)}` : ""}. ${line(i.summary)}`),
    ...open.map((x) => `- Still open: ${line(x.what)} (${x.status === "waiting" ? "we wait for them" : memberName(x.owner)}, ${readable(x.due)}).`),
  ].filter(Boolean);
  const where = `## Where we are\n\n${parts.length ? parts.join("\n") : "- Nothing on record yet."}\n\nFrom the CRM, ${today()}.\n\n`;
  return { path: doc.path, text: doc.text.replace("## Goal\n\npending\n", `## Goal\n\n${line(goal) || "pending"}\n`).replace("## What we offer them", `${where}## What we offer them`) };
};
