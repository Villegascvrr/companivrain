import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { splitFront } from "../src/lib/docs/docs";
import { archived, mayName, type Move, opsMove, renamed, restored, whyFixed, wrongPlace } from "../src/lib/docs/pages";
import type { Op } from "../src/lib/github/saver";
import { root, python, pythonAnswers } from "./brain";

// Moving a page in the app and with scripts/pages.py leaves the same files, byte by byte, and undoing it leaves them as they were.

const HARD: Record<string, string> = {
  "notes/2027-01-02-old-plan.md":
    "---\ntitle: The old plan\nupdated: 2027-01-02\nsource: conversation with Ana, 2027-01-02\nstatus: live\n---\n\n# The old plan\n\nSee [the other](2027-01-03-other.md#why), [prices](../playbooks/pricing.md) and [itself](2027-01-02-old-plan.md).\n\n![A photo](../files/2027-01/a.webp)\n\n<img src=\"../files/2027-01/b.webp\" width=\"200\">\n\n```\n[not a link](2027-01-03-other.md)\n```\n\n[ref]: ../playbooks/pricing.md\n[web](https://example.com/2027-01-02-old-plan.md) and [mail](mailto:a@example.com)\n",
  "notes/2027-01-03-other.md":
    "---\ntitle: Other\nupdated: 2027-01-03\nsource: notes/2027-01-02-old-plan.md\nstatus: live\n---\n\n# Other\n\nIt comes from [The old plan](2027-01-02-old-plan.md) and [this part](2027-01-02-old-plan.md#part \"a title\"), [2027-01-02-old-plan.md](2027-01-02-old-plan.md).\n\n| a | b |\n|---|---|\n| [The old plan](<2027-01-02-old-plan.md>) | `notes/2027-01-02-old-plan.md` |\n\nA path in a sentence, notes/2027-01-02-old-plan.md, and one that only looks like it, notes/2027-01-02-old-plan.md-copy.\n",
  "notes/2027-01-02-old-plan-b.md": "---\ntitle: B\nupdated: 2027-01-03\nsource: x\nstatus: live\n---\n\n[a](2027-01-02-old-plan-b.md)\n",
  "playbooks/pricing.md": "---\ntitle: Prices\nupdated: 2027-01-03\nsource: x\nstatus: live\n---\n\n- [The old plan](../notes/2027-01-02-old-plan.md)\n",
  "crm/views.csv": 'view_id,name,link,owner,created\nV1,Plan,#/app/doc/notes/2027-01-02-old-plan.md,,2027-01-02\n',
  "crm/comments.csv": 'comment_id,date,by,where,quote,comment,status\nM1,2027-01-02,ana,notes/2027-01-02-old-plan.md,"a, b",x,open\n',
  "goals.md": "---\ntitle: Goals\nupdated: 2027-01-03\nsource: x\nstatus: live\n---\n\nNothing here.\n",
};

