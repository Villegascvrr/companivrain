import readySets from "../../../../scripts/data/stages.json";
import { configProblems, isObj, type Json, LOCKED, type Obj, opJson, same } from "./brainJson";
import { asItIs, type CampaignRules, type Config, CONFIG_PATH, type Channel, DEFAULTS, type Field, type FieldTable, type Fit, gtmOf, type KindItem, mailOf, type Person, type Pipeline, pipelinesIn, type RetiredStage, savingOf, settled, type Stage, withDefaults, wrongCampaign } from "./config";
import type { Row } from "../tables/csv";
import { idOf, joinRecords, parseRecord, serializeRow, splitRecords } from "../tables/csvRows";
import { FIELDS } from "../crm/deals";
import { today } from "../text/dates";
import { newFront, cut, noAccents, stampFront } from "../docs/docs";
import { FIELD_TABLES, wrongType } from "./fields";
import { GUARD_PATH, type Rule } from "../gtm/guard";
import { Conflict, type Op } from "../github/saver";
import { languageName } from "../docs/twins";
import { DEALS, EXPENSES, FOLLOW_UPS, COMPANIES, grow, human, oneLine, opEdit, opPutBack, opRemove, type Table, SUBSCRIPTIONS, VIEWS } from "../tables/tables";

// What the page of settings can change, and what each change does to the files. A section is edited as a draft: what was
// there (`base`) and what is wanted (`value`). planOf turns the difference into words, into operations that are saved
// together or not at all, and into what is wrong with it. scripts/settings.py follows the same rules for stages and people.

export type WordList = "company_types" | "lost_reasons" | "expense_categories";
export type Word = { was: string | null; now: string };
export type Goal = { many: string; what: string; by: string; now: string; free: string; counts: boolean };
export type { Rule };
export type Draft = {
  config: Obj;
  moves?: Record<string, string>; // where the deals of a removed stage go
  hands?: Record<string, string>; // who takes what somebody who leaves had open
  words?: Partial<Record<WordList, Word[]>>;
  logo?: string; // the text of a new SVG
  goal?: Goal;
  rules?: Rule[];
  views?: Row[];
};
export type Tables = { deals: Row[]; companies: Row[]; people: Row[]; interactions: Row[]; followUps: Row[]; subscriptions: Row[]; expenses: Row[]; views: Row[]; others?: Row[]; own?: Record<string, Row[]> }; // others: comments and queues of campaigns, where people sign too. own: the tables that the company made
export type Context = { rows: Tables; columns: Record<FieldTable, string[]>; day: string; me: string; has: (path: string) => boolean };
export type Plan = { says: string[]; notes: string[]; wrong: string[]; ops: Op[]; undo: Op[] };

