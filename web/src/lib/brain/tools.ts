import { cut } from "../docs/docs";
import { keyIn } from "../github/keys";
import { today } from "../text/dates";
import { Conflict, type Op } from "../github/saver";

// The tools, the environment and the settings. settings/tools.json is the only one that the app writes, one entry at a time and on the
// newest text. The rules are the same as in scripts/environment.py, and tests/tools.test.ts compares both.

export const TOOLS = "settings/tools.json";
export const MANIFEST = "settings/environment.json";
export const SETTINGS = ".claude/settings.json";
export const EXPLAINED = ".claude/settings-explained.json";
export const SERVERS = ".mcp.json";
export const CHECK = /^context\/environment\/[^/]+\.json$/;

export type Gate = { on: boolean; tools?: string[]; free?: string[]; commands?: string[]; first?: string };
export type Tool = {
  id: string; name: string; kind: string; area?: string; for: string; use_when?: string; not_when?: string;
  cost: string; cost_note?: string; needs?: string; key?: string; hosts?: string[]; programs?: string[];
  install?: string; check?: string; ask?: string; never: string; link?: string; in_use?: boolean; notes?: string; gate?: Gate;
  [other: string]: unknown;
};
export const KINDS = [
  { id: "inside", t: "Inside", d: "They come with the brain and need nothing else." },
  { id: "optional", t: "Optional", d: "A script of this repository installs them on each machine that wants them. If one is missing, the rest works the same." },
  { id: "recommended", t: "Recommended", d: "Products of others. We say what they are for and link to their page. Start with none." },
] as const;

// null if the file cannot be read.
const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
export const parseTools = (text: string | null): Tool[] | null => {
  if (!text?.trim()) return [];
  const list = parse(text);
  return Array.isArray(list) && list.every((t) => isObject(t) && typeof t.id === "string") ? (list as Tool[]) : null;
};

// ---------- The rules ----------

const NAMED = /(password|secret|token|api[_-]?key)\s*=\s*[^\s$]{6,}/i;
const LONG = /(?<![\p{L}\p{N}_/.-])[A-Za-z0-9_+=-]{20,}(?![\p{L}\p{N}_/.])/gu;
// Whether a text looks like the value of a key and not like its name.
export const secret = (value: string) => !!keyIn(value) || NAMED.test(value) || (value.match(LONG) ?? []).some((w) => /[a-z]/.test(w) && /[A-Z]/.test(w) && /[0-9]/.test(w));
const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(texts) : isObject(v) ? Object.values(v).flatMap(texts) : []);

const strings = (v: unknown, pattern: RegExp) => Array.isArray(v) && v.every((x) => typeof x === "string" && pattern.test(x));
const ID = /^[a-z0-9][a-z0-9-]*$/;
const KEY = /^([A-Z][A-Z0-9_]*)?$/;
const HOST = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const PROGRAM = /^[A-Za-z0-9._-]+$/;
const LINK = /^(https:\/\/\S+)?$/;
const LACKS = { name: "its name", for: "what it is for", never: "what it may never do" } as const;

export const toolProblems = (tools: unknown): string[] => {
  if (!Array.isArray(tools) || !tools.every(isObject)) return ["it has to be a list of tools"];
  const out: string[] = [];
  const ids = tools.map((t) => t.id);
  tools.forEach((t, i) => {
    const key = t.id;
    if (typeof key !== "string" || !ID.test(key)) return void out.push(`a tool has the id ${JSON.stringify(key ?? null)}. It is a short name in small letters, with hyphens`);
    const say = (what: string) => void out.push(`${key} ${what}`);
    if (ids.indexOf(key) !== i) say("is there twice");
    for (const [f, what] of Object.entries(LACKS)) if (typeof t[f] !== "string" || !(t[f] as string).trim()) say(`lacks ${what}`);
    if (!KINDS.some((k) => k.id === t.kind)) say("has to be inside, optional or recommended");
    if (t.cost !== "free" && t.cost !== "paid") say("has to be free or paid");
    const has = (f: string, empty: unknown) => (f in t ? t[f] : empty);
    const text = (v: unknown, pattern: RegExp) => typeof v === "string" && pattern.test(v);
    if (!text(has("link", ""), LINK)) say("has a link that does not start with https://");
    if (!text(has("key", ""), KEY)) say("has a key that is not a name in capitals, like SOME_API_KEY");
    if (!strings(has("hosts", []), HOST)) say("has an address that is not a host, like api.example.com");
    if (!strings(has("programs", []), PROGRAM)) say("has a program that is not one word, like node");
    if (typeof has("in_use", false) !== "boolean") say("has to say in_use with true or false");
    const gate = has("gate", null);
    if (gate !== null && !(isObject(gate) && typeof gate.on === "boolean" && strings("tools" in gate ? gate.tools : [], /^\S+$/))) say("has a gate that lacks on, with true or false");
    else if (isObject(gate) && gate.on && !((gate.tools as string[] | undefined)?.length || (gate.commands as string[] | undefined)?.length)) say("has a gate that is on and does not say which tools it closes");
    if (texts(t).some(secret)) say("contains what looks like the value of a key. Write only its name");
  });
  return out;
};