const all = (texts: Map<string, string>, ops: Op[]) => {
  const out = new Map(texts);
  for (const op of ops) {
    const now = op.apply(out.get(op.path) ?? null);
    if (now) out.set(op.path, now); else out.delete(op.path);
  }
  return out;
};
const list = () => execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter((p) => p && mayName(p));
const brain = () => {
  const texts = new Map(list().map((p) => [p, readFileSync(join(root, p), "utf8")]));
  Object.entries(HARD).forEach(([p, t]) => texts.set(p, t));
  return texts;
};
const onDisk = (texts: Map<string, string>, args: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), "pages-"));
  try {
    for (const p of ["scripts/pages.py", "scripts/common.py", "scripts/zones.py", "scripts/data/zones.json", "scripts/data/pages.json", "scripts/data/defaults.json"]) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), readFileSync(join(root, p)));
    }
    for (const [p, t] of texts) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), t);
    }
    execFileSync("git", ["init", "-q"], { cwd: dir });
    python(["scripts/pages.py", ...args], "", dir);
    const names = execFileSync("git", ["ls-files", "-z", "--others"], { cwd: dir, encoding: "utf8" }).split("\0").filter((p) => p && mayName(p));
    return new Map(names.map((p) => [p, readFileSync(join(dir, p), "utf8")]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const same = (a: Map<string, string>, b: Map<string, string>) => {
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort());
  for (const [p, t] of a) assert.equal(t, b.get(p), p);
};

const OLD = "notes/2027-01-02-old-plan.md";
const moves: [string, Move, string[]][] = [
  ["another title", { from: OLD, to: renamed(OLD, "A [new] plan: it's #1"), title: "A [new] plan: it's #1", label: "x" }, ["rename", OLD, "A [new] plan: it's #1"]],
  ["another folder", { from: OLD, to: "playbooks/plans/2027-01-02-old-plan.md", label: "x" }, ["move", OLD, "playbooks/plans"]],
  ["the archive", { from: OLD, to: archived(OLD), status: "archived", label: "x" }, ["archive", OLD]],
];
for (const [name, move, args] of moves)
  test(`a page goes to ${name} the same in the app and with the script, and comes back`, () => {
    const texts = brain();
    const m = opsMove(texts, move);
    const after = all(texts, m.ops);
    same(after, onDisk(texts, args));
    same(texts, all(after, m.undo));
    assert.deepEqual(m.touched.sort(), ["crm/comments.csv", "crm/views.csv", "notes/2027-01-03-other.md", "playbooks/pricing.md"]);
  });

test("every document of the example can be archived and brought back, and nothing else changes", () => {
  const texts = brain();
  for (const p of texts.keys()) {
    if (whyFixed(p) || p.startsWith("archive/") || splitFront(texts.get(p)!).fields.status === "archived") continue;
    const m = opsMove(texts, { from: p, to: archived(p), status: "archived", label: "x" });
    const there = all(texts, m.ops);
    const back = all(there, opsMove(there, { from: archived(p), to: restored(archived(p)), status: "live", label: "x" }).ops);
    same(texts, back);
  }
});

test("what somebody wrote after the move stays when it is taken back", () => {
  const texts = brain();
  const m = opsMove(texts, moves[0][1]);
  const after = all(texts, m.ops);
  const to = moves[0][1].to;
  after.set(to, after.get(to)! + "\nOne more line.\n");
  after.set("playbooks/pricing.md", after.get("playbooks/pricing.md")! + "\nAnd here.\n");
  const back = all(after, m.undo);
  assert.equal(back.get(OLD), texts.get(OLD) + "\nOne more line.\n");
  assert.equal(back.get("playbooks/pricing.md"), texts.get("playbooks/pricing.md") + "\nAnd here.\n");
});

test("the pages that the skills look for by name are on the list, and stay", () => {
  const found = new Set<string>();
  for (const p of execFileSync("git", ["ls-files", ".claude", "scripts", "CLAUDE.md", "routines/routines.json", "blank"], { cwd: root, encoding: "utf8" }).split("\n").filter((x) => /\.(md|py|sh|json)$/.test(x)))
    for (const [m] of readFileSync(join(root, p), "utf8").matchAll(/(?<![\w./-])(?:(?:context|playbooks|notes)\/[a-z0-9-]+\.md|(?:STATE|goals|decisions|README|CLAUDE)\.md)/g)) found.add(m);
  const loose = [...found].filter((p) => !/\d{4}-|\/x\.md$/.test(p) && !whyFixed(p));
  assert.deepEqual(loose, [], "add them to scripts/data/pages.json");
  assert.match(pythonAnswers(["scripts/pages.py", "rename", "goals.md", "Something"]), /stays where it is/);
});

test("a page cannot go where it would not be found", () => {
  assert.match(wrongPlace("meetings/visit.md")!, /its day/);
  assert.match(wrongPlace("crm/visit.md")!, /can go to/);
  assert.match(wrongPlace("notes/../crm/visit.md")!, /letters/);
  assert.equal(wrongPlace("notes/visits/año-nuevo.md"), null);
  assert.equal(splitFront(brain().get(OLD)!).fields.title, "The old plan");
});
