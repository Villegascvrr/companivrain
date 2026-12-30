import { useEffect, useMemo, useState } from "react";
import { useBrain } from "../../store";
import { parseCsv, type Row } from "../tables/csv";
import { isOpenDeal } from "./deals";
import { isOpen } from "./followUps";
import { companyById } from "../tables/lookup";
import { type Meeting, MEETING, readMeeting, stateOf } from "../meetings/meetings";
import { LIMITS, MARKET } from "../gtm/market";
import { aliasesOf, namesAny } from "./names";
import { ownTables, pathOf } from "../brain/ownTables";
import { BUYERS, COMMENTS, COMPANIES, DEALS, FACTS, FOLLOW_UPS, FORECASTS, INTERACTIONS, PEOPLE, tableAt } from "../tables/tables";
import { readWell, troubleWith } from "../github/trouble";
import { useRetry } from "../screen/useFile";

// The tables of the brain and its meetings, read once per version and shared by every screen.

export type { Row };
export type Crm = { companies: Row[]; people: Row[]; interactions: Row[]; deals: Row[]; followUps: Row[]; comments: Row[]; buyers: Row[]; forecasts: Row[]; meetings: Meeting[]; facts: Row[]; never: Row[]; market: string; limits: string; own?: Record<string, Row[]> }; // own: the tables that the company made, by their file
const NEVER = "crm/do-not-contact.csv";
// In the order that loadCrm gives them. A new table of the CRM goes here.
const inOrder = () => [...[COMPANIES, PEOPLE, INTERACTIONS, DEALS, FOLLOW_UPS, COMMENTS, BUYERS, FORECASTS, FACTS].map((t) => t.path), NEVER];
const fixed = () => [...inOrder(), MARKET, LIMITS];
/** Is this one of the files that loadCrm reads? The app does not say that it is up to date until they have all arrived. */
export const inCrm = (path: string) => fixed().includes(path) || MEETING.test(path) || /^tables\/[^/]+\.csv$/.test(path);

type Read = (path: string) => Promise<string>;
// The rows of a table that can be understood. Without its ids, or with a quote that is not closed, half of it would be missing
// and nobody would know, so it is said with its name. A column that is missing is said too, and the rest goes on.
export const wholeRows = (path: string, text: string): Row[] => {
  const cols = tableAt(path)?.cols ?? (path === NEVER ? ["address", "date", "reason"] : []);
  const { data, fields, open } = parseCsv(text);
  const say = (why: string) => troubleWith(path, why, true);
  const bad = (why: string) => (say(why), new Error(`${path} ${why}`));
  if (text.trim() && cols.length && !fields.includes(cols[0])) throw bad(`has no column ${cols[0]}. The first line of the table has to have the names of its columns.`);
  if (open) throw bad("has a quote that is not closed, so where its rows end cannot be known.");
  const gone = text.trim() ? cols.filter((c) => !fields.includes(c)) : [];
  if (!gone.length) return (readWell(path, true), data);
  say(`has no column ${gone.join(", ")}.`);
  return data.map((r) => ({ ...Object.fromEntries(gone.map((c) => [c, ""])), ...r }));
};
export const loadCrm = async (read: Read, has: (path: string) => boolean, meetingPaths: string[]): Promise<Crm> => {
  const rows = async (path: string) => (has(path) ? wholeRows(path, await read(path)) : []);
  const [companies, people, interactions, deals, followUps, comments, buyers, forecasts, facts, never, meetings, market, limits] = await Promise.all([
    ...inOrder().map(rows),
    Promise.all(meetingPaths.map(async (p) => readMeeting(p, await read(p)))),
    has(MARKET) ? read(MARKET) : "",
    has(LIMITS) ? read(LIMITS) : "",
  ] as [Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Row[]>, Promise<Meeting[]>, Promise<string>, Promise<string>]);
  const made = ownTables().map((t) => pathOf(t.id));
  const own = Object.fromEntries(await Promise.all(made.map(async (p) => [p, await rows(p)] as const)));
  return { companies, people, interactions, deals, followUps, comments, buyers, forecasts, meetings, facts, never, market, limits, own };
};

let shared: { key: string; promise: Promise<Crm>; data: Crm | null } | null = null;
export const forgetCrm = () => void (shared = null);

