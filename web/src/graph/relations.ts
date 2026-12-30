import type { Graph, Link, Node } from "./data";

// How two things can be joined. Each relation is read from a column, a link or an id of a file, and never from how much two
// texts look alike. Its family gives the line its colour and its stroke.
export type Relation = "works" | "buys" | "decides" | "owns" | "talked" | "about" | "reached" | "promised" | "from" | "learned" | "corrects" | "written" | "points" | "runs" | "uses" | "left";
export type Bond = "belongs" | "sells" | "talks" | "promises" | "proves" | "works";

/** `stroke` is the length of what is drawn and of the gap after it, in pixels. None is a full line. */
export const BONDS: Record<Bond, { t: string; color: string; stroke?: [number, number]; width: number }> = {
  belongs: { t: "Who belongs where", color: "#1f6472", width: 1.1 },
  sells: { t: "What is bought and decided", color: "#1d74e5", width: 1.9 },
  talks: { t: "What was said", color: "#74838f", width: 1 },
  promises: { t: "What was promised", color: "#a86806", stroke: [7, 4], width: 1.5 },
  proves: { t: "Where it is written", color: "#8a4fae", stroke: [2, 3.4], width: 1.2 },
  works: { t: "What the agents do", color: "#2b2b31", stroke: [11, 3], width: 1.1 },
};

/** `t` goes from the first dot to the second. `out` and `in` are the headings of a list, seen from each of the two. */
export const RELATIONS: { id: Relation; bond: Bond; t: string; out: string; in: string; arrow: boolean; /** not drawn until somebody asks: it joins one thing with nearly all */ quiet?: boolean }[] = [
  { id: "works", bond: "belongs", t: "works at", out: "Works at", in: "Who works here", arrow: false },
  { id: "owns", bond: "belongs", t: "looks after", out: "Looks after", in: "Who looks after it", arrow: true, quiet: true },
  { id: "buys", bond: "sells", t: "buys", out: "What it buys", in: "Who buys", arrow: true },
  { id: "decides", bond: "sells", t: "decides", out: "Decides", in: "Who decides", arrow: true },
  { id: "reached", bond: "sells", t: "wrote to", out: "Who it wrote to", in: "Campaigns that wrote to them", arrow: true },
  { id: "talked", bond: "talks", t: "was with", out: "Who was in it", in: "Calls, messages and meetings", arrow: false },
  { id: "about", bond: "talks", t: "talked about", out: "What it talks about", in: "Where it was talked about", arrow: true },
  { id: "promised", bond: "promises", t: "was promised to", out: "Who it was promised to", in: "What was promised", arrow: true },
  { id: "from", bond: "proves", t: "comes from", out: "Where it comes from", in: "What came from it", arrow: true },
  { id: "learned", bond: "proves", t: "was learned from", out: "What taught it", in: "What it taught us", arrow: true },
  { id: "corrects", bond: "proves", t: "corrects", out: "What it corrects", in: "Who corrected it", arrow: true },
  { id: "written", bond: "proves", t: "is written in", out: "Where it is written", in: "What is written in it", arrow: true },
  { id: "points", bond: "proves", t: "points to", out: "What it points to", in: "What points to it", arrow: true },
  { id: "runs", bond: "works", t: "runs", out: "What it runs", in: "What runs it", arrow: true },
  { id: "uses", bond: "works", t: "uses", out: "What it uses", in: "What uses it", arrow: true },
  { id: "left", bond: "works", t: "wrote", out: "What it wrote", in: "Which routine wrote it", arrow: true },
];
const BY_ID = Object.fromEntries(RELATIONS.map((r) => [r.id, r])) as Record<Relation, (typeof RELATIONS)[number]>;
export const relationOf = (r: Relation) => BY_ID[r];
export const bondOf = (r: Relation) => BONDS[BY_ID[r].bond];

// ---------- In words ----------

const MONTHS = "January February March April May June July August September October November December".split(" ");
const day = (d: string) => (/^\d{4}-\d\d-\d\d/.test(d) ? `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}` : d);
const cut = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** How a thing is called in the middle of a sentence. */
export const called = (n: Node): string =>
  n.many ? `${n.many} ${n.name}` : n.kind === "contact" || (n.kind === "meeting" && !n.id.includes("/")) ? `the ${n.what} of ${day(n.date)}` : n.kind === "todo" ? `"${cut(n.name, 70)}"` : n.kind === "deal" ? n.about : n.kind === "routine" ? `the routine ${n.name}` : n.kind === "agent" ? `the agent ${n.name}` : n.kind === "skill" ? `the skill ${n.name}` : n.name || n.id;
const verb = (l: Link, a: Node, b: Node) =>
  l.kind === "buys" ? (b.state === "won" ? "bought" : b.state === "lost" ? "did not buy" : "may buy") : l.kind === "owns" && b.kind === "todo" ? (b.state === "done" ? "had to do" : "has to do") : l.kind === "talked" && a.state === "team" ? "took part in" : l.kind === "corrects" && a.kind === "person" ? "corrected" : BY_ID[l.kind].t;
