import type { Obj } from "../brain/brainJson";
import { config } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, daysBetween, isDate } from "../text/dates";
import { goingOf, isFirstStage, isLost, isOpenDeal, isWon, pipelineOf, talkedTo } from "../crm/deals";
import { once } from "../tables/lookup";
import { spaced, tokens } from "../crm/names";

// Who we sell to and how the market is divided, worked out from playbooks/market.json, crm/facts.csv and the CRM. It is
// scripts/market.py and scripts/facts.py again, and tests/market.test.ts compares what both say.

export const GONE = "Somebody who asked to be forgotten"; // as scripts/forget.py leaves them
export const MARKET = "playbooks/market.json";
export const LIMITS = "playbooks/limits.json"; // what each paid service may spend. The app only reads it
export type Kind = "must" | "adds" | "out";
export type AboutWhat = "company" | "now" | "people";
export type Criterion = { id: string; name: string; about: AboutWhat; kind: Kind; means?: string; counts?: string; not?: string; ask?: string; read?: string; days?: number };
export type Tier = { id: string; effort: "one" | "few" | "many" | "none"; does?: string; not?: string };
export type Role = { id: string; name: string; words?: string[]; need?: "first" | "deal" | ""; why?: string };
export type FactDef = { id: string; name: string; of: "company" | "person"; for?: string[]; why?: string; column?: string; from?: string[]; days?: number; near?: number; stop?: boolean };
export type Signal = { id: string; name: string; days?: number; why?: string; see?: string; who?: string; within?: number; say?: string };
export type Counted = { n: number; sure: "counted" | "estimate"; how: string; source?: string; on?: string };
export type Segment = { id: string; name: string; by: string; rule?: string; say?: string; market?: Counted };
export type Version = { version: number; date: string; by: string; changed: string; why: string; moved: string; criteria: Record<string, string> };
export type Market = {
  types: string[]; criteria: Criterion[]; tiers: Tier[]; roles: Role[]; facts: FactDef[]; signals: Signal[]; divisions: { id: string; name: string; main?: boolean }[];
  segments: Segment[]; contacts: { upto?: number; people: number }[]; history: Version[];
};
const LISTS = ["types", "criteria", "tiers", "roles", "facts", "signals", "divisions", "segments", "contacts", "history"] as const;
export const ABOUT: Record<AboutWhat, string> = { company: "The company", now: "Why now", people: "The people" };
export const KINDS: Record<Kind, string> = { must: "It has to be true", adds: "It puts it before others", out: "It rules it out" };
export const EFFORT: Record<Tier["effort"], string> = { one: "one by one", few: "small groups", many: "many at a time", none: "nothing for now" };
const WORKED_OUT = ["tier", "stage", "customer", "value", "signal", "touched", "answered", "days", "segments"];

const full = (d: Partial<Market>): Market => ({ ...Object.fromEntries(LISTS.map((k) => [k, []])), ...d }) as Market;
// Null when the file is there and cannot be read.
export const readMarket = (text: string | null | undefined): Market | null => {
  if (!text?.trim()) return full({});
  try {
    const d = JSON.parse(text) as Partial<Market>;
    const out = d && typeof d === "object" && !Array.isArray(d) ? full(d) : null;
    return out && LISTS.every((k) => Array.isArray(out[k])) ? out : null;
  } catch {
    return null;
  }
};

// The paid services that are switched on, as limits() of scripts/market.py says. A file that cannot be read switches nothing on.
export const paidOn = (text: string | undefined): Set<string> => {
  try {
    const { providers } = JSON.parse(text || "{}") as { providers?: { id?: unknown; month?: unknown }[] };
    return new Set((providers ?? []).filter((p) => typeof p?.id === "string" && Number.isInteger(p.month) && (p.month as number) > 0).map((p) => p.id as string));
  } catch {
    return new Set();
  }
};

// ---------- Facts ----------

export const SURE: Record<string, [number, string]> = {
  told: [6, "they told us"], seen: [6, "one of us saw it"], published: [5, "it is published"], written: [4, "in the table, with no source"], reported: [4, "somebody else said it"],
  provider: [3, "a database said it"], accepted: [2, "a guess that a person accepted"], pattern: [1, "a guess, from the other addresses"], inferred: [1, "deduced"], nothing: [0, "looked, and there was none"],
};
export const GUESS = ["pattern", "inferred"];
export const WAYS: Record<string, string> = {
  crm: "our own notes and calls", website: "their website", search: "a web search", partner: "somebody who goes there", register: "a public register", pattern: "the other addresses of that company",
  ask: "ask them", hunter: "Hunter, paid", apollo: "Apollo, paid",
};
export type Fact = { value: string; sure: string; source: string; date: string; id: string; quote: string; stale: boolean; against: Row[] };

export const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const EDGE = "[^\\p{L}\\p{N}_]*";
const UNKNOWN = new RegExp(`^(?:${EDGE}(?:size |role )?(?:unknown|pending|not known)\\b|\\?*$)`, "iu");
const FIGURE = new RegExp(`^${EDGE}[\\d.,]+${EDGE}$`, "u");
const BETWEEN = new RegExp(`^${EDGE}(\\d+) to (\\d+)\\b`, "u");
export const number = (text: string | undefined): number | null => {
  const m = (text ?? "").match(/-?\d+(?:[.,]\d{3})*(?:\.\d+)?/);
  return m ? Number(m[0].replace(/,/g, "")) : null;
};
// Do two sources say the same? With `near`, two numbers can be that many percent apart.
const SITE = /^https?:\/\/(www\.)?|^www\.|(?<=\w)\/$/gi; // https://www.bar.example.com/ is bar.example.com
export const same = (one: string, two: string, near = 0): boolean => {
  const [a, b] = [one.trim().replace(SITE, ""), two.trim().replace(SITE, "")];
  const [x, y] = [number(a), number(b)];
  for (const [text, n] of [[a, y], [b, x]] as const) {
    const m = text.match(BETWEEN); // a register says 6 to 9, and somebody counted 8
    if (m && n !== null && Number(m[1]) <= n && n <= Number(m[2])) return true;
  }
  if (near && x !== null && y !== null) return Math.abs(x - y) * 100 <= near * Math.max(Math.abs(x), Math.abs(y));
  if (x !== null && y !== null && (FIGURE.test(a) || FIGURE.test(b))) return x === y;
  const words = tokens(a);
  return plain(a).trim() === plain(b).trim() || (words.length > 0 && words.join(" ") === tokens(b).join(" "));
};
const ageOf = (date: string, day: string): number | null => (isDate(date) ? daysBetween(date, day) : null);
const cmp = (a: string | number | boolean, b: string | number | boolean) => (a < b ? -1 : a > b ? 1 : 0);
const by = (a: (string | number | boolean)[], b: (string | number | boolean)[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i >= a.length || i >= b.length) return a.length - b.length;
    const c = cmp(a[i], b[i]);
    if (c) return c;
  }
  return 0;
};

