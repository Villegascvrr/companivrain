import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { member, parseConfig, setConfig } from "../src/lib/brain/config";
import { parseRows, type Row } from "../src/lib/tables/csv";
import { nextId, splitRecords } from "../src/lib/tables/csvRows";
import type { Op } from "../src/lib/github/saver";
import { WAYS } from "../src/lib/tables/tables";
import { changeWay, decides, dropWay, HOW_WE_WORK, type NewWay, NOT_YET, oldWay, reaches, restOfWay, settleWay, subjectsOf, waitsFor, wrongWay } from "../src/lib/brain/ways";
import { commit, onExample, python, pythonSays, root, text, useExample, withCopy } from "./brain";

const PATHS = ["playbooks/ways.csv", "playbooks/ways-seen.csv", "decisions.md", "context", "goals.md", "routines/routines.json", "routines/routine-log.csv", "CLAUDE.md"];
const brain = (work: (dir: string, run: (ops: Op[]) => void, at: (p: string) => string) => void) =>
  withCopy((dir) => {
    for (const p of PATHS) cpSync(join(root, p), join(dir, p), { recursive: true });
    const at = (p: string) => readFileSync(join(dir, p), "utf8");
    work(dir, (ops) => ops.forEach((o) => writeFileSync(join(dir, o.path), o.apply(at(o.path)) as string)), at);
  });
const rowsOf = (t: string) => parseRows(t) as Row[];
const nextRef = (t: string) => nextId(splitRecords(t).records, WAYS.letter);
const way = (v: Partial<NewWay>): NewWay => ({ rule: "", why: "", for: "all", when: "", page: "", ...v });

onExample("the app and the script agree on who decides each way, and on whose yes is missing", () => {
  useExample();
  const rows = rowsOf(text("playbooks/ways.csv"));
  const cases: Row[] = [
    ...rows,
    { way_id: "W1", by: "tom", rule: "Quotes last 15 days", when: "quote; offer", page: "playbooks/pricing.md", replaces: "", decided_by: "" },
    { way_id: "W2", by: "tom", rule: "15% off for ten chairs", when: "discount", page: "", replaces: "", decided_by: "" },
    { way_id: "W3", by: "manolo", rule: "Up to 900 alone", when: "spending", page: "", replaces: "", decided_by: "" },
    { way_id: "W4", by: "bea", rule: "Ring after eleven", when: "call", page: "", replaces: "W0001", decided_by: "" },
    { way_id: "W5", by: "bea", rule: "Show it first", when: "demo", page: "", replaces: "The talk first @tom", decided_by: "" },
    { way_id: "W6", by: "bea", rule: "Show it first", when: "demo", page: "", replaces: "The talk first @tom", decided_by: "tom" },
    { way_id: "W7", by: "bea", rule: "Nothing goes out untested", when: "ship", page: "", replaces: "", decided_by: "" },
    { way_id: "W8", by: "manolo", rule: "15% off for ten a week", when: "discount", page: "", replaces: "", decided_by: "", status: "waiting" },
    { way_id: "W9", by: "manolo", rule: "15% off for ten a week", when: "discount", page: "", replaces: "", decided_by: "manolo", status: "waiting" },
  ].map((r) => ({ for: "all", ...r }) as Row);
  const subjects = subjectsOf(text(HOW_WE_WORK));
  const mine = cases.map((w) => [waitsFor(w, rows, subjects), decides(w, subjects)?.what ?? null, oldWay(w, rows)]);
  const code = "import sys, json; sys.path.insert(0, 'scripts'); import ways; print(json.dumps([[ways.waits_for(w), (ways.decides(w) or [None])[0], ways.old_way(w)] for w in json.load(sys.stdin)]))";
  assert.deepEqual(mine, JSON.parse(python(["-c", code], JSON.stringify(cases))));
});

onExample("somebody changes a way in the app: the old one stops, the decision is written, and it can be undone", () =>
  brain((dir, run, at) => {
    useExample(dir);
    const before = [at("playbooks/ways.csv"), at("decisions.md"), at("crm/follow-ups.csv")];
    const rows = rowsOf(before[0]);
    const was = rows.find((w) => w.way_id === "W0005")!;
    const v = way({ rule: "Every quote runs out after 15 days", why: "Three weeks is time to play for time.", when: was.when, page: was.page });
    const c = changeWay(v, was, rows, "manolo", subjectsOf(at(HOW_WE_WORK)), before[1], nextRef(before[0]));
    assert.equal(c.status, "live");
    run(c.ops);
    const now = rowsOf(at("playbooks/ways.csv"));
    assert.equal(now.find((w) => w.way_id === "W0005")!.status, "replaced");
    const fresh = now.at(-1)!;
    assert.deepEqual([fresh.way_id, fresh.by, fresh.replaces, fresh.changed, fresh.status], ["W0010", "manolo", "W0005", NOT_YET, "live"]);
    assert.match(at("decisions.md"), /\. Every quote runs out after 15 days\n\n\*\*Who:\*\* manolo\./);
    // The script understands it, and somebody is told that the other places are still missing
    const said = pythonSays(["scripts/ways.py", "check"], dir);
    assert.match(said, /W0010 was changed in the app, and nobody has looked for the old way/);
    assert.match(pythonSays(["scripts/ways.py", "for", "a quote for Yann"], dir), /runs out after 15 days/);
    assert.match(restOfWay(fresh, now), /From now on: "Every quote runs out after 15 days"\. Before: "Every quote runs out after 21 days"\. Use the skill correct/);
    run([...c.undo].reverse());
    assert.deepEqual([at("playbooks/ways.csv"), at("crm/follow-ups.csv")], [before[0], before[2]]);
    const body = (d: string) => d.slice(d.indexOf("# Decisions"));
    assert.equal(body(at("decisions.md")), body(before[1]));
  }));

