import { parseTable } from "../lib/tables/csvRows";
import { twinOf } from "../lib/docs/twins";
import type { Kind } from "./kinds";
import type { Relation } from "./relations";

// The brain as a graph. Everything that a file names with a row or a page of its own is a dot, and a line joins two dots
// when a file really says it: a column, a link, an id or a name written whole. Each line keeps the file that says it.
export type { Kind } from "./kinds";
export type Node = {
  id: string;
  kind: Kind;
  name: string;
  /** second line of the label */
  about: string;
  /** where it opens in the app, without the # */
  to?: string;
  /** the day the brain learned it */
  date: string;
  /** late, open, done, won, lost, old, team… whatever changes how it looks */
  state: string;
  /** a call, an email, a visit */
  what?: string;
  stage?: string;
  stageName?: string;
  value?: number;
  /** false for a deal with somebody who buys nothing: a partner, an investor */
  buys?: boolean;
  /** the folder of a document, or the country of a company */
  group?: string;
  /** the company that it is about, when it is about one */
  home?: string;
  degree: number;
  /** how many dots are kept together in this one */
  many?: number;
};
export type Link = {
  a: number;
  b: number;
  kind: Relation;
  /** the file that says it, and the row or the part of it */
  file: string;
  at?: string;
  /** false when the file itself says that it is deduced */
  sure?: boolean;
};
export type Graph = { nodes: Node[]; links: Link[]; index: Map<string, number>; /** the lines of each dot, as places in `links` */ near: number[][]; from: string; to: string };
/** What it needs from brain.json. The whole configuration fits. */
export type Setup = {
  today: string;
  stages?: { id: string; name: string; closed?: boolean; result?: string; needs?: string[]; pipeline?: string }[];
  pipelines?: { id: string; name: string; customers?: boolean }[];
  people?: { id: string; name: string; role?: string }[];
  channels?: { id: string; name: string; met?: boolean }[];
};

