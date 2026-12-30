import defaults from "../../../../scripts/data/defaults.json";

// brain.json: who works here, the stages of a deal, what each one needs, the lists and the fields of this company. Read from
// the repository when the app connects, so another company changes its settings and not the code. What the file does not say
// comes from scripts/data/defaults.json, which scripts/common.py reads too. tests/settings.test.ts compares both.
export type Person = { id: string; name: string; email?: string; emails?: string[]; role?: string; team?: string; github?: string; color?: number; left?: string };
export type Result = "won" | "lost";
// What to do as soon as a deal comes in: "Ask if they saw the price", 3 days later.
export type Then = { what: string; days: number; kind?: string };
export type Stage = { id: string; name: string; needs: string[]; closed?: boolean; result?: Result; quiet_days?: number; chance?: number; about?: string; proof?: string; then?: Then; pipeline?: string };
// One way to go from the first word to the end: selling, renewing, finding partners. `customers` is false when a win is not somebody
// who pays. The id of a stage is of one pipeline only, so a deal says its stage and with that its pipeline.
export type Pipeline = { id: string; name: string; about?: string; customers?: boolean; stages: Stage[] };
export type Channel = { id: string; name: string; written?: boolean; met?: boolean; off?: boolean };
export type KindItem = { id: string; name: string; about?: string; off?: boolean };
export type Fit = { id: string; name: string; about?: string; off?: boolean };
export type FieldType = "text" | "number" | "date" | "choice" | "yesno";
export type Field = { id: string; name: string; type: FieldType; options?: string[]; ask?: boolean; off?: boolean };
export type FieldTable = "companies" | "people" | "deals";
export type RetiredStage = { id: string; name: string; moved_to?: string; on?: string };
// What a new campaign starts with, and how long we wait. A campaign that exists has its own in its page.
export type CampaignRules = { channel: string; daily_limit: number; hours: string; second_after: number; stop_if: string; spoken_days: number; silence_days: number; later_days: number; approved_by_only?: string; type?: string; days_off?: string };
// Who sends the emails that Claude Code writes, and if each one of the team gets their day by email. How a save reaches main.
export type MailRules = { send: "by_hand" | "after_yes"; morning: boolean };
export type GtmRules = { answer_days: number; answered_by: string; cost_categories: string[]; margin: number };
export type SavingRules = { how: "direct" | "pull_request"; review: string[] };
export type Config = {
  company: string;
  what: string;
  example: boolean;
  example_note?: string; // a word of the example that a newcomer would have to ask about
  today: string | null;
  now?: string; // the hour of an example that lives on a fixed day
  timezone?: string;
  currency: string;
  quiet_days: number;
  routines?: { late_minutes?: number; look_days?: number }; // when a run is late, and how many days back the app looks
  people: Person[];
  pipelines: Pipeline[];
  stages: Stage[]; // the ones of every pipeline, in order
  retired?: { stages?: RetiredStage[] };
  channels: Channel[];
  kinds: KindItem[];
  fits: Fit[];
  company_types?: string[];
  lost_reasons: string[];
  expense_categories: string[];
  fields?: Partial<Record<FieldTable, Field[]>>;
  tables?: import("./ownTypes").OwnTable[]; // the ones that the company made, in tables/
  sidebar?: { hidden?: string[] };
  logo?: string; // an SVG in brand/, or an SVG or PNG in web/public/. lib/brain/logo.ts turns it into something to show
  goal_counts?: "won";
  language?: string; // the one the team reads and writes in, in two letters. Without it, English
  transcribe?: "computer" | "elevenlabs"; // how a recording becomes text, when the company has decided it
  campaigns: CampaignRules;
  mail: MailRules;
  saving: SavingRules;
  gtm: GtmRules;
};

export const CONFIG_PATH = "brain.json";
export const DEFAULTS = defaults as Omit<Config, "example" | "today">;
const EMPTY: Config = { ...DEFAULTS, example: false, today: null };
let current = EMPTY;
export const config = () => current;
export const teamLanguage = () => current.language || "en";

