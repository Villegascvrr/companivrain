import definitions from "../../../../scripts/data/gtm.json";
import { config } from "../brain/config";
import { parseRows, type Row } from "../tables/csv";
import { addDays, daysBetween, isDate, isWeekend, today } from "../text/dates";
import { goingOf, isBought, isLost, isOpenDeal, isWon, openStages, pipelineId, salesOf as sales, stageText, standsFor, total } from "../crm/deals";
import { splitFront } from "../docs/docs";
import { MARKET, marketOf, type World } from "./market";
import { ENOUGH, median, rate } from "./metrics";
import { tokens } from "../crm/names";
import { BUYERS, EXPERIMENTS, FACTS, FORECASTS } from "../tables/tables";

// Go to market in one place. scripts/gtm.py counts the same from the same scripts/data/gtm.json, and web/tests/gtm.test.ts compares the two.

export type Check = { need: string; said?: string; goal?: boolean; profile?: boolean; setting?: string; only?: string; table?: string; under?: string; file?: string; rows?: number };
export type Step = { id: string; name: string; does: string; fill: string; say: string[]; skills: string[]; pages: string[]; checks: Check[]; lacks: string[]; now: string; state: "there" | "half" | "missing" };
export type Definition = { id: string; name: string; exactly: string; hides: string; enough: number };
export type Counted = { value: number | null; n: number; says: string };
export type Bet = { bet: string; starts: string; right: string; stop: string; by: string; owner: string; state: "right" | "wrong" | "stop" | "open" | "later" | "unclear"; says: string };
export type Read = (path: string) => string;

const steps = definitions.steps as Omit<Step, "lacks" | "now" | "state">[];
export const NUMBERS = definitions.numbers as Definition[];
export const PLAN = "playbooks/plan.md";
export const POSITION = "playbooks/positioning.md";
const GOALS = "goals.md";
const CRM = { companies: "crm/companies.csv", people: "crm/people.csv", deals: "crm/deals.csv", log: "crm/interactions.csv", moves: "crm/stage-history.csv", sources: "crm/sources.csv", buyers: BUYERS.path, tests: EXPERIMENTS.path, forecasts: FORECASTS.path };
const NEGOTIATION = "playbooks/negotiation.md";
const EXPENSES = "money/expenses.csv";
const NEVER = "crm/do-not-contact.csv";
// Every file that the screen looks at. The queues of the campaigns come apart, because their names are not known.
export const FILES = [...new Set([GOALS, PLAN, POSITION, NEGOTIATION, EXPENSES, MARKET, FACTS.path, NEVER, ...Object.values(CRM), ...steps.flatMap((s) => s.checks.map((c) => c.said ?? c.table ?? c.file ?? GOALS))])];

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
// Python rounds a half to the even one, and a number that is said in two places has to be the same.
const whole = (x: number) => (Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x));
const amount = (x: number) => whole(x).toLocaleString("en-US");
const short = (x: number) => String(Number(x.toPrecision(6)));
const values = (rows: Row[]) => rows.map((d) => Number(d.value_eur) || 0);
export const shown = (k: number, n: number) => {
  const r = rate(k, n);
  return `${k} of ${n}, ${whole(100 * r.p!)}% (${whole(100 * r.low!)} to ${whole(100 * r.high!)})`;
};