onExample("whoever does not decide it asks, and the yes from the app is the same as the one of the script", () =>
  brain((dir, run, at) => {
    useExample(dir);
    const subjects = subjectsOf(at(HOW_WE_WORK));
    const rows = rowsOf(at("playbooks/ways.csv"));
    const c = changeWay(way({ rule: "15% off for a year in advance", why: "Two neighbours asked", when: "discount" }), rows.find((w) => w.way_id === "W0003")!, rows, "tom", subjects, at("decisions.md"), nextRef(at("playbooks/ways.csv")));
    assert.deepEqual([c.status, c.wait], ["waiting", ["manolo"]]);
    const decisions = at("decisions.md");
    run(c.ops);
    assert.equal(at("decisions.md"), decisions);
    const ask = rowsOf(at("crm/follow-ups.csv")).at(-1)!;
    assert.deepEqual([ask.owner, ask.source], ["manolo", "from tom"]);
    assert.match(ask.what, /^Tom Hallam wants this from now on: "15% off for a year in advance"\. Today it is ".+"\. Yes or no\? \(W0010\)$/);
    // The script answers a copy, and the app the other
    const one = rowsOf(at("playbooks/ways.csv")).at(-1)!;
    const files = ["playbooks/ways.csv", "crm/follow-ups.csv"];
    const kept = files.map(at);
    commit(dir);
    python(["scripts/ways.py", "settle", "W0010", "--by", "manolo", "--no", "--why", "Eleven is a lot"], "", dir);
    const script = files.map(at);
    files.forEach((f, i) => writeFileSync(join(dir, f), kept[i]));
    const no = settleWay(one, false, "Eleven is a lot", "manolo", rowsOf(at("playbooks/ways.csv")), rowsOf(at("crm/follow-ups.csv")), subjects, at("decisions.md"));
    run(no.ops);
    assert.deepEqual(files.map((f) => rowsOf(at(f))), script.map(rowsOf));
    run([...no.undo].reverse());
    assert.deepEqual(files.map(at), kept);
    const yes = settleWay(one, true, "", "manolo", rowsOf(at("playbooks/ways.csv")), rowsOf(at("crm/follow-ups.csv")), subjects, at("decisions.md"));
    run(yes.ops);
    const now = rowsOf(at("playbooks/ways.csv"));
    assert.deepEqual([now.at(-1)!.status, now.at(-1)!.decided_by, now.find((w) => w.way_id === "W0003")!.status], ["live", "manolo", "replaced"]);
    assert.match(at("decisions.md"), /\*\*Who:\*\* tom, manolo\./);
  }));

onExample("only the details change its row, and what stops says why", () =>
  brain((dir, run, at) => {
    useExample(dir);
    const rows = rowsOf(at("playbooks/ways.csv"));
    const was = rows[0];
    const c = changeWay(way({ rule: was.rule, why: was.why, for: "all", when: "visit; trip; restaurant", page: was.page }), was, rows, "tom", [], null, "W0010");
    run(c.ops);
    assert.equal(rowsOf(at("playbooks/ways.csv")).length, rows.length);
    assert.equal(rowsOf(at("playbooks/ways.csv"))[0].when, "visit; trip; restaurant");
    assert.equal(rowsOf(at("playbooks/ways.csv"))[0].by, was.by);
    const d = dropWay(rows[3], "He called us", "manolo");
    run(d.ops);
    assert.match(rowsOf(at("playbooks/ways.csv"))[3].why, /Dropped by Manolo on \d{4}-\d{2}-\d{2}: He called us$/);
    run(d.undo);
    assert.equal(rowsOf(at("playbooks/ways.csv"))[3].status, "live");
    assert.doesNotMatch(pythonSays(["scripts/validate.py"], dir), /playbooks\/ways\.csv/);
  }));

test("teams, and what a form cannot save", () => {
  setConfig(parseConfig(JSON.stringify({ people: [{ id: "ana", name: "Ana", team: "sales" }, { id: "ben", name: "Ben", team: "sales; workshop" }, { id: "eva", name: "Eva" }] })));
  assert.deepEqual(reaches({ for: "workshop" }).map((p) => p.id), ["ben"]);
  assert.deepEqual(reaches({ for: "all" }).length, 3);
  assert.deepEqual(reaches({ for: "eva; sales" }).length, 3);
  const has = (p: string) => p === "a.md";
  assert.match(wrongWay(way({ when: "x" }), has)!, /one sentence/);
  assert.match(wrongWay(way({ rule: "x" }), has)!, /when it is needed/);
  assert.match(wrongWay(way({ rule: "x", for: "mars", when: "x" }), has)!, /who it is for/);
  assert.match(wrongWay(way({ rule: "x", when: "x", page: "b.md" }), has)!, /does not exist/);
  assert.equal(wrongWay(way({ rule: "x", for: "C0001" }), has), null);
  assert.equal(wrongWay(way({ rule: "x", for: "sales", when: "x", page: "a.md" }), has), null);
  assert.equal(member("ana")?.team, "sales");
});