const rows = (text = "") => parseTable(text).data;
const words = (s = ""): string[] => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) ?? [];
const DAY = /\d{4}-\d\d-\d\d/;
const MET = new Set(["meeting", "visit", "event"]);
const HELPER = /^\.claude\/(?:agents\/([^/]+)\.md|skills\/([^/]+)\/SKILL\.md)$/;
const CAMPAIGN = /^campaigns\/([^/]+)\//;
const MONTHS = "january february march april may june july august september october november december".split(" ");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, " ");
const short = (d: string) => (DAY.test(d) ? `${+d.slice(8, 10)} ${capital(MONTHS[+d.slice(5, 7) - 1] ?? "").slice(0, 3)}` : d);
const plain = (s: string) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`]/g, "").replace(/\s+/g, " ").trim();

/** "13 November 2026", "December 2026" or 2026-11-13, as a day. */
const dayIn = (text: string): string => {
  const iso = text.match(DAY)?.[0];
  if (iso) return iso;
  const m = text.toLowerCase().match(new RegExp(`(?:(\\d{1,2}) )?(${MONTHS.join("|")}) (\\d{4})`));
  return m ? `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, "0")}-${(m[1] ?? "01").padStart(2, "0")}` : "";
};
const front = (text: string, key: string) => text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1].match(new RegExp(`^${key}:[ \\t]*"?(.*?)"?[ \\t]*$`, "m"))?.[1] ?? "";
/** The parts of a page, by its "## " headings. */
const parts = (text: string) => text.split(/^## +/m).slice(1).map((s) => ({ title: s.split("\n", 1)[0].trim(), body: s.slice(s.indexOf("\n") + 1) }));

/** Finds the names that are written whole in a text, in one pass over its words. */
const finder = (names: [id: string, forms: string[]][]) => {
  const by = new Map<string, [string[], string][]>();
  for (const [id, forms] of names) for (const f of forms) {
    const w = words(f);
    if (w.join("").length > (/[a-z0-9]/.test(f.toLowerCase()) ? 3 : 1)) by.set(w[0], [...(by.get(w[0]) ?? []), [w, id]]);
  }
  return (text: string): string[] => {
    const all = words(text), found = new Set<string>();
    all.forEach((w, i) => by.get(w)?.forEach(([form, id]) => form.every((x, q) => all[i + q] === x) && found.add(id)));
    return [...found];
  };
};

export function buildGraph(files: Record<string, string>, setup: Setup): Graph {
  const { today } = setup, stages = new Map((setup.stages ?? []).map((s) => [s.id, s])), pipes = setup.pipelines ?? [], met = new Set([...MET, ...(setup.channels ?? []).filter((c) => c.met).map((c) => c.id)]);
  const nodes: Node[] = [], links: Link[] = [], index = new Map<string, number>(), seen = new Set<string>();
  const add = (n: Omit<Node, "degree">) => {
    if (!n.id || index.has(n.id)) return;
    index.set(n.id, nodes.length);
    nodes.push({ ...n, degree: 0 });
  };
  const link = (a: string | undefined, kind: Relation, b: string | undefined, file: string, at?: string, sure?: boolean) => {
    const i = index.get(a ?? ""), j = index.get(b ?? "");
    if (i === undefined || j === undefined || i === j) return;
    const key = `${i} ${kind} ${j}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ a: i, b: j, kind, file, ...(at && { at }), ...(sure === false && { sure }) });
  };

  const COMPANIES = "crm/companies.csv", PEOPLE = "crm/people.csv", DEALS = "crm/deals.csv", LOG = "crm/interactions.csv", TODO = "crm/follow-ups.csv";
  const companies = rows(files[COMPANIES]), people = rows(files[PEOPLE]), deals = rows(files[DEALS]), contacts = rows(files[LOG]), todos = rows(files[TODO]);
  const nameOf = new Map(companies.map((c) => [c.company_id, c.name]));
  const mate = (id: string | undefined) => (id ? `team:${id}` : undefined);

  // ---------- The things ----------
  for (const p of setup.people ?? []) add({ id: `team:${p.id}`, kind: "person", name: p.name, about: ["One of us", p.role].filter(Boolean).join(", "), to: `/app/todo?of=${encodeURIComponent(p.id)}`, date: "", state: "team" });
  for (const c of companies) add({ id: c.company_id, kind: "company", name: c.name, about: [c.type && capital(c.type), c.region, c.country].filter(Boolean).join(", "), to: `/app/company/${c.company_id}`, date: "", state: "", group: c.country ?? "", home: c.company_id });
  for (const p of people) add({ id: p.person_id, kind: "person", name: p.name, about: [p.role, nameOf.get(p.company_id)].filter(Boolean).join(", "), to: p.company_id ? `/app/company/${p.company_id}` : undefined, date: "", state: "", home: p.company_id });
  for (const d of deals) {
    const s = stages.get(d.stage), state = !s?.closed ? "open" : s.result ?? (s.needs?.includes("lost_reason") ? "lost" : "won"), pipe = pipes.find((p) => p.id === s?.pipeline);
    add({ id: d.deal_id, kind: "deal", name: nameOf.get(d.company_id) ?? d.name, about: d.name, to: d.company_id ? `/app/company/${d.company_id}` : "/app/pipeline", date: d.opened ?? "", state, stage: d.stage, stageName: `${pipe && pipe !== pipes[0] ? `${pipe.name}, ` : ""}${s?.name ?? d.stage}`, ...(pipe?.customers === false && { buys: false }), value: +d.value_eur || 0, home: d.company_id });
  }
  for (const i of contacts) {
    const what = (setup.channels ?? []).find((c) => c.id === i.channel)?.name.toLowerCase() ?? i.channel ?? "";
    add({ id: i.interaction_id, kind: met.has(i.channel) ? "meeting" : "contact", name: `${capital(what || "contact")}, ${short(i.date)}`, about: [nameOf.get(i.company_id), plain(i.summary ?? "")].filter(Boolean).join(". "), what: what || "contact", to: i.company_id ? `/app/company/${i.company_id}` : "/app/contacts", date: i.date, state: i.direction === "draft" ? "open" : "", home: i.company_id });
  }
  const when = new Map(contacts.map((i) => [i.interaction_id, i.date]));
  for (const f of todos) {
    const known = when.get(f.source) ?? f.source?.match(DAY)?.[0] ?? f.due;
    add({ id: f.followup_id, kind: "todo", name: f.what, about: `${setup.people?.find((p) => p.id === f.owner)?.name.split(" ")[0] ?? f.owner}, ${short(f.due)}`, to: `/app/todo?of=all&show=all&f=${f.followup_id}`, date: known < f.due ? known : f.due, state: f.status !== "open" && f.status !== "waiting" ? "done" : f.due < today && f.status === "open" ? "late" : "open", home: f.company_id });
  }
  const all = Object.keys(files).filter((p) => p.endsWith(".md") && !p.startsWith(".") && !/^(README|CLAUDE|SECURITY)\.md$/.test(p));
  // The same page in another language is not another thing.
  const twins = all.flatMap((p) => { const t = twinOf(p, (x) => x in files); return t ? [[p, t.original]] : []; }), twin = new Map(twins as [string, string][]);
  const pages = all.filter((p) => !twin.has(p));
  const inside: { id: string; page: string; body: string; title: string }[] = [];
  for (const path of pages) {
    const text = files[path], title = front(text, "title") || path, folder = path.includes("/") ? path.split("/")[0] : "", campaign = path.match(CAMPAIGN)?.[1];
    // What was said in a call is kept in the archive, and it is not old because of that.
    const said = front(text, "recorded"), old = !said && (folder === "archive" || front(text, "status") === "archived");
    if (campaign && path === `campaigns/${campaign}/README.md`) add({ id: path, kind: "campaign", name: title.split(",")[0], about: title, to: `/app/campaign/${campaign}`, date: path.match(DAY)?.[0] ?? "", state: front(text, "phase"), group: campaign });
    else if (folder === "meetings") add({ id: path, kind: "meeting", name: title, about: `Notes of ${short(path.match(DAY)?.[0] ?? "")}`, what: "meeting", to: `/app/doc/${path}`, date: path.match(DAY)?.[0] ?? "", state: "" });
    else add({ id: path, kind: "doc", name: title, about: said ? `What was said on ${short(said)}` : path, to: `/app/doc/${path}`, date: path.match(DAY)?.[0] ?? "", state: old ? "old" : "", group: campaign ?? folder, ...(said && { home: front(text, "company") }) });
    const listed = path === "decisions.md" ? "decision" : /(^|\/)lessons\.md$/.test(path) ? "lesson" : null;
    for (const s of listed ? parts(text) : []) {
      const m = s.title.match(listed === "decision" ? /^(\d{4}-\d\d-\d\d)[.:]?\s*(.+)$/ : /^(\d+)\.\s*(.+)$/);
      if (!m) continue;
      const id = `${path}#${s.title}`, rule = [...s.body.matchAll(/\*\*([\s\S]+?)\*\*/g)].pop()?.[1];
      inside.push({ id, page: path, ...s });
      add({ id, kind: listed!, name: m[2], about: listed === "decision" ? `Decided on ${short(m[1])}` : plain(rule ?? ""), to: `/app/doc/${path}?h=${encodeURIComponent(s.title)}`, date: listed === "decision" ? m[1] : dayIn(s.body), state: /\*\*(reversed|replaced)\b/i.test(s.body) ? "old" : "", group: listed! });
    }
  }
  for (const [p, original] of twin) if (index.has(original)) index.set(p, index.get(original)!);
  const helpers = Object.keys(files).filter((p) => HELPER.test(p)), helperOf = new Map<string, string>();
  for (const path of helpers) {
    const [, agent, skill] = path.match(HELPER)!, id = agent ?? skill;
    helperOf.set(`${agent ? "agent" : "skill"} ${id}`, path);
    add({ id: path, kind: agent ? "agent" : "skill", name: capital(id), about: front(files[path], "description").split(/(?<=\.)\s/)[0], to: `/app/routines?tab=${agent ? "agents" : "skills"}&open=${id}`, date: "", state: "" });
  }
  let routines: { id: string; name?: string; purpose?: string; owner?: string; skill?: string; prompt?: string; reads?: string[]; writes?: string[]; deleted?: unknown; paused?: unknown; scheduled?: { on?: string } | null }[] = [];
  try { routines = JSON.parse(files["routines/routines.json"] ?? "[]"); } catch { /* somebody is writing it */ }
  if (!Array.isArray(routines)) routines = [];
  routines = routines.filter((r) => r?.id && !r.deleted);
  for (const r of routines) add({ id: `routine:${r.id}`, kind: "routine", name: r.name || capital(r.id), about: r.purpose ?? "", to: `/app/routines?tab=routines&open=${r.id}`, date: "", state: r.paused ? "old" : "" });

  // ---------- What joins them ----------
  for (const p of people) link(p.person_id, "works", p.company_id, PEOPLE, p.person_id);
  for (const d of deals) {
    link(d.company_id, "buys", d.deal_id, DEALS, d.deal_id);
    link(mate(d.owner), "owns", d.deal_id, DEALS, d.deal_id);
    // "Filipa Ruivo and Leonor Baião", "The board, through Marie", "unknown, ask Xoel"
    const cell = (d.decision_maker ?? "").split(/\b(?:through|ask|via|unknown)\b/i)[0], said = words(cell), here = people.filter((p) => p.company_id === d.company_id);
    for (const p of here) {
      const own = words(p.name), alone = here.filter((x) => words(x.name)[0] === own[0]).length === 1;
      if (own.length && (own.every((w) => said.includes(w)) || (alone && said.includes(own[0])))) link(p.person_id, "decides", d.deal_id, DEALS, d.deal_id, !/inferred/i.test(d.decision_maker));
    }
  }
  for (const i of contacts) {
    link(i.interaction_id, "talked", i.person_id, LOG, i.interaction_id);
    link(i.interaction_id, "talked", i.company_id, LOG, i.interaction_id);
    link(mate(i.by), "talked", i.interaction_id, LOG, i.interaction_id);
  }
  for (const f of todos) {
    link(f.followup_id, "promised", f.company_id, TODO, f.followup_id);
    link(mate(f.owner), "owns", f.followup_id, TODO, f.followup_id);
    for (const s of (f.source ?? "").split(/[;,]\s*/)) link(f.followup_id, "from", s.trim(), TODO, f.followup_id);
  }
  // Where a company came from: somebody of the table, or a campaign.
  for (const c of companies) {
    for (const [id] of (c.source ?? "").matchAll(/\b[CPDI]\d{4,}\b/g)) link(c.company_id, "from", id, COMPANIES, c.company_id);
    const from = c.source?.match(CAMPAIGN)?.[1] ?? c.source?.match(/^campaigns\/([^\s,;/]+)/)?.[1];
    if (from) link(c.company_id, "from", `campaigns/${from}/README.md`, COMPANIES, c.company_id);
  }

  // Companies by any of their names, and people only by their whole name.
  const named = finder([...companies.map((c): [string, string[]] => [c.company_id, [c.name, ...(c.aliases ?? "").split(";")]]), ...people.filter((p) => /\S\s+\S/.test(p.name)).map((p): [string, string[]] => [p.person_id, [p.name]])]);
  const theirs = new Map(people.map((p) => [p.person_id, p.company_id]));
  const idsIn = (text: string) => [...new Set(text.match(/\b[A-Z]\d{4,}\b/g) ?? [])].filter((id) => index.has(id));
  const linksIn = (path: string, text: string) => {
    const base = path.split("/").slice(0, -1);
    return [...new Set([...text.matchAll(/\]\(([^)#\s]+\.(?:md|csv))[^)]*\)/g)].map(([, to]) => {
      const at = [...base];
      for (const s of to.split("/")) s === ".." ? at.pop() : s !== "." && at.push(s);
      return at.join("/");
    }))];
  };
  const kindIs = (id: string, k: Kind) => nodes[index.get(id) ?? -1]?.kind === k;

  for (const path of pages) {
    const text = files[path], node = nodes[index.get(path)!], campaign = path.match(CAMPAIGN)?.[1];
    const sections = inside.filter((s) => s.page === path);
    const source = front(text, "source"), cited = linksIn(path, text);
    for (const other of [...new Set([...(source.match(/[\w./-]+\.md/g) ?? []), ...idsIn(source)])]) link(path, "from", other, path, "source");
    for (const other of cited) if (!sections.length || !sections.some((s) => linksIn(path, s.body).includes(other))) link(path, "points", other, path);
    if (campaign && node.kind === "doc") link(`campaigns/${campaign}/README.md`, "uses", path, path);
    if (sections.length) continue;
    // The recording of a call says at its top with whom it was.
    if (front(text, "recorded")) {
      for (const id of [front(text, "company"), ...front(text, "people").split(/,\s*/).map((p) => (index.has(p) ? p : mate(p)!))]) link(path, "talked", id, path, "people");
      for (const i of contacts) if (i.summary?.includes(path)) link(i.interaction_id, "written", path, LOG, i.interaction_id);
      continue;
    }
    const ids = idsIn(text), names = named(text), firms = names.filter((id) => kindIs(id, "company"));
    if (node.kind === "meeting") {
      const own = [...named(path.split("/").pop()!.replace(/\.md$/, "")), ...named(node.name)].find((id) => kindIs(id, "company"));
      if (own) node.home = own;
      link(path, "talked", own, path);
      for (const id of new Set([...names, ...ids])) if (id !== own) link(path, kindIs(id, "person") && theirs.get(id) === own ? "talked" : kindIs(id, "todo") || kindIs(id, "contact") ? "points" : "about", id, path);
      // the row of the log and the notes are the same meeting
      for (const i of contacts) if (own && i.company_id === own && i.date === node.date && i.channel !== "email") link(i.interaction_id, "written", path, path);
      continue;
    }
    // a page that names everybody says little about each of them
    for (const id of new Set([...(firms.length <= 9 ? firms : []), ...ids])) link(id, "written", path, path);
  }
  for (const s of inside) {
    link(s.id, "written", s.page, s.page, s.title);
    const decision = kindIs(s.id, "decision"), undone = s.body.match(/\*\*(?:reverses|replaces):?\*\*:?\s*([^\n]*)/i)?.[1];
    if (undone) {
      const on = dayIn(undone), was = on ? inside.filter((x) => x.page === s.page && x.title.startsWith(on)) : [];
      if (was.length === 1) link(s.id, "corrects", was[0].id, s.page, s.title);
      for (const p of linksIn(s.page, s.body)) if (p.startsWith("archive/")) link(s.id, "corrects", p, s.page, s.title);
    }
    for (const p of linksIn(s.page, s.body)) if (!undone || !p.startsWith("archive/")) link(s.id, decision ? (kindIs(p, "meeting") ? "from" : "points") : "learned", p, s.page, s.title);
    for (const id of new Set([...idsIn(s.body), ...named(s.body)])) link(s.id, decision ? "about" : "learned", id, s.page, s.title);
    for (const p of setup.people ?? []) if (decision && words(s.body.match(/\*\*Who:?\*\*:?\s*([^\n]*)/)?.[1].split("**")[0]).some((w) => w === p.id || w === words(p.name)[0])) link(mate(p.id), "decides", s.id, s.page, s.title);
  }

  // Agents, skills and routines call each other by name, between `…` or after the word.
  const calls = (text: string) => [...new Set([...text.matchAll(/`\/?([\w-]+)`|\b(agent|skill) ([\w-]+)/g)].flatMap(([, tick, who, id]) => (tick ? [helperOf.get(`agent ${tick}`), helperOf.get(`skill ${tick}`)] : [helperOf.get(`${who} ${id}`)])))].filter((p) => p !== undefined);
  const filesIn = (text: string) => [...new Set(text.match(/[\w-]+(?:\/[\w.-]+)*\.md/g) ?? [])];
  for (const path of helpers) {
    const text = files[path];
    for (const p of [...calls(text).filter((x) => kindIs(path, "skill") || kindIs(x, "agent")), ...filesIn(text)]) link(path, "uses", p, path);
  }
  for (const r of routines) {
    const id = `routine:${r.id}`, prompt = r.prompt ?? "";
    if (r.skill) link(id, "runs", helperOf.get(`skill ${r.skill}`), "routines/routines.json", r.id);
    for (const p of calls(prompt)) link(id, "runs", p, "routines/routines.json", r.id);
    for (const f of r.reads ?? []) for (const p of filesIn(f)) link(id, "uses", p, "routines/routines.json", r.id);
    link(mate(r.owner), "owns", id, "routines/routines.json", r.id);
  }
  for (const run of rows(files["routines/routine-log.csv"])) for (const what of (run.left ?? "").split(/;\s*/)) link(`routine:${run.routine}`, "left", what.replace(/queue\.csv$/, "README.md"), "routines/routine-log.csv", run.run_id);
  for (const path of Object.keys(files)) {
    const id = path.match(/^campaigns\/([^/]+)\/queue\.csv$/)?.[1];
    if (id) for (const r of rows(files[path])) if (r.sent_at) link(`campaigns/${id}/README.md`, "reached", r.company_id || r.person_id, path, r.queue_id);
  }
  for (const c of rows(files["crm/comments.csv"])) link(mate(c.by), "corrects", c.where, "crm/comments.csv", c.comment_id);

  // ---------- When we knew ----------
  // What has no day of its own was learned with the first thing it is joined to.
  const dated = nodes.map((n) => n.date).filter((d) => DAY.test(d)).sort();
  const from = dated[0] ?? today, first = nodes.map((n) => (DAY.test(n.date) ? n.date : ""));
  for (const kind of ["person", "company"] as Kind[]) for (const l of links) for (const [i, j] of [[l.a, l.b], [l.b, l.a]]) {
    if (nodes[i].kind === kind && nodes[i].state !== "team" && !nodes[i].date && ["works", "buys", "talked", "promised", "reached"].includes(l.kind) && first[j] && (!first[i] || first[j] < first[i])) first[i] = first[j];
  }
  nodes.forEach((n, i) => (n.date = first[i] || from));
  return joined({ nodes, links, index, from, to: today });
}