// A stage with everything that can be worked out. A closed one that asks why it was lost is lost, any other is won.
export const settled = (s: Stage): Stage => {
  const { result: said, ...rest } = s;
  const needs = s.needs ?? [];
  const result = said === "won" || said === "lost" ? said : s.closed ? (needs.includes("lost_reason") ? "lost" : "won") : undefined;
  if (wrongThen(s.then)) delete rest.then;
  return { ...rest, name: s.name || s.id, needs, closed: !!result, ...(result && { result }) };
};
const said = (v: unknown) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length);
// What is wrong with the task that a stage opens by itself. scripts/common.py says the same.
export const wrongThen = (v: unknown, kinds?: unknown[]): string | null => {
  if (v === undefined || v === null) return null;
  const t = v as Then;
  if (typeof v !== "object" || Array.isArray(v) || typeof t.what !== "string" || !t.what.trim()) return "the task that %s opens has to say what to do";
  if (!Number.isInteger(t.days) || t.days < 0 || t.days > 365) return "the days of the task that %s opens have to be a number from 0 to 365";
  return t.kind !== undefined && t.kind !== null && (typeof t.kind !== "string" || (kinds && !kinds.includes(t.kind))) ? "the kind of the task that %s opens is not in Lists" : null;
};
export const CAMPAIGN_NUMBERS: Record<string, number> = { daily_limit: 1000, second_after: 365, spoken_days: 730, silence_days: 730, later_days: 730 }; // from 1 to
// What a value of "campaigns" has to be and is not. scripts/common.py says the same.
export const wrongCampaign = (key: string, v: unknown): string | null => {
  const top = Object.hasOwn(CAMPAIGN_NUMBERS, key) ? CAMPAIGN_NUMBERS[key] : 0;
  if (top) return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= top ? null : `a number from 1 to ${top}`;
  if (key === "hours") {
    const two = typeof v === "string" ? v.match(/^((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d)$/) : null;
    return two && two[1] < two[2] ? null : "like 09:00-17:00";
  }
  if (key === "stop_if") return typeof v === "string" && v.split(";").every((x) => /^\s*(bounced|interested|not-now|no|wrong-person)\s*=\s*0*[1-9]\d*\s*$/.test(x)) ? null : "like bounced = 3; no = 4";
  return typeof v === "string" || !["channel", "approved_by_only", "type", "days_off"].includes(key) ? null : "a text";
};
const campaignsOf = (own: unknown): CampaignRules => ({ ...DEFAULTS.campaigns, ...Object.fromEntries(Object.entries(own && typeof own === "object" && !Array.isArray(own) ? own : {}).filter(([k, v]) => v !== null && v !== "" && !wrongCampaign(k, v))) });
// scripts/common.py says the same, with the same words.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const oneOf = (v: unknown, ...of: string[]) => v === undefined || v === null || v === "" || of.includes(v as string);
export const wrongMail = (v: unknown): string | null => {
  if (!isObj(v)) return "mail has to be an object";
  if (!oneOf(v.send, "by_hand", "after_yes")) return "send has to be by_hand or after_yes";
  return typeof v.morning === "boolean" || oneOf(v.morning) ? null : "morning has to be true or false";
};
export const wrongSaving = (v: unknown): string | null => {
  if (!isObj(v)) return "saving has to be an object";
  if (!oneOf(v.how, "direct", "pull_request")) return "how has to be direct or pull_request";
  const ok = v.review === undefined || v.review === null || (Array.isArray(v.review) && v.review.every((x) => typeof x === "string" && x.trim() && !x.startsWith("/") && !x.includes("..")));
  return ok ? null : "review has to be a list of folders or files, like playbooks/";
};
export const wrongGtm = (v: unknown): string | null => {
  if (!isObj(v)) return "gtm has to be an object";
  const whole = (x: unknown, low: number, high: number) => x === undefined || x === null || x === "" || (Number.isInteger(x) && (x as number) >= low && (x as number) <= high);
  if (!whole(v.answer_days, 1, 30)) return "answer_days has to be a number from 1 to 30";
  if (!whole(v.margin, 0, 100)) return "margin has to be a number from 0 to 100";
  if (v.answered_by !== undefined && v.answered_by !== null && typeof v.answered_by !== "string") return "answered_by has to be the id of a person";
  const paid = v.cost_categories;
  return paid === undefined || paid === null || (Array.isArray(paid) && paid.every((x) => typeof x === "string" && x.trim())) ? null : "cost_categories has to be a list of kinds of expense";
};
const filled = (v: unknown) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter(([, x]) => x !== null && x !== ""));
export const mailOf = (v: unknown): MailRules => ({ ...DEFAULTS.mail, ...(wrongMail(v) ? {} : filled(v)) });
export const savingOf = (v: unknown): SavingRules => ({ ...DEFAULTS.saving, ...(wrongSaving(v) ? {} : filled(v)) });
export const gtmOf = (v: unknown): GtmRules => ({ ...DEFAULTS.gtm, ...(wrongGtm(v) ? {} : filled(v)) });
// The pipelines as they are written. A brain.json that only has "stages" has one pipeline, and nobody has to change the file.
export const pipelinesIn = (c: { pipelines?: unknown; stages?: unknown }): Pipeline[] => {
  const objects = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  const pipelines = objects(c.pipelines);
  if (pipelines.length) return pipelines.map((p) => (Array.isArray(p.stages) && p.stages.every(isObj) ? p : { ...p, stages: objects(p.stages) })) as unknown as Pipeline[];
  return objects(c.stages).length ? [{ id: "sales", name: "Sales", stages: objects(c.stages) as unknown as Stage[] }] : [];
};
// What is written as another thing than it is, like a text where there has to be a list, counts as nothing. validate.py says it.
const LISTS_IN: Record<string, (v: unknown) => unknown> = {
  fields: (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => Array.isArray(x))) : undefined),
  sidebar: (v) => (isObj(v) ? { ...v, hidden: Array.isArray(v.hidden) ? v.hidden : [] } : undefined),
  retired: (v) => (isObj(v) ? { ...v, stages: Array.isArray(v.stages) ? v.stages : [] } : undefined),
  company_types: (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : undefined),
  tables: (v) => (Array.isArray(v) ? v.filter((t) => isObj(t) && Array.isArray(t.columns)) : undefined),
};
export const asItIs = (key: string, v: unknown): unknown => {
  if (Object.hasOwn(LISTS_IN, key)) return LISTS_IN[key](v);
  const usual = (EMPTY as unknown as Record<string, unknown>)[key];
  if (!Array.isArray(usual)) return v;
  if (!Array.isArray(v)) return undefined;
  const objects = usual.length ? isObj(usual[0]) : ["people", "stages", "pipelines"].includes(key);
  return v.filter((x) => (objects ? isObj(x) : typeof x === "string"));
};
export const withDefaults = (c: Partial<Config>): Config => {
  const all = { ...EMPTY, ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, asItIs(k, v)]).filter(([, v]) => said(v))) } as Config;
  const pipelines = pipelinesIn(all).filter((p) => p.id).map((p) => ({ ...p, name: p.name || p.id, customers: p.customers !== false, stages: p.stages.filter((s) => s.id).map((s) => ({ ...settled(s), pipeline: p.id })) }));
  return { ...all, campaigns: campaignsOf(all.campaigns), mail: mailOf(all.mail), saving: savingOf(all.saving), gtm: gtmOf(all.gtm), people: all.people.filter((p) => p?.id && p.name), pipelines, stages: pipelines.flatMap((p) => p.stages) };
};
export const parseConfig = (text: string): Config => withDefaults(JSON.parse(text) as Partial<Config>);

