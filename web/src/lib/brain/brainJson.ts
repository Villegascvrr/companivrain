import { DEFAULTS, type FieldTable, settled, type Stage, wrongCampaign, wrongGtm, wrongMail, wrongSaving, wrongThen } from "./config";
import { FIXED, KEY, OWN_TYPES, type OwnType } from "./ownTypes";
import { isDate } from "../text/dates";
import { FIELD_TABLES, FIELD_TYPES } from "./fields";
import { Conflict, type Op } from "../github/saver";

// How a settings file is written, checked and changed. scripts/settings.py writes it the same way and scripts/validate.py
// checks it with the same sentences. tests/settings.test.ts compares them.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  return ka.length === Object.keys(b).filter((k) => b[k] !== undefined).length && ka.every((k) => k in b && same(a[k], b[k]));
};

// ---------- Writing ----------
// One stage, person or item of a list in each line, so two people who touch different ones do not clash in git. What has not
// changed keeps the text it had, letter by letter.
type Node = { text: string; value: Json; items?: Node[]; keys?: Map<string, Node> };
const nodeOf = (text: string): Node => {
  let i = 0;
  const space = () => {
    while (/\s/.test(text[i] ?? "")) i++;
  };
  const string = () => {
    const from = i++;
    while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    return text.slice(from, ++i);
  };
  const read = (): Node => {
    space();
    const from = i;
    const items: Node[] = [];
    const keys = new Map<string, Node>();
    const open = text[i];
    if (open === "{" || open === "[") {
      i++;
      for (space(); text[i] !== "}" && text[i] !== "]"; space()) {
        if (open === "{") {
          const key = JSON.parse(string()) as string;
          space();
          i++; // the colon
          keys.set(key, read());
        } else items.push(read());
        space();
        if (text[i] === ",") i++;
      }
      i++;
    } else if (open === '"') string();
    else while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    const raw = text.slice(from, i);
    return { text: raw, value: JSON.parse(raw) as Json, ...(open === "{" && { keys }), ...(open === "[" && { items }) };
  };
  return read();
};