// ---------- Ids ----------
export const slug = (name: string) => cut(noAccents(name).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")) || "item";
export const newId = (name: string, taken: string[]) => {
  const first = slug(name);
  let id = first;
  for (let n = 2; taken.includes(id); n++) id = `${first}_${n}`;
  return id;
};
export const personId = (name: string, taken: string[]) => {
  const first = slug(name.trim().split(/\s+/)[0] ?? "");
  return taken.includes(first) ? newId(name, taken) : first;
};

// ---------- What is in the configuration ----------
const list = <T,>(c: Obj, key: string): T[] => {
  const own = asItIs(key, c[key]);
  return (Array.isArray(own) && own.length ? own : (DEFAULTS as unknown as Obj)[key] ?? []) as T[];
};
// The ones of every pipeline, one after another.
export const stagesOf = (c: Obj): Stage[] => pipelinesIn(c).flatMap((p) => p.stages ?? []);
export const peopleOf = (c: Obj) => list<Person>(c, "people");
export const channelsOf = (c: Obj) => list<Channel>(c, "channels");
export const kindsOf = (c: Obj) => list<KindItem>(c, "kinds");
export const fitsOf = (c: Obj) => list<Fit>(c, "fits");
const inside = <T,>(v: Json | undefined, key: string): T[] => (isObj(v) && Array.isArray(v[key]) ? (v[key] as unknown as T[]) : []);
export const fieldListOf = (c: Obj, t: FieldTable) => inside<Field>(c.fields, t);
export const retiredOf = (c: Obj) => inside<RetiredStage>(c.retired, "stages");
export const hiddenOf = (c: Obj) => inside<string>(c.sidebar, "hidden");
// The numbers of campaigns that brain.json says. What is empty goes back to the default.
export const CAMPAIGN_LABELS: [keyof CampaignRules, string][] = [["daily_limit", "Messages a day"], ["hours", "Hours of a campaign"], ["second_after", "Days until the second message"], ["stop_if", "A campaign stops"], ["spoken_days", "Days before a cold message is possible again"], ["silence_days", "Days until no answer is an answer"], ["later_days", "Days until we come back to a \"not now\""]];
export const ownCampaigns = (c: Obj): Obj => (isObj(c.campaigns) ? c.campaigns : {});
export const campaignsIn = (c: Obj) => withDefaults({ campaigns: ownCampaigns(c) } as unknown as Partial<Config>).campaigns;
// "bounced = 3; no = 4" in words.
export const stopsOf = (text: string) => Object.fromEntries(text.split(";").filter((x) => x.includes("=")).map((x) => x.split("=").map((y) => y.trim()))) as Record<string, string>;
const stopWords = (text: string) => and(Object.entries(stopsOf(text)).map(([k, n]) => `after ${n} ${k === "bounced" ? "that bounce" : `that say ${k.replace("-", " ")}`}`));
export const putCampaign = (d: Draft, key: keyof CampaignRules, v: string | number): Draft => {
  const { [key]: _, ...rest } = ownCampaigns(d.config);
  const next: Obj = v === "" ? rest : { ...ownCampaigns(d.config), [key]: v };
  return put(d, "campaigns", Object.keys(next).length ? next : undefined);
};
export const put = (d: Draft, key: string, v: unknown): Draft => {
  const config = { ...d.config };
  if (v === undefined || v === "") delete config[key];
  else config[key] = v as Json;
  return { ...d, config };
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const nameIn = (v: Obj, id: string) => String((v.people as unknown as Person[] | undefined)?.find((p) => p.id === id)?.name ?? id);
export const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

const insert = <T,>(xs: T[], at: number, x: T): T[] => [...xs.slice(0, at), x, ...xs.slice(at)];

// ---------- Pipelines ----------
export const pipesOf = (c: Obj): Pipeline[] => pipelinesIn(c);
export const pipeOf = (c: Obj, stage: string) => pipesOf(c).find((p) => p.stages.some((s) => s.id === stage));
// An old brain.json has one pipeline, called Sales, and only says its stages. It stays like that until there is more to say.
export const putPipes = (d: Draft, pipes: Pipeline[]): Draft => {
  const c = d.config;
  const plain = pipes.length === 1 && Object.keys(pipes[0]).filter((k) => (pipes[0] as unknown as Obj)[k] !== undefined).length === 3 && pipes[0].id === "sales" && pipes[0].name === "Sales";
  if (plain && !(Array.isArray(c.pipelines) && c.pipelines.length)) return put(d, "stages", pipes[0].stages);
  if ("pipelines" in c || !("stages" in c)) {
    const { stages: _, ...rest } = c;
    return { ...d, config: { ...rest, pipelines: pipes as unknown as Json } };
  }
  return { ...d, config: Object.fromEntries(Object.entries(c).map(([k, v]) => (k === "stages" ? ["pipelines", pipes as unknown as Json] : [k, v]))) };
};
export const setPipe = (d: Draft, id: string, changes: Partial<Pipeline>): Draft =>
  putPipes(d, pipesOf(d.config).map((p) => {
    if (p.id !== id) return p;
    const { stages, ...next } = { ...p, ...changes };
    if (!next.about) delete next.about;
    if (next.customers !== false) delete next.customers;
    return { ...next, stages };
  }));
export type Ready = { id: string; name: string; about: string; also?: boolean; pipelines: Pipeline[] };
export const READY = readySets as unknown as Ready[];
// One that is ready, to put in this brain. An id that is taken gets the one of its pipeline in front: expansion_proposal.
export const fresh = (pipe: Pipeline, c: Obj): Pipeline => {
  const taken = [...stagesOf(c), ...retiredOf(c)].map((s) => s.id);
  const id = newId(pipe.id, pipesOf(c).map((p) => p.id));
  const stages = pipe.stages.map((s) => {
    const own = taken.includes(s.id) ? newId(`${id}_${s.id}`, taken) : s.id;
    taken.push(own);
    return { ...s, id: own };
  });
  return { ...pipe, id, stages };
};
export const addPipes = (d: Draft, pipes: Pipeline[]): Draft => pipes.reduce((v, p) => putPipes(v, [...pipesOf(v.config), fresh(p, v.config)]), d);
// A new one with a name and the least it needs: a place to start and the two ways to end.
export const emptyPipe = (name: string): Pipeline => ({
  id: slug(name), name: oneLine(name), stages: [
    { id: "contacted", name: "Contacted", needs: [] },
    { id: "won", name: "Closed won", needs: [], closed: true, result: "won" },
    { id: "lost", name: "Closed lost", needs: ["lost_reason"], closed: true, result: "lost" },
  ],
});
// Where the stages of a pipeline that goes send their deals: the open ones to one stage, and the ones that ended to the same end.
export const movesTo = (from: Pipeline, to: Pipeline, stage = ""): Record<string, string> => {
  const of = (r?: Stage["result"]) => to.stages.find((s) => resultOf(s) === r)?.id ?? "";
  return Object.fromEntries(from.stages.map((s) => [s.id, resultOf(s) ? of(resultOf(s)) : stage || of()]));
};
export const removePipe = (d: Draft, id: string, to: string, stage = ""): Draft => {
  const all = pipesOf(d.config);
  const from = all.find((p) => p.id === id)!;
  const sent = movesTo(from, all.find((p) => p.id === to)!, stage);
  const moves = Object.fromEntries(Object.entries(d.moves ?? {}).map(([k, x]) => [k, sent[x] ?? x]));
  return { ...putPipes(d, all.filter((p) => p !== from)), moves: { ...moves, ...sent } };
};
// Why the deals of a pipeline cannot go to another one, or null. A partner that said yes is not a customer.
export const cannotGo = (from: Pipeline, to: Pipeline, deals: Row[]): string | null => {
  const won = from.stages.filter((s) => resultOf(s) === "won").map((s) => s.id);
  if ((from.customers !== false) === (to.customers !== false) || !deals.some((d) => won.includes(d.stage))) return null;
  return `${from.name} has deals that were won, and a win in ${to.name} is another thing. Send them to a pipeline that ends in the same, or keep this one.`;
};

// ---------- Stages ----------
export const resultOf = (s: Stage) => settled(s).result;
// A stage with some changes. The end of a closed one is written down, so changing what it needs never turns lost into won.
export const withStage = (s: Stage, changes: Omit<Partial<Stage>, "result"> & { result?: Stage["result"] | null }): Stage => {
  const result = "result" in changes ? changes.result ?? undefined : resultOf(s);
  const next = { ...s, ...changes } as Stage;
  delete next.closed;
  delete next.result;
  for (const k of ["quiet_days", "chance", "about", "proof", "then"] as const) if (next[k] === undefined || next[k] === "") delete next[k];
  const { id, name, about, proof, needs, ...rest } = next;
  return { id, name, ...(about && { about }), ...(proof && { proof }), needs: needs ?? [], ...(result && { closed: true, result }), ...rest };
};
const eachPipe = (d: Draft, f: (stages: Stage[]) => Stage[]) => putPipes(d, pipesOf(d.config).map((p) => ({ ...p, stages: f(p.stages) })));
export const setStage = (d: Draft, id: string, changes: Parameters<typeof withStage>[1]) => eachPipe(d, (all) => (all.some((s) => s.id === id) ? all.map((s) => (s.id === id ? withStage(s, changes) : s)) : all));
export const putStages = (d: Draft, pipeline: string, stages: Stage[]) => putPipes(d, pipesOf(d.config).map((p) => (p.id === pipeline ? { ...p, stages } : p)));
export const addStage = (d: Draft, name: string, result?: Stage["result"], pipeline = pipesOf(d.config)[0]?.id ?? ""): Draft => {
  const all = pipesOf(d.config).find((p) => p.id === pipeline)?.stages ?? [];
  const id = newId(name, [...stagesOf(d.config), ...retiredOf(d.config)].map((s) => s.id));
  const s = withStage({ id, name: oneLine(name), needs: result === "lost" ? ["lost_reason"] : [] }, { result });
  const at = result ? all.length : all.findIndex((x) => resultOf(x));
  if (!pipesOf(d.config).length) return putPipes(d, [{ id: "sales", name: "Sales", stages: [s] }]);
  return putStages(d, pipeline, insert(all, at < 0 ? all.length : at, s));
};
// Why a stage cannot go or change its end, or null: a pipeline needs somewhere to be open, to win and to lose.
export const lastOfItsKind = (c: Obj, id: string): string | null => {
  const all = pipeOf(c, id)?.stages ?? [];
  const s = all.find((x) => x.id === id);
  if (!s || all.some((x) => x.id !== id && resultOf(x) === resultOf(s))) return null;
  return `It is the only stage for the deals that are ${resultOf(s) ?? "open"}. Add another one first.`;
};
// The stage that a removed one points to when nobody says: the one of its kind before it, or the first one of its kind.
export const nearStage = (all: Stage[], id: string): string => {
  const i = all.findIndex((s) => s.id === id);
  const alike = all.filter((s) => s.id !== id && resultOf(s) === resultOf(all[i]));
  return (all.slice(0, i).filter((s) => alike.includes(s)).at(-1) ?? alike[0] ?? all.find((s) => s.id !== id))?.id ?? "";
};
export const removeStage = (d: Draft, id: string, to: string): Draft => {
  const moves = Object.fromEntries(Object.entries(d.moves ?? {}).map(([from, x]) => [from, x === id ? to : x]));
  return { ...eachPipe(d, (all) => all.filter((s) => s.id !== id)), moves: { ...moves, [id]: to } };
};
export const movedItem = <T,>(xs: T[], from: number, to: number): T[] => {
  if (from === to || !xs[from] || to < 0 || to >= xs.length) return xs;
  return insert(xs.filter((_, i) => i !== from), to, xs[from]);
};

// Another set of stages. A stage that is called the same goes on being the same one, and the others are new.
export const setAsStages = (c: Obj, set: Stage[], pipeline = pipesOf(c)[0]?.id ?? ""): Stage[] => {
  const now = pipesOf(c).find((p) => p.id === pipeline)?.stages ?? [];
  const taken = [...stagesOf(c), ...retiredOf(c)].map((s) => s.id);
  return set.map((s) => {
    const known = now.find((x) => noAccents(x.name) === noAccents(s.name) && resultOf(x) === resultOf(s));
    const id = known?.id ?? (taken.includes(s.id) ? newId(s.name, taken) : s.id);
    taken.push(id);
    return { ...s, id };
  });
};
// Where the deals of an old stage probably go in the new ones: the same name, the same end, or the same place on the way.
export const guessStage = (from: Stage[], to: Stage[], id: string): string => {
  const s = from.find((x) => x.id === id);
  if (!s) return "";
  const alike = to.filter((x) => resultOf(x) === resultOf(s));
  const twin = to.find((x) => x.id === id) ?? alike.find((x) => noAccents(x.name) === noAccents(s.name));
  if (twin || resultOf(s)) return (twin ?? alike[0])?.id ?? "";
  const open = from.filter((x) => !resultOf(x));
  const at = open.length > 1 ? open.indexOf(s) / (open.length - 1) : 0;
  return alike[Math.round(at * (alike.length - 1))]?.id ?? "";
};
export const withSet = (d: Draft, base: Obj, set: Stage[], moves: Record<string, string>, pipeline = pipesOf(base)[0]?.id ?? ""): Draft => {
  const next = setAsStages(base, set, pipeline);
  const before = pipesOf(base).find((p) => p.id === pipeline)?.stages ?? [];
  const gone = before.filter((s) => !next.some((x) => x.id === s.id));
  return { ...putStages(d, pipeline, next), moves: { ...d.moves, ...Object.fromEntries(gone.map((s) => [s.id, moves[s.id] || guessStage(before, next, s.id)])) } };
};

// ---------- People ----------
const idRow = (id: string) => (r: Row) => ["owner", "by", "paid_by", "approved_by"].some((k) => r[k] === id);
// The CRM comes with texts and with the tables of the company among its lists of rows, and a person can be in any of those rows.
export const isUsedPerson = (rows: Tables, id: string) => [...Object.values(rows), ...Object.values(rows.own ?? {})].some((rs) => Array.isArray(rs) && rs.some(idRow(id)));
const carriedBy = (c: Obj, id: string): [Table, (r: Row) => boolean, string, (t: Tables) => Row[]][] => {
  const closed = stagesOf(c).filter(resultOf).map((s) => s.id);
  return [
    [DEALS, (r) => r.owner === id && !closed.includes(r.stage), "deal", (t) => t.deals],
    [FOLLOW_UPS, (r) => r.owner === id && (r.status === "open" || r.status === "waiting"), "follow-up", (t) => t.followUps],
    [SUBSCRIPTIONS, (r) => r.owner === id && r.status === "active", "subscription", (t) => t.subscriptions],
  ];
};
export const carries = (c: Obj, rows: Tables, id: string): string[] =>
  carriedBy(c, id).map(([, test, word, of]) => [of(rows).filter(test).length, word] as const).filter(([n]) => n).map(([n, word]) => plural(n, word));

// ---------- Lists ----------
export const WORD_LISTS: Record<WordList, { t: string; table: Table; col: string; of: (t: Tables) => Row[]; what: string; view?: [string, string] }> = {
  company_types: { t: "Company types", table: COMPANIES, col: "type", of: (t) => t.companies, what: "company", view: ["/app/companies", "type"] },
  lost_reasons: { t: "Reasons for losing", table: DEALS, col: "lost_kind", of: (t) => t.deals, what: "deal" },
  expense_categories: { t: "Expense categories", table: EXPENSES, col: "category", of: (t) => t.expenses, what: "expense", view: ["/app/money", "cat"] },
};
const many = (what: string) => (what === "company" ? "companies" : `${what}s`);
// The words that were chosen, and the ones that the rows already use.
export const wordsOf = (c: Obj, rows: Tables, key: WordList): Word[] => {
  const { of, col } = WORD_LISTS[key];
  const chosen = list<string>(c, key);
  const out = new Map(chosen.map((w) => [w.trim().toLowerCase(), w]));
  for (const w of of(rows).map((r) => r[col]?.trim()).filter(Boolean).sort()) if (!out.has(w.toLowerCase())) out.set(w.toLowerCase(), w);
  return [...out.values()].map((w) => ({ was: w, now: w }));
};
const viewsWith = (rows: Tables, key: WordList, w: string) => {
  const v = WORD_LISTS[key].view;
  return v ? rows.views.filter((x) => paramOf(x.link, ...v) === w) : [];
};
const paramOf = (link: string, path: string, param: string) => {
  const [at, query = ""] = link.replace(/^#/, "").split("?");
  return at === path ? new URLSearchParams(query).get(param) : null;
};
export const wordUse = (rows: Tables, key: WordList, w: string) => {
  const { of, col, what } = WORD_LISTS[key];
  const n = of(rows).filter((r) => r[col] === w).length;
  const views = viewsWith(rows, key, w).length;
  return { n, views, says: and([...(n ? [plural(n, what, many(what))] : []), ...(views ? [plural(views, "saved view")] : [])]) };
};
export type IdList = "channels" | "kinds" | "fits";
export const ID_LISTS: Record<IdList, { t: string; col: string; of: (t: Tables) => Row[]; what: string }> = {
  channels: { t: "Channels", col: "channel", of: (t) => t.interactions, what: "contact" },
  kinds: { t: "Kinds of follow-up", col: "kind", of: (t) => t.followUps, what: "follow-up" },
  fits: { t: "Fit levels", col: "fit", of: (t) => t.companies, what: "company" },
};
export const idUse = (rows: Tables, key: IdList, id: string) => ID_LISTS[key].of(rows).filter((r) => r[ID_LISTS[key].col] === id).length;
export const isLocked = (key: IdList, id: string) => !!LOCKED[key]?.includes(id);

// ---------- Goal ----------
const SECTION = /^(##\s+(?:the\s+)?goal[^\n]*\n)([\s\S]*?)(?=\n#|$(?![\s\S]))/im;
const BOLD = /\*\*([\s\S]+?)\*\*/;
export const goalFrom = (text: string | null, counts: boolean): Goal => {
  const said = text?.match(SECTION)?.[2].match(BOLD)?.[1].replace(/\s+/g, " ").trim() ?? "";
  const [, sentence = "", now = ""] = said.match(/^([\s\S]*?)\s*(?:\btoday:\s*(\d[\d,]*)\.?)?$/i) ?? [];
  const m = sentence.match(/^(\d[\d,]*)\s+(.+?)\s+by\s+(.+?)\.?$/i);
  return { many: m?.[1] ?? "", what: m?.[2] ?? "", by: m?.[3] ?? "", now, free: m || !sentence ? "" : sentence, counts };
};
export const goalSentence = (g: Goal) => {
  const s = g.free.trim() || (g.many.trim() && g.what.trim() ? `${g.many.trim()} ${g.what.trim()}${g.by.trim() ? ` by ${g.by.trim()}` : ""}` : "");
  return s && `${s.replace(/\.$/, "")}.${!g.counts && g.now.trim() ? ` Today: ${g.now.trim()}.` : ""}`;
};
export const GOALS = "goals.md";
export const opGoal = (was: Goal, g: Goal, me: string): Op => ({
  path: GOALS,
  label: "settings: the goal",
  apply: (text) => {
    const said = `**${oneLine(goalSentence(g))}**`;
    if (text === null) return `${newFront("Goals", "Settings")}\n# Goals\n\n## The goal\n\n${said}\n`;
    if (!same({ ...goalFrom(text, false), counts: false }, { ...was, counts: false }) && !same(goalFrom(text, false), { ...g, counts: false })) throw new Conflict("Somebody else changed the goal while you were here. Nothing was saved. Look at it again.");
    const section = text.match(SECTION);
    if (!section) return stampFront(`${text.trimEnd()}\n\n## The goal\n\n${said}\n`, me);
    const [whole, head, body] = section;
    const next = BOLD.test(body) ? body.replace(BOLD, () => said) : `\n${said}\n${/^\s*Unknown\./.test(body) ? "" : body}`;
    return stampFront(text.replace(whole, () => head + next), me);
  },
});

// ---------- Rules for messages ----------
const escaped = (w: string) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
export const patternOf = (words: string[]) => `(?<!\\w)(${words.filter((w) => w.trim()).map(escaped).join("|")})(?!\\w)`;
export const ruleName = (r: Rule) => human(r.id.replace(/-/g, "_")).replace(/^./, (x) => x.toUpperCase());

// ---------- Sidebar ----------
export const SIDEBAR: [string, string][] = [
  ["pipeline", "Pipeline"], ["campaigns", "Campaigns"], ["companies", "Companies"], ["people", "People"], ["messages", "Messages"], ["gtm", "Go to market"], ["numbers", "Numbers"], ["learnings", "Learnings"], ["ways", "Ways of working"], ["money", "Money"],
  ["documents", "Documents"], ["meetings", "Meetings"], ["decisions", "Decisions"], ["graph", "Graph"], ["state", "State of the company"], ["routines", "Routines"], ["tools", "Tools"], ["changes", "Changes"],
];

// ---------- Rows ----------
// Changes every row that passes a test in the newest text, and can take back exactly the ones it changed.
const opRows = (t: Table, change: (r: Row) => Row | null, label: string): { op: Op; undo: Op } => {
  let done: { id: string; was: Row; now: Row }[] = [];
  const over = (text: string, f: (r: Row) => Row | null) => {
    const r = splitRecords(text);
    const cells = r.records.map((x) => (x.trim() ? f(parseRecord(r.header, x)) : null));
    const written = Object.fromEntries(cells.flatMap((c) => Object.entries(c ?? {}).filter(([, v]) => v)));
    const cols = grow(t, r, r.header.split(","), written);
    r.records = r.records.map((x, i) => (cells[i] ? serializeRow(cols, { ...parseRecord(r.header, x), ...cells[i] }, r.nl) : x));
    return joinRecords(r);
  };
  return {
    op: {
      path: t.path,
      label,
      apply: (text) => {
        done = [];
        return over(text ?? "", (r) => {
          const now = change(r);
          if (now) done.push({ id: r[t.cols[0]], now, was: Object.fromEntries(Object.keys(now).map((k) => [k, r[k] ?? ""])) });
          return now;
        });
      },
    },
    undo: {
      path: t.path,
      label: `undo, ${label}`,
      apply: (text) =>
        over(text ?? "", (r) => {
          const hit = done.find((x) => x.id === r[t.cols[0]]);
          return hit && Object.entries(hit.now).every(([k, v]) => (r[k] ?? "") === v) ? hit.was : null;
        }),
    },
  };
};
// What follows for a deal when its stage goes away, the same as when it is moved by hand (lib/crm/closing.ts). The new stage can be
// one that is not saved yet, so this looks at the draft.
const afterStage = (r: Row, from: Stage, to: Stage): Row => {
  const [was, now] = [resultOf(from), resultOf(to)];
  if (was === now) return {};
  const none = { closed: "", lost_from: "", lost_kind: "", lost_reason: "" };
  if (!now) return none;
  const next = Object.fromEntries(["their_move", "next_step", "next_date"].filter((c) => !to.needs?.includes(c)).map((c) => [c, ""]));
  return { ...(now === "won" && none), ...(!was && next), closed: was ? r.closed ?? "" : today(), ...(now === "lost" && { lost_from: was ? "" : from.id }) };
};
const opWhere = (t: Table, test: (r: Row) => boolean, changes: Row, label: string) => opRows(t, (r) => (test(r) ? changes : null), label);
// One more column at the end of a table, empty in every row. If it is there already, it is used as it is.
export const opAddColumn = (t: Table, col: string, label: string): Op => ({
  path: t.path,
  label,
  apply: (text) => {
    const r = splitRecords(text ?? `${t.cols.join(",")}\n`);
    if (r.header.split(",").includes(col)) return text ?? "";
    return joinRecords({ ...r, header: `${r.header},${col}`, records: r.records.map((x) => (x.trim() ? `${x},` : x)) });
  },
});
const opViewLinks = (key: WordList, from: string, to: string, label: string) =>
  opRows(VIEWS, (v) => {
    const [path, param] = WORD_LISTS[key].view!;
    if (paramOf(v.link ?? "", path, param) !== from) return null;
    const [at, query] = v.link.split("?");
    const q = new URLSearchParams(query);
    q.set(param, to);
    return { link: `${at}?${q}` };
  }, label);

// ---------- From a draft to what is saved ----------
const PROPS: Record<string, string> = { result: "how it ends", closed: "how it ends", quiet_days: "the days until quiet", chance: "the chance of winning", proof: "what they did to get there", about: "what it means", customers: "if a win is a customer", written: "if it is written", met: "if you meet", email: "the email", role: "what they do", github: "the GitHub account", color: "the colour", options: "the list", ask: "when it is asked for", type: "the type" };
type Item = { id: string; name: string; off?: boolean; left?: string };
const itemWords = (before: Item[], after: Item[], what: string, removed: (x: Item) => string | null): string[] => {
  const out: string[] = [];
  for (const x of before) if (!after.some((y) => y.id === x.id)) out.push(removed(x) ?? `Remove ${x.name}`);
  for (const x of after) {
    const was = before.find((y) => y.id === x.id);
    if (!was) {
      out.push(`Add ${x.name}${what === "stages" || what === "people" ? "" : ` to ${what}`}`);
      continue;
    }
    if (was.name !== x.name) out.push(`Rename ${was.name} to ${x.name || "nothing"}`);
    if (!was.off && x.off) out.push(`Stop using ${x.name}`);
    if (was.off && !x.off) out.push(`Use ${x.name} again`);
    const props = [...new Set(Object.keys({ ...was, ...x }).filter((k) => PROPS[k] && !same((was as unknown as Obj)[k], (x as unknown as Obj)[k])).map((k) => PROPS[k]))];
    if (props.length) out.push(`${x.name}: change ${and(props)}`);
  }
  const both = (xs: Item[], ys: Item[]) => xs.filter((x) => ys.some((y) => y.id === x.id)).map((x) => x.id);
  if (!same(both(before, after), both(after, before))) out.push(`Change the order of the ${what}`);
  return out;
};
// The configuration that is written: with the stages that were removed, and the lists of words as they stay.
export const finalConfig = (base: Draft, value: Draft, day: string): Obj => {
  let d = value;
  const before = stagesOf(base.config);
  const live = stagesOf(d.config);
  const gone = before.filter((s) => !live.some((x) => x.id === s.id));
  if (gone.length) {
    const stages = [...retiredOf(d.config), ...gone.map((s) => ({ id: s.id, name: s.name, moved_to: value.moves?.[s.id] || nearStage(pipeOf(base.config, s.id)!.stages, s.id), on: day }))];
    d = put(d, "retired", { ...(isObj(d.config.retired) ? d.config.retired : {}), stages });
  }
  for (const [key, words] of Object.entries(value.words ?? {}) as [WordList, Word[]][]) {
    if (same(words, base.words?.[key])) continue;
    const seen = new Map(words.map((w) => oneLine(w.now)).filter(Boolean).map((w) => [w.toLowerCase(), w]));
    d = put(d, key, seen.size ? [...seen.values()] : undefined);
  }
  return d.config;
};

export const planOf = (base: Draft, value: Draft, x: Context): Plan => {
  const { rows } = x;
  const p: Plan = { says: [], notes: [], wrong: [], ops: [], undo: [] };
  const b = base.config;
  const v = finalConfig(base, value, x.day);
  const moved: { op: Op; undo: Op }[] = [];
  const label = () => `settings: ${p.says.join("; ")}`.slice(0, 200);
  const changedKey = (k: string) => !same(b[k], v[k]);

  // Company
  if (changedKey("company")) p.says.push(`The company is called ${String(v.company ?? "")}`);
  if (changedKey("what")) p.says.push("Change what you do");
  if (changedKey("currency")) p.says.push(`Currency: ${String(b.currency ?? DEFAULTS.currency)} to ${String(v.currency ?? DEFAULTS.currency)}`);
  if (changedKey("timezone")) p.says.push(v.timezone ? `Time zone: ${String(v.timezone)}` : "Use the time zone of each computer");
  if (changedKey("language")) p.says.push(`The team reads and writes in ${languageName(String(v.language || "en"))}`);
  if (changedKey("transcribe")) p.says.push(v.transcribe ? `Recordings become text ${v.transcribe === "computer" ? "on your computer" : "with ElevenLabs"}` : "Each person chooses how a recording becomes text");
  if (changedKey("logo") || (v.logo && value.logo !== base.logo)) p.says.push(v.logo ? "Change the logo" : "Remove the logo");

  // Pipeline
  if (changedKey("quiet_days")) p.says.push(`Quiet after ${plural(Number(v.quiet_days ?? DEFAULTS.quiet_days), "day")}`);
  const was = stagesOf(b);
  const now = stagesOf(v);
  const nameOf = (id: string) => now.find((s) => s.id === id)?.name ?? was.find((s) => s.id === id)?.name ?? id;
  const [oldPipes, pipes] = [pipesOf(b), pipesOf(v)];
  const target = (id: string) => retiredOf(v).find((s) => s.id === id)?.moved_to ?? "";
  if (!same(oldPipes, pipes)) {
    // Somebody who adds the first stage has not thought of pipelines yet.
    const before = oldPipes.length || v.pipelines ? oldPipes : pipes.map((y) => ({ ...y, stages: [] }));
    p.says.push(...itemWords(before, pipes, "pipelines", (o) => {
      const held = rows.deals.filter((d) => (o as Pipeline).stages.some((s) => s.id === d.stage)).length;
      const to = pipeOf(v, target((o as Pipeline).stages.find((s) => !resultOf(s))?.id ?? ""));
      return held && to ? `Remove ${o.name} and move ${held === 1 ? "its deal" : `its ${held} deals`} to ${to.name}` : `Remove ${o.name}`;
    }).map((s) => s.replace(/^(Add .*) to pipelines$/, "$1, a pipeline")));
    // With several, a stage says which one it is of: two of them can have a Proposal.
    const many = oldPipes.length > 1 || pipes.length > 1;
    for (const y of pipes) {
      const old = before.find((z) => z.id === y.id);
      if (old) p.says.push(...itemWords(old.stages, y.stages, "stages", (s) => {
        const n = rows.deals.filter((d) => d.stage === s.id).length;
        return n ? `Remove ${s.name} and move ${n === 1 ? "its deal" : `its ${n} deals`} to ${nameOf(target(s.id))}` : `Remove ${s.name}`;
      }).map((s) => (many ? `${y.name}: ${s.replace(/^./, (l) => l.toLowerCase())}` : s)));
    }
    for (const s of was.filter((s) => !now.some((y) => y.id === s.id))) {
      const to = now.find((y) => y.id === target(s.id));
      if (!to) {
        p.wrong.push(`Say where the deals of ${s.name} go.`);
        continue;
      }
      const [from, place] = [pipeOf(b, s.id)!, pipeOf(v, to.id)!];
      const stays = cannotGo(from, place, rows.deals.filter((r) => r.stage === s.id && resultOf(s) === "won"));
      if (stays && !p.wrong.includes(stays)) p.wrong.push(stays);
      moved.push(opRows(DEALS, (r) => (r.stage === s.id ? { stage: to.id, ...(from.id !== place.id && { pipeline: place.id }), ...afterStage(r, s, to) } : null), "settings"));
    }
    // What a stage starts to need does not move or lock the deals that are already there.
    for (const s of now) {
      const old = was.find((y) => y.id === s.id);
      if (old && !same(old.needs, s.needs)) p.says.push(`${s.name} needs ${s.needs.length ? and(s.needs.map((n) => fieldWordIn(v, n))) : "nothing"}`);
      const more = old ? s.needs.filter((n) => !(old.needs ?? []).includes(n)) : [];
      const without = rows.deals.filter((d) => d.stage === s.id && more.some((n) => !d[n]?.trim()));
      if (without.length) p.notes.push(`${plural(without.length, "deal")} in ${s.name} ${without.length === 1 ? "does" : "do"} not have this yet: ${and(more.map((n) => fieldWordIn(v, n)))}. ${without.length === 1 ? "It stays where it is and shows" : "They stay where they are and show"} as incomplete.`);
      const held = old && resultOf(old) !== resultOf(s) ? rows.deals.filter((d) => d.stage === s.id).length : 0;
      if (held) p.notes.push(`${plural(held, "deal")} in ${s.name} will count as ${resultOf(s) ?? "open"} from now on.`);
    }
  }

  // People
  const team = peopleOf(b);
  if (!same(b.people, v.people)) {
    p.says.push(...itemWords(team, peopleOf(v), "people", () => null));
    for (const y of peopleOf(v)) {
      const old = team.find((z) => z.id === y.id);
      if (old?.left && !y.left) p.says.push(`${y.name} is back`);
      if (!y.left || old?.left) continue;
      const has = carries(b, rows, y.id);
      const to = peopleOf(v).find((z) => z.id === value.hands?.[y.id] && !z.left);
      p.says.push(`${y.name} has left${has.length && to ? `, and ${to.name} takes ${and(has)}` : ""}`);
      if (!to) {
        if (has.length) p.wrong.push(`Say who takes what ${y.name} carries: ${and(has)}.`);
        continue;
      }
      for (const [table, test] of carriedBy(b, y.id)) if (x.has(table.path)) moved.push(opWhere(table, test, { owner: to.id }, "settings"));
    }
  }

  // Lists
  for (const key of Object.keys(ID_LISTS) as IdList[]) {
    if (changedKey(key)) p.says.push(...itemWords(list<Item>(b, key), list<Item>(v, key), ID_LISTS[key].t.toLowerCase(), () => null));
  }
  for (const key of Object.keys(WORD_LISTS) as WordList[]) {
    const old = base.words?.[key];
    const words = value.words?.[key];
    if (!old || !words || same(old, words)) continue;
    const { table, col, t } = WORD_LISTS[key];
    for (const w of old) if (!words.some((y) => y.was === w.was)) p.says.push(`Remove ${w.now}`);
    for (const w of words) {
      const to = oneLine(w.now);
      if (!to) p.wrong.push(`${t}: one of them is empty.`);
      else if (w.was === null) p.says.push(`Add ${to} to ${t.toLowerCase()}`);
      else if (w.was !== to) {
        const use = wordUse(rows, key, w.was);
        const joins = words.find((y) => y !== w && oneLine(y.now).toLowerCase() === to.toLowerCase());
        const final = joins ? oneLine(joins.now) : to;
        p.says.push(`${joins ? `Join ${w.was} to ${final}` : `Rename ${w.was} to ${to}`}${use.says ? `, in ${use.says}` : ""}`);
        // A word that two rows of the page have in common is written the same in both.
        if (x.has(table.path)) moved.push(opWhere(table, (r) => r[col] === w.was, { [col]: final }, "settings"));
        // A deal that was lost with one click has the same word as its reason.
        if (key === "lost_reasons" && x.has(table.path)) moved.push(opWhere(table, (r) => r.lost_reason === w.was, { lost_reason: final }, "settings"));
        if (WORD_LISTS[key].view && x.has(VIEWS.path)) moved.push(opViewLinks(key, w.was, final, "settings"));
      }
    }
    const order = (xs: Word[], ys: Word[]) => xs.map((w) => w.was).filter((w) => w !== null && ys.some((y) => y.was === w));
    if (!same(order(old, words), order(words, old))) p.says.push(`Change the order of the ${t.toLowerCase()}`);
  }

  // Campaigns
  if (changedKey("campaigns")) {
    const [old, own] = [campaignsIn(b), campaignsIn(v)];
    const words = (key: string, x: unknown) => (key === "stop_if" ? stopWords(String(x)) : String(x));
    for (const [key, t] of CAMPAIGN_LABELS) if (old[key] !== own[key] && (ownCampaigns(v)[key] === undefined || !wrongCampaign(key, ownCampaigns(v)[key]))) p.says.push(key === "stop_if" ? `${t} ${words(key, own[key])}` : `${t}: ${words(key, old[key])} to ${words(key, own[key])}`);
  }

  // Claude Code
  if (changedKey("mail")) {
    const [old, own] = [mailOf(b.mail), mailOf(v.mail)];
    if (old.send !== own.send) p.says.push(own.send === "after_yes" ? "Claude Code sends the emails that a person says yes to, one by one" : "A person sends every email by hand");
    if (old.morning !== own.morning) p.says.push(own.morning ? "Each one of the team gets their day by email" : "Nobody gets their day by email");
  }
  if (changedKey("saving")) {
    const [old, own] = [savingOf(b.saving), savingOf(v.saving)];
    if (old.how !== own.how) p.says.push(own.how === "pull_request" ? "Every save goes in with a pull request" : "Every save goes straight to main");
    if (!same(old.review, own.review)) p.says.push(own.review.length ? `Wait for a person before changing ${and(own.review)}` : "Nothing waits for a person");
  }

  // Go to market
  if (changedKey("gtm")) {
    const [old, own] = [gtmOf(b.gtm), gtmOf(v.gtm)];
    if (old.answered_by !== own.answered_by) p.says.push(own.answered_by ? `Whoever writes first is answered by ${nameIn(v, own.answered_by)}` : "Nobody in particular answers whoever writes first");
    if (old.answer_days !== own.answer_days) p.says.push(`Answer whoever writes first in ${own.answer_days} working ${own.answer_days === 1 ? "day" : "days"}`);
    if (!same(old.cost_categories, own.cost_categories)) p.says.push(own.cost_categories.length ? `Count ${and(own.cost_categories)} as the cost to win a customer` : "Count no expense as the cost to win a customer");
    if (old.margin !== own.margin) p.says.push(own.margin ? `Of 100 that they pay, ${own.margin} are left` : "The margin is not said");
  }

  // Your own fields
  const columns = { ...x.columns };
  for (const { id, table, t } of FIELD_TABLES) {
    const [old, own] = [fieldListOf(b, id), fieldListOf(v, id)];
    if (same(old, own)) continue;
    p.says.push(...itemWords(old, own, `fields of ${t.toLowerCase()}`, () => null).map((s) => s.replace(/^Stop using (.*)$/, "Take $1 off the screens")));
    for (const f of own) {
      if (columns[id].includes(f.id)) {
        // The column was already there, and what it says has to be of the type that was chosen.
        const off = rows[id].filter((r) => wrongType(f.type, r[f.id]?.trim())).length;
        if (off && !same(old.find((o) => o.id === f.id), f)) p.wrong.push(`${f.name}: ${plural(off, "row")} of ${table.path} ${off === 1 ? "says" : "say"} something that is not ${wrongType(f.type, "?") ?? "right"}. Correct ${off === 1 ? "it" : "them"} first, or choose Text.`);
        continue;
      }
      columns[id] = [...columns[id], f.id];
      p.ops.push(opAddColumn(table, f.id, "settings"));
    }
  }

  // Sidebar
  const names = new Map(SIDEBAR);
  const [hid, hide] = [hiddenOf(b), hiddenOf(v)];
  for (const i of hide) if (!hid.includes(i)) p.says.push(`Hide ${names.get(i) ?? i}`);
  for (const i of hid) if (!hide.includes(i)) p.says.push(`Show ${names.get(i) ?? i}`);

  // Goal
  if (value.goal && base.goal && !same(value.goal, base.goal)) {
    const said = goalSentence(value.goal);
    if (!said) p.wrong.push("Say how many and of what, or write the goal in one sentence.");
    else if (said !== goalSentence(base.goal)) {
      p.says.push(`The goal: ${said}`);
      p.ops.push(opGoal(base.goal, value.goal, x.me));
      if (goalSentence(base.goal)) p.undo.push(opGoal(value.goal, base.goal, x.me));
    }
  }
  if (changedKey("goal_counts")) p.says.push(v.goal_counts === "won" ? "Count the deals that are won" : "Somebody writes how far you are");

  // The file of the configuration goes last, and what it leaves has to pass every check.
  const wantsLogo = value.logo !== undefined && value.logo !== base.logo && typeof v.logo === "string";
  const check = (c: Json) => configProblems(c as Obj, columns, (path) => x.has(path) || (wantsLogo && path === v.logo));
  p.wrong.push(...check(v).filter((w) => !check(b).includes(w)).map((w) => w.replace(/^brain\.json, [^:]+: /, "").replace(/^(\w+)(?= has to be)/, (key) => CAMPAIGN_LABELS.find(([k]) => k === key)?.[1].concat(": it") ?? key).replace(/^./, (c) => c.toUpperCase()) + "."));
  if (wantsLogo) {
    p.ops.push({ path: v.logo as string, label: "settings", apply: () => value.logo! });
    if (base.logo) p.undo.push({ path: v.logo as string, label: "undo the settings", apply: () => base.logo! });
  }
  if (moved.length) {
    p.ops.push(...moved.map((m) => m.op));
    p.undo.push(...moved.map((m) => m.undo).reverse());
  }
  if (!same(b, v)) {
    p.ops.push(opJson(CONFIG_PATH, b, v, "settings", check));
    p.undo.push(opJson(CONFIG_PATH, v, b, "undo the settings", check));
  }

  // Rules for messages
  if (value.rules && base.rules && !same(value.rules, base.rules)) {
    for (const r of base.rules) if (!value.rules.some((y) => y.id === r.id)) p.says.push(`Remove the rule "${ruleName(r)}"`);
    for (const r of value.rules) {
      const old = base.rules.find((y) => y.id === r.id);
      if (!old) p.says.push(`Add the rule "${ruleName(r)}"`);
      else if (!!old.off !== !!r.off) p.says.push(`Turn ${r.off ? "off" : "on"} "${ruleName(r)}"`);
      if (old && !same({ ...old, off: 0 }, { ...r, off: 0 })) p.says.push(old.level !== r.level ? `"${ruleName(r)}" ${r.level === "block" ? "stops the message" : "only warns"}` : `Change "${ruleName(r)}"`);
      if (!r.why.trim()) p.wrong.push(`Say why "${ruleName(r)}" is a rule. The one who writes reads it.`);
    }
    const [from, to] = [base.rules, value.rules] as unknown as Json[];
    p.ops.push(opJson(GUARD_PATH, from, to, "settings"));
    p.undo.push(opJson(GUARD_PATH, to, from, "undo the settings"));
  }

  // Views
  if (value.views && base.views && !same(value.views, base.views)) {
    const left = value.views;
    for (const w of base.views) {
      const y = left.find((z) => z.view_id === w.view_id);
      if (!y) {
        p.says.push(`Remove the view ${w.name}`);
        p.ops.push(opRemove(VIEWS, w.view_id, "settings"));
        p.undo.push(opPutBack(VIEWS, w, "undo the settings"));
        continue;
      }
      if (!y.name.trim()) p.wrong.push("A view has no name.");
      if (y.name !== w.name) p.says.push(`Rename the view ${w.name} to ${y.name}`);
      if (y.owner !== w.owner) p.says.push(`${y.name} is ${y.owner ? "only yours" : "for everybody"}`);
      const changes = { name: oneLine(y.name), owner: y.owner };
      if (y.name !== w.name || y.owner !== w.owner) {
        p.ops.push(opEdit(VIEWS, w, changes, "settings"));
        p.undo.unshift(opEdit(VIEWS, { ...w, ...changes }, { name: w.name, owner: w.owner }, "undo the settings"));
      }
    }
    const order = base.views.filter((w) => left.some((z) => z.view_id === w.view_id)).map((w) => w.view_id);
    if (!same(order, left.map((z) => z.view_id))) {
      p.says.push("Change the order of the views");
      p.ops.push(opAddColumn(VIEWS, "position", "settings"), opPositions(left.map((z) => z.view_id)));
      p.undo.unshift(opPositions(order));
    }
  }
  const says = label();
  p.ops = p.ops.map((o) => ({ ...o, label: says }));
  return p;
};
const opPositions = (ids: string[]): Op => ({
  path: VIEWS.path,
  label: "order of the views",
  apply: (text) => {
    const r = splitRecords(text ?? "");
    const cols = r.header.split(",");
    r.records = r.records.map((rec) => {
      const i = ids.indexOf(idOf(rec));
      return i < 0 ? rec : serializeRow(cols, { ...parseRecord(r.header, rec), position: String(i + 1) }, r.nl);
    });
    return joinRecords(r);
  },
});
// The name of a column in the middle of a sentence, with the fields of the configuration that is being written.
export const fieldWordIn = (c: Obj, col: string) => FIELDS[col]?.toLowerCase() ?? fieldListOf(c, "deals").find((f) => f.id === col)?.name ?? human(col);