export class Facts {
  of = new Map<string, Row[]>();
  constructor(public rows: Row[], public day: string) {
    const gone = new Set(rows.flatMap((r) => (r.over ?? "").match(/K\d{4,}/g) ?? []));
    for (const r of rows) {
      if (gone.has(r.fact_id)) continue;
      const key = `${r.person_id || r.company_id} ${r.field}`;
      const list = this.of.get(key);
      if (list) list.push(r);
      else this.of.set(key, [r]);
    }
  }
  at = (who: string, field: string): Row[] => this.of.get(`${who} ${field}`) ?? [];
  one = (r: Row): Fact => ({ value: r.value, sure: r.sure, source: r.source, date: r.date, id: r.fact_id, quote: r.quote, stale: false, against: [] });
  // What we believe today, or null. `against` is what a source as good says and does not agree.
  now(who: string, field: string, days = 0, near = 0, cell = ""): Fact | null {
    const rows = this.at(who, field).filter((r) => r.sure !== "nothing" && r.value);
    if (cell && !UNKNOWN.test(cell) && !rows.some((r) => !GUESS.includes(r.sure) && same(r.value, cell, near))) rows.push({ fact_id: "", date: "", value: cell, sure: "written", source: "the table", quote: "", by: "" });
    if (!rows.length) return null;
    const old = (r: Row) => !!days && !!r.date && (ageOf(r.date, this.day) ?? 0) > days;
    const rank = (r: Row) => [!old(r), SURE[r.sure]?.[0] ?? 0, r.date, r.fact_id];
    const best = rows.reduce((a, b) => (by(rank(b), rank(a)) > 0 ? b : a));
    const against = GUESS.includes(best.sure) || old(best) ? [] : rows.filter((r) => r !== best && !old(r) && ![...GUESS, "accepted"].includes(r.sure) && !same(r.value, best.value, near));
    return { ...this.one(best), stale: old(best), against };
  }
  // The places where somebody has looked for it lately and found nothing.
  looked = (who: string, field: string, days = 180) => new Set(this.at(who, field).filter((r) => r.sure === "nothing" && (ageOf(r.date, this.day) ?? 0) <= days).map((r) => plain(r.source)));
}
export const sureText = (f: { sure: string; source: string; date: string }) => [SURE[f.sure]?.[1] ?? f.sure, f.sure !== "written" ? f.source : "", f.date].filter(Boolean).join(", ");
export const cellOf = (d: { column?: string }, row: Row) => {
  const column = (d.column ?? "").split(".");
  return column.length === 2 ? row[column[1]] ?? "" : "";
};
export type Definition = { id: string; name: string; of: "company" | "person"; days?: number; near?: number; column?: string; criterion?: boolean; signals?: string[] };
export const definitions = (d: Market): Map<string, Definition> => {
  const known = new Map<string, Definition>(d.facts.map((f) => [f.id, f]));
  const more: Definition[] = [
    ...d.criteria.map((c): Definition => ({ id: c.id, name: c.name, of: "company", days: c.days, criterion: true })),
    { id: "signal", name: "Something happened", of: "company", signals: d.signals.map((s) => s.id) },
    { id: "left", name: "Why they stopped buying", of: "company" },
  ];
  for (const x of more) if (!known.has(x.id)) known.set(x.id, x);
  return known;
};

// ---------- Rules ----------

export type Condition = [string, string, string[]];
const CONDITION = /^\s*([A-Za-z_][\w-]*)\s*(>=|<=|!=|=|\bhasnt\b|\bhas\b|\bempty\b|\bknown\b)\s*(.*?)\s*$/;
export const conditions = (rule: string | undefined): Condition[] =>
  (rule ?? "").split(";").map((p) => p.trim()).filter(Boolean).map((piece) => {
    const m = piece.match(CONDITION);
    if (!m || ["empty", "known"].includes(m[2]) === !!m[3] || ([">=", "<="].includes(m[2]) && number(m[3]) === null)) throw new Error(`"${piece}" is not a condition. It is like size >= 4, or region has Arousa|Vigo`);
    return [m[1], m[2], m[3].split("|").map((v) => v.trim()).filter(Boolean)];
  });
const safe = (rule: string | undefined): Condition[] => {
  try {
    return conditions(rule);
  } catch {
    return [];
  }
};
type Yes = boolean | null; // null when nobody can tell
const holds = (op: string, values: string[], found: string[] | null): Yes => {
  if (op === "empty") return found === null;
  if (op === "known") return found !== null;
  if (found === null) return null;
  if (op === ">=" || op === "<=") {
    const numbers = found.map(number).filter((n): n is number => n !== null);
    const limit = number(values[0])!;
    return numbers.length ? numbers.some((n) => (op === ">=" ? n >= limit : n <= limit)) : null;
  }
  if (op === "has" || op === "hasnt") {
    const texts = found.map(spaced);
    return values.some((v) => tokens(v).length > 0 && texts.some((t) => t.includes(spaced(v)))) === (op === "has");
  }
  return values.some((v) => found.some((f) => plain(f).trim() === plain(v))) === (op === "=");
};