export const useCrm = (): Crm | null => {
  const { read, stamp, files, blobOf } = useBrain();
  const meetingPaths = useMemo(() => files.filter((f) => MEETING.test(f.path)).map((f) => f.path), [files]);
  const paths = fixed().concat(files.filter((f) => /^tables\/[^/]+\.csv$/.test(f.path)).map((f) => f.path));
  const key = files.length ? ["brain.json", ...paths, ...meetingPaths].map((p) => `${p}=${stamp(p)}`).join("|") : "";
  const [data, setData] = useState<Crm | null>(() => (shared?.key === key ? shared.data : null));
  const { attempt, again } = useRetry();
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let stop = () => {};
    if (shared?.key !== key) {
      const entry: NonNullable<typeof shared> = { key, data: null, promise: loadCrm(read, (p) => !!blobOf(p), meetingPaths) };
      entry.promise.then((d) => (entry.data = d), () => shared === entry && (shared = null));
      shared = entry;
    }
    shared!.promise.then(
      (d) => alive && setData(d),
      () => alive && (stop = again()),
    );
    return () => {
      alive = false;
      stop();
    };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
};

// Everything about one company in one page.
export type Company360 = { company: Row; people: Row[]; interactions: Row[]; deals: Row[]; meetings: Meeting[]; followUps: Row[]; names: string[] };
export const company360 = (crm: Crm, id: string): Company360 | null => {
  const company = companyById(crm, id);
  if (!company) return null;
  const people = crm.people.filter((p) => p.company_id === id);
  // First names fit too many people, so a person counts by the full name.
  const names = [...aliasesOf(company), ...people.map((p) => p.name)];
  const ids = new Set([id, ...people.map((p) => p.person_id)]);
  return {
    company,
    people,
    names: [...names, id],
    interactions: crm.interactions.filter((i) => i.company_id === id).sort((a, b) => b.date.localeCompare(a.date) || b.interaction_id.localeCompare(a.interaction_id)),
    deals: crm.deals.filter((d) => d.company_id === id),
    meetings: crm.meetings.filter((m) => namesAny(m.text, names) || (m.ids.some((x) => ids.has(x)) && m.ids.filter((x) => x.startsWith("C")).length <= 1)).sort((a, b) => b.date.localeCompare(a.date)),
    followUps: crm.followUps.filter((f) => f.company_id === id).sort((a, b) => a.due.localeCompare(b.due)),
  };
};

// Where things are with a company. With an open deal, the deal says whose move it is, the same as in the Pipeline. Without
// one, its follow-ups say it. `why` and `date` are the first thing that comes.
export type Standing = "coming" | "us" | "waiting" | "met" | "still";
export const STANDINGS: { id: Standing; t: string; hint: string }[] = [
  { id: "us", t: "Our move", hint: "The next step is ours" },
  { id: "waiting", t: "Waiting for them", hint: "The next step is theirs" },
  { id: "coming", t: "Meeting ahead", hint: "There is a meeting with a day, and no open deal" },
  { id: "met", t: "We have met", hint: "We have met, and nothing is open" },
  { id: "still", t: "Nothing open", hint: "No follow-up and no open deal" },
];
export const standingOf = (f: Company360, day: string): { id: Standing; why: string; date: string | null } => {
  const deals = f.deals.filter(isOpenDeal);
  const open = f.followUps.filter(isOpen);
  const next = f.meetings.filter((m) => stateOf(m, day) === "coming").sort((a, b) => a.date.localeCompare(b.date))[0];
  const first = (xs: { why: string; date: string }[]) => xs.sort((a, b) => (a.date || "9").localeCompare(b.date || "9"))[0];
  const as = (id: Standing, x?: { why: string; date: string }) => ({ id, why: x?.why ?? "", date: x?.date || null });
  const steps = (ours: boolean) => deals.filter((d) => (d.their_move !== "them") === ours).map((d) => ({ why: d.next_step, date: d.next_date }));
  const todo = (status: string) => open.filter((x) => x.status === status).map((x) => ({ why: x.what, date: x.due }));
  if (deals.length) return steps(true).length ? as("us", first([...steps(true).filter((x) => x.why), ...todo("open")])) : as("waiting", first(steps(false)));
  if (next) return as("coming", { why: next.title, date: next.date });
  if (todo("open").length) return as("us", first(todo("open")));
  if (open.length) return as("waiting", first(open.map((x) => ({ why: x.what, date: x.due }))));
  const met = f.meetings.find((m) => stateOf(m, day) !== "coming");
  return met ? as("met", { why: met.title, date: met.date }) : as("still");
};

// What is missing to be able to work a company.
export const gapsOf = (company: Row, people: Row[]): string[] => {
  const out: string[] = [];
  if (!company.country?.trim()) out.push("country");
  if (!company.fit?.trim()) out.push("fit");
  if (!company.size?.trim() || /^(size )?unknown/i.test(company.size)) out.push("size");
  if (!people.length) out.push("somebody to talk to");
  else if (!people.some((p) => p.email?.trim() || p.phone?.trim())) out.push("an email or a phone of somebody there");
  return out;
};