/** Counts the lines of each dot again. The size of a dot comes from here. */
export function joined(g: Omit<Graph, "near">): Graph {
  const near: number[][] = g.nodes.map(() => []);
  g.links.forEach((l, q) => (near[l.a].push(q), near[l.b].push(q)));
  g.nodes.forEach((n, i) => (n.degree = near[i].length));
  return { ...g, near };
}
export const other = (l: Link, i: number) => (l.a === i ? l.b : l.a);
/** Somebody of the team, or a page that names everybody, joins two things without saying much. */
export const isHub = (g: Graph, i: number) => g.nodes[i].state === "team" || g.near[i].length > 60;

/** The dots up to `steps` lines away, each with how far it is. It does not go on through a hub, or everything would be near. */
export function around(g: Graph, start: number, steps: number, passes: (l: Link) => boolean = () => true): Map<number, number> {
  const far = new Map([[start, 0]]);
  let edge = [start];
  for (let s = 1; s <= steps; s++) {
    const next: number[] = [];
    for (const i of edge) {
      if (s > 1 && isHub(g, i)) continue;
      for (const q of g.near[i]) {
        const j = other(g.links[q], i);
        if (far.has(j) || !passes(g.links[q])) continue;
        far.set(j, s);
        next.push(j);
      }
    }
    edge = next;
  }
  return far;
}

