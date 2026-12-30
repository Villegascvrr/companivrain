import { type Graph, type Link, type Node, other } from "../../graph/data";
import { relationOf, type Relation, RELATIONS } from "../../graph/relations";
import { noAccents } from "../../lib/docs/docs";

// What the screen of the graph works out from the dots. How they are found is in src/graph/data.ts.

// Where a dot opens in the app.
export const hrefOf = (n: Node): string => {
  // Somebody who works nowhere we know.
  if (!n.to || n.to.endsWith("/company/")) return n.kind === "contact" || n.kind === "meeting" ? "#/app/contacts" : "#/app/people";
  return `#${encodeURI(n.to)}`;
};
// Where the file that says a relation opens.
export const proofOf = (l: Link): string => {
  const helper = l.file.match(/^\.claude\/(agents|skills)\/([^/]+?)(?:\.md|\/SKILL\.md)$/);
  if (helper) return `#/app/routines?tab=${helper[1]}&open=${encodeURIComponent(helper[2])}`;
  if (l.file === "routines/routines.json") return `#/app/routines?tab=routines&open=${encodeURIComponent(l.at ?? "")}`;
  return `#/app/${l.file.endsWith(".md") ? "doc" : "raw"}/${encodeURI(l.file)}`;
};

// The dots that fit what is typed, or all of them, with the most joined ones first.
export const findNodes = (nodes: Node[], text: string): Node[] => {
  const words = noAccents(text).split(/\s+/).filter(Boolean);
  const start = words.join(" ");
  const score = (n: Node) => (start && noAccents(n.name).startsWith(start) ? 1000 : 0) + n.degree;
  return nodes.filter((n) => words.every((w) => noAccents(`${n.name} ${n.about} ${n.id}`).includes(w))).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
};

// The names that are written on the picture when nobody has chosen anything: the few that more things lead to.
export const namesAtRest = (nodes: Node[], n = 12) => new Set(nodes.filter((x) => (x.kind === "company" || x.state === "team" || x.kind === "campaign") && !x.many).sort((a, b) => b.degree - a.degree || a.name.localeCompare(b.name)).slice(0, n));

export type Side = { relation: Relation; out: boolean; t: string; items: { n: Node; l: Link; i: number }[] };
// What a dot is joined to, by relation, in the order of the list of relations and with the latest first.
export const besideOf = (g: Graph, id: string, passes: (l: Link) => boolean = () => true): Side[] => {
  const i = g.index.get(id);
  if (i === undefined) return [];
  const mine = g.near[i].map((q) => g.links[q]).filter(passes);
  return RELATIONS.flatMap((r) => [false, true].map((out): Side => ({
    relation: r.id, out, t: relationOf(r.id)[out ? "out" : "in"],
    items: mine.filter((l) => l.kind === r.id && (l.a === i) === out).map((l) => ({ n: g.nodes[other(l, i)], l, i: other(l, i) })).sort((a, b) => b.n.date.localeCompare(a.n.date) || a.n.name.localeCompare(b.n.name)),
  }))).filter((x) => x.items.length > 0);
};

// ---------- Three questions that the picture answers ----------
export type Lens = "late" | "loose" | "most";
// A line that says that somebody looks after it, or that a decision is in the file of decisions, does not count: all have it.
const says = (g: Graph, l: Link) => l.kind !== "owns" && !(l.kind === "written" && g.nodes[l.a].id.startsWith(`${g.nodes[l.b].id}#`));
export const lensOf = (g: Graph, lens: Lens): Set<number> => {
  const all = g.nodes.map((_, i) => i), touched = (i: number) => g.near[i].filter((q) => says(g, g.links[q]));
  if (lens === "late") return new Set(all.filter((i) => g.nodes[i].state === "late"));
  if (lens === "most") return new Set(all.filter((i) => g.nodes[i].state !== "team").sort((a, b) => g.nodes[b].degree - g.nodes[a].degree).slice(0, 20));
  return new Set(all.filter((i) => {
    const n = g.nodes[i], lines = touched(i);
    if (n.state === "team" || n.state === "done" || n.state === "old" || n.many) return false;
    // With a company we have to be doing something: a deal that is open, a promise, or a talk of the last months.
    if (n.kind === "company") return !lines.some((q) => { const o = g.nodes[other(g.links[q], i)]; return (o.kind === "deal" && o.state !== "lost") || (o.kind === "todo" && o.state !== "done"); });
    if (n.kind === "person") return !lines.some((q) => ["talked", "decides", "reached"].includes(g.links[q].kind));
    return lines.length === 0;
  }));
};