// The rows of the first table under a heading. `heading` is the start of it, and a title with no table is passed over (proof.py).
const cells = (line: string) => line.trim().replace(/^\|+|\|+$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
export const tableOf = (text: string, heading: string): string[][] => {
  for (const part of text.matchAll(new RegExp(`^#+ +${heading}[^\\n]*\\n([\\s\\S]*?)(?=^#+ |$(?![\\s\\S]))`, "gim"))) {
    const rows = part[1].split("\n").filter((l) => l.trimStart().startsWith("|")).map(cells);
    if (rows.length > 2) return rows.slice(2).filter((r) => r.some(Boolean));
  }
  return [];
};

// ---------- The tables, once ----------
export type Brain = { read: Read; companies: Row[]; people: Row[]; deals: Row[]; log: Row[]; moves: Row[]; sources: Row[]; expenses: Row[]; buyers: Row[]; tests: Row[]; forecasts: Row[]; queues: Row[][]; sent: Row[]; world: World };
/** Where the messages of a campaign are kept as they went out, beside its queue. */
export const sentOf = (queue: string) => queue.replace(/queue\.csv$/, "sent.csv");
export const brainOf = (read: Read, queues: string[]): Brain => {
  const rows = (path: string) => parseRows(read(path));
  const [companies, people, deals, log] = [CRM.companies, CRM.people, CRM.deals, CRM.log].map(rows);
  const world = marketOf({ companies, people, deals, interactions: log, facts: rows(FACTS.path), never: rows(NEVER), market: read(MARKET) }, today());
  return { read, world, companies, people, deals, log, moves: rows(CRM.moves), sources: rows(CRM.sources), expenses: rows(EXPENSES), buyers: rows(CRM.buyers), tests: rows(CRM.tests), forecasts: rows(CRM.forecasts), queues: queues.map(rows), sent: queues.map(sentOf).flatMap(rows) };
};
const byDate = (id: string) => (a: Row, b: Row) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a[id] < b[id] ? -1 : a[id] > b[id] ? 1 : 0);

// The customers we have, the oldest first, each with what they bought. One that left has `ended` in its deals, and a partner who
// says yes is not one.
export const customersOf = (b: Brain): [Row, Row[]][] => {
  const live = b.deals.filter((d) => isBought(d) && !d.ended);
  const when = (d: Row) => d.closed || d.opened;
  const ids = [...new Set([...live].sort((x, y) => (when(x) < when(y) ? -1 : when(x) > when(y) ? 1 : 0)).map((d) => d.company_id))];
  return ids.flatMap((i) => { const c = b.companies.find((x) => x.company_id === i); return c ? [[c, live.filter((d) => d.company_id === i)] as [Row, Row[]]] : []; });
};

