import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { config } from "../src/lib/brain/config";
import { buildGraph } from "../src/graph/data";
import { type Row } from "../src/lib/tables/csv";
import { altered, approval, check, coming, finished, goingOf, leaving, opensAt, opRow, type Problem, readCampaign, resultsOf, secondDue, statesOf, undoRow, whyStopped } from "../src/screens/work/campaigns";
import { clock, momentOf, timeOfWall, wall, wallIn } from "../src/screens/work/clock";
import { findNodes, hrefOf } from "../src/screens/work/graph";
import { sha256 } from "../src/screens/work/sha256";
import { commit, onExample, python, pythonSays, root, text, useExample } from "./brain";
import { filesOf, type Loaded, load, spoiled } from "./campaignBrain";

// The scripts write the quotes of Python, which change with what is inside them.
const flat = (s: string) => s.replace(/['"\\]/g, "");
const tell = (r: Row, problems: Problem[]) => [
  `${r.queue_id} ${r.company}, message ${coming(r)}: ${problems.some((p) => p.level === "block") ? "NO" : problems.length ? "look at this" : "ok"}`,
  ...problems.map((p) => `  ${p.level.toUpperCase()} ${p.text}`),
];
const lines = (s: string) => flat(s).trimEnd().split("\n");
const compareChecks = ({ campaigns, world }: Loaded, dir = root) => {
  for (const c of campaigns) {
    const rows = [...c.rows.filter((r) => r.status === "proposed" || r.status === "approved"), ...secondDue(c)];
    const ours = rows.flatMap((r) => tell(r, check(c, r, world))).map(flat);
    assert.deepEqual(ours, lines(pythonSays(["scripts/campaign.py", "check", c.id], dir)).slice(0, -1), c.id);
  }
};
const compareNext = ({ campaigns, world }: Loaded, at: string, dir = root) => {
  for (const c of campaigns) {
    const t = goingOf(c, world, clock(at));
    if (t.why) continue;
    const say = pythonSays(["scripts/campaign.py", "next", c.id, "--at", at], dir);
    const group = (name: string) => (say.split(`\n${name} (`)[1] ?? "").split("\n\n")[0];
    assert.ok(say.includes(`${t.done} sent today, room for ${t.room} more`), say);
    assert.deepEqual(t.now.map((g) => `${g.row.queue_id} ${timeOfWall(g.hour.theirs)}`), [...group("CAN GO NOW").matchAll(/- (Q\d{4}).*, (\d\d:\d\d) for them/g)].map((m) => `${m[1]} ${m[2]}`), at);
    assert.deepEqual(t.later.map((g) => `${g.row.queue_id} ${opensAt(g.hour)}`), [...group("LATER TODAY").matchAll(/- (Q\d{4}).* from (\d\d:\d\d) here/g)].map((m) => `${m[1]} ${m[2]}`), at);
    assert.deepEqual([...t.now, ...t.later].map((g) => g.because), [...`${group("CAN GO NOW")}\n${group("LATER TODAY")}`.matchAll(/Here because: (.*)/g)].map((m) => m[1]), at);
    assert.deepEqual(t.rest.map((g) => flat(`- ${g.row.queue_id} ${g.row.company}: ${g.notToday}. Its turn: ${g.because}`)), group("NOT TODAY").split("\n").slice(1).map(flat), at);
    assert.deepEqual(t.answers.map((x) => `${x.row.queue_id} ${x.last.interaction_id}`), [...group("ANSWER THESE FIRST").matchAll(/(Q\d{4}).*\((I\d{4})\)/g)].map((m) => `${m[1]} ${m[2]}`), at);
    assert.equal(t.pace, Number(say.match(/Leave about (\d+) minutes/)?.[1] ?? 0), at);
    assert.deepEqual(t.held.map((h) => flat(`- ${h.row.queue_id} ${h.row.company}: ${h.why.join(". ")}`)), group("HELD BACK").split("\n").slice(1).map(flat), at);
  }
};

test("the fingerprint of a text is the one of Python", () => {
  for (const s of ["", "abc", "Moules à marée basse, « probable »", "x".repeat(55), "y".repeat(56), "z".repeat(64), "ñ".repeat(500)]) assert.equal(sha256(s), createHash("sha256").update(s).digest("hex"));
});

test("a clock on another wall, also when the hour changes", () => {
  assert.equal(timeOfWall(wallIn("Europe/Dublin", momentOf(wall("2027-03-16", "09:30"), "Europe/Madrid"))), "08:30");
  for (const [day, time] of [["2027-03-28", "01:30"], ["2027-03-28", "03:30"], ["2027-10-31", "12:00"]]) assert.equal(timeOfWall(wallIn("Europe/Madrid", momentOf(wall(day, time), "Europe/Madrid"))), time);
});

onExample("the checks of each row are the ones of campaign.py", async () => compareChecks(await load()));
onExample("what can go out, and when, is what campaign.py next says", async () => {
  const all = await load();
  for (const at of ["09:30", "14:30", "15:30", "18:30", "23:00"]) compareNext(all, at);
});
onExample("the results are the ones of campaign.py", async () => {
  for (const c of (await load()).campaigns) {
    const say = pythonSays(["scripts/campaign.py", "results", c.id]).split("\n");
    const r = resultsOf(c);
    assert.equal(say[1], `${r.queued} in the queue, ${r.wrote} written to, ${r.bounced} bounced, ${r.arrived} arrived.`);
    assert.equal(say[2], `${r.answered} answered: ${r.outcomes.map(([o, n]) => `${n} ${o.replace("-", " ")}`).join(", ")}.`);
    assert.equal(r.early > 0, say.some((l) => l.startsWith(`${r.early} of them got our last message less than`)));
    const table = say.flatMap((l) => l.match(/^(\S+) +(\d+) +(\d+) +(\d+) {3}(.+)$/)?.slice(1).join("|") ?? []);
    if (r.arrived)     assert.deepEqual([...r.segments, ...r.variants, { ...r.all, name: "ALL" }].map((l) => [l.name, l.arrived, l.answered, l.interested, l.trust].join("|")), table);
    const shown = pythonSays(["scripts/campaign.py", "show", c.id]).split("\n").flatMap((l) => l.match(/^(\S+)((?: +(?:\d+|-)){7})$/)?.slice(1).map((x) => x.trim().split(/ +/).join(" ")).join("|") ?? []);
    assert.deepEqual(statesOf(c).map((s) => `${s.name === "All" ? "ALL" : s.name}|${s.n.map((n) => n || "-").join(" ")}`), shown);
    assert.equal(finished(c).length, Number(pythonSays(["scripts/campaign.py", "due", c.id]).match(/LAST MESSAGE \((\d+)\)/)![1]));
  }
});
onExample("Q0059 has a text that changed after its yes, and only that one", async () => {
  const { campaigns } = await load();
  assert.deepEqual(campaigns.flatMap((c) => c.rows.filter((r) => altered(c, r)).map((r) => r.queue_id)), ["Q0059"]);
});

onExample("a yes and a no written by the app are the ones that the script writes", () =>
  spoiled(async (dir) => {
    const { campaigns, world } = await load(dir);
    const c = campaigns.find((x) => x.phase === "running")!;
    const before = text(c.queue, dir);
    const row = (id: string) => c.rows.find((r) => r.queue_id === id)!;
    let ours = before;
    // A first message, a second one and the text that changed.
    for (const id of ["Q0048", "Q0041", "Q0059"]) {
      const changes = approval(c, row(id), world, "manolo");
      const next = opRow(c, row(id), changes, "").apply(ours);
      assert.equal(undoRow(c, row(id), changes, "").apply(next), ours);
      ours = next;
    }
    python(["scripts/campaign.py", "approve", c.id, "--by", "manolo", "Q0048", "Q0041", "Q0059"], "", dir);
    assert.equal(ours, text(c.queue, dir));
    for (const [id, as] of [["Q0049", "skipped"], ["Q0043", "stopped"]]) {
      ours = opRow(c, row(id), leaving(row(id), "Not for us"), "").apply(ours);
      python(["scripts/campaign.py", "mark", c.id, id, "--as", as, "Not for us"], "", dir);
    }
    assert.equal(ours, text(c.queue, dir));
    // The script finds nothing wrong with the yes of the app.
    writeFileSync(join(dir, c.queue), ours);
    assert.doesNotMatch(python(["scripts/campaign.py", "next", c.id], "", dir), /HELD BACK/);
  }));
onExample("nobody can approve what a check stops, or a row that somebody has changed", async () => {
  const { campaigns, world } = await load();
  const c = campaigns.find((x) => x.phase === "running")!;
  const row = (id: string) => c.rows.find((r) => r.queue_id === id)!;
  assert.throws(() => approval(c, row("Q0068"), world, "manolo"), /cannot be approved/);
  assert.throws(() => approval(c, row("Q0042"), world, "manolo"), /nothing of it waits/);
  const changes = approval(c, row("Q0059"), world, "manolo");
  const sent = opRow(c, row("Q0059"), { status: "sent", sent_at: "2027-03-16" }, "").apply(text(c.queue));
  assert.throws(() => opRow(c, row("Q0059"), changes, "").apply(sent), /is sent now/);
});
onExample("a queue with every mistake, and a limit", () =>
  spoiled(async (dir) => {
    const { campaigns } = await load(dir);
    const c = campaigns.find((x) => x.phase === "running")!;
    const put = (path: string, change: (t: string) => string) => writeFileSync(join(dir, path), change(text(path, dir)));
    const edit = (id: string, changes: Row) => put(c.queue, (t) => opRow(c, c.rows.find((r) => r.queue_id === id)!, changes, "").apply(t));
    edit("Q0046", { evidence: "Somebody told us", greeting: "", language: "French" });
    edit("Q0048", { email: "nobody", segment: "nowhere" });
    edit("Q0049", { company: "Ardnaglass  inn", reason: "" });
    edit("Q0050", { company: "Carrow Grill" });
    edit("Q0060", { company: "Brasserie Penhoel" });
    edit("Q0066", { variant: "none" });
    edit("Q0067", { email: "somebody@caboxisto.example" });
    edit("Q0069", { reason: "I hope this email finds you well \u2014 can we talk? Can we meet" });
    put(`${c.folder}/README.md`, (t) => t.replace("daily_limit: 6", "daily_limit: 1"));
    commit(dir);
    const all = await load(dir);
    compareChecks(all, dir);
    for (const at of ["09:30", "15:30"]) compareNext(all, at, dir);
    put(`${c.folder}/README.md`, (t) => t.replace("bounced = 3", "bounced = 1"));
    const now = (await load(dir)).campaigns.find((x) => x.id === c.id)!;
    assert.ok(pythonSays(["scripts/campaign.py", "show", c.id], dir).includes(`STOPPED by its own rule. ${whyStopped(now)}.`));
  }));
test("a campaign with nothing in it, and a header with nothing", () => {
  const c = readCampaign("x", {});
  assert.deepEqual([c.title, c.phase, c.limit, c.rows.length, resultsOf(c).all.trust], ["x", "draft", config().campaigns.daily_limit, 0, "too few to tell"]);
  assert.equal(whyStopped(c), null);
});

// ---------- Graph ----------

onExample("every dot of the example opens somewhere and is found by its name", () => {
  useExample();
  const files = filesOf(root), g = buildGraph({ ...files, ".claude/agents/filer.md": text(".claude/agents/filer.md") }, { ...config(), today: "2027-03-16" });
  assert.ok(g.nodes.length > 200 && g.links.length > g.nodes.length);
  assert.ok(g.nodes.every((n) => /^#\/app\/\w+/.test(hrefOf(n)) && !hrefOf(n).endsWith("/")));
  assert.ok(g.nodes.every((n, i) => g.index.get(n.id) === i));
  const customer = g.nodes.find((n) => n.kind === "company")!;
  assert.equal(findNodes(g.nodes, customer.name.toLowerCase())[0].name, customer.name);
  assert.equal(findNodes(g.nodes, "zzzz").length, 0);
  assert.equal(findNodes(g.nodes, "").length, g.nodes.length);
});
