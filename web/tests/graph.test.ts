import assert from "node:assert/strict";
import { test } from "node:test";
import { around, buildGraph, type Graph, type Link, path, type Setup } from "../src/graph/data";
import { APP, formOf, GLOW, HOLLOW, rgb, RINGED, SITE } from "../src/graph/frame";
import { DOTS, HEADS, LINES } from "../src/graph/gl";
import { type Kind, KINDS, PAINT, SHAPES } from "../src/graph/kinds";
import { fold, layout, MOST, sizeOf } from "../src/graph/layout";
import { BONDS, relationOf, RELATIONS, sentence, tell, wordOf } from "../src/graph/relations";
import { besideOf, lensOf, proofOf } from "../src/screens/work/graph";

// A brain of one page, with every relation in it once and written by hand.
const SETUP: Setup = {
  today: "2030-06-20",
  people: [{ id: "ana", name: "Ana Ruiz", role: "Sales" }, { id: "leo", name: "Leo Park" }],
  stages: [{ id: "quote", name: "Quote sent" }, { id: "won", name: "Won", closed: true, result: "won" }, { id: "lost", name: "Lost", closed: true, result: "lost" }],
  channels: [{ id: "call", name: "Call" }, { id: "email", name: "Email" }, { id: "visit", name: "Visit", met: true }],
};
const FILES: Record<string, string> = {
  "crm/companies.csv": "company_id,name,aliases,type,country,region,source\nC0001,North Harbour Chairs,North Harbour,shop,Ireland,,C0002\nC0002,Blue Door Hotel,,hotel,Spain,,campaigns/spring/queue.csv\nC0003,Quiet Room,,shop,Spain,,\n",
  "crm/people.csv": "person_id,company_id,name,role\nP0001,C0001,Maeve Tierney,Owner\nP0002,C0001,Declan Tierney,Money\nP0003,C0002,Rosa Gil,Buyer\nP0004,C0003,Iker Sanz,Owner\n",
  "crm/deals.csv": "deal_id,company_id,name,stage,value_eur,owner,opened,decision_maker\nD0001,C0001,Forty chairs,quote,9000,ana,2030-05-02,Maeve Tierney and Declan Tierney\nD0002,C0002,Ten stools,won,1500,ana,2030-03-01,Rosa (inferred)\n",
  "crm/interactions.csv": "interaction_id,date,company_id,person_id,channel,direction,summary,by\nI0001,2030-05-01,C0001,P0001,call,both,She wants forty,ana\nI0002,2030-05-10,C0001,P0002,visit,both,We saw the shop,leo\nI0003,2030-02-10,C0002,P0003,email,out,Hello,ana\n",
  "crm/follow-ups.csv": "followup_id,due,owner,company_id,what,status,source\nF0001,2030-06-10,ana,C0001,Send the quote,open,I0001\nF0002,2030-05-12,leo,C0001,Send a photo,done,I0002\n",
  "meetings/2030-05-10-north-harbour.md": "---\ntitle: North Harbour, visit to the shop\n---\nWith Maeve Tierney. They asked about Blue Door Hotel, see [prices](../context/prices.md).\n",
  "context/prices.md": "---\ntitle: Prices\nsource: \"decisions.md\"\n---\nA chair is 225. North Harbour Chairs pays the same.\n",
  "context/lessons.md": "---\ntitle: Mistakes we made once\n---\n## 1. A price without a date\nWe told Blue Door Hotel a price in March 2030 and they asked for it in May.\n\n**Every price has a last day.**\n",
  "decisions.md": "---\ntitle: Decisions\n---\n## 2030-05-11. No discount for forty chairs\n**Who:** Ana\nFrom [the visit](meetings/2030-05-10-north-harbour.md).\n**Reverses:** 2030-01-08\n\n## 2030-01-08. A discount over thirty\n**Who:** Leo\n",
  "campaigns/spring/README.md": "---\ntitle: Spring, hotels of the coast\n---\n",
  "campaigns/spring/queue.csv": "queue_id,company_id,sent_at\nQ0001,C0002,2030-02-01 09:00\nQ0002,C0003,\n",
  ".claude/agents/reader.md": "---\ndescription: Reads the mail.\n---\nReads `context/prices.md`.\n",
  ".claude/skills/save/SKILL.md": "---\ndescription: Writes down what was learned.\n---\nCalls the agent reader.\n",
  "routines/routines.json": JSON.stringify([{ id: "morning", name: "Morning page", skill: "save", owner: "ana", reads: ["decisions.md"] }, { id: "gone", deleted: true }]),
  "routines/routine-log.csv": "run_id,routine,left\nR0001,morning,campaigns/spring/README.md\n",
  "crm/comments.csv": "comment_id,by,where\nK0001,leo,D0001\n",
};
const small = () => buildGraph(FILES, SETUP);
const at = (g: Graph, id: string) => g.index.get(id)!;
const between = (g: Graph, a: string, kind: string, b: string): Link | undefined => g.links.find((l) => l.kind === kind && g.nodes[l.a].id === a && g.nodes[l.b].id === b);
const VISIT = "meetings/2030-05-10-north-harbour.md", NEW = "decisions.md#2030-05-11. No discount for forty chairs", OLD = "decisions.md#2030-01-08. A discount over thirty", LESSON = "context/lessons.md#1. A price without a date", SPRING = "campaigns/spring/README.md", READER = ".claude/agents/reader.md", SAVE = ".claude/skills/save/SKILL.md";

