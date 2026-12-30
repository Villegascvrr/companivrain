// "Watch it work" says in words what each conversation wrote. The rows and the lines come from sessions.json, that really ran.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pipelinesIn } from "../src/lib/brain/config";
import { parseTable } from "../src/lib/tables/csvRows";
import { apart, near, sayer } from "../src/site/changes";
import { EXAMPLE } from "../src/site/example";
import type { Repo } from "../src/site/repo";
import { sessions } from "../src/site/sessions";
import { root } from "./brain";

const read = (path: string) => readFileSync(join(root, path), "utf8");
const raw = JSON.parse(read("brain.json"));
const repo = {
  config: { ...raw, stages: pipelinesIn(raw).flatMap((p) => p.stages) },
  files: { "crm/deals.csv": read("crm/deals.csv") },
  companies: parseTable(read("crm/companies.csv")).data,
  people: parseTable(read("crm/people.csv")).data,
} as unknown as Repo;
const diffsOf = (id: string) => sessions.find((s) => s.id === id)!.steps.flatMap((s) => s.diffs ?? []);

test("what a conversation wrote is said without codes, marks or empty lines", () => {
  for (const s of sessions) {
    const diffs = diffsOf(s.id), said = sayer(repo, diffs)(diffs);
    if (process.env.SHOW) console.log(s.id, JSON.stringify(said, null, 1));
    assert.equal(diffs.length > 0, said.length > 0, s.id);
    for (const { path, list } of said) for (const c of list) {
      assert.ok(c.what.trim() && c.now.trim(), `${s.id} ${path}`);
      assert.doesNotMatch(`${c.now} ${c.was ?? ""} ${c.what}`, /\b[A-Z]\d{4}\b|\*\*|^\||undefined|Invalid Date|\\b|^#/, `${s.id} ${path}`);
      assert.notEqual(c.was, c.now, `${s.id} ${path}`);
    }
  }
});

test("a change keeps the words around it, and only some of them when there are many", () => {
  assert.deepEqual(apart("Every quote holds for 21 days", "Every quote holds for 15 days"), ["Every quote holds for", "21", "15", "days"]);
  const long = Array.from({ length: 40 }, (_, i) => `w${i}`).join(" "), [a, was, now, z] = near(`${long} old ${long}`, `${long} new ${long}`);
  assert.deepEqual([was, now], ["old", "new"]);
  assert.ok(a.split(" ").length < 20 && a.startsWith("…") && z.endsWith("…"));
});

test("each conversation has who is in it and where to go on in the app", () => {
  for (const s of sessions) assert.ok(EXAMPLE.watch[s.id]?.who && EXAMPLE.watch[s.id].href && EXAMPLE.watch[s.id].go, s.id);
});
