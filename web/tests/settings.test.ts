import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { configProblems, type Json, merge, type Obj, opJson, writeJson } from "../src/lib/brain/brainJson";
import { closingOf, endStages, withClosing } from "../src/lib/crm/closing";
import { type Config, DEFAULTS, setConfig, withDefaults } from "../src/lib/brain/config";
import { parseCsv, parseRows, type Row } from "../src/lib/tables/csv";
import { ExampleSource } from "../src/lib/brain/example";
import { funnelOf } from "../src/lib/crm/funnel";
import { Conflict, type Op, Saver } from "../src/lib/github/saver";
import {
  addPipes, addStage, cannotGo, type Context, type Draft, emptyPipe, goalFrom, goalSentence, guessStage, movedItem, opGoal, patternOf, personId, pipesOf, planOf, put, putCampaign, putPipes, putStages, READY, removePipe, removeStage, setPipe, setStage, stagesOf, withSet, wordsOf,
} from "../src/lib/brain/settings";
import { guard, type Rule } from "../src/lib/gtm/guard";
import { COMPANIES, DEALS, opEdit } from "../src/lib/tables/tables";
import { onExample, python, pythonAnswers, pythonSays, root, text, useExample, withCopy } from "./brain";

const has = (dir: string) => (path: string) => existsSync(join(dir, path));
const contextOf = (dir = root): Context => {
  const read = (p: string) => (existsSync(join(dir, p)) ? text(p, dir) : "");
  const rows = (p: string) => parseRows(read(p));
  const head = (p: string) => parseCsv(read(p)).fields;
  return {
    day: "2027-03-16",
    me: "manolo",
    has: has(dir),
    columns: { companies: head("crm/companies.csv"), people: head("crm/people.csv"), deals: head("crm/deals.csv") },
    rows: { deals: rows("crm/deals.csv"), companies: rows("crm/companies.csv"), people: rows("crm/people.csv"), interactions: rows("crm/interactions.csv"), followUps: rows("crm/follow-ups.csv"), subscriptions: rows("money/subscriptions.csv"), expenses: rows("money/expenses.csv"), views: rows("crm/views.csv") },
  };
};
const draft = (dir = root): Draft => ({ config: JSON.parse(text("brain.json", dir)) as Obj });
// Does what a plan says to the files of a folder, or to texts.
const doneTo = (ops: Op[], read: (p: string) => string | null) => {
  const out = new Map<string, string>();
  for (const o of ops) out.set(o.path, o.apply(out.get(o.path) ?? read(o.path)));
  return out;
};
const fromDisk = (dir = root) => (p: string) => (existsSync(join(dir, p)) ? text(p, dir) : null);
const apply = (ops: Op[], dir: string) => doneTo(ops, fromDisk(dir)).forEach((t, p) => writeFileSync(join(dir, p), t));
const columns = contextOf().columns;
const base: Obj = {
  company: "Acme",
  people: [{ id: "ana", name: "Ana Ruiz", email: "ana@example.com" }],
  stages: [{ id: "a", name: "A", needs: [] }, { id: "w", name: "W", needs: [], closed: true, result: "won" }, { id: "l", name: "L", needs: ["lost_reason"], closed: true }],
};

before(() => useExample());

test("the app and the scripts fill in the same defaults", () => {
  const cases: Obj[] = [
    base,
    { company: "X", currency: "", quiet_days: null, channels: [], fits: null },
    { ...base, stages: [{ id: "a" }, { id: "b", name: "B", needs: ["lost_reason"], closed: true }, { id: "c", closed: true }, { id: "d", result: "lost" }, { id: "e", result: "what", closed: false }] },
    { ...base, people: [{ id: "x" }, { name: "No id" }, { id: "y", name: "Y", left: "2027-01-01" }], channels: [{ id: "email", name: "Post", written: true }] },
    { ...base, campaigns: { daily_limit: 20, hours: "", silence_days: null, stop_if: "no = 9", mine: "kept" } },
    { ...base, campaigns: { daily_limit: "many", hours: "18:00-09:00", spoken_days: 0, stop_if: "when it goes wrong" } },
    { ...base, campaigns: [1] },
    { company: "P", pipelines: [{ id: "x", stages: [{ id: "a", about: "Here", proof: "They rang" }, { id: "b", needs: ["lost_reason"], closed: true }] }, { id: "y", name: "Y", customers: false, stages: [{ id: "c", chance: 20 }] }, { name: "No id" }] },
    { company: "P", pipelines: [], stages: base.stages },
    { ...base, mail: { send: "after_yes", mine: "kept" }, saving: { how: "", review: ["playbooks/"] } },
    { ...base, gtm: { margin: 40, answer_days: "", mine: "kept" } },
    { ...base, gtm: { margin: "a lot" } },
    { ...base, mail: { morning: 3 }, saving: { how: "pull_request", review: "all" } },
  ];
  const said = JSON.parse(python(["-c", "import sys,json;sys.path.insert(0,'scripts');from common import with_defaults;print(json.dumps([with_defaults(c) for c in json.load(sys.stdin)]))"], JSON.stringify(cases))) as Obj[];
  cases.forEach((c, i) => {
    const { example: _e, today: _t, ...mine } = withDefaults(c as Partial<Config>);
    assert.deepEqual(JSON.parse(JSON.stringify(mine)), said[i]);
  });
});