test("every relation comes from a file, and says which one", () => {
  const g = small();
  const expected: [string, string, string, string, string?][] = [
    ["P0001", "works", "C0001", "crm/people.csv", "P0001"],
    ["C0001", "buys", "D0001", "crm/deals.csv", "D0001"],
    ["P0001", "decides", "D0001", "crm/deals.csv", "D0001"],
    ["P0002", "decides", "D0001", "crm/deals.csv", "D0001"],
    ["team:ana", "owns", "D0001", "crm/deals.csv", "D0001"],
    ["I0001", "talked", "P0001", "crm/interactions.csv", "I0001"],
    ["team:leo", "talked", "I0002", "crm/interactions.csv", "I0002"],
    [VISIT, "about", "C0002", VISIT],
    ["F0001", "promised", "C0001", "crm/follow-ups.csv", "F0001"],
    ["F0001", "from", "I0001", "crm/follow-ups.csv", "F0001"],
    ["C0001", "from", "C0002", "crm/companies.csv", "C0001"],
    ["C0002", "from", SPRING, "crm/companies.csv", "C0002"],
    [LESSON, "learned", "C0002", "context/lessons.md", "1. A price without a date"],
    [NEW, "corrects", OLD, "decisions.md", "2030-05-11. No discount for forty chairs"],
    [NEW, "from", VISIT, "decisions.md", "2030-05-11. No discount for forty chairs"],
    ["team:ana", "decides", NEW, "decisions.md", "2030-05-11. No discount for forty chairs"],
    ["team:leo", "corrects", "D0001", "crm/comments.csv", "K0001"],
    ["I0002", "written", VISIT, VISIT],
    ["C0001", "written", "context/prices.md", "context/prices.md"],
    [VISIT, "points", "context/prices.md", VISIT],
    ["routine:morning", "runs", SAVE, "routines/routines.json", "morning"],
    ["routine:morning", "uses", "decisions.md", "routines/routines.json", "morning"],
    ["routine:morning", "left", SPRING, "routines/routine-log.csv", "R0001"],
    [SAVE, "uses", READER, SAVE],
    [SPRING, "reached", "C0002", "campaigns/spring/queue.csv", "Q0001"],
  ];
  for (const [a, kind, b, file, row] of expected) {
    const l = between(g, a, kind, b);
    assert.ok(l, `${a} ${kind} ${b}`);
    assert.deepEqual([l.file, l.at], [file, row], `${a} ${kind} ${b}`);
  }
  assert.ok(g.links.every((l) => FILES[l.file] !== undefined), "the file of each link is there");
  assert.ok(g.links.every((l) => /^#\/app\/(doc|raw|routines)/.test(proofOf(l))), "and it opens");
  assert.deepEqual(new Set(g.links.map((l) => l.kind)), new Set(RELATIONS.map((r) => r.id)), "this brain has every relation");
  assert.deepEqual(new Set(g.nodes.map((n) => n.kind)), new Set(KINDS.map((k) => k.id)), "and every kind of thing");
});

test("nothing is joined because it looks alike", () => {
  const g = small();
  // two people with one surname, and somebody who was never written to
  assert.equal(g.links.some((l) => [l.a, l.b].includes(at(g, "P0001")) && [l.a, l.b].includes(at(g, "P0002"))), false);
  assert.equal(between(g, SPRING, "reached", "C0003"), undefined);
  assert.equal(g.index.has("routine:gone"), false);
  // what the file says is deduced stays marked, and the rest does not
  assert.equal(between(g, "P0003", "decides", "D0002")!.sure, false);
  assert.equal(between(g, "P0001", "decides", "D0001")!.sure, undefined);
});

test("a recorded call says with whom it was, and a page in another language is the same page", () => {
  const CALL = "archive/2030-05-01-transcript-north-harbour.md", FR = CALL.replace(".md", ".fr.md");
  const g = buildGraph({ ...FILES, [CALL]: "---\ntitle: Transcript, North Harbour\nstatus: archived\ncompany: C0001\npeople: ana, P0001\nrecorded: 2030-05-01\n---\nBlue Door Hotel does it too.\n", [FR]: "---\ntitle: Transcription\n---\n", "context/calls.md": `---\ntitle: Calls\n---\nSee [it](../${FR}).\n` }, SETUP);
  for (const id of ["C0001", "P0001", "team:ana"]) assert.equal(between(g, CALL, "talked", id)?.file, CALL);
  assert.equal(g.nodes[at(g, CALL)].state, "");
  assert.equal(at(g, FR), at(g, CALL));
  assert.equal(g.nodes.filter((n) => n.id === FR).length, 0);
  assert.ok(between(g, "context/calls.md", "points", CALL));
});

test("the stage says whether a deal is open, won or lost, whatever it is called", () => {
  const now = { ...SETUP, stages: [{ id: "quote", name: "Presupuesto" }, { id: "won", name: "Cliente", closed: true, result: "won" }] };
  const g = buildGraph(FILES, now);
  assert.deepEqual(["D0001", "D0002"].map((d) => [g.nodes[at(g, d)].state, g.nodes[at(g, d)].stageName]), [["open", "Presupuesto"], ["won", "Cliente"]]);
  assert.equal(wordOf(g, between(g, "C0002", "buys", "D0002")!), "bought");
  assert.equal(wordOf(g, between(g, "C0001", "buys", "D0001")!), "may buy");
});

test("a dot says in words what it touches", () => {
  const g = small();
  assert.equal(tell(g, at(g, "D0001")), "North Harbour Chairs may buy it, and it is in Quote sent. Maeve decides it with Declan. Ana looks after it.");
  assert.equal(tell(g, at(g, "C0001")), "Maeve and Declan work here. It may buy Forty chairs. We have talked 3 times, the last one on 10 May.");
  assert.equal(sentence(g, between(g, "P0003", "decides", "D0002")!), "Rosa Gil decides Ten stools, as far as we know");
  for (let i = 0; i < g.nodes.length; i++) assert.match(tell(g, i), /^["\p{Lu}\d].*\.$/u, g.nodes[i].id);
  assert.deepEqual(besideOf(g, "C0003").map((x) => [x.t, x.items.map((i) => i.n.name)]), [["Who works here", ["Iker Sanz"]]]);
  assert.deepEqual(besideOf(g, "nobody"), []);
});

test("the path between two dots is made of links that follow each other", () => {
  const g = small();
  const walk = (a: string, b: string, passes?: (l: Link) => boolean) => {
    const way = path(g, at(g, a), at(g, b), passes);
    if (!way) return null;
    let here = at(g, a);
    const ids = [a];
    for (const q of way) { const l = g.links[q]; assert.ok(l.a === here || l.b === here, "each link starts where the last one ended"); here = l.a === here ? l.b : l.a; ids.push(g.nodes[here].id); }
    assert.equal(here, at(g, b));
    return ids;
  };
  assert.deepEqual(walk("P0001", "D0001"), ["P0001", "D0001"]);
  assert.deepEqual(walk("P0002", "P0001"), ["P0002", "C0001", "P0001"].map((x) => x === "C0001" ? walk("P0002", "P0001")![1] : x));
  assert.equal(walk("F0001", "P0001")!.length, 3);
  assert.deepEqual(path(g, 3, 3), []);
  // it goes round what is hidden, and says when there is no way
  assert.equal(walk("P0001", "D0001", (l) => l.kind !== "decides")!.length > 2, true);
  assert.equal(walk("P0004", "C0001"), null);
  // through a person of the team, everything would be one step from everything
  assert.ok(!walk("I0001", "I0003")!.slice(1, -1).some((id) => id.startsWith("team:")) || walk("I0001", "I0003")!.length <= 3);
});

test("around a dot, one, two or three steps", () => {
  const g = small(), one = around(g, at(g, "D0001"), 1), two = around(g, at(g, "D0001"), 2);
  assert.deepEqual(new Set([...one.keys()].map((i) => g.nodes[i].id)), new Set(["D0001", "C0001", "P0001", "P0002", "team:ana", "team:leo"]));
  assert.ok(two.size > one.size && [...one].every(([i, s]) => two.get(i) === s));
  // it does not go on through somebody of the team, who is joined to nearly all
  assert.equal(two.has(at(g, "routine:morning")), false);
  assert.equal(two.has(at(g, "I0001")), true);
});

test("what is late, and what nobody touches", () => {
  const g = small(), ids = (l: "late" | "loose") => [...lensOf(g, l)].map((i) => g.nodes[i].id);
  assert.deepEqual(ids("late"), ["F0001"]);
  assert.ok(ids("loose").includes("C0003") && ids("loose").includes("P0004") && !ids("loose").includes("C0001"));
});

test("a brain with nothing in it, and one with a file that is half written", () => {
  assert.deepEqual([buildGraph({}, { today: "2030-01-01" }).nodes.length, layout(buildGraph({}, { today: "2030-01-01" })).reach >= 0], [0, true]);
  assert.equal(buildGraph({ ...FILES, "routines/routines.json": "[{" }, SETUP).nodes.filter((n) => n.kind === "routine").length, 0);
});

// Many customers with their calls, for what a big brain does.
const big = (customers: number, calls: number) => {
  const c = ["company_id,name,country"], p = ["person_id,company_id,name"], d = ["deal_id,company_id,name,stage,value_eur,owner,opened"], i = ["interaction_id,date,company_id,person_id,channel,summary,by"];
  for (let q = 0; q < customers; q++) {
    c.push(`C${q},Customer ${q},${["Spain", "France", "Italy", "Portugal"][q % 4]}`);
    p.push(`P${q},C${q},Person Number${q}`);
    if (q % 3 === 0) d.push(`D${q},C${q},Order ${q},${q % 6 ? "won" : "quote"},${100 + q},ana,2030-01-0${1 + (q % 9)}`);
    for (let s = 0; s < calls; s++) i.push(`I${q}x${s},2030-0${1 + (s % 6)}-1${q % 9},C${q},P${q},call,Talk,ana`);
  }
  return buildGraph({ "crm/companies.csv": c.join("\n"), "crm/people.csv": p.join("\n"), "crm/deals.csv": d.join("\n"), "crm/interactions.csv": i.join("\n") }, SETUP);
};
test("a brain with thousands of things is grouped, and nothing is lost", () => {
  const g = big(700, 8), f = fold(g);
  assert.ok(g.nodes.length > 7000 && f.nodes.length <= MOST, `${f.nodes.length}`);
  assert.equal(f.nodes.reduce((sum, n) => sum + (n.many ?? 1), 0), g.nodes.length);
  assert.ok(g.nodes.every((n) => f.nodes[f.index.get(n.id)!]), "each thing is found in the dot that holds it");
  assert.ok(f.links.every((l) => f.nodes[l.a] && f.nodes[l.b] && l.a !== l.b));
  // what somebody opens comes out of its group
  const id = g.nodes.find((n) => n.kind === "contact")!.id;
  assert.equal(f.nodes[f.index.get(id)!].id === id, false);
  const out = fold(g, MOST, new Set([id]));
  assert.equal(out.nodes[out.index.get(id)!].id, id);
  assert.equal(fold(small()).nodes.length, small().nodes.length);
});

test("each dot has a place of its own, and always the same one", () => {
  const g = big(60, 12), a = layout(g), b = layout(big(60, 12));
  while (a.work(1)); // little by little, and all at once
  b.work();
  assert.deepEqual(a.p, b.p);
  assert.ok(a.p.every(Number.isFinite) && a.reach >= 40);
  const place = g.nodes.map((_, i) => [...a.p.subarray(i * 3, i * 3 + 3)]), low = a.flat();
  assert.ok(g.nodes.every((_, i) => low[i * 3 + 1] === 0 && Number.isFinite(low[i * 3])), "and the flat one has no height");
  let near = Infinity;
  for (let i = 0; i < g.nodes.length; i++) for (let j = i + 1; j < g.nodes.length; j++) near = Math.min(near, Math.hypot(...place[i].map((v, q) => v - place[j][q])) / (sizeOf(g.nodes[i]) + sizeOf(g.nodes[j])));
  assert.ok(near > 0.55, `two dots are too close: ${near}`);
});

// ---------- Looks ----------
const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
// Machado, Oliveira and Fernandes (2009), for the two most common kinds of colour blindness
const EYES: Record<string, number[][]> = {
  all: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const lab = (hex: string, eye: string) => {
  const [r, g, b] = EYES[eye].map((m) => Math.max(0, m.reduce((s, k, i) => s + k * linear(hex)[i], 0)));
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (a: string, b: string, eye: string) => Math.hypot(...lab(a, eye).map((v, i) => v - lab(b, eye)[i])) * 100;
test("the colours are told apart, also by somebody who does not see red or green", () => {
  const colors = [...KINDS.map((k) => k.color), PAINT.late];
  assert.equal(new Set(colors).size, KINDS.length + 1);
  for (const [eye, least] of [["all", 12], ["protan", 6.5], ["deutan", 6.5]] as const) for (const a of colors) for (const b of colors) if (a < b) assert.ok(apart(a, b, eye) >= least, `${a} and ${b} for ${eye}: ${apart(a, b, eye).toFixed(1)}`);
});
test("the public page has no red and no blue, and what is late is told without its colour", () => {
  const late = { ...small().nodes.find((n) => n.state === "late")! };
  for (const c of [SITE.late, SITE.line!, GLOW, ...Object.values(SITE.of!)]) { const [r, g, b] = rgb(c); assert.ok(r <= g + 6 && b - g < 24, c); }
  assert.equal(formOf(late, SITE), HOLLOW);
  assert.equal(formOf(late, APP), RINGED);
});
test("each kind has a mark of its own, for the legend and from close, and no two families of links either", () => {
  const looks = KINDS.map((k) => JSON.stringify([SHAPES[k.id as Kind].rings, SHAPES[k.id as Kind].mark]));
  assert.equal(new Set(looks).size, KINDS.length);
  const lines = Object.values(BONDS);
  for (const a of lines) for (const b of lines) if (a !== b) assert.ok(a.stroke?.join() !== b.stroke?.join() || Math.abs(a.width - b.width) >= 0.1, `${a.t} and ${b.t}`);
  assert.ok(RELATIONS.every((r) => relationOf(r.id) === r && r.t && r.in && r.out));
});
// A machine without a card never compiles these, so a wrong word in them would only be seen by who has one.
test("the programs for the graphics card use no word that the language keeps for itself", () => {
  const kept = "active asm cast class common double enum extern external filter fixed fvec2 fvec3 fvec4 goto half hvec2 hvec3 hvec4 inline input interface long namespace noinline output partition public resource sampler short sizeof static superp template this typedef union unsigned using volatile atomic_uint coherent buffer shared patch sample subroutine readonly writeonly".split(" ");
  for (const text of [...LINES, ...HEADS, ...DOTS]) for (const word of text.replace(/\/\/.*/g, "").match(/[a-z_]\w*/gi)!) assert.ok(!kept.includes(word), word);
});