// ---------- The goal ----------
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const two = (n: number) => String(n).padStart(2, "0");
// The day that a sentence says: 2027-06-30, 30 June 2027, June 30, or June (its last day). Without a year, the next one.
export const aDay = (text: string, now: string): string | null => {
  const written = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (written && isDate(written[1])) return written[1];
  const names = MONTHS.join("|");
  for (const rule of [`\\b(?<d>\\d{1,2})(?:st|nd|rd|th)?(?: of)? (?<m>${names})[a-z]*\\.?(?:,? (?<y>\\d{4}))?`, `\\b(?<m>${names})[a-z]*\\.? (?<d>\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (?<y>\\d{4}))?`, `\\b(?<m>${names})[a-z]*\\.?(?<d>)(?:,? (?<y>\\d{4}))?`])
    for (const m of text.matchAll(new RegExp(rule, "gi"))) {
      const month = MONTHS.indexOf(m.groups!.m.toLowerCase()) + 1;
      const year = Number(now.slice(0, 4));
      for (const y of m.groups!.y ? [Number(m.groups!.y)] : [year, year + 1]) {
        const day = m.groups!.d ? `${y}-${two(month)}-${two(Number(m.groups!.d))}` : addDays(month === 12 ? `${y + 1}-01-01` : `${y}-${two(month + 1)}-01`, -1);
        if (!isDate(day)) break;
        if (m.groups!.y || day >= now) return day;
      }
    }
  return null;
};
export type Goal = { text: string; target: number; now: number; by: string | null };
export const goalIn = (b: Brain): Goal | null => {
  const said = splitFront(b.read(GOALS)).body.match(/^##\s+(?:the\s+)?goal\s*\n+([\s\S]*?)(?=\n#|$(?![\s\S]))/im)?.[1];
  const bold = said?.match(/\*\*([\s\S]+?)\*\*/)?.[1];
  if (!bold) return null;
  const text = bold.replace(/\s*\btoday:[\s\S]*$/i, "").trim().replace(/\s+/g, " ");
  const number = text.match(/\d[\d.,]*\d|\d/)?.[0];
  if (!number) return null;
  return { text, target: Number(number.replace(/[.,](?=\d{3}\b)/g, "").split(/[.,]/)[0]), now: customersOf(b).length, by: aDay(text, today()) };
};
const salesOf = (b: Brain) => sales(b.deals);
const talking = (b: Brain) => goingOf(b.deals);
const ended = (b: Brain) => salesOf(b).filter((d) => !isOpenDeal(d));
const cycles = (b: Brain) => salesOf(b).filter((d) => isWon(d) && isDate(d.closed) && isDate(d.opened)).map((d) => daysBetween(d.opened, d.closed));
const need = (n: number, share: number) => (share ? Math.ceil(Number((n / share).toFixed(6))) : null);

// `open` are the deals where they have talked to us, and `first` the open ones that are still in the first stage.
export type Sum = Goal & {
  missing: number; days: number | null; won: number; ended: number; open: number; first: number; arrived: number; answered: number; interested: number; recent: number;
  rate?: number; low?: number; high?: number; deals?: number | null; fewest?: number | null; most?: number | null; give?: number; give_low?: number; give_high?: number;
  cycle?: number; quickest?: number; slowest?: number; last_day?: string;
};
// The messages to people who did not know us that arrived, apart by one rule, the one of with_time in scripts/common.py: a row counts
// when its first message went out long enough ago, whether they answered or not. Or the ones who answer at once would push the rate up.
const withTime = (b: Brain): { counted: Row[]; recent: Row[] } => {
  const old = addDays(today(), -Number(config().campaigns.silence_days)), first = new Map<string, string>();
  for (const m of b.sent) if (!first.has(m.queue_id) || m.date < first.get(m.queue_id)!) first.set(m.queue_id, m.date);
  const there = b.queues.flat().filter((r) => r.sent_at && r.status !== "bounced");
  const had = (r: Row) => r.sent_at.slice(0, 10) <= old || (first.get(r.queue_id) ?? "9") <= old;
  return { counted: there.filter(had), recent: there.filter((r) => !had(r)) };
};
// From the goal back to the deals and the messages it takes, with the rates of this company.
export const arithmeticOf = (b: Brain): Sum | null => {
  const g = goalIn(b);
  if (!g) return null;
  const done = ended(b);
  const [k, n, open, missing] = [done.filter(isWon).length, done.length, talking(b).length, Math.max(0, g.target - g.now)];
  const { counted: cold, recent } = withTime(b);
  const out: Sum = { ...g, missing, days: g.by ? daysBetween(today(), g.by) : null, won: k, ended: n, open, first: salesOf(b).filter(isOpenDeal).length - open, arrived: cold.length, answered: cold.filter((r) => r.status === "replied").length, interested: cold.filter((r) => r.outcome === "interested").length, recent: recent.length };
  if (n && k) {
    const r = rate(k, n);
    Object.assign(out, { rate: k / n, low: r.low, high: r.high, deals: need(missing, k / n), fewest: need(missing, r.high!), most: need(missing, r.low!), give: whole((open * k) / n), give_low: Math.floor(open * r.low!), give_high: Math.ceil(open * r.high!) });
  }
  const days = cycles(b);
  if (days.length) {
    Object.assign(out, { cycle: median(days), quickest: Math.min(...days), slowest: Math.max(...days) });
    if (g.by) out.last_day = addDays(g.by, -Math.ceil(out.cycle!));
  }
  return out;
};

// ---------- The bets ----------
const RULE = /^(?<what>opened|reached (?<stage>[\w-]+)|lost|spent)(?<by>(?: \w+=[^=<>]+?)*)(?: since (?<since>\d{4}-\d{2}-\d{2}))? (?<op>>=|<=) (?<n>\d+)$/;
const KEYS = ["country", "type", "source", "channel", "fit", "owner", "category"];
const matches = (words: string, text: string) => words.split(";").some((w) => tokens(w).length > 0 && ` ${tokens(text).join(" ")} `.includes(` ${tokens(w).join(" ")} `));

const aboutCompanies = (b: Brain) => {
  const first = new Map<string, string>();
  for (const i of [...b.log].sort(byDate("interaction_id"))) if (i.direction !== "draft" && !first.has(i.company_id)) first.set(i.company_id, i.channel);
  return new Map(b.companies.map((c) => [c.company_id, { country: c.country, type: c.type, fit: hasProfile(b) ? b.world.tier(c) : c.fit, channel: first.get(c.company_id) ?? "", source: b.sources.find((p) => p.match && matches(p.match, c.source))?.name ?? "" } as Row]));
};
const fits = (d: Row, wanted: Row, known: Map<string, Row>) => {
  const about: Row = { ...known.get(d.company_id), owner: d.owner };
  return Object.entries(wanted).every(([k, v]) => v.split("|").some((x) => plain(x.trim()) === plain(about[k] ?? "")));
};
// Where a stage is on the way of its own pipeline. The won ones are at the end, and the lost ones nowhere.
const place = (id: string) => {
  const s = standsFor(id);
  return s?.result === "won" ? 999 : openStages(s?.pipeline).findIndex((x) => x === s);
};

// "lost country=France >= 2" as somebody would say it. What is not a rule stays as it was written.
export const inWords = (rule: string): string => {
  const m = rule.trim().match(RULE)?.groups;
  if (!m) return rule;
  const of = (m.by.match(/\w+=[^=<>]+?(?= \w+=|$)/g) ?? []).map((p) => p.slice(p.indexOf("=") + 1).replaceAll("|", " or ")).join(", ");
  const what = m.what === "spent" ? "spent" : m.what === "opened" ? "deals opened" : m.what === "lost" ? "deals lost" : `deals that got to ${stageText(m.stage)}`;
  return `${m.n} ${m.op === ">=" ? "or more" : "or fewer"} ${what}${of ? `, ${of}` : ""}${m.since ? `, since ${m.since}` : ""}`;
};
// How many, and if the sentence holds. Null when nobody can count it.
export const measure = (b: Brain, rule: string, since: string, until: string): [number, boolean] | null => {
  const m = rule.trim().replace(/^`+|`+$/g, "").match(RULE)?.groups;
  if (!m) return null;
  const wanted: Row = Object.fromEntries((m.by.trim().match(/\w+=[^=<>]+?(?= \w+=|$)/g) ?? []).map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
  const from = m.since ?? since;
  if (Object.keys(wanted).some((k) => !KEYS.includes(k)) || (m.stage && place(m.stage) === -1)) return null;
  const inside = (v: string | undefined) => from <= (v ?? "") && (v ?? "") <= until;
  let n: number;
  if (m.what === "spent") n = b.expenses.filter((e) => inside(e.date) && (!wanted.category || wanted.category.split("|").some((x) => plain(x) === plain(e.category)))).reduce((s, e) => s + (Number(e.amount_eur) || 0), 0);
  else {
    const known = aboutCompanies(b);
    // "reached active" is about partners and "reached won" about new sales: a stage says of which pipeline it is.
    const line = m.stage ? standsFor(m.stage)!.pipeline : undefined;
    const rows = (line ? b.deals.filter((d) => pipelineId(d) === line) : salesOf(b)).filter((d) => fits(d, wanted, known));
    if (m.what === "opened") n = rows.filter((d) => inside(d.opened)).length;
    else if (m.what === "lost") n = rows.filter((d) => isLost(d) && inside(d.closed)).length;
    else if (place(m.stage) === 999) n = rows.filter((d) => isWon(d) && inside(d.closed)).length;
    else {
      const there = place(m.stage);
      const got = new Map(b.deals.filter((d) => isDate(d.opened)).map((d) => [d.deal_id, new Map([[0, d.opened]])]));
      for (const x of [...b.moves].sort((p, q) => (p.date < q.date ? -1 : p.date > q.date ? 1 : 0))) {
        const [at, of] = [place(x.to), got.get(x.deal_id)];
        if (at !== -1 && at !== 999 && of && !of.has(at) && standsFor(x.to)!.pipeline === line) of.set(at, x.date);
      }
      n = rows.filter((d) => inside([...(got.get(d.deal_id) ?? [])].filter(([p]) => p >= there).map(([, day]) => day).sort()[0] ?? (isWon(d) ? d.closed : ""))).length;
    }
  }
  return [n, m.op === ">=" ? n >= Number(m.n) : n <= Number(m.n)];
};
export const betsOf = (b: Brain): Bet[] =>
  tableOf(b.read(PLAN), "the bets").map((r) => {
    const [bet, starts, right, stop, by, owner] = [...r, "", "", "", "", "", ""];
    const bare = (s: string) => s.replace(/^`+|`+$/g, "");
    const x = { bet, starts, right: bare(right), stop: bare(stop), by, owner };
    if (!isDate(starts) || !isDate(by)) return { ...x, state: "unclear", says: "it needs the day it starts and the day it is decided" };
    const now = today();
    const until = by < now ? by : now;
    const [got, against] = [measure(b, right, starts, until), measure(b, stop, starts, until)];
    if (!got) return { ...x, state: "unclear", says: `"${right}" cannot be counted, so nobody will know if it was right` };
    const n = `${short(got[0])} so far, and it needs ${x.right.split(/>=|<=/).at(-1)!.trim()}`;
    const state = now < starts ? "later" : against?.[1] ? "stop" : got[1] && (right.includes(">=") || now > by) ? "right" : now > by ? "wrong" : "open";
    const says = { later: `it starts on ${starts}`, stop: `STOP. What you said would stop it has happened: ${x.stop}`, right: `RIGHT, ${n}`, wrong: `WRONG. The day has passed: ${n}`, open: `${n}, with ${daysBetween(now, by)} days left` }[state];
    return { ...x, state, says };
  });
// How much of the open work is with the group that the plan says goes first.
export const beachheadOf = (b: Brain): { inside: number; all: number; value: number; of: number } | null => {
  const said = b.read(PLAN).match(/^beachhead:\s*(.+)$/m)?.[1] ?? "";
  const wanted: Row = Object.fromEntries(said.split(";").filter((p) => p.includes("=")).map((p) => [p.slice(0, p.indexOf("=")).trim(), p.slice(p.indexOf("=") + 1).trim()]));
  if (!Object.keys(wanted).length || Object.keys(wanted).some((k) => !KEYS.includes(k))) return null;
  const [known, open] = [aboutCompanies(b), salesOf(b).filter(isOpenDeal)];
  const inside = open.filter((d) => fits(d, wanted, known));
  return { inside: inside.length, all: open.length, value: total(inside), of: total(open) };
};

// ---------- The numbers ----------
const working = (from: string, to: string) => {
  let n = 0;
  for (let d = from; d < to; ) if (!isWeekend((d = addDays(d, 1)))) n++;
  return n;
};
export type Stranger = { company: string; name: string; day: string; answered: string | null; waited: number };
// Whoever wrote or rang first, and how long they waited (scripts/inbound.py).
export const strangersOf = (b: Brain): Stranger[] => {
  const threads = new Map<string, Row[]>();
  for (const i of [...b.log].sort(byDate("interaction_id"))) if (i.company_id && i.direction !== "draft" && isDate(i.date)) (threads.get(i.company_id) ?? threads.set(i.company_id, []).get(i.company_id)!).push(i);
  const withDeal = new Set(b.deals.map((d) => d.company_id));
  return b.companies.flatMap((c) => {
    const rows = threads.get(c.company_id);
    if (!rows || ["supplier", "partner", "authority"].includes(c.type) || !(c.fit || withDeal.has(c.company_id)) || rows[0].direction !== "in") return [];
    const ours = rows[0].channel === "call" ? rows[0] : rows.slice(1).find((r) => r.direction !== "in");
    return [{ company: c.company_id, name: c.name, day: rows[0].date, answered: ours?.date ?? null, waited: working(rows[0].date, ours?.date ?? today()) }];
  }).sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
};
// The companies that somebody in the CRM sent us, by the words of `source` (scripts/sources.py introduced).
const brought = (b: Brain) => {
  const known = new Set(b.companies.map((c) => c.company_id));
  // Who has each name, so that 20,000 companies are read once and not once for each one.
  const named = new Map<string, Set<string>>();
  const put = (name: string, id: string) => {
    const k = tokens(name).join(" ");
    if (k) (named.get(k) ?? named.set(k, new Set()).get(k)!).add(id);
  };
  const names = (r: Row) => [r.name, ...r.aliases.split(";").filter(Boolean)];
  for (const c of b.companies) for (const n of names(c)) if (plain(n).length > 4) put(n, c.company_id);
  for (const p of b.people) if (known.has(p.company_id)) for (const n of names(p)) if (n.includes(" ")) put(n, p.company_id);
  // The companies whose name, or the name of one of their people, is in this text.
  const inText = new Map<string, Set<string>>();
  const saidIn = (source: string) => {
    const seen = inText.get(source);
    if (seen) return seen;
    const [words, out] = [tokens(source), new Set<string>()];
    for (let a = 0; a < words.length; a++) for (let z = a + 1; z <= words.length; z++) for (const id of named.get(words.slice(a, z).join(" ")) ?? []) out.add(id);
    inText.set(source, out);
    return out;
  };
  return new Set(b.companies.filter((c) => (c.source.match(/\bC\d{4}\b/g) ?? []).some((i) => known.has(i) && i !== c.company_id) || [...saidIn(c.source)].some((id) => id !== c.company_id)).map((c) => c.company_id));
};

export const numbersOf = (b: Brain): Record<string, Counted> => {
  const [done, rule, currency] = [ended(b), config().gtm, config().currency];
  const bought = done.filter(isWon);
  const worth = values(bought);
  const out: Record<string, Counted> = {};
  const put = (id: string, value: number | null, n: number, says: string) => void (out[id] = { value, n, says });
  put("win_rate", done.length ? bought.length / done.length : null, done.length, done.length ? shown(bought.length, done.length) : "no deal has ended yet");
  const days = cycles(b);
  put("cycle", median(days), days.length, days.length ? `${short(median(days)!)} days, from ${Math.min(...days)} to ${Math.max(...days)}, in ${days.length} deals` : "no deal has been won yet");
  const middle = median(worth);
  put("value", middle, worth.length, worth.length ? `${amount(middle!)} ${currency}, in ${worth.length} customers` : "no deal has been won yet");
  const per = customersOf(b).map(([c, own]) => [c.name, total(own)] as const);
  const sum = per.reduce((s, [, v]) => s + v, 0);
  const top = sum ? [...per].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0] : null;
  put("biggest", top ? top[1] / sum : null, per.length, top ? `${whole((100 * top[1]) / sum)}%, ${top[0]}, of ${per.length} customers` : "there are no customers yet");
  const [g, open] = [goalIn(b), talking(b)];
  const missing = g ? Math.max(0, g.target - g.now) : 0;
  put("coverage", missing ? open.length / missing : null, open.length, missing ? `${(open.length / missing).toFixed(1)}, ${open.length} open deals for the ${missing} that are missing` : g ? "the goal is reached" : "there is no goal to compare with");
  const alone = b.world.hanging().length;
  put("alone", open.length ? alone / open.length : null, open.length, open.length ? `${alone} of ${open.length}` : "no open deal is past the first stage");
  const since = b.expenses.map((e) => e.date).filter(isDate).sort()[0] ?? "";
  const got = bought.filter((d) => since && since <= (d.closed ?? ""));
  const paid = b.expenses.filter((e) => rule.cost_categories.includes(e.category) && isDate(e.date)).reduce((s, e) => s + (Number(e.amount_eur) || 0), 0);
  const cost = got.length && paid ? paid / got.length : null;
  put("cost", cost, got.length, cost ? `${amount(cost)} ${currency}: ${amount(paid)} in ${rule.cost_categories.join(" and ")} since ${since}, for ${got.length} customers` : `nothing is spent in ${rule.cost_categories.join(" or ") || "any kind"}, or nobody was won since the first expense`);
  const leaves = worth.length && rule.margin ? (middle! * rule.margin) / 100 / 12 : null;
  const back = cost && leaves ? cost / leaves : null;
  put("payback", back, back ? got.length : 0, back ? `${back.toFixed(1)} months, with a customer that leaves ${amount(leaves!)} ${currency} a month` : rule.margin ? "it needs the cost and the value" : "the margin is not in Settings, Go to market");
  const yearly = bought.filter((d) => (isDate(d.closed) && daysBetween(d.closed, today()) >= 365) || d.ended);
  const stay = yearly.filter((d) => !d.ended).length;
  put("kept", yearly.length ? stay / yearly.length : null, yearly.length, yearly.length ? shown(stay, yearly.length) : "nobody has been a customer for a year yet");
  const sent = brought(b);
  const came = bought.filter((d) => sent.has(d.company_id)).length;
  put("referred", bought.length ? came / bought.length : null, bought.length, bought.length ? `${came} of ${bought.length}` : "no deal has been won yet");
  const who = strangersOf(b);
  const waited = median(who.map((s) => s.waited));
  put("answer", waited, who.length, who.length ? `${short(waited!)} working days, in ${who.length} companies` : "nobody has written first yet");
  return out;
};

// ---------- The map ----------
const filledIn = (text: string) => {
  const body = splitFront(text).body;
  return !!body.replace(/^#.*$/gm, "").trim() && !/^Unknown\b/m.test(body);
};
const hasProfile = (b: Brain) => b.world.market.criteria.some((c) => c.kind === "must");
const holds = (b: Brain, c: Check) =>
  c.goal ? !!goalIn(b)?.by : c.profile ? hasProfile(b) : c.setting ? !!(config().gtm as unknown as Record<string, unknown>)[c.setting] : c.said ? filledIn(b.read(c.said))
    : c.table ? tableOf(b.read(c.table), c.under!).length >= c.rows! : parseRows(b.read(c.file!)).filter((r) => (c.only === "talks" ? r.direction === "both" : c.only === "won" ? isBought(r) : true)).length >= c.rows!;
const UNSURE = /\(inferred\)|\bunknown\b|\bask\b/i;
// What the data says of each step today, in a few words. Only what can be counted.
export const factsOf = (b: Brain): Record<string, string> => {
  const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const now = today();
  const open = salesOf(b).filter(isOpenDeal);
  const out: Record<string, string> = {};
  if (b.companies.length && hasProfile(b)) {
    const { best, buyers } = b.world.best();
    out.who = `${best} of the ${s(buyers, "company", "companies")} that could buy ${best === 1 ? "is" : "are"} ${b.world.levels[0]}`;
  }
  if (b.companies.length) {
    const all = s(b.companies.length, "company", "companies");
    out.find = `${all}, and ${brought(b).size} came through somebody`;
  }
  const say = tableOf(b.read(POSITION), "words for each").map((r) => r[4] ?? "");
  if (say.length) out.why = `${say.filter((p) => p && !p.toLowerCase().startsWith("none")).length} of ${s(say.length, "sentence")} for the people who buy have a proof`;
  const states = betsOf(b).map((x) => x.state);
  const count = (["open", "right", "wrong", "stop", "later", "unclear"] as const).flatMap((k) => { const n = states.filter((x) => x === k).length; return n ? [`${n} ${{ open: "open", right: "right", wrong: "wrong", stop: "to stop", later: "later", unclear: "nobody can count" }[k]}`] : []; });
  if (count.length) out.plan = count.join(", ");
  const given = tableOf(b.read(NEGOTIATION), "what we have given");
  const gave = b.deals.filter((d) => given.some((r) => r[0].includes(d.deal_id)));
  if (gave.length) out.price = `something was given in ${s(gave.length, "deal")}, and in ${gave.filter((d) => given.some((r) => r[0].includes(d.deal_id) && !/[\p{L}\p{N}_]/u.test((r[2] ?? "").replaceAll("nothing", "")))).length} of them for nothing`;
  const cold = withTime(b).counted;
  if (cold.length) out.reach = `${cold.filter((r) => r.status === "replied").length} of ${s(cold.length, "first message")} answered`;
  const waiting = strangersOf(b).filter((x) => !x.answered).map((x) => x.waited);
  out.inbound = waiting.length ? `${s(waiting.length, "waits", "wait")} now, ${waiting.length > 1 ? "the longest for" : "for"} ${s(Math.max(...waiting), "working day")}` : "nobody is waiting";
  out.talk = `${s(b.log.filter((i) => i.direction === "both" && addDays(now, -30) < i.date && i.date <= now).length, "talk")} in the last 30 days`;
  if (open.length) out.deal = `${s(open.length, "open deal")}, and in ${open.filter((d) => !b.buyers.some((x) => x.deal_id === d.deal_id && x.role === "decides") && (!d.decision_maker || UNSURE.test(d.decision_maker))).length} nobody knows who decides`;
  const last = b.forecasts.reduce((d, f) => (f.date > d ? f.date : d), "");
  if (last) {
    const sure = judgedOf(b.forecasts, b.deals, now).filter((j) => j.row.call === "in" || j.row.call === "likely");
    out.close = `the last forecast is from ${last}${sure.length ? `. Of what it gave as sure, ${sure.filter((j) => j.came === "won").length} of ${sure.length} came` : ""}`;
  }
  out.start = `${s(salesOf(b).filter((d) => isWon(d) && addDays(now, -90) < (d.closed ?? "") && (d.closed ?? "") <= now).length, "new customer")} in the last 90 days`;
  out.grow = `${s(customersOf(b).length, "customer")}, and ${new Set(b.deals.filter((d) => d.ended && isBought(d)).map((d) => d.company_id)).size || "nobody has"} left`;
  if (b.tests.length) out.learn = `${s(b.tests.filter((e) => e.status === "running").length, "test")} running, ${b.tests.filter((e) => e.status === "done").length} finished`;
  return out;
};
export const mapOf = (b: Brain): Step[] => {
  const now = factsOf(b);
  return steps.map((s) => {
    const lacks = s.checks.filter((c) => !holds(b, c)).map((c) => c.need);
    return { ...s, now: now[s.id] ?? "", lacks, state: !lacks.length ? "there" : lacks.length === s.checks.length ? "missing" : "half" };
  });
};
export { ENOUGH };

// ---------- How right the forecasts were ----------
export const CALLS = [["in", "They said yes"], ["likely", "Likely"], ["could", "Could be"], ["out", "Not in time"]] as const;
export type Judged = { row: Row; came: "won" | "lost" | "open" };
// The forecasts whose day has come, or whose deal has ended by then (scripts/forecast.py score). One that turned out to be a
// partner is not judged.
export const judgedOf = (forecasts: Row[], deals: Row[], day: string): Judged[] => {
  const ours = new Map(sales(deals).map((d) => [d.deal_id, d]));
  return forecasts.flatMap((f): Judged[] => {
    const d = ours.get(f.deal_id);
    if (!d) return [];
    const inside = isDate(d.closed) && d.closed <= f.until;
    return inside && isWon(d) ? [{ row: f, came: "won" }] : inside && isLost(d) ? [{ row: f, came: "lost" }] : f.until < day ? [{ row: f, came: "open" }] : [];
  });
};