// ---------- The market ----------

export type Judged = { id: string; name: string; kind: Kind; about: AboutWhat; state: "yes" | "no" | "unknown"; why: string; proof: Fact[]; ask: string };
export type Coverage = Segment & { companies: string[]; maybe: number; best: number; touched: number; answered: number; open: number; won: number; money: number };
export type Next = { company: Row; ask: string; about: string; why: string[] };
export type Missing = { company: Row; person: Row | null; fact: FactDef; way: string; now: Fact | null };
export type Finding = { id: string; company_id: string; kind: string; text: string };
export type Doubt = { who: string; name: string; company: string; def: Definition; fact: Fact };
export type Tables = { companies: Row[]; people: Row[]; deals: Row[]; interactions: Row[]; facts: Row[]; never: Row[]; limits?: string }; // limits: the text of LIMITS, if there is one

const low = (s: string) => s.slice(0, 1).toLowerCase() + s.slice(1);
const up = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
export const amount = (v: number) => `${v.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${config().currency ?? "EUR"}`;
const grouped = (rows: Row[]) => {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const list = m.get(r.company_id);
    if (list) list.push(r);
    else m.set(r.company_id, [r]);
  }
  return m;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export class World {
  facts: Facts;
  companies: Row[];
  rowOf: Map<string, Row>;
  criteria: Map<string, Criterion>;
  segment: Map<string, Segment>;
  levels: string[];
  private defs: Map<string, FactDef>;
  private columns: Map<string, FactDef>;
  private parsed: Map<string, Condition[]>;
  private people: Map<string, Row[]>;
  private deals: Map<string, Row[]>;
  private log: Map<string, Row[]>;
  private never: Set<string>;
  private dead: Set<string>;
  private kept = new Map<string, Judged[]>();
  private at = new Map<string, Map<string, [string[], string[]]>>();

  constructor(public market: Market, public tables: Tables, public day: string, private broken = false) {
    this.companies = tables.companies;
    this.rowOf = new Map(tables.companies.map((c) => [c.company_id, c]));
    this.facts = new Facts(tables.facts, day);
    this.criteria = new Map(market.criteria.map((c) => [c.id, c]));
    this.segment = new Map(market.segments.map((s) => [s.id, s]));
    this.defs = new Map(market.facts.map((f) => [f.id, f]));
    this.columns = new Map(market.facts.filter((f) => f.column?.startsWith("companies.")).map((f) => [f.column!.split(".")[1], f]));
    this.parsed = new Map([...market.criteria.map((c): [string, Condition[]] => [`c ${c.id}`, safe(c.read)]), ...market.segments.map((s): [string, Condition[]] => [`s ${s.id}`, safe(s.rule)])]);
    this.people = grouped(tables.people.filter((p) => p.name !== GONE));
    this.deals = grouped(tables.deals.filter((d) => pipelineOf(d)?.customers !== false)); // a partner who says yes has bought nothing
    this.log = grouped(tables.interactions.filter((i) => i.direction !== "draft"));
    this.levels = market.tiers.map((t) => t.id);
    this.never = new Set(tables.never.filter((r) => !r.until || r.until > day).map((r) => (r.address ?? "").trim().toLowerCase()));
    this.dead = new Set(tables.facts.filter((r) => r.field === "receives" && r.sure === "nothing").map((r) => r.value));
  }

  // ---- what is known ----
  dealsOf = (c: Row) => this.deals.get(c.company_id) ?? [];
  peopleOf = (c: Row) => this.people.get(c.company_id) ?? [];
  logOf = (c: Row) => this.log.get(c.company_id) ?? [];
  buyer = (c: Row) => !this.market.types.length || !c.type || this.market.types.includes(c.type);
  bought = (c: Row) => this.dealsOf(c).some(isWon);
  // It had deals and every one of them is lost.
  over = (c: Row) => this.dealsOf(c).length > 0 && this.dealsOf(c).every(isLost);
  // What happened to them and is still fresh, the newest first.
  signals(c: Row): Row[] {
    const days = new Map(this.market.signals.map((s) => [s.id, s.days || 30]));
    return this.facts.at(c.company_id, "signal").filter((r) => {
      const n = ageOf(r.date, this.day) ?? 0;
      return days.has(r.value) && n >= 0 && n <= days.get(r.value)!;
    }).sort((a, b) => by([b.date, b.fact_id], [a.date, a.fact_id]));
  }
  // What they pay, or what is open, or what was lost. Null if no deal has an amount.
  value(c: Row): number | null {
    const here = this.dealsOf(c).filter((d) => d.value_eur);
    const pick = [here.filter(isWon), here.filter(isOpenDeal), here].find((x) => x.length) ?? [];
    return pick.length ? sum(pick.map((d) => Number(d.value_eur))) : null;
  }
  // The values of a field of a rule, or null when nobody knows, and the evidence.
  look(c: Row, field: string): [string[] | null, Fact | null] {
    const id = c.company_id;
    if (this.criteria.has(field)) {
      const { state } = this.judge(c).find((x) => x.id === field)!;
      return [state === "unknown" ? null : [state], null];
    }
    const d = this.defs.get(field) ?? this.columns.get(field);
    if (d) {
      const f = this.facts.now(id, d.id, d.days, d.near, cellOf(d, c));
      return [!f || f.stale || f.against.length || f.sure === "inferred" ? null : [f.value], f];
    }
    const [deals, log] = [this.dealsOf(c), this.logOf(c)];
    if (field === "signal") {
      const here = this.signals(c);
      return [here.length ? here.map((r) => r.value) : ["none"], here.length ? { ...this.facts.one(here[0]), value: here[0].quote || here[0].value } : null];
    }
    if (field === "tier") return [this.tier(c) ? [this.tier(c)] : null, null];
    if (field === "stage") return [deals.length ? deals.map((x) => x.stage) : null, null];
    if (field === "customer") return [[this.bought(c) ? "yes" : "no"], null];
    if (field === "value") {
      const v = this.value(c);
      return [v === null ? null : [v.toFixed(0)], null];
    }
    if (field === "touched" || field === "answered") return [[log.some((x) => x.direction === "both" || x.direction === (field === "touched" ? "out" : "in")) ? "yes" : "no"], null];
    if (field === "days") {
      const last = log.reduce((m, x) => (x.date > m ? x.date : m), "");
      return [last ? [String(ageOf(last, this.day))] : null, null];
    }
    const v = c[field] ?? "";
    return [!v || UNKNOWN.test(v) ? null : [v], null];
  }
  rule(c: Row, key: string): [Yes, Fact[]] {
    const states: Yes[] = [];
    const proof: Fact[] = [];
    for (const [field, op, values] of this.parsed.get(key) ?? []) {
      const [found, f] = this.look(c, field);
      states.push(holds(op, values, found));
      if (f) proof.push(f);
    }
    return [!states.length ? null : states.includes(false) ? false : states.includes(null) ? null : true, proof];
  }

  // ---- one company ----
  // Each condition with its state, its evidence and what to ask. Unknown is unknown and not a no.
  judge(c: Row): Judged[] {
    const kept = this.kept.get(c.company_id);
    if (kept) return kept;
    const out = this.market.criteria.map((k): Judged => {
      const f = this.facts.now(c.company_id, k.id, k.days);
      let proof = f ? [f] : [];
      let state: Judged["state"] = "unknown";
      if (f) state = f.stale || f.against.length || f.sure === "inferred" ? "unknown" : (f.value as "yes");
      else if (k.read) {
        const [yes, found] = this.rule(c, `c ${k.id}`);
        proof = found;
        state = yes === null ? "unknown" : yes ? "yes" : "no";
        // Nobody wrote that it happened, and that is not knowing that it did not.
        if (state === "no" && k.kind === "adds" && !proof.length) state = "unknown";
      }
      const bad = proof.find((p) => p.against.length || p.stale || p.sure === "inferred");
      const why = state !== "unknown" ? "" : !bad ? "nobody has asked" : bad.against.length ? "two sources disagree" : bad.stale ? "too old" : "only deduced";
      return { id: k.id, name: k.name, kind: k.kind, about: k.about, state, why, proof, ask: k.ask ?? "" };
    });
    this.kept.set(c.company_id, out);
    return out;
  }
  // The first when all that has to be true is true, the last when one is false or something rules it out, the middle one if not.
  tier(c: Row): string {
    const seen = this.judge(c);
    if (this.levels.length < 3 || !seen.some((x) => x.kind === "must") || !this.buyer(c)) return "";
    if (this.barred(c) || seen.some(isAgainst)) return this.levels.at(-1)!;
    return seen.every((x) => x.kind !== "must" || x.state === "yes") ? this.levels[0] : this.levels[1];
  }
  // Why the page of a company says one thing at the top and another one under it, always that both differ. `change` is false when
  // what is written stays: a customer is one whatever the profile says, and a deal that is over is not opened by a letter.
  differs(c: Row): { text: string; change: boolean } | null {
    const tier = this.tier(c);
    if (!tier || tier === c.fit) return null;
    const text = `It is written as ${c.fit || "nothing"}, and what we know points to ${tier}.`;
    if (this.bought(c)) return { text: `${text} They are a customer, so it stays as it is written.`, change: false };
    return this.over(c) ? { text: `${text} Their deal was lost, so it stays as it is written.`, change: false } : { text, change: true };
  }
  because(c: Row): string {
    const seen = this.judge(c);
    const against = seen.filter(isAgainst).map((x) => `${x.name}: ${x.state}`);
    if (this.barred(c) || against.length) return [...(this.barred(c) ? ["They asked us not to write"] : []), ...against].join("; ");
    const why = new Map<string, string[]>();
    for (const x of seen.filter(isPending)) why.set(x.why || "it is no today", [...(why.get(x.why || "it is no today") ?? []), x.name]);
    return [...why].map(([k, v]) => `${up(k)}: ${v.join(", ")}`).join("; ") || "All that has to be true is true";
  }
  tags = (c: Row) => (c.segments ?? "").split(";").map((t) => t.trim()).filter(Boolean);
  // For each division, its segments and the ones that nobody can tell yet. What a person says by hand goes before the rule.
  placed(c: Row): Map<string, [string[], string[]]> {
    const kept = this.at.get(c.company_id);
    if (kept) return kept;
    const out = new Map<string, [string[], string[]]>();
    if (!this.buyer(c)) return out;
    const hand = this.tags(c);
    for (const d of this.market.divisions) {
      const ours = this.market.segments.filter((s) => s.by === d.id);
      const tagged = ours.filter((s) => hand.includes(s.id)).map((s) => s.id);
      const states = tagged.length ? [] : ours.filter((s) => !hand.includes(`no-${s.id}`) && s.rule).map((s): [string, Yes] => [s.id, this.rule(c, `s ${s.id}`)[0]]);
      out.set(d.id, [tagged.length ? tagged : states.filter(([, x]) => x).map(([i]) => i), states.filter(([, x]) => x === null).map(([i]) => i)]);
    }
    this.at.set(c.company_id, out);
    return out;
  }
  segmentsOf = (c: Row) => [...this.placed(c).values()].flatMap(([yes]) => yes);
  // The roles nobody has, how many people we should know, and how many we know.
  missing(c: Row): { gone: Role[]; want: number; have: number } {
    const text = this.peopleOf(c).filter((p) => !/^former\b/i.test(p.role)).map((p) => spaced(p.role));
    const gone = this.market.roles.filter((r) => !(r.words ?? []).some((w) => text.some((t) => t.includes(spaced(w)))));
    const n = number(this.look(c, "size")[0]?.[0]);
    const want = (n === null ? undefined : this.market.contacts.find((x) => !x.upto || n <= x.upto))?.people ?? 1;
    return { gone, want, have: text.length };
  }
  // The roles that somebody has to have by now: some before the first message, others when a deal is going.
  needed = (c: Row) => this.missing(c).gone.filter((r) => r.need === "first" || (r.need === "deal" && this.going(c).length > 0));
  // Its deals that are open and past the first stage.
  going = (c: Row) => this.dealsOf(c).filter((d) => isOpenDeal(d) && !isFirstStage(d.stage));
  barred(c: Row): boolean {
    const mails = this.peopleOf(c).filter((p) => p.email).map((p) => p.email.toLowerCase());
    return mails.length > 0 && mails.every((m) => this.never.has(m) || this.never.has(m.split("@").at(-1)!));
  }
  // What a message needs and we do not know, or know badly.
  beforeWriting(company: string, person: string, mail: string, segment = ""): { level: "block" | "warn"; text: string }[] {
    const c = this.rowOf.get(company);
    if (!c) return [];
    const out: { level: "block" | "warn"; text: string }[] = [];
    const say = (level: "block" | "warn", text: string) => void out.push({ level, text });
    if (this.broken) say("block", "playbooks/market.json cannot be read, so nobody has checked if what a message needs is known");
    const email = mail.trim().toLowerCase();
    const p = this.peopleOf(c).find((x) => x.person_id === person || (!!email && !person && x.email.toLowerCase() === email));
    for (const d of this.market.facts) {
      if (!d.stop || (d.of === "person" && !p)) continue;
      const what = low(d.name);
      const f = this.facts.now(d.of === "person" ? p!.person_id : company, d.id, d.days, d.near, cellOf(d, d.of === "person" ? p! : c));
      if (d.id === "email" && (!email || (f && f.value.toLowerCase() !== email))) continue; // an address typed in the row is what they say it is
      if (!f) {
        if (d.id !== "email") say("block", `nobody knows this, and a message needs it: ${what}`);
      } else if (GUESS.includes(f.sure)) say("block", `the ${what} is a guess (${f.source}). A person has to know it before: facts.py accept ${f.id} --by <who>`);
      else if (f.against.length) say("block", `two sources disagree about this: ${what}`);
      else if (f.sure === "accepted") say("warn", `the ${what} is a guess (${f.source}), and somebody said yes to it`);
    }
    if (this.dead.has(email.split("@").at(-1)!)) say("block", "their domain receives no email");
    if (this.levels.length && this.tier(c) === this.levels.at(-1) && !this.barred(c)) say("block", `the profile rules them out. ${this.because(c)}`);
    if (this.segment.has(segment) && !this.segmentsOf(c).includes(segment)) say("warn", `this campaign is for ${this.segment.get(segment)!.name}, and nothing says that they are one`);
    return out;
  }
  // The lost deal and the signal that came after it, if something changed since then.
  reopened(c: Row): [Row, Row] | null {
    if (!this.over(c)) return null;
    const gone = this.dealsOf(c).reduce((a, b) => ((b.closed ?? "") > (a.closed ?? "") ? b : a));
    const after = this.signals(c).find((s) => s.date > (gone.closed ?? ""));
    return after ? [gone, after] : null;
  }

  // ---- all of them ----
  // Worth some work: with a deal that is going first, then by tier.
  queue(): Row[] {
    return once(this, "queue", () => {
      const at = (c: Row) => [!this.going(c).length, this.levels.includes(this.tier(c)) ? this.levels.indexOf(this.tier(c)) : 9, c.company_id];
      return this.companies.filter((c) => this.buyer(c) && !this.barred(c) && !this.bought(c) && (!this.levels.length || this.tier(c) !== this.levels.at(-1)) && (!this.over(c) || this.reopened(c)))
        .map((c) => ({ c, k: at(c) })).sort((a, b) => by(a.k, b.k)).map((x) => x.c);
    });
  }
  // All that disagrees or is too old.
  doubts(): Doubt[] {
    return once(this, "doubts", () => {
      const defs = definitions(this.market);
      const rows = new Map([...this.rowOf, ...this.tables.people.map((p): [string, Row] => [p.person_id, p])]);
      return [...this.facts.of.keys()].flatMap((key) => {
        const [who, field] = [key.slice(0, key.indexOf(" ")), key.slice(key.indexOf(" ") + 1)];
        const [def, row] = [defs.get(field), rows.get(who)];
        const fact = def && row && field !== "signal" ? this.facts.now(who, field, def.days, def.near, cellOf(def, row)) : null;
        return fact && (fact.against.length || fact.stale) ? [{ who, name: row!.name, company: row!.company_id, def: def!, fact }] : [];
      });
    });
  }
  // One row for each segment, who is in none of the main division, and who is in two that contradict.
  coverage(): { rows: Coverage[]; none: Row[]; two: [Row, string[]][] } {
    return once(this, "coverage", () => {
      const rows = new Map(this.market.segments.map((s): [string, Coverage] => [s.id, { ...s, companies: [], maybe: 0, best: 0, touched: 0, answered: 0, open: 0, won: 0, money: 0 }]));
      const main = this.market.divisions.find((d) => d.main)?.id ?? "";
      const none: Row[] = [];
      const two: [Row, string[]][] = [];
      for (const c of this.companies.filter(this.buyer)) {
        const [deals, log] = [this.dealsOf(c), this.logOf(c)];
        for (const [division, [yes, maybe]] of this.placed(c)) {
          if (division === main && !yes.length) none.push(c);
          if (yes.length > 1) two.push([c, yes]);
          for (const s of maybe) rows.get(s)!.maybe++;
          for (const s of yes) {
            const r = rows.get(s)!;
            r.companies.push(c.company_id);
            r.best += Number(!!this.levels.length && this.tier(c) === this.levels[0]);
            r.touched += Number(log.some((x) => x.direction === "out" || x.direction === "both"));
            r.answered += Number(log.some((x) => x.direction === "in" || x.direction === "both"));
            r.open += Number(deals.some(isOpenDeal));
            r.won += Number(this.bought(c));
            r.money += sum(deals.filter(isWon).map((d) => Number(d.value_eur || 0)));
          }
        }
      }
      return { rows: [...rows.values()], none, two };
    });
  }
  // The ones where an hour changes most at the top.
  next(): Next[] {
    return once(this, "next", () => {
      const thin = new Set(this.coverage().rows.filter((r) => r.market && r.companies.length * 10 < r.market.n).map((r) => r.id));
      const names = new Map(this.market.signals.map((s) => [s.id, s.name.toLowerCase()]));
      const out = this.queue().flatMap((c) => {
        const [seen, again] = [this.judge(c), this.reopened(c)];
        const [asks, need, signals] = [seen.filter(isPending), this.needed(c), this.signals(c)];
        if (!asks.length && !need.length && !again) return [];
        const why: [number, string][] = [];
        const value = this.value(c);
        if (again) why.push([0, `it was lost (${again[0].lost_kind || again[0].lost_reason}), and since then: ${names.get(again[1].value)}`]);
        else if (signals.length) why.push([0, `${names.get(signals[0].value)} on ${signals[0].date}`]);
        if (this.going(c).length) why.push([1, `a deal is going${value ? `, ${amount(value)}` : ""}`]);
        if (asks.length === 1) why.push([2, `one question away from ${this.levels[0]}`]);
        if (seen.some((x) => x.kind === "adds" && x.state === "yes" && x.about === "people")) why.push([3, "somebody they trust told them"]);
        if (this.segmentsOf(c).some((s) => thin.has(s))) why.push([4, "we have few of that segment"]);
        const place = [...(why.length ? why.map(([n]) => n) : [9]), 9];
        return [{
          company: c,
          ask: asks.length ? asks[0].ask : need.length ? `Who ${need[0].name.toLowerCase()} there?` : "Is it still a no?",
          about: asks.length ? `${asks[0].name}, ${asks[0].why || "no"}` : need.length ? `nobody we know ${need[0].name.toLowerCase()}` : "what changed",
          why: why.map(([, t]) => t), key: [asks.length, -(value ?? 0), c.company_id], place,
        }];
      });
      return out.sort((a, b) => by(a.place, b.place) || by(a.key, b.key));
    });
  }
  // What is missing where it matters, the companies that matter most first, and where to look.
  plan({ tier = "", segment = "", n = 20 } = {}): Missing[] {
    const out: Missing[] = [];
    const paid = new Set(["hunter", "apollo"].filter((id) => !paidOn(this.tables.limits).has(id)));
    for (const c of this.queue()) {
      const level = this.tier(c);
      if ((tier && level !== tier) || (segment && !this.segmentsOf(c).includes(segment))) continue;
      for (const d of this.market.facts) {
        if (!(d.for ?? []).includes(level)) continue;
        for (const person of d.of === "company" ? [null] : this.peopleOf(c)) {
          const who = person ? person.person_id : c.company_id;
          const now = this.facts.now(who, d.id, d.days, d.near, cellOf(d, person ?? c));
          if (now && !now.stale && !GUESS.includes(now.sure)) continue;
          const looked = this.facts.looked(who, d.id);
          const from = d.from ?? [];
          const start = now ? Math.max(0, from.indexOf(now.sure)) : 0;
          const ways = from.filter((w) => !looked.has(w) && !(now?.sure === "pattern" && w === "pattern")).slice(start).filter((w) => !paid.has(w));
          out.push({ company: c, person, fact: d, way: ways[0] ?? "", now });
        }
      }
      if (out.length >= n) break;
    }
    return out.slice(0, n);
  }
  // Two sources that disagree, and a deal with somebody that the profile does not back. scripts/crm.py check says the same.
  check(): Finding[] {
    const out = this.doubts().filter((x) => x.fact.against.length).map(({ name, company, def, fact: f }): Finding => {
      const other = f.against[0];
      return { id: f.id || other.fact_id, company_id: company, kind: "fact", text: `${name}, ${low(def.name)}: ${f.source} says ${f.value} and ${other.source} says ${other.value}` };
    });
    for (const c of this.companies) {
      if (!this.going(c).length) continue;
      const tier = this.tier(c);
      if (tier && tier !== c.fit) out.push({ id: c.company_id, company_id: c.company_id, kind: "fit", text: `${c.name} is ${c.fit || "nothing"} in the table and the evidence says ${tier}. ${this.because(c)}` });
    }
    return out;
  }
  // Where the table does not say what the evidence says. A company that said no keeps what it had.
  // How many are in the first tier, of the ones that could buy. Whoever says how many fit takes it from here (scripts/market.py best).
  best = () => once(this, "best", () => {
    const buyers = this.companies.filter(this.buyer);
    return { best: this.levels.length ? buyers.filter((c) => this.tier(c) === this.levels[0]).length : 0, buyers: buyers.length };
  });
  off = () => once(this, "off", () => this.companies.filter((c) => this.tier(c) && this.tier(c) !== c.fit && !this.over(c)));
  talked = (c: Row) => talkedTo(this.logOf(c)).size;
  // The open deals past the first stage where one person has talked to us, or nobody. Every page that says how many deals hang
  // on one person takes them from here (hanging in scripts/market.py).
  hanging = () => once(this, "hanging", () => goingOf(this.tables.deals).filter((d) => talkedTo(this.log.get(d.company_id) ?? []).size < 2));
  // What happened, who acts, until when, and if somebody did.
  happened(): { company: Row; signal: Signal; row: Row; until: string; did: string }[] {
    return once(this, "happened", () => {
      const kinds = new Map(this.market.signals.map((s) => [s.id, s]));
      return this.companies.flatMap((c) => this.signals(c).map((r) => {
        const signal = kinds.get(r.value)!;
        const did = this.logOf(c).filter((x) => (x.direction === "out" || x.direction === "both") && x.date > r.date).reduce((m, x) => (!m || x.date < m ? x.date : m), "");
        return { company: c, signal, row: r, until: addDays(r.date, signal.within || 7), did };
      })).sort((a, b) => by([!!a.did, a.until, a.company.company_id], [!!b.did, b.until, b.company.company_id]));
    });
  }
  // The companies whose story has an end.
  groups(): { bought: Row[]; left: Row[]; lost: Row[] } {
    const out = { bought: [] as Row[], left: [] as Row[], lost: [] as Row[] };
    for (const c of this.companies.filter(this.buyer)) {
      const to = this.facts.now(c.company_id, "left") ? "left" : this.bought(c) ? "bought" : this.over(c) ? "lost" : null;
      if (to) out[to].push(c);
    }
    return out;
  }
  // Companies like the three that pay most and have not left, with what they share.
  alike(ref = ""): { models: Row[]; rows: { company: Row; model: Row; both: string[] }[] } {
    const bought = this.companies.filter((c) => this.bought(c) && !this.facts.now(c.company_id, "left"));
    const models = ref ? bought.filter((c) => c.company_id === ref) : [...bought].sort((a, b) => (this.value(b) ?? 0) - (this.value(a) ?? 0)).slice(0, 3);
    const of = models.map((m) => ({ m, ...this.traits(m) }));
    const rows = this.queue().flatMap((c) => {
      const mine = this.traits(c);
      let best: { company: Row; model: Row; both: string[] } | null = null;
      for (const { m, traits, size } of of) {
        const both = [...mine.traits].filter((t) => traits.has(t)).map((t) => t.slice(t.indexOf("|") + 1)).sort(cmp);
        if (mine.size && size && Math.abs(mine.size - size) <= 0.35 * Math.max(mine.size, size)) both.push(`${mine.size} people and ${size}`);
        if (both.length >= 2 && (!best || both.length > best.both.length)) best = { company: c, model: m, both };
      }
      return best ? [best] : [];
    });
    return { models, rows: rows.sort((a, b) => b.both.length - a.both.length || cmp(a.company.company_id, b.company.company_id)) };
  }
  private traits(c: Row): { traits: Set<string>; size: number | null } {
    const out = new Set(this.segmentsOf(c).map((i) => this.segment.get(i)!).filter((s) => s.by !== "moment").map((s) => `segment|${s.name}`));
    for (const k of ["country", "region"]) if (c[k]) out.add(`${k}|${c[k]}`);
    for (const i of (c.source ?? "").match(/C\d{4,}/g) ?? []) out.add(`name|brought by ${i}`);
    return { traits: out, size: number(this.look(c, "size")[0]?.[0]) };
  }
  // What gave good ones, the dead ends, and what nobody tried, of crm/sources.csv.
  places(sources: Row[], segment = ""): { good: Place[]; dead: Place[]; untried: Place[] } {
    const out = { good: [] as Place[], dead: [] as Place[], untried: [] as Place[] };
    for (const row of sources) {
      const said = (row.match ?? "").split(";").filter((w) => tokens(w).length);
      const mine = said.length ? this.companies.filter((c) => said.some((w) => spaced(c.source).includes(spaced(w))) && (!segment || this.segmentsOf(c).includes(segment))) : [];
      const place = { row, mine, best: this.levels.length ? mine.filter((c) => this.tier(c) === this.levels[0]).length : 0, won: mine.filter(this.bought).length };
      const named = (row.segment ?? "").split(";").map((s) => s.trim()).filter(Boolean);
      if (segment && named.length && !named.includes(segment)) continue;
      if (row.verdict === "not-tried") out.untried.push(place);
      else if (row.verdict === "never" || row.kept === "0") out.dead.push(place);
      else if (mine.length || named.length || !segment) out.good.push(place);
    }
    out.good.sort((a, b) => by([-a.won, -a.best / Math.max(1, Number(a.row.minutes || 60)), -a.mine.length], [-b.won, -b.best / Math.max(1, Number(b.row.minutes || 60)), -b.mine.length]));
    return out;
  }
}
export type Place = { row: Row; mine: Row[]; best: number; won: number };
// Does this condition rule a company out? A no about the people does not: we speak to the wrong one, and that changes.
export const isAgainst = (x: Judged) => (x.kind === "out" && x.state === "yes") || (x.kind === "must" && x.state === "no" && x.about !== "people");
export const isPending = (x: Judged) => x.kind === "must" && (x.state === "unknown" || (x.state === "no" && x.about === "people"));