// That two things were in one email, or are named in one page, says less than who works where and who buys what.
const LONGER: Partial<Record<Relation, number>> = { talked: 1.4, about: 1.4, written: 1.8, points: 1.8 };
/** The lines that go from one dot to another, by the way that says most: short, and not through what everybody touches. */
export function path(g: Graph, from: number, to: number, passes: (l: Link) => boolean = () => true): number[] | null {
  if (from === to) return [];
  const cost = new Map([[from, 0]]), came = new Map<number, number>(), done = new Set<number>(), open: [number, number][] = [[0, from]];
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[best][0]) best = i;
    const [[c, i]] = open.splice(best, 1);
    if (done.has(i)) continue;
    done.add(i);
    if (i === to) break;
    // To go on through a dot costs more when it is joined to many.
    const through = i === from ? 0 : isHub(g, i) ? 6 : Math.log2(1 + g.near[i].length) * 0.35;
    for (const q of g.near[i]) {
      const j = other(g.links[q], i), next = c + (LONGER[g.links[q].kind] ?? 1) + through;
      if (done.has(j) || !passes(g.links[q]) || next >= (cost.get(j) ?? Infinity)) continue;
      cost.set(j, next);
      came.set(j, q);
      open.push([next, j]);
    }
  }
  if (!came.has(to)) return null;
  const way: number[] = [];
  for (let i = to; i !== from; i = other(g.links[came.get(i)!], i)) way.unshift(came.get(i)!);
  return way;
}