test("the app and the scripts find the same wrong things in brain.json, in the same words", () => {
  const change = (x: Obj): Obj => ({ ...base, ...x });
  const [a, w, l] = base.stages as Obj[];
  const cases: Obj[] = [
    base,
    {},
    change({ company: " " }),
    change({ currency: "euros", timezone: "Madrid", quiet_days: 0 }),
    change({ currency: "gbp", timezone: "Europe/London", quiet_days: 400 }),
    change({ timezone: "Mars/Base" }),
    change({ quiet_days: 2.5 }),
    change({ campaigns: 5 }),
    change({ mail: 5, saving: [] }),
    change({ gtm: 7 }),
    change({ gtm: { answer_days: 0 } }),
    change({ gtm: { margin: 120 } }),
    change({ gtm: { cost_categories: "travel" } }),
    change({ gtm: { answered_by: "nobody" } }),
    change({ gtm: { answered_by: "manolo", margin: 30, answer_days: 2 } }),
    change({ mail: { send: "always" }, saving: { how: "email" } }),
    change({ mail: { send: "after_yes", morning: "yes" }, saving: { review: ["/etc", 3] } }),
    change({ people: [{ id: "ana", name: "Ana", email: "a@example.com", emails: "x" }, { id: "ben", name: "Ben", emails: ["A@example.com"] }] }),
    change({ people: [{ id: "ana", name: "Ana", email: "ana(at)example.com" }, { id: "ben", name: "Ben", email: "" }, { id: "eva", name: "Eva", email: "eva@laptop" }, { id: "leo", name: "Leo", email: "leo@" }] }),
    change({ campaigns: { channel: "email", daily_limit: 1000, second_after: 1, hours: "00:00-23:59", stop_if: "bounced = 03; wrong-person=1", spoken_days: 730, other: 5 } }),
    change({ campaigns: { channel: 5, daily_limit: 1001, second_after: 0, hours: "9:00-17:00", stop_if: "no = 0", spoken_days: 731, silence_days: 1.5, later_days: true } }),
    change({ campaigns: { daily_limit: "8", hours: "17:00-17:00", stop_if: "no = 4;", type: [], approved_by_only: {} } }),
    change({ people: [] }),
    change({ people: "ana" }),
    change({ people: [{ id: "ana", name: "Ana" }, { id: "ana", name: "Ana" }, { id: "agent", name: "Bot" }, { id: "b b", name: "B" }, { name: "C" }, { id: "d" }] }),
    change({ people: [{ id: "ana", name: "Ana", email: "x@example.com", left: "yesterday" }, { id: "leo", name: "Leo", email: "X@example.com", left: "2027-01-02" }] }),
    change({ stages: [a, a, w, l] }),
    change({ stages: [a, w] }),
    { company: "P", people: base.people, pipelines: [{ id: "x", name: "X", stages: [a, w, l] }, { id: "y", name: "Y", stages: [{ ...a, id: "a2" }, { ...w, id: "w2" }, { ...l, id: "l2" }] }] },
    { company: "P", people: base.people, pipelines: [{ id: "x", name: "X", stages: [a, w, l] }, { id: "y", name: "x", about: 5, customers: "no", stages: [a, w] }] },
    { company: "P", people: base.people, pipelines: [{ id: "X y", name: " ", stages: "none" }, { id: "x", name: "X", stages: [] }, { id: "x", name: "Z" }] },
    { company: "P", people: base.people, pipelines: "sales" },
    { company: "P", people: base.people, pipelines: ["sales", { stages: [a, w, l] }] },
    change({ pipelines: [{ id: "x", name: "X", stages: [a, w, l] }] }),
    change({ stages: [{ ...a, about: 3, proof: ["they rang"] }, w, l] }),
    change({ stages: [w, l] }),
    change({ stages: [a, { id: "x", name: "X", needs: ["nxt_step", "value_eur"], chance: 120, quiet_days: "3" }, w, l] }),
    change({ stages: [a, { id: "x", name: "a", needs: "value_eur", result: "maybe" }, w, l] }),
    change({ stages: [a, { id: "x", name: " ", needs: null }, w, l] }),
    change({ retired: { stages: [{ id: "a", name: "Old" }] } }),
    change({ fields: { deals: [{ id: "stage", name: "Stage", type: "text" }, { id: "area", name: "Area", type: "text" }, { id: "source", name: "S", type: "choice" }, { id: "size", name: "Z", type: "list" }] } }),
    change({ fields: [] , channels: [{ id: "call", name: "Call" }] }),
    change({ channels: [{ id: "email", name: "Email", off: true }, { id: "slack", name: "Slack" }], kinds: [{ id: "call", name: "Call" }], fits: "ABC" }),
    change({ company_types: ["client", "Client "], lost_reasons: ["Price", ""], expense_categories: "travel" }),
    change({ sidebar: { hidden: ["money", "today", "settings"] } }),
    change({ sidebar: "money" }),
    change({ sidebar: { hidden: "money" } }),
    change({ retired: "lead" }),
    change({ retired: { stages: ["lead"] } }),
    change({ today: "tomorrow" }),
    change({ people: [{ id: "ana", name: "Ana", email: 5, role: ["Sales"] }] }),
    change({ people: ["ana"], stages: "lead" }),
    change({ logo: "https://example.com/logo.svg" }),
    change({ logo: "brand/logo.png" }),
    change({ logo: "brand/../logo.svg" }),
    change({ logo: "brand/not-there.svg" }),
    change({ logo: "web/public/logo.gif" }),
    change({ language: "french", transcribe: "somewhere" }),
    change({ language: 5, transcribe: ["computer"] }),
  ];
  const said = JSON.parse(python(["-c", "import sys,json;sys.path.insert(0,'scripts');from validate import check_config;d=json.load(sys.stdin);print(json.dumps([check_config(c,d['columns']) for c in d['cases']]))"], JSON.stringify({ cases, columns }))) as string[][];
  cases.forEach((c, i) => assert.deepEqual(configProblems(c, columns, has(root)), said[i], JSON.stringify(c)));
  const fine = cases.map((c) => c === base || (c.campaigns as Obj | undefined)?.other === 5 || (c.pipelines as Obj[] | undefined)?.[1]?.name === "Y");
  said.forEach((x, i) => assert.equal(x.length > 0, !fine[i], JSON.stringify(cases[i])));
});