// Lists that other files keep at hand, such as the channels, are told when the configuration changes.
const listeners: ((c: Config) => void)[] = [];
export const onConfig = (f: (c: Config) => void) => {
  listeners.push(f);
  f(current);
};
export const setConfig = (c: Config | null) => {
  current = c ?? EMPTY;
  listeners.forEach((f) => f(current));
};

// The ones who work here now. Somebody who left keeps their name on what they did, and nothing new goes to them.
export const team = () => current.people.filter((p) => !p.left);
export const member = (id: string) => current.people.find((p) => p.id === id);
const first = (p: Person) => p.name.split(" ")[0];
// The first name, with the initial of the surname when two people share it, or the id as it is written when it belongs to
// nobody in brain.json.
export const memberName = (id: string) => {
  const p = member(id);
  if (!p) return id === "agent" ? "Agent" : id;
  const surname = p.name.split(" ").slice(1).join(" ");
  return surname && current.people.some((x) => x !== p && first(x) === first(p)) ? `${first(p)} ${surname[0]}.` : first(p);
};
// Every person has a colour: the one they were given, or the one of their place in the list.
export const PERSON_COLOURS = 6;
export const memberClass = (id: string) => {
  const i = current.people.findIndex((p) => p.id === id);
  return i < 0 ? (id ? "agent" : "nobody") : `person-${(current.people[i].color ?? i) % PERSON_COLOURS}`;
};

// The fields that this company added to a table, besides the ones every brain has.
export const fieldsOf = (table: FieldTable): Field[] => (current.fields?.[table] ?? []).filter((f) => f?.id && !f.off).map((f) => ({ ...f, name: f.name || f.id }));

// Where each thing is changed.
export type SettingsPart = "company" | "pipeline" | "people" | "lists" | "fields" | "goal" | "campaigns" | "claude" | "messages" | "gtm" | "sidebar" | "fixed";
export const settingsHref = (part: SettingsPart = "company", item?: string) => `#/app/settings/${part}${item ? `?item=${encodeURIComponent(item)}` : ""}`;