// ---------- Changing one entry ----------

// Where each entry of a list starts and ends, so that one can be replaced and the rest stays byte by byte as it was.
const spans = (text: string): [number, number][] => {
  const out: [number, number][] = [];
  let depth = 0, start = 0, quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") {
      if (depth === 1) start = i;
      depth++;
    } else if (c === "}" || c === "]") {
      depth--;
      if (depth === 1) out.push([start, i + 1]);
    }
  }
  return out;
};
const written = (t: object) => JSON.stringify(t, null, 2).replace(/\n/g, "\n  ");
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const edit = (label: string, how: (text: string, list: Tool[]) => string): Op => ({
  path: TOOLS,
  label,
  apply: (now) => {
    const text = now?.trim() ? now : "[]\n";
    const list = parseTools(text);
    if (!list) throw new Conflict(`${TOOLS} cannot be read, so nothing was changed. Ask your agent to repair it.`);
    const next = how(text, list);
    const worse = toolProblems(parse(next)).filter((p) => !toolProblems(list).includes(p));
    if (worse.length) throw new Conflict(`Nothing was saved. The tool ${worse[0]}.`);
    return next;
  },
});
export const opAddTool = (t: Tool): Op => edit(`new tool ${t.name}`, (text, list) => {
  if (list.some((x) => x.id === t.id)) throw new Conflict(`There is already a tool called ${t.id}.`);
  const at = spans(text).pop();
  return at ? `${text.slice(0, at[1])},\n  ${written(t)}${text.slice(at[1])}` : `[\n  ${written(t)}\n]\n`;
});
// Only what changes. What the entry has and the app does not know stays, and if somebody changed the same field, it stops.
export const opEditTool = (before: Tool, changes: Partial<Tool>, label = `edit the tool ${before.name}`): Op => edit(label, (text, list) => {
  const i = list.findIndex((x) => x.id === before.id);
  if (i < 0) throw new Conflict(`${before.name} is not in ${TOOLS} any more.`);
  const next = { ...list[i] };
  for (const [k, v] of Object.entries(changes)) {
    if (!same(list[i][k], before[k]) && !same(list[i][k], v)) throw new Conflict(`Somebody changed ${before.name} while you were writing. Open it again.`);
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  const [a, b] = spans(text)[i];
  return text.slice(0, a) + written(next) + text.slice(b);
});
export const opRemoveTool = (t: Tool, label = `take out the tool ${t.name}`): Op => edit(label, (text, list) => {
  const i = list.findIndex((x) => x.id === t.id);
  if (i < 0) return text;
  const all = spans(text);
  if (all.length === 1) return "[]\n";
  return i ? text.slice(0, all[i - 1][1]) + text.slice(all[i][1]) : text.slice(0, all[0][0]) + text.slice(all[1][0]);
});
// Undo an edit: each field as it was, also the ones that were not there.
export const backTo = (before: Tool, changes: Partial<Tool>): Partial<Tool> => Object.fromEntries(Object.keys(changes).map((k) => [k, before[k]]));

export const idFrom = (name: string) => cut(name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
export const newTool = (over: Partial<Tool> = {}): Tool => ({
  id: "", name: "", kind: "recommended", area: "", for: "", use_when: "", not_when: "", cost: "free", cost_note: "", needs: "", key: "", hosts: [], programs: [],
  install: "", check: "", ask: "", never: "", link: "", in_use: false, notes: "", ...over,
});
// The tool looks at the form, before anything is saved.
export const wrongWithTool = (t: Tool, others: Tool[]): string | null => {
  if (!t.name.trim()) return "Write its name.";
  if (!t.for.trim()) return "Write what it is for.";
  if (!t.never.trim()) return "Write what it may never do. If nothing comes to mind: \"Send, buy or delete anything without a yes.\"";
  if (others.some((x) => x.id === t.id)) return "There is already a tool with this name.";
  const wrong = toolProblems([t])[0];
  return wrong ? `This tool ${wrong.startsWith("a tool") ? "needs letters or numbers in its name" : wrong.slice(t.id.length + 1)}.` : null;
};

// ---------- The environment ----------

export type Named = { name: string; for?: string };
export type Connector = Named & { account?: string; owner?: string; used_by?: string[]; check?: string; blocked?: string; connected?: boolean };
export type Secret = Named & { used_in?: string; owner?: string; value_is_in?: string; needed?: boolean };
export type Manifest = { setup: string; tools: string[]; hosts: { host: string; for?: string }[]; variables: Secret[]; secrets: Secret[]; connectors: Connector[]; mcp: Named[]; plugins: Named[] };
export const parseManifest = (text: string | null): Manifest | null => {
  const m = text?.trim() ? parse(text) : {};
  if (!isObject(m)) return null;
  const list = <T>(k: string) => (Array.isArray(m[k]) ? m[k] : []) as T[];
  return { setup: typeof m.setup === "string" ? m.setup : "", tools: list("tools"), hosts: list("hosts"), variables: list("variables"), secrets: list("secrets"), connectors: list("connectors"), mcp: list("mcp"), plugins: list("plugins") };
};
export const serversOf = (text: string | null): string[] | null => {
  if (!text?.trim()) return [];
  const m = parse(text);
  return isObject(m) ? Object.keys(isObject(m.mcpServers) ? m.mcpServers : {}) : null;
};

// ---------- What the last check found ----------

export type State = "missing" | "ask" | "off" | "ready";
export type Item = { area: string; name: string; state: State; says: string; do: string };
export type Check = { person: string; where: string; date: string; time: string; items: Item[] };
export const parseCheck = (text: string): Check | null => {
  const c = parse(text);
  return isObject(c) && typeof c.date === "string" && Array.isArray(c.items) && c.items.every(isObject) ? { person: "", where: "computer", time: "", ...c } as Check : null;
};
// The newest first, and the ones of this person before the ones of the others.
export const inOrder = (checks: Check[], me: string) => [...checks].sort((a, b) => Number(b.person === me) - Number(a.person === me) || `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
export const isOld = (c: Check) => (Date.parse(today()) - Date.parse(c.date)) / 864e5 > 30;

// ---------- The settings, explained ----------

type Why = { does: string; why: string };
export type HookLine = { event: string; on: string; file: string; seconds?: number; when?: string; without?: string } & Partial<Why>;
export type RuleLine = { list: string; rule: string; short: string } & Partial<Why>;
export const settingsOf = (text: string | null, explained: string | null): { hooks: HookLine[]; rules: RuleLine[] } | null => {
  const now = text ? parse(text) : null;
  if (!isObject(now)) return null;
  const why = (explained ? parse(explained) : null) as { hooks?: (Why & { event: string; on?: string; file: string; when?: string; without?: string })[]; permissions?: (Why & { starts: string })[] } | null;
  type Entry = { matcher?: string; hooks?: { command?: string; timeout?: number }[] };
  const hooks = Object.entries((now.hooks ?? {}) as Record<string, Entry[]>).flatMap(([event, entries]) => entries.flatMap((e) => (e.hooks ?? []).map((h) => {
    const file = /\.claude\/hooks\/[\w.-]+/.exec(h.command ?? "")?.[0] ?? h.command ?? "";
    // The same script can do two things, one with each tool. Then each one has its words, with the tools in "on".
    const mine = why?.hooks?.filter((x) => x.event === event && x.file === file) ?? [], w = mine.find((x) => x.on === e.matcher) ?? mine.find((x) => !x.on);
    return { event, on: e.matcher ?? "", file, seconds: h.timeout, when: w?.when, does: w?.does, why: w?.why, without: w?.without };
  })));
  const lists = (now.permissions ?? {}) as Record<string, unknown>;
  const rules = ["deny", "ask", "allow"].flatMap((list) => (Array.isArray(lists[list]) ? (lists[list] as string[]) : []).map((rule) => {
    const w = (why?.permissions ?? []).filter((p) => rule.startsWith(p.starts)).sort((a, b) => b.starts.length - a.starts.length)[0];
    return { list, rule, short: rule.replace(/^Bash\((.*?)(:\*)?\)$/, "$1"), does: w?.does, why: w?.why };
  }));
  return { hooks, rules };
};