/** The word that goes on the line. */
export const wordOf = (g: Graph, l: Link) => verb(l, g.nodes[l.a], g.nodes[l.b]);
const start = (s: string) => s.replace(/^["]?\p{Ll}/u, (c) => c.toUpperCase());
/** "Maeve Tierney decides Six chuletones a week" */
export const sentence = (g: Graph, l: Link): string => {
  const a = g.nodes[l.a], b = g.nodes[l.b];
  return `${start(called(a))} ${verb(l, a, b)} ${called(b)}${l.sure === false ? ", as far as we know" : ""}`;
};
const list = (all: string[], most = 3) => {
  const some = all.slice(0, most), more = all.length - some.length;
  if (more > 0) return `${some.join(", ")} and ${more} more`;
  return some.length < 2 ? some.join("") : `${some.slice(0, -1).join(", ")} and ${some.at(-1)}`;
};
const first = (n: Node) => (n.kind === "person" ? n.name.split(" ")[0] : called(n));

/** What a dot is joined to, in one to three short sentences. */
export function tell(g: Graph, i: number): string {
  const n = g.nodes[i], mine = g.near[i].map((q) => g.links[q]);
  const to = (r: Relation) => mine.filter((l) => l.kind === r && l.a === i).map((l) => g.nodes[l.b]);
  const by = (r: Relation) => mine.filter((l) => l.kind === r && l.b === i).map((l) => g.nodes[l.a]);
  const out: (string | false | undefined)[] = [];
  const say = (names: Node[], one: string, many: string, after = "") => names.length > 0 && `${list(names.map(first))} ${names.length > 1 ? many : one}${after}`;
  if (n.many) return `${n.many} ${n.name}, kept together so that the picture can be read. Come closer to see them one by one.`;
  if (n.kind === "deal") {
    const buyer = by("buys")[0], sure = mine.every((l) => l.kind !== "decides" || l.sure !== false), who = by("decides");
    out.push(buyer && `${buyer.name} ${n.buys === false ? (n.state === "won" ? "works with us" : n.state === "lost" ? "said no" : `may work with us, and it is in ${n.stageName}`) : n.state === "won" ? "bought it" : n.state === "lost" ? "did not buy it" : `may buy it${n.stageName ? `, and it is in ${n.stageName}` : ""}`}`);
    out.push(who.length > 1 ? `${first(who[0])} decides it with ${list(who.slice(1).map(first))}${sure ? "" : ", as far as we know"}` : who.length ? `${first(who[0])} decides it${sure ? "" : ", as far as we know"}` : n.state === "open" && "We do not know who decides it");
    out.push(say(by("owns"), "looks after it", "look after it"));
  } else if (n.kind === "company") {
    const deals = to("buys").filter((d) => d.buys !== false), open = deals.filter((d) => d.state === "open"), talks = by("talked").sort((a, b) => b.date.localeCompare(a.date)), due = by("promised").filter((t) => t.state !== "done"), late = due.filter((t) => t.state === "late").length;
    out.push(say(by("works"), "works here", "work here"));
    out.push(open.length > 0 ? `It may buy ${list(open.map((d) => d.about))}` : deals.some((d) => d.state === "won") ? `It bought ${list(deals.filter((d) => d.state === "won").map((d) => d.about))}` : false);
    out.push(talks.length > 0 && `We have talked ${talks.length === 1 ? "once" : `${talks.length} times`}, the last one on ${day(talks[0].date)}`);
    out.push(due.length > 0 && `${due.length} ${due.length === 1 ? "thing is" : "things are"} promised to them${late ? `, ${late} of them late` : ""}`);
  } else if (n.kind === "person") {
    out.push(say(to("works"), "is where they work", "are where they work"));
    const calls = n.state === "team" ? to("talked") : by("talked"), after = to("owns"), told = to("decides");
    out.push(told.length > 0 && `They decide ${told.length > 3 ? `${told.length} things` : list(told.map(called))}`);
    out.push(after.length > 0 && `They look after ${after.filter((x) => x.kind === "deal").length} deals and ${after.filter((x) => x.kind === "todo" && x.state !== "done").length} open follow-ups`);
    out.push(calls.length > 0 && `They were in ${calls.length} ${calls.length === 1 ? "call, message or meeting" : "calls, messages and meetings"}`);
  } else if (n.kind === "todo") {
    out.push(say(by("owns"), n.state === "done" ? "had to do it" : "has to do it", n.state === "done" ? "had to do it" : "have to do it"));
    out.push(to("promised").length > 0 && `It is for ${list(to("promised").map(called))}`);
    out.push(to("from").length > 0 && `It comes from ${list(to("from").map(called))}`);
  } else if (n.kind === "contact" || (n.kind === "meeting" && !n.id.includes("/"))) {
    const them = to("talked"), who = them.filter((x) => x.kind === "person"), where = them.filter((x) => x.kind === "company");
    out.push(say(by("talked"), "talked with", "talked with", ` ${list((who.length ? who : where).map((x) => x.name))}${who.length && where.length ? `, of ${where[0].name}` : ""}`));
    out.push(by("from").length > 0 && `${by("from").length === 1 ? "One thing" : `${by("from").length} things`} came from it`);
    out.push(to("written").length > 0 && "There are notes of it");
  } else {
    // The rest, with what says most of each one, in the order of the list.
    for (const r of RELATIONS) {
      const there = to(r.id);
      if (there.length) out.push(`It ${r.t} ${list(there.map(called), 2)}`);
      if (out.length > 1) break;
    }
    if (out.length < 2) for (const r of RELATIONS) {
      const here = by(r.id);
      if (here.length) out.push(`${list(here.map(called), 2)} ${here.length > 1 ? r.t.replace(/^was /, "were ").replace(/^is /, "are ").replace(/^(comes|corrects|points|runs|uses|decides|works|looks|buys)/, (v) => v.slice(0, -1)) : r.t} it`);
      if (out.length > 1) break;
    }
  }
  const said = out.filter((x): x is string => !!x).slice(0, 3).map(start);
  return said.length ? `${said.join(". ")}.` : "Nothing else mentions it, and it mentions nothing.";
}