test("the app and the scripts write a settings file letter by letter the same", () => {
  const written = writeJson(null, base);
  const long = JSON.stringify(base, null, 2) + "\n";
  const tight = '[\n  {"id": "a", "level": "warn"},\n  {"id": "b", "level": "block"}\n]\n';
  const [a, w, l] = base.stages as Obj[];
  const cases: [string | null, Json][] = [
    [null, base],
    [null, { ...base, fields: { deals: [{ id: "x", name: "Ñandú \"x\"", type: "choice", options: ["a", "b"] }], people: [] }, sidebar: { hidden: ["money"] }, retired: { stages: [{ id: "o", name: "O" }] } }],
    [written, { ...base, stages: [w, { ...a, name: "New" }, l] }],
    [written, { ...base, extra: { a: [1, { b: null }], c: {} }, list: [], n: 1.5 }],
    [long, { ...base, stages: [{ ...a, name: "New" }, w, l, { id: "z", name: "Z", needs: ["value_eur"], ok: true }] }],
    [tight, [{ id: "a", level: "warn", off: true }, { id: "b", level: "block" }, { id: "c", level: "warn", channels: ["email"] }]],
    [text("brain.json"), { ...(JSON.parse(text("brain.json")) as Obj), quiet_days: 10 }],
    [null, { ...base, stages: undefined, pipelines: [{ id: "x", name: "X", about: "For what", stages: base.stages }] } as unknown as Obj].map((x) => (x ? (JSON.parse(JSON.stringify(x)) as Json) : x)) as [null, Json],
    [text("brain.json"), { ...(JSON.parse(text("brain.json")) as Obj), pipelines: pipesOf(JSON.parse(text("brain.json")) as Obj).slice(1).map((p) => ({ ...p, stages: p.stages.slice(1).concat({ id: "n", name: "N", needs: [] }) })) as unknown as Json }],
    [text("playbooks/guard.json"), (JSON.parse(text("playbooks/guard.json")) as Json[]).slice(1)],
  ];
  const said = JSON.parse(python(["-c", "import sys,json;sys.path.insert(0,'scripts');from settings import write_json;print(json.dumps([write_json(o,v) for o,v in json.load(sys.stdin)]))"], JSON.stringify(cases))) as string[];
  cases.forEach(([old, v], i) => {
    assert.equal(writeJson(old, v), said[i]);
    assert.deepEqual(JSON.parse(said[i]), v);
  });
  assert.equal(writeJson(written, base), written);
  // One word changes one line.
  const lines = written.split("\n");
  const other = writeJson(written, { ...base, stages: [{ ...a, name: "New" }, w, l] }).split("\n");
  assert.equal(other.filter((x, i) => x !== lines[i]).length, 1);
});

