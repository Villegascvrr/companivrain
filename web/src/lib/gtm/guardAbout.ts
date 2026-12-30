import { config } from "../brain/config";
import type { Crm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { daysBetween, today } from "../text/dates";
import { isBought } from "../crm/deals";
import type { About, Rule } from "./guard";
import { isDraft, messageOf } from "../crm/interactions";
import { companyById, ofCompany, once, personById } from "../tables/lookup";

// What the rules for messages need to know of whoever gets one: how they are called, what we have on them, what we told them
// before and who else got the same. scripts/guard.py works it out in the same way, and tests/guard.test.ts compares both.

// What crm/do-not-contact.csv says of an address, and of everybody at its domain. A date that has passed only warns.
export const isOver = (r: Row) => !!r.until && r.until <= today();
export const stoppedBy = (never: Map<string, Row>, address: string): { level: "block" | "warn"; text: string; row: Row }[] => {
  const email = address.toLowerCase();
  const out: { level: "block" | "warn"; text: string; row: Row }[] = [];
  for (const k of new Set([email, email.split("@").at(-1)!])) {
    const row = k ? never.get(k) : undefined;
    if (!row) continue;
    if (isOver(row)) out.push({ level: "warn", text: `until ${row.until} they were on the list of people we do not write to. ${row.reason}`, row });
    else {
      out.push({ level: "block", text: `on the list of people we do not write to since ${row.date}${row.until ? `, until ${row.until}` : ""}. ${row.reason}`, row });
      break;
    }
  }
  return out;
};

const names = (r: Row) => [r.name, ...(r.aliases ?? "").split(";")];
const letters = (s: string) => (s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").match(/[a-z0-9]+/g) ?? []).join(" ");
// The files whose figures count as known: the prices, and what we say of ourselves.
export const filesOf = (rules: Rule[]) => [...new Set(rules.flatMap((r) => r.files ?? []))];

export const aboutCompany = (crm: Crm, id: string, rules: Rule[], pages: Record<string, string> = {}): About => {
  const c = id ? companyById(crm, id) : undefined;
  const skip = new Set(rules.flatMap((r) => r.except_types ?? []));
  const all = once(crm.companies, `others:${[...skip].join()}`, () => crm.companies.filter((x) => !skip.has(x.type)).flatMap((x) => names(x).filter((n) => [...n].length >= 5 && !/^C\d{4}$/.test(n)).map((name) => ({ id: x.company_id, name, key: letters(name) }))));
  const mine = new Set([...(c ? names(c).map(letters) : []), letters(config().company)]);
  const about: About = { day: today(), company: c?.name ?? "", country: c?.country ?? "", others: all.filter((x) => x.id !== c?.company_id && !mine.has(x.key)).map((x) => x.name) };
  if (!c) return about;
  const cells = [
    ...Object.values(c),
    ...ofCompany(crm.people, id).flatMap((p) => Object.values(p)),
    ...ofCompany(crm.interactions, id).filter((i) => !isDraft(i)).map((i) => i.summary),
    ...ofCompany(crm.deals, id).flatMap((d) => Object.values(d)),
    ...ofCompany(crm.followUps, id).map((f) => f.what),
  ];
  return { ...about, place: c.region ?? "", notes: `${c.size ?? ""} ${c.notes ?? ""}`, known: [...cells, ...rules.flatMap((r) => r.files ?? []).map((f) => pages[f] ?? "")].join("\n") };
};

export type For = { person?: string; company?: string; draft?: string };
export const aboutPerson = (crm: Crm, to: For, rules: Rule[], never: Map<string, Row> = new Map(), pages: Record<string, string> = {}): About => {
  const p = to.person ? personById(crm, to.person) : undefined;
  const id = to.company || p?.company_id || "";
  if (!p && !id) return {};
  const about = aboutCompany(crm, id, rules, pages);
  const log = crm.interactions.filter((i) => (id && i.company_id === id) || (p && i.person_id === p.person_id)).sort((a, b) => (a.date + a.interaction_id < b.date + b.interaction_id ? -1 : 1));
  const said = log.filter((i) => !isDraft(i));
  const last = said.at(-1);
  const mine = (i: Row) => !p || !i.person_id || i.person_id === p.person_id;
  const written = new Set(config().channels.filter((c) => c.written).map((c) => c.id));
  const ours = said.filter((i) => i.direction === "out").reverse();
  if (p) {
    about.names = [p.name, ...(p.aliases ?? "").split(";").filter(Boolean)];
    about.colleagues = crm.people.filter((x) => id && x.company_id === id && x !== p).map((x) => x.name);
    about.prefers = p.prefers ?? "";
    about.never = stoppedBy(never, p.email ?? "").map(({ level, text }) => ({ level, text }));
  }
  // A customer whose first messages nobody noted is not a stranger.
  const customer = !!id && ofCompany(crm.deals, id).some(isBought);
  about.cold = !customer && !said.some((i) => i.direction === "in" || i.direction === "both");
  about.when = !last ? (customer ? "known" : "first") : last.direction === "in" ? "reply" : last.direction === "out" ? "again" : "known";
  about.last_channel = last?.channel ?? "";
  about.silent = [...said].reverse().findIndex((i) => i.direction !== "out");
  if (about.silent < 0) about.silent = said.length;
  if (about.when === "again") about.last_out = { date: ours[0].date, by: config().people.find((x) => x.id === ours[0].by)?.name ?? "" };
  about.sent = ours.filter((i) => mine(i) && written.has(i.channel)).map((i) => ({ date: i.date, text: messageOf(i) }));
  about.twins = ours.filter((i) => !mine(i) && written.has(i.channel) && daysBetween(i.date, today()) <= 60).map((i) => ({ name: personById(crm, i.person_id)?.name ?? "a colleague", date: i.date, text: messageOf(i) }));
  about.waiting = log.filter((i) => isDraft(i) && mine(i) && i.interaction_id !== to.draft).map((i) => ({ id: i.interaction_id, text: messageOf(i) }));
  return about;
};