const inline = (v: Json, tight: boolean): string => {
  if (Array.isArray(v)) return `[${v.map((x) => inline(x, tight)).join(", ")}]`;
  if (!isObj(v)) return JSON.stringify(v);
  const cells = Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x, tight)}`).join(", ");
  return !cells ? "{}" : tight ? `{${cells}}` : `{ ${cells} }`;
};
const pad = (depth: number) => "  ".repeat(depth);
const ofObjects = (v: Json): v is Obj[] => Array.isArray(v) && v.length > 0 && v.every(isObj);
const clean = (v: Obj): Obj => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));

const render = (v: Json, was: Node | undefined, depth: number): string => {
  if (was && same(v, was.value)) return was.text;
  if (ofObjects(v)) {
    const long = !!was?.items?.length && was.items.every((x) => x.text.includes("\n"));
    const tight = !!was?.items?.length && was.items[0].text.startsWith('{"');
    const entry = (x: Obj) =>
      was?.items?.find((o) => same(o.value, x))?.text ??
      // A pipeline: each of its stages keeps its own line.
      (Object.values(x).some(ofObjects) ? render(x, was?.items?.find((o) => isObj(o.value) && o.value.id === x.id), depth + 1) : long ? JSON.stringify(x, null, 2).split("\n").join(`\n${pad(depth + 1)}`) : inline(clean(x), tight));
    return `[\n${v.map((x) => pad(depth + 1) + entry(x)).join(",\n")}\n${pad(depth)}]`;
  }
  if (isObj(v) && Object.keys(v).length && (depth === 0 || was?.text.includes("\n") || Object.values(v).some(ofObjects)))
    return `{\n${Object.entries(clean(v)).map(([k, x]) => `${pad(depth + 1)}${JSON.stringify(k)}: ${render(x, was?.keys?.get(k), depth + 1)}`).join(",\n")}\n${pad(depth)}}`;
  return inline(v, false);
};
export const writeJson = (old: string | null, value: Json) => `${render(value, old?.trim() ? nodeOf(old) : undefined, 0)}\n`;

// ---------- Checking ----------
export const COLUMN_OF = Object.fromEntries(FIELD_TABLES.map((t) => [t.id, t.table.path])) as Record<FieldTable, string>;
// The tool uses these by itself, so they can change their name and not go.
export const LOCKED: Record<string, string[]> = { channels: ["email"], kinds: ["call", "email", "admin"] };
export const ALWAYS_SHOWN = ["today", "todo", "settings"];
export const isZone = (name: Json | undefined) => {
  if (typeof name !== "string" || !/^[A-Z][A-Za-z0-9_+/-]*$/.test(name)) return false;
  try {
    return !!new Intl.DateTimeFormat("en-GB", { timeZone: name });
  } catch {
    return false;
  }
};
const LOGO = /^(web\/public|brand)\/[\w./-]+\.(svg|png)$/i;
export const wrongLogo = (path: Json | undefined): string | null => {
  if (typeof path !== "string" || !LOGO.test(path) || path.split("/").includes("..")) return "the logo has to be an SVG or a PNG in brand/ or in web/public/, like brand/logo.svg";
  return /\.png$/i.test(path) && !path.startsWith("web/public/") ? "a logo in PNG has to be in web/public/. In brand/ it can only be an SVG" : null;
};
const texts = (v: Json | undefined) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []) as string[];
const whole = (v: Json | undefined, low: number, high: number) => typeof v === "number" && Number.isInteger(v) && v >= low && v <= high;

// What is wrong with brain.json. `columns` are the ones of each table, and `exists` says if a file is there.
export const configProblems = (c: Obj, columns: Record<FieldTable, string[]>, exists: (path: string) => boolean = () => true): string[] => {
  const out: string[] = [];
  const say = (part: string, text: string) => void out.push(`brain.json, ${part}: ${text}`);
  const listed = (part: string, key: string, what: string, found: Json | undefined): Obj[] => {
    if (found === undefined || found === null) return [];
    if (!Array.isArray(found) || !found.every(isObj)) {
      say(part, `${key} has to be a list`);
      return [];
    }
    const ids: string[] = [];
    const names: string[] = [];
    for (const x of found as Obj[]) {
      const { id, name } = x;
      if (typeof id !== "string" || !/^[A-Za-z0-9_-]+$/.test(id)) {
        say(part, `a ${what} has ${id ? `the id ${String(id)}` : "no id"}. An id has letters, numbers, - and _`);
        continue;
      }
      if (ids.includes(id)) say(part, `two of them have the id ${id}`);
      ids.push(id);
      if (typeof name !== "string" || !name.trim()) say(part, `${id} has no name`);
      else if (names.includes(name.trim().toLowerCase()) && key !== "people") say(part, `two of them are called ${name.trim()}`);
      else names.push(name.trim().toLowerCase());
    }
    return (found as Obj[]).filter((x) => typeof x.id === "string");
  };

  // Company
  if (typeof c.company !== "string" || !c.company.trim()) say("Company", "the company has no name");
  if (c.currency !== undefined && c.currency !== null && !(typeof c.currency === "string" && /^[A-Z]{3}$/.test(c.currency))) say("Company", `${String(c.currency)} is not a currency. Three capital letters, like EUR`);
  if (c.timezone && !isZone(c.timezone)) say("Company", `${String(c.timezone)} is not a time zone. They look like Europe/Madrid`);
  if (c.language && !(typeof c.language === "string" && /^[a-z]{2}$/.test(c.language))) say("Company", "the language of the team has to be two letters, like en or fr");
  if (c.transcribe && c.transcribe !== "computer" && c.transcribe !== "elevenlabs") say("Company", "recordings become text with computer or elevenlabs, and nothing else");
  if (c.today !== undefined && c.today !== null && !(typeof c.today === "string" && isDate(c.today))) say("Company", "today is not a date like 2027-03-16. Only an example has a fixed day");
  if (c.logo !== undefined && c.logo !== null) {
    const wrong = wrongLogo(c.logo);
    if (wrong) say("Company", wrong);
    else if (!exists(c.logo as string)) say("Company", `the logo ${c.logo as string} is not there`);
  }
  if (c.quiet_days !== undefined && c.quiet_days !== null && !whole(c.quiet_days, 1, 365)) say("Pipeline", "the days until a deal is quiet have to be a number from 1 to 365");

  // People
  const people = listed("People", "people", "person", c.people);
  const emails: string[] = [];
  for (const p of people) {
    if (p.id === "agent" || p.id === "company") say("People", `nobody can have the id ${p.id}, the tool uses it`);
    for (const key of ["email", "role", "team", "github"]) if (p[key] !== undefined && p[key] !== null && typeof p[key] !== "string") say("People", `the ${key} of ${p.id as string} has to be a text`);
    const email = typeof p.email === "string" ? p.email.trim().toLowerCase() : "";
    if (email && !/^[^@\s]+@[^@\s]+$/.test(email)) say("People", `${email} is not an email. The one of ${p.id as string} has to be the one that they have in git, like ana@example.com`);
    if (email && emails.includes(email)) say("People", `two people have the email ${email}`);
    emails.push(email);
    const more = p.emails;
    if (more !== undefined && more !== null && !(Array.isArray(more) && more.every((x) => typeof x === "string"))) say("People", `the emails of ${p.id as string} have to be a list of addresses`);
    else for (const other of new Set(((more as string[] | null | undefined) ?? []).map((x) => x.trim().toLowerCase()).filter((x) => x && x !== email))) {
      if (emails.includes(other)) say("People", `two people have the email ${other}`);
      emails.push(other);
    }
    if (p.left && !isDate(String(p.left))) say("People", `the day ${p.id as string} left is not a date`);
  }
  if (!people.some((p) => !p.left)) say("People", "nobody works here. There has to be at least one person who has not left");

  // Your own fields
  let fields = c.fields ?? {};
  if (!isObj(fields)) {
    say("Your own fields", "fields has to be an object");
    fields = {};
  }
  const own = {} as Record<FieldTable, Obj[]>;
  for (const { id: table, table: t } of FIELD_TABLES) {
    own[table] = listed("Your own fields", table, "field", (fields as Obj)[table]);
    for (const f of own[table]) {
      const id = f.id as string;
      const free = id === "pipeline" && !(Array.isArray(c.pipelines) && c.pipelines.length); // without pipelines, that column is theirs
      if (t.cols.includes(id) || (t.later?.includes(id) && !free)) say("Your own fields", `${id} is already a column of ${t.path}`);
      else if (!columns[table].includes(id)) say("Your own fields", `${id} is not a column of ${t.path} yet. Add it to the first line, and a comma to every row`);
      if (!FIELD_TYPES.some((x) => x.id === f.type)) say("Your own fields", `${id} has no type. It can be ${FIELD_TYPES.map((x) => x.id).join(", ")}`);
      else if (f.type === "choice" && !texts(f.options).length) say("Your own fields", `${id} is one of a list, and the list is empty`);
    }
  }

  // Your own tables
  const TYPES = OWN_TYPES.map((t) => t.id as string);
  const letters: string[] = [];
  for (const t of listed("Your own tables", "tables", "table", c.tables)) {
    const id = t.id as string;
    const say2 = (text: string) => say("Your own tables", text);
    if (typeof t.letters !== "string" || !/^[A-Z]{2}$/.test(t.letters)) say2(`${id} needs two capital letters for the ids of its rows, like BU`);
    else if (letters.includes(t.letters)) say2(`two tables have the letters ${t.letters}`);
    else letters.push(t.letters);
    const cols = listed("Your own tables", `columns of ${id}`, "column", t.columns);
    if (cols[0]?.type !== "text") say2(`the first column of ${id} has to be a text, which is the name of each row`);
    for (const f of cols) {
      const [col, type] = [f.id as string, f.type as OwnType];
      const fixed = FIXED[type];
      const owner = Object.entries(FIXED).find(([, x]) => x === col)?.[0];
      if (!TYPES.includes(type)) say2(`${col} of ${id} has no type. It can be ${TYPES.join(", ")}`);
      else if (type === "choice" && !texts(f.options).length) say2(`${col} of ${id} is one of a list, and the list is empty`);
      if (col === KEY) say2(`${KEY} is the column of the ids of ${id}, so no other one can have that id`);
      else if (fixed && col !== fixed) say2(`${col} of ${id} is a ${type}, so its id has to be ${fixed}`);
      else if (owner && owner !== type) say2(`${col} of ${id} is only for a ${owner}`);
    }
    if (t.view !== undefined && t.view !== null) {
      const v = isObj(t.view) ? t.view : {};
      if (!["table", "board", "calendar"].includes(v.as as string)) say2(`${id} is seen as a table, a board or a calendar`);
      else if (v.by && !cols.some((f) => f.id === v.by)) say2(`${id} is seen by ${String(v.by)}, which is not one of its columns`);
    }
  }

  // Pipeline
  const several = !!c.pipelines && !(Array.isArray(c.pipelines) && !c.pipelines.length);
  let pipes: Obj[] = [];
  if (several) {
    if (c.stages && !(Array.isArray(c.stages) && !c.stages.length)) say("Pipeline", "there are stages outside the pipelines. Each one goes inside its pipeline");
    pipes = listed("Pipeline", "pipelines", "pipeline", c.pipelines);
  } else if (c.stages !== undefined && c.stages !== null) pipes = [{ id: "", stages: c.stages }];
  let gone: Json | undefined = isObj(c.retired) ? c.retired.stages ?? [] : c.retired ? null : [];
  if (!Array.isArray(gone) || !gone.every((x) => isObj(x) && typeof x.id === "string")) {
    say("Pipeline", "retired has to be an object with the list of the stages that were removed");
    gone = [];
  }
  const retired = gone as Obj[];
  const known = [...columns.deals, ...own.deals.map((f) => f.id)];
  const kinds = (Array.isArray(c.kinds) && c.kinds.length ? c.kinds : (DEFAULTS.kinds as unknown as Json[])).filter(isObj).map((x) => x.id);
  const whereIs = new Map<string, string>();
  for (const p of pipes) {
    const pid = p.id as string;
    const stages = listed("Pipeline", "stages", "stage", p.stages);
    if (p.about !== undefined && p.about !== null && typeof p.about !== "string") say("Pipeline", `what ${pid} is for has to be a text`);
    if (p.customers !== undefined && p.customers !== null && typeof p.customers !== "boolean") say("Pipeline", `customers of ${pid} has to be true or false`);
    const results: (string | undefined)[] = [];
    for (const s of stages) {
      const id = s.id as string;
      if (retired.some((x) => x.id === id)) say("Pipeline", `${id} is the id of a stage that was removed. Use another one`);
      if ((whereIs.get(id) ?? pid) !== pid) say("Pipeline", `the stage ${id} is in ${whereIs.get(id)} and in ${pid}. Each one needs an id of its own`);
      if (!whereIs.has(id)) whereIs.set(id, pid);
      let needs = s.needs;
      if (needs !== undefined && needs !== null && !Array.isArray(needs)) {
        say("Pipeline", `what ${id} needs has to be a list`);
        needs = [];
      }
      for (const n of (needs as Json[] | undefined) ?? []) if (!known.includes(n as string)) say("Pipeline", `${id} needs ${String(n)}, which is not a column of ${COLUMN_OF.deals}`);
      for (const key of ["about", "proof"]) if (s[key] !== undefined && s[key] !== null && typeof s[key] !== "string") say("Pipeline", `${key} of ${id} has to be a text`);
      if (s.result !== undefined && s.result !== null && s.result !== "won" && s.result !== "lost") say("Pipeline", `${id} ends in ${String(s.result)}. A deal ends won or lost`);
      results.push(settled({ ...s, needs: needs ?? [] } as unknown as Stage).result);
      if (s.quiet_days !== undefined && s.quiet_days !== null && !whole(s.quiet_days, 1, 365)) say("Pipeline", `the days until quiet of ${id} have to be a number from 1 to 365`);
      if (s.chance !== undefined && s.chance !== null && !whole(s.chance, 0, 100)) say("Pipeline", `the chance of winning of ${id} has to be a number from 0 to 100`);
      const wrong = wrongThen(s.then, kinds);
      if (wrong) say("Pipeline", wrong.replace("%s", id));
    }
    if (stages.length || several) {
      const who = several && p.name ? `${String(p.name)} has` : "there is";
      if (!results.includes(undefined)) say("Pipeline", `${who} no stage for the deals that are open`);
      if (!results.includes("won")) say("Pipeline", `${who} no stage for the deals that are won`);
      if (!results.includes("lost")) say("Pipeline", `${who} no stage for the deals that are lost. Add one with "closed": true and "result": "lost"`);
    }
  }

  // Lists
  for (const [key, what] of [["channels", "channel"], ["kinds", "kind"], ["fits", "level"]]) {
    const found = listed("Lists", key, what, c[key]);
    const live = found.filter((x) => !x.off).map((x) => x.id);
    if (found.length) for (const i of LOCKED[key] ?? []) if (!live.includes(i)) say("Lists", `${i} cannot go from ${key}, the tool uses it`);
  }
  for (const key of ["company_types", "lost_reasons", "expense_categories"]) {
    const v = c[key];
    if (v !== undefined && v !== null && (!Array.isArray(v) || texts(v).length !== v.length)) say("Lists", `${key} has to be a list of words, with none empty`);
    else if (Array.isArray(v) && new Set(v.map((x) => String(x).trim().toLowerCase())).size !== v.length) say("Lists", `${key} has the same word twice`);
  }

  // Campaigns
  if (c.campaigns !== undefined && c.campaigns !== null && !isObj(c.campaigns)) say("Campaigns", "campaigns has to be an object");
  for (const [key, v] of Object.entries(isObj(c.campaigns) ? c.campaigns : {})) {
    const wrong = v === null || v === "" ? null : wrongCampaign(key, v);
    if (wrong) say("Campaigns", `${key} has to be ${wrong}`);
  }

  // Claude Code: who sends the emails, and how it saves
  for (const [key, wrong] of [["mail", wrongMail], ["saving", wrongSaving]] as const) {
    const said = c[key] === undefined || c[key] === null ? null : wrong(c[key]);
    if (said) say("Claude Code", said);
  }

  // Go to market
  if (c.gtm !== undefined && c.gtm !== null) {
    const wrong = wrongGtm(c.gtm);
    const who = isObj(c.gtm) ? c.gtm.answered_by : "";
    if (wrong) say("Go to market", wrong);
    else if (who && !people.some((p) => p.id === who && !p.left)) say("Go to market", `${String(who)}, who answers strangers, does not work here`);
  }

  // Sidebar
  const hidden = isObj(c.sidebar) ? c.sidebar.hidden : undefined;
  if ((c.sidebar && !isObj(c.sidebar)) || (hidden !== undefined && hidden !== null && !Array.isArray(hidden))) say("Sidebar", "sidebar has to be an object with the list of what is hidden");
  for (const i of ALWAYS_SHOWN) if (Array.isArray(hidden) && hidden.includes(i)) say("Sidebar", `${i} cannot be hidden`);
  return out;
};

// ---------- Changing ----------
// A change goes on top of the newest file: what this person changed, by id, and nothing else. If somebody else has changed the
// same thing meanwhile, it says so and nothing is saved.
const WORDS: Record<string, string> = { company: "the name of the company", what: "what the company does", quiet_days: "the days until a deal is quiet", needs: "what it needs", stages: "the stages", pipelines: "the pipelines", about: "what it is for", proof: "what they did to get there", people: "the people", name: "the name", campaigns: "the numbers of campaigns", mail: "who sends the emails", saving: "how it is saved", gtm: "the numbers of go to market" };
const clash = (what: string): never => {
  throw new Conflict(`Somebody else changed ${what} while you were here. Nothing was saved. Discard your changes, look at it again and repeat them.`);
};
const nameOf = (x: Obj) => String(x.name ?? x.id);
const withIds = (v: Json | undefined): v is Obj[] => Array.isArray(v) && v.length > 0 && v.every((x) => isObj(x) && typeof x.id === "string");
const listOr = (v: Json | undefined) => (Array.isArray(v) ? v : []);

// The things of `main`, and between them the ones that only `other` has, each one after the one it had before.
const weave = <T,>(main: T[], other: T[]): T[] => {
  const out = [...main];
  other.forEach((x, i) => {
    if (out.includes(x)) return;
    let at = 0;
    for (let j = i - 1; j >= 0 && !at; j--) at = out.indexOf(other[j]) + 1;
    out.splice(at || (i === 0 ? 0 : out.length), 0, x);
  });
  return out;
};
const ordered = <T,>(before: T[], after: T[], now: T[], keep: (x: T) => boolean): T[] => {
  const both = (xs: T[], ys: T[]) => xs.filter((x) => ys.includes(x));
  const moved = !same(both(before, after), both(after, before));
  return (moved ? weave(after, now) : weave(now, after)).filter(keep);
};

export const merge = (before: Json | undefined, after: Json | undefined, now: Json | undefined, what = "this"): Json | undefined => {
  if (same(before, after)) return now;
  if (same(now, before) || same(now, after)) return after;
  if ([before, after, now].every((v) => v === undefined || withIds(v) || (Array.isArray(v) && !v.length)) && [before, after, now].some(withIds)) {
    const [b, a, n] = [before, after, now].map((v) => new Map((listOr(v) as Obj[]).map((x) => [x.id as string, x])));
    const out = new Map<string, Obj>();
    for (const [id, mine] of a) {
      const was = b.get(id);
      const there = n.get(id);
      if (was && !there) {
        if (!same(was, mine)) throw new Conflict(`${nameOf(was)} is no longer there. Somebody has removed it, so nothing was saved.`);
      } else if (!was && there && !same(there, mine)) clash(nameOf(there));
      else out.set(id, was && there ? (merge(was, mine, there, nameOf(was)) as Obj) : mine);
    }
    for (const [id, theirs] of n) if (!b.has(id) && !out.has(id)) out.set(id, theirs);
    return ordered([...b.keys()], [...a.keys()], [...n.keys()], (id) => out.has(id)).map((id) => out.get(id)!);
  }
  if ([before, after, now].every((v) => v === undefined || (Array.isArray(v) && v.every((x) => !isObj(x))))) {
    const [b, a, n] = [before, after, now].map(listOr);
    return ordered(b, a, n, (x) => (a.includes(x) ? !b.includes(x) || n.includes(x) : !b.includes(x)));
  }
  if ([before, after, now].every((v) => v === undefined || isObj(v))) {
    const [b, a, n] = [before ?? {}, after ?? {}, now ?? {}] as Obj[];
    const out: Obj = {};
    for (const k of [...Object.keys(n), ...Object.keys(a).filter((x) => !(x in n))]) {
      const v = merge(b[k], a[k], n[k], WORDS[k] ? (what === "this" ? WORDS[k] : `${WORDS[k]} of ${what}`) : what === "this" ? k.replace(/_/g, " ") : what);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return clash(what);
};

export const readJson = (text: string | null): Json => {
  try {
    return JSON.parse(text || "{}") as Json;
  } catch {
    throw new Conflict("The file cannot be read, there is a comma, a quote or a bracket out of place. Fix it in the repository first.");
  }
};
// From `before`, what was on the screen, to `after`, what the person wants. `check` says what would be wrong with the result.
export const opJson = (path: string, before: Json, after: Json, label: string, check?: (v: Json) => string[]): Op => ({
  path,
  label,
  apply: (text) => {
    const now = readJson(text);
    const next = merge(before, after, now)!;
    const old = check ? check(now) : [];
    const wrong = check?.(next).find((p) => !old.includes(p));
    if (wrong) throw new Conflict(wrong.replace(/^brain\.json, [^:]+: ./, (x) => x.slice(-1).toUpperCase()));
    return writeJson(text, next);
  },
});