onExample("settings.py and the app do the same to the stages and the people", async () => {
  const steps: [string[], (d: Draft) => Draft][] = [
    [["stage", "rename", "Pilot", "Trial order"], (d) => setStage(d, "pilot", { name: "Trial order" })],
    [["stage", "set", "Demo", "--about", "", "--proof", "They came"], (d) => setStage(d, "demo", { about: "", proof: "They came" })],
    [["stage", "add", "Legal", "--pipeline", "Partners", "--about", "Papers"], (d) => setStage(addStage(d, "Legal", undefined, "partners"), "legal", { about: "Papers" })],
    [["stage", "remove", "Terms", "--to", "Intro call"], (d) => removeStage(d, "terms", "intro_call")],
    [["pipeline", "rename", "Partners", "Coops"], (d) => setPipe(d, "partners", { name: "Coops" })],
    [["pipeline", "set", "Expansion", "--about", "Who pays", "--customers", "no"], (d) => setPipe(d, "expansion", { about: "Who pays", customers: false })],
    [["pipeline", "move", "Partners", "--first"], (d) => putPipes(d, movedItem(pipesOf(d.config), 2, 0))],
    [["pipeline", "add", "--from", "fundraising"], (d) => addPipes(d, READY.find((r) => r.id === "fundraising")!.pipelines)],
    [["pipeline", "add", "--from", "marketplace"], (d) => addPipes(d, READY.find((r) => r.id === "marketplace")!.pipelines)],
    [["pipeline", "add", "Fairs"], (d) => addPipes(d, [emptyPipe("Fairs")])],
    [["pipeline", "remove", "Partners", "--to", "New business"], (d) => removePipe(d, "partners", "new_business")],
    [["pipeline", "remove", "New business", "--to", "Expansion", "--stage", "Proposal"], (d) => removePipe(d, "new_business", "expansion", "expansion_proposal")],
    [["stage", "add", "Démo 2"], (d) => addStage(d, "Démo 2")],
    [["stage", "add", "Declined by us", "--result", "won"], (d) => addStage(d, "Declined by us", "won")],
    [["stage", "move", "qualified", "--after", "Pilot"], (d) => putStages(d, "new_business", movedItem(pipesOf(d.config)[0].stages, 2, 4))],
    [["stage", "remove", "Qualified", "--to", "Pilot"], (d) => removeStage(d, "qualified", "pilot")],
    [["stage", "remove", "Closed lost", "--to", "Closed won"], (d) => removeStage(addStage(d, "Gone", "lost"), "lost", "won")],
    [["stage", "remove", "Proposal", "--pipeline", "New business", "--to", "Closed won"], (d) => removeStage(d, "proposal", "won")],
    [["stage", "remove", "Proposal", "--pipeline", "New business", "--to", "Closed lost"], (d) => removeStage(d, "proposal", "lost")],
    [["person", "add", "Manolo Smith", "--email", "js@example.com"], (d) => put(d, "people", [...(d.config.people as Obj[]), { id: personId("Manolo Smith", ["manolo", "tom", "bea"]), name: "Manolo Smith", email: "js@example.com" }])],
    [["person", "left", "Bea", "--to", "Tom"], (d) => ({ ...put(d, "people", (d.config.people as Obj[]).map((p) => (p.id === "bea" ? { ...p, left: "2027-03-16" } : p))), hands: { bea: "tom" } })],
  ];
  for (const [args, change] of steps)
    await withCopy(async (script) => {
      await withCopy((app) => {
        if (args[2] === "Closed lost") for (const d of [script]) python(["scripts/settings.py", "stage", "add", "Gone", "--result", "lost"], "", d);
        python(["scripts/settings.py", ...args], "", script);
        const now = draft(app);
        const plan = planOf(now, change(now), contextOf(app));
        assert.deepEqual(plan.wrong, [], args.join(" "));
        const before = fromDisk(app)("brain.json");
        apply(plan.ops, app);
        for (const p of ["brain.json", "crm/deals.csv", "crm/follow-ups.csv", "money/subscriptions.csv"]) if (args[2] !== "Closed lost" || p !== "brain.json") assert.equal(text(p, app), text(p, script), `${args.join(" ")}: ${p}`);
        assert.equal(pythonSays(["-c", "import sys;sys.path.insert(0,'scripts');import validate;print(validate.configuration()+validate.tables())"], app).trim(), "[]");
        apply(plan.undo, app);
        assert.deepEqual(JSON.parse(text("brain.json", app)), JSON.parse(before!));
        for (const p of ["crm/deals.csv", "crm/follow-ups.csv"]) assert.equal(text(p, app), text(p), `undo of ${args.join(" ")}: ${p}`);
      });
    });
});