// ---------- What is wrong with the file, and changing it ----------

export const rulesOf = (d: Market): Record<string, string> => Object.fromEntries(d.criteria.map((c) => [c.id, [c.kind, c.read].filter(Boolean).join(" ")]));
const sameRules = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

export const wrongMarket = (d: Market, columns: string[], versions = true): string[] => {
  const out: string[] = [];
  const say = (t: string) => void out.push(`${MARKET}: ${t}`);
  const ids: Record<string, string[]> = {};
  for (const key of LISTS) {
    const found = d[key] as unknown as Obj[];
    if (!Array.isArray(found) || (key !== "types" && !found.every((x) => x && typeof x === "object" && !Array.isArray(x)))) {
      say(`${key} has to be a list`);
      return out;
    }
    if (key === "types" || key === "contacts" || key === "history") continue;
    ids[key] = found.map((x) => x.id as string);
    found.forEach((x, n) => {
      if (typeof x.id !== "string" || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(x.id)) say(`${key} has something with the id "${String(x.id ?? "")}". It has letters, numbers, - and _`);
      else if (ids[key].slice(0, n).includes(x.id)) say(`${x.id} is twice in ${key}`);
      else if (key !== "tiers" && !String(x.name ?? "").trim()) say(`${x.id} has no name`);
    });
  }
  for (const i of ids.facts) if (ids.criteria.includes(i)) say(`${i} is a condition and a fact at the same time. Give one of them another id`);
  const known = new Set([...columns, ...WORKED_OUT, ...ids.facts, ...ids.criteria]);
  const read = (key: "criteria" | "segments", id: string, rule: string | undefined) => {
    try {
      for (const [name] of conditions(rule)) {
        if (!known.has(name)) say(`${id} asks for ${name}, which is not a column, a fact or a condition`);
        else if (name === "segments" || (key === "criteria" && [...ids.criteria, "tier"].includes(name))) say(`${id} asks for ${name}, and that is worked out after it`);
      }
    } catch (e) {
      say(`${id}. ${(e as Error).message}`);
    }
  };
  for (const x of d.criteria) read("criteria", x.id, x.read);
  for (const x of d.segments) read("segments", x.id, x.rule);
  for (const x of d.criteria) {
    if (!(x.kind in KINDS)) say(`${x.id} has the kind "${x.kind ?? ""}". It can be ${Object.keys(KINDS).join(", ")}`);
    if (!(x.about in ABOUT)) say(`${x.id} is about "${x.about ?? ""}". It can be ${Object.keys(ABOUT).join(", ")}`);
  }
  for (const x of d.tiers) if (!(x.effort in EFFORT)) say(`${x.id} has the effort "${x.effort ?? ""}". It can be ${Object.keys(EFFORT).join(", ")}`);
  if (d.criteria.length && d.tiers.length < 3) say("there have to be three tiers: all is true, something is pending, and ruled out");
  for (const x of d.facts) {
    if (x.of !== "company" && x.of !== "person") say(`${x.id} is of "${String(x.of ?? "")}". A fact is of a company or of a person`);
    if (!String(x.why ?? "").trim()) say(`${x.id} does not say what it is for. A field that nobody uses is not filled`);
    for (const w of x.from ?? []) if (!(w in WAYS)) say(`${x.id} looks in "${w}". It can be ${Object.keys(WAYS).join(", ")}`);
  }
  for (const x of d.segments) {
    if (!ids.divisions.includes(x.by)) say(`${x.id} divides by "${x.by ?? ""}", which is not in divisions`);
    const m = x.market;
    if (m && !(typeof m === "object" && Number.isInteger(m.n) && String(m.how ?? "").trim() && ["counted", "estimate"].includes(m.sure))) say(`${x.id} says how many there are without saying how they were counted. It needs n, how, and sure (counted or estimate)`);
  }
  if (versions && !out.length && !sameRules(rulesOf(d), d.history.at(-1)?.criteria ?? {})) say('the profile changed and no version says why. python3 scripts/market.py version --by <who> --why "..."');
  return out;
};