const filesOf = () => Object.fromEntries(["brain.json", "crm/deals.csv", "crm/companies.csv", "crm/views.csv", "crm/follow-ups.csv", "goals.md"].map((p) => [p, text(p)]));
const saverOf = (source: ExampleSource, who: string) => new Saver(source, who, async (p) => source.textAt(await source.head(), p), async () => undefined, 0);

onExample("a stage with deals goes in one commit, with the deal that somebody put there meanwhile", async () => {
  const source = new ExampleSource(filesOf(), () => "Manolo");
  const [mine, hers] = [saverOf(source, "manolo"), saverOf(source, "bea")];
  const now = draft();
  const plan = planOf(now, removeStage(now, "pilot", "proposal"), contextOf());
  assert.deepEqual(plan.says, ["New business: remove Pilot and move its 3 deals to Proposal"]);
  const start = await source.head();
  const other = parseRows(text("crm/deals.csv")).find((d) => d.stage === "qualified")!;
  await hers.enqueue(opEdit(DEALS, other, { stage: "pilot" }, "to pilot"));
  await hers.flush();
  await mine.enqueue(plan.ops);
  await mine.flush();
  assert.equal(mine.state.kind, "saved");
  assert.equal(mine.log.length, 1);
  assert.deepEqual(mine.log[0].files.map((f) => f.path).sort(), ["brain.json", "crm/deals.csv"]);
  const head = await source.head();
  assert.ok(await source.contains(start, head));
  const deals = parseRows((await source.textAt(head, "crm/deals.csv"))!);
  assert.equal(deals.filter((d) => d.stage === "pilot").length, 0);
  assert.equal(deals.find((d) => d.deal_id === other.deal_id)!.stage, "proposal");
  // Another person, with the old screen, goes on saving something else on top.
  await hers.enqueue(opEdit(COMPANIES, parseRows(text("crm/companies.csv"))[0], { notes: "Still here" }, "note"));
  await hers.flush();
  assert.equal(hers.state.kind, "saved");
  mine.dispose();
  hers.dispose();
});

test("two people who change different settings both keep them, and the same one is not overwritten", () => {
  const old = writeJson(null, base);
  const stages = base.stages as Obj[];
  const mine = opJson("brain.json", base, { ...base, stages: [{ ...stages[0], name: "Mine" }, stages[1], stages[2]] }, "");
  const theirs = writeJson(old, { ...base, quiet_days: 9, stages: [stages[0], { id: "n", name: "New", needs: [] }, { ...stages[1], name: "Theirs" }, stages[2]] });
  const both = JSON.parse(mine.apply(theirs)) as Obj;
  assert.deepEqual((both.stages as Obj[]).map((s) => s.name), ["Mine", "New", "Theirs", "L"]);
  assert.equal(both.quiet_days, 9);
  const clash = writeJson(old, { ...base, stages: [{ ...stages[0], name: "Hers" }, stages[1], stages[2]] });
  assert.throws(() => mine.apply(clash), Conflict);
  const gone = writeJson(old, { ...base, stages: [stages[1], stages[2]] });
  assert.throws(() => mine.apply(gone), /no longer there/);
  // Inside the pipelines it is the same: two stages of one pipeline, changed by two people.
  const nested = addPipes({ config: base }, [emptyPipe("Partners")]).config;
  const named = (id: string, name: string) => setStage({ config: nested }, id, { name }).config;
  const joined = JSON.parse(opJson("brain.json", nested, named("contacted", "Mine"), "").apply(writeJson(null, putStages({ config: named("a", "Theirs") }, "partners", [...pipesOf(nested)[1].stages, { id: "n", name: "New", needs: [] }]).config))) as Obj;
  assert.deepEqual(stagesOf(joined).map((s) => s.name), ["Theirs", "W", "L", "Mine", "Closed won", "Closed lost", "New"]);
  // What each one did is fine and both together are not: nothing is saved.
  const check = (c: Json) => configProblems(c as Obj, columns);
  const twoLost = { ...base, stages: [...stages, { id: "l2", name: "L2", needs: [], closed: true, result: "lost" }] };
  const without = (id: string) => ({ ...twoLost, stages: twoLost.stages.filter((s) => s.id !== id) });
  assert.throws(() => opJson("brain.json", twoLost, without("l"), "", check).apply(writeJson(null, without("l2"))), /no stage for the deals that are lost/);
  // Order: mine wins over an addition, which stays next to the one it was after.
  assert.deepEqual(merge(["a", "b", "c"], ["c", "a", "b"], ["a", "x", "b", "c"]), ["c", "a", "x", "b"]);
  assert.deepEqual(merge(["a", "b"], ["b"], ["a", "b", "x"]), ["b", "x"]);
});

onExample("renaming a type of company changes the companies and the saved views in the same save", () => {
  const x = contextOf();
  const type = x.rows.companies[0].type;
  x.rows.views.push({ view_id: "V0009", name: "T", link: `#/app/companies?type=${encodeURIComponent(type)}`, owner: "", created: "2027-03-16" });
  const now: Draft = { ...draft(), words: { company_types: wordsOf(draft().config, x.rows, "company_types") } };
  const value: Draft = { ...now, words: { company_types: now.words!.company_types!.map((w) => (w.was === type ? { ...w, now: "Member, new" } : w)) } };
  const plan = planOf(now, value, x);
  const n = x.rows.companies.filter((c) => c.type === type).length;
  assert.match(plan.says[0], new RegExp(`^Rename ${type} to Member, new, in ${n} compan(y|ies) and 1 saved view$`));
  const out = doneTo(plan.ops, (p) => (p === "crm/views.csv" ? `${text(p).trimEnd()}\nV0009,T,#/app/companies?type=${encodeURIComponent(type)},,2027-03-16\n` : text(p)));
  assert.equal(parseRows(out.get("crm/companies.csv")!).filter((c) => c.type === "Member, new").length, n);
  assert.match(out.get("crm/views.csv")!, /type=Member%2C\+new/);
  assert.ok((JSON.parse(out.get("brain.json")!) as { company_types: string[] }).company_types.includes("Member, new"));
});

onExample("the numbers of campaigns change in Settings, and what is emptied goes back to the default", () => {
  const now = draft();
  const more = putCampaign(putCampaign(now, "daily_limit", 12), "stop_if", "bounced = 2; no = 4");
  const plan = planOf(now, more, contextOf());
  assert.deepEqual(plan.wrong, []);
  assert.deepEqual(plan.says, ["Messages a day: 8 to 12", "A campaign stops after 2 that bounce and after 4 that say no"]);
  const saved = JSON.parse(plan.ops[0].apply(text("brain.json"))) as Partial<Config>;
  assert.deepEqual(saved.campaigns, { daily_limit: 12, stop_if: "bounced = 2; no = 4" });
  assert.equal(withDefaults(saved).campaigns.hours, DEFAULTS.campaigns.hours);
  assert.deepEqual(putCampaign(putCampaign(more, "daily_limit", ""), "stop_if", "").config, now.config);
  assert.deepEqual(planOf(now, putCampaign(now, "daily_limit", 0), contextOf()).wrong, ["Messages a day: it has to be a number from 1 to 1000."]);
});