export type Move = { company: Row; was: string; now: string };
export const moves = (was: World, now: World): Move[] => now.companies.map((c) => ({ company: c, was: was.tier(c), now: now.tier(c) })).filter((x) => x.was !== x.now);
export const told = (changes: Move[]) => changes.slice(0, 12).map((x) => `${x.company.company_id} to ${x.now || "none"}`).join(", ") + (changes.length > 12 ? ` and ${changes.length - 12} more` : "");
export const differs = (old: Record<string, string>, now: Record<string, string>) =>
  [...Object.keys(now).filter((i) => !(i in old)).map((i) => `${i} is new, ${now[i]}`), ...Object.keys(old).filter((i) => !(i in now)).map((i) => `${i} is gone`),
    ...Object.keys(now).filter((i) => i in old && old[i] !== now[i]).map((i) => `${i} was ${old[i]} and is ${now[i]}`)].join(". ");

// The rule for everybody else, of a rule with one condition. "" if it has more.
export const opposite = (rule: string): string => {
  const found = conditions(rule);
  if (found.length !== 1) return "";
  const [field, op, values] = found[0];
  const other = ({ "=": "!=", "!=": "=", has: "hasnt", hasnt: "has", empty: "known", known: "empty" } as Record<string, string>)[op];
  if (other) return [field, other, values.join("|")].filter(Boolean).join(" ");
  const n = number(values[0])!;
  return Number.isInteger(n) ? `${field} ${op === ">=" ? "<=" : ">="} ${op === ">=" ? n - 1 : n + 1}` : "";
};
// One rule for two that differ in the values of one condition. "" if it is not that simple, and then a person writes it.
export const joined = (a: string, b: string): string => {
  const [x, y] = [conditions(a), conditions(b)];
  const is = (p: Condition, q: Condition) => JSON.stringify(p) === JSON.stringify(q);
  if (x.length === y.length && x.every((c, i) => is(c, y[i]))) return a;
  const [mine, theirs] = [x.filter((c) => !y.some((q) => is(c, q))), y.filter((c) => !x.some((q) => is(c, q)))];
  const text = (found: Condition[]) => found.map(([f, o, v]) => [f, o, v.join("|")].filter(Boolean).join(" ")).join("; ");
  // The two halves of one that was divided.
  if (mine.length === 1 && theirs.length === 1 && x.length > 1 && opposite(text(mine)) === text(theirs)) return text(x.filter((c) => y.some((q) => is(c, q))));
  if (mine.length !== 1 || theirs.length !== 1 || mine[0][0] !== theirs[0][0]) return "";
  const [[field, op, values]] = mine;
  const [[, other, more]] = theirs;
  const both = x.filter((c) => y.some((q) => is(c, q)));
  if (op === other && (op === "=" || op === "has")) both.push([field, op, [...new Set([...values, ...more])]]);
  else if ((op === ">=" && other === "<=") || (op === "<=" && other === ">=")) both.push([field, "known", []]);
  else return "";
  return text(both);
};

// The market of the brain that is open, worked out once for each version of its tables. A file that cannot be read is an empty profile.
export const marketOf = (crm: Tables & { market: string }, day: string): World => once(crm, `market:${day}`, () => { const m = readMarket(crm.market); return new World(m ?? full({}), crm, day, !m); });