onExample("renaming a reason for losing changes the deals, and one that is not in the list is kept", () => {
  const x = contextOf();
  x.rows.deals = x.rows.deals.map((d) => (d.stage === "lost" ? { ...d, lost_kind: "Price", lost_reason: "Price" } : d));
  const now: Draft = { ...draft(), words: { lost_reasons: wordsOf(draft().config, x.rows, "lost_reasons") } };
  const value: Draft = { ...now, words: { lost_reasons: now.words!.lost_reasons!.map((w) => (w.was === "Price" ? { ...w, now: "Too expensive" } : w)) } };
  const plan = planOf(now, value, x);
  assert.deepEqual(plan.wrong, []);
  const out = doneTo(plan.ops, (p) => {
    if (p !== "crm/deals.csv") return text(p);
    return x.rows.deals.filter((d) => d.stage === "lost").reduce((t, d) => opEdit(DEALS, parseRows(t).find((r) => r.deal_id === d.deal_id)!, { lost_kind: "Price", lost_reason: "Price" }, "").apply(t), text(p));
  });
  const lost = parseRows(out.get("crm/deals.csv")!).filter((d) => d.stage === "lost");
  assert.ok(lost.length && lost.every((d) => d.lost_kind === "Too expensive" && d.lost_reason === "Too expensive"));
  assert.ok((JSON.parse(out.get("brain.json")!) as { lost_reasons: string[] }).lost_reasons.includes("Too expensive"));
});

test("with several stages where a deal is lost, each one closes the deal the same", () => {
  setConfig(withDefaults({ ...base, stages: [...(base.stages as Obj[]), { id: "no", name: "We said no", needs: [], closed: true, result: "lost" }] } as Partial<Config>));
  try {
    assert.deepEqual(endStages("lost").map((s) => s.id), ["l", "no"]);
    const d: Row = { deal_id: "D1", stage: "a", next_step: "Call", next_date: "2027-03-20", their_move: "us", closed: "", lost_from: "", lost_kind: "", lost_reason: "" };
    for (const stage of ["l", "no"]) {
      const row = { ...d, stage };
      assert.equal(closingOf(row, d, { stage }).lost_from, "a");
      assert.ok(closingOf(row, d, { stage }).closed);
      assert.equal(withClosing(d, { stage }).next_step, "");
    }
    assert.deepEqual(closingOf({ ...d, stage: "no" }, { ...d, stage: "l", closed: "2027-01-02", lost_from: "a" }, { stage: "no" }), { closed: "2027-01-02", lost_from: "a" });
  } finally {
    useExample();
  }
});

onExample("a field of the company is a new column at the end, and a stage can need it", async () => {
  await withCopy((dir) => {
    const now = draft(dir);
    const area = { id: "area", name: "Practice area", type: "choice", options: ["Property", "Employment"] };
    const value = setStage(put(now, "fields", { deals: [area] }), "proposal", { needs: ["value_eur", "area"] });
    const plan = planOf(now, value, contextOf(dir));
    assert.deepEqual(plan.wrong, []);
    assert.match(plan.notes.join(" "), /3 deals in Proposal do not have this yet: Practice area/);
    apply(plan.ops, dir);
    const rows = parseRows(text("crm/deals.csv", dir));
    assert.ok(rows.every((r) => r.area === ""));
    assert.equal(pythonSays(["-c", "import sys;sys.path.insert(0,'scripts');import validate;print(validate.configuration()+validate.tables())"], dir).trim(), "[]");
    // What is there already has to be of the type that is asked for.
    const other = planOf(now, put(now, "fields", { deals: [{ id: "decision_maker2", name: "X", type: "number" }] }), { ...contextOf(dir), columns: { ...columns, deals: [...columns.deals, "decision_maker2"] }, rows: { ...contextOf(dir).rows, deals: [{ deal_id: "D1", stage: "lead", decision_maker2: "many" }] } });
    assert.match(other.wrong.join(), /not a number/);
  });
});

test("the goal is one sentence in bold, and the rest of the document stays", () => {
  const doc = "---\ntitle: G\nupdated: 2027-01-01\nsource: x\nstatus: live\n---\n\n# G\n\n## The goal\n\n**10 paying restaurants by 30 June 2027. Today: 4.** A restaurant pays when it pays.\n\n## Bets\n\n**Not this**\n";
  const g = goalFrom(doc, false);
  assert.deepEqual(g, { many: "10", what: "paying restaurants", by: "30 June 2027", now: "4", free: "", counts: false });
  const out = opGoal(g, { ...g, many: "12", counts: true }, "ana").apply(doc);
  assert.match(out, /\*\*12 paying restaurants by 30 June 2027\.\*\* A restaurant pays when it pays\.\n\n## Bets\n\n\*\*Not this\*\*/);
  const blank = readFileSync(join(root, "blank/goals.md"), "utf8");
  const first = opGoal(goalFrom(blank, false), { many: "5", what: "clients", by: "June", now: "0", free: "", counts: false }, "ana").apply(blank);
  assert.equal(goalSentence(goalFrom(first, false)), "5 clients by June. Today: 0.");
  assert.ok(!first.includes("Unknown."));
  assert.throws(() => opGoal(g, { ...g, many: "12" }, "ana").apply(doc.replace("**10", "**11")), Conflict);
});

test("the words we do not write are found whole, in the app and in the script", async () => {
  const rule: Rule = { id: "words", level: "warn", why: "No", pattern: patternOf(["best in class", "100%", "synergy"]) };
  const says = (m: string) => guard(m, "email", [rule]).length > 0;
  assert.ok(says("We are Best  in class.") && says("It is 100% safe") && says("synergy"));
  assert.ok(!says("synergys and 1100 things"));
  await withCopy((dir) => {
    writeFileSync(join(dir, "playbooks/guard.json"), JSON.stringify([rule]));
    assert.match(pythonSays(["-c", "import sys;sys.path.insert(0,'scripts');import guard;print([len(guard.check(m,'email')) for m in ('It is 100% safe','synergys')])"], dir), /\[1, 0\]/);
  });
});

onExample("another set of stages asks where the deals go, and none is lost", () => {
  const now = draft();
  const services = READY.find((s) => s.id === "services")!.pipelines[0].stages;
  const value = withSet(now, now.config, services, { pilot: "scoped" });
  const plan = planOf(now, value, contextOf());
  assert.deepEqual(plan.wrong, []);
  const out = doneTo(plan.ops, text as (p: string) => string);
  const deals = parseRows(out.get("crm/deals.csv")!);
  const conf = JSON.parse(out.get("brain.json")!) as Obj;
  setConfig(withDefaults(conf as Partial<Config>));
  const live = stagesOf(conf).map((s) => s.id);
  const was = parseRows(text("crm/deals.csv"));
  assert.ok(deals.every((d) => live.includes(d.stage)));
  assert.equal(deals.filter((d) => d.stage === "won").length, was.filter((d) => d.stage === "won").length);
  const f = funnelOf(deals, "2027-03-16");
  assert.equal(f.lost.length, was.filter((d) => d.stage === "lost").length);
  assert.equal(f.open.length + f.won.length + f.lost.length, was.filter((d) => d.pipeline === "new_business").length);
  assert.equal(guessStage(stagesOf(now.config), stagesOf(conf), "pilot"), "proposal");
  useExample();
});

test("every set of stages is a pipeline that works", () => {
  for (const s of READY) {
    const { stages: _, ...rest } = base;
    const all = addPipes({ config: rest }, s.also ? [...READY[0].pipelines, ...s.pipelines] : s.pipelines).config;
    assert.deepEqual(configProblems(all, columns), [], s.id);
    for (const p of s.pipelines) assert.ok(p.about && p.stages.every((x) => x.about), `${s.id} says what everything means`);
  }
});

test("a brain with only its stages stays as it was until it has a second pipeline", () => {
  const now: Draft = { config: base };
  const renamed = setStage(now, "a", { name: "First" });
  assert.ok("stages" in renamed.config && !("pipelines" in renamed.config));
  const two = addPipes(now, [emptyPipe("Partners")]);
  assert.ok(!("stages" in two.config));
  assert.deepEqual(Object.keys(two.config), Object.keys(base).map((k) => (k === "stages" ? "pipelines" : k)));
  assert.deepEqual(pipesOf(two.config).map((p) => p.id), ["sales", "partners"]);
  assert.deepEqual(pipesOf(two.config)[0].stages, base.stages);
  assert.ok("pipelines" in setPipe(now, "sales", { name: "New business" }).config);
});

onExample("a pipeline whose win is a customer does not send its wins to one where it is not", () => {
  const now = draft();
  const deals = contextOf().rows.deals;
  const [sales, , partners] = pipesOf(now.config);
  assert.match(cannotGo(sales, partners, deals)!, /^New business has deals that were won/);
  assert.equal(cannotGo(partners, sales, deals), null);
  assert.match(planOf(now, removePipe(now, "new_business", "partners"), contextOf()).wrong.join(), /deals that were won/);
  assert.match(pythonAnswers(["scripts/settings.py", "pipeline", "remove", "New business", "--to", "Partners"]), /deals that were won/);
  const plan = planOf(now, removePipe(now, "partners", "new_business"), contextOf());
  assert.deepEqual(plan.says, ["Remove Partners and move its 3 deals to New business"]);
});
export type { Row };
