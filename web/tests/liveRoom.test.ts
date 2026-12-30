import assert from "node:assert/strict";
import { test } from "node:test";
import { request } from "../src/lib/github/github";
import { branchOf, type Clock, LiveRoom, readFile, type View } from "../src/lib/meetings/liveRoom";
import type { Mark } from "../src/lib/meetings/meetingMarks";
import { fakeGitHub } from "./fakeGithub";

// A clock that goes as fast as the test, and lets what was asked be answered between one moment and the next.
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
};
const clockAt = (start: number) => {
  let now = start;
  let n = 0;
  const waiting = new Map<number, { at: number; f: () => void }>();
  const clock: Clock = {
    now: () => now,
    after: (ms, f) => (waiting.set(++n, { at: now + Math.max(0, ms), f }), n),
    cancel: (t) => void waiting.delete(t as number),
  };
  const run = async (ms: number) => {
    const end = now + ms;
    await settle();
    for (;;) {
      const next = [...waiting].filter(([, w]) => w.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      waiting.delete(next[0]);
      now = next[1].at;
      next[1].f();
      await settle();
    }
    now = end;
  };
  return { clock, run };
};

const DOC = "meetings/2027-03-16-example.md";
const BRANCH = branchOf(DOC);
const mark = (id: string, by: string, at = 1): Mark => ({ id, kind: "message", by, at, note: `Example ${id}` });
const START = Date.parse("2027-03-16T09:00:00Z");

const meeting = () => {
  const time = clockAt(START);
  const github = fakeGitHub({ "brain.json": "{}" }, time.clock.now);
  globalThis.fetch = github.fetcher;
  const enter = (who: string, tab = who, marks: Mark[] = [], removed: string[] = []) => {
    const seen: { view: View } = { view: { marks: [], removed: [], noted: [], here: [], state: "joining", why: "" } };
    const room = new LiveRoom((path, init, accept) => request(who, `/repos/acme/brain${path}`, init, accept), BRANCH, who, tab, { marks, removed, noted: [] }, (v) => (seen.view = v), time.clock);
    room.start();
    return { room, says: (id: string) => room.do({ t: "put", mark: mark(id, who, time.clock.now()) }), ids: () => seen.view.marks.map((m) => m.id), view: () => seen.view };
  };
  return { ...time, github, enter };
};

test("what one marks, the other sees in a few seconds, and main does not change", async () => {
  const { run, github, enter } = meeting();
  const main = github.refs.get("main");
  const ana = enter("ana");
  await run(1000);
  const ben = enter("ben");
  await run(5000);
  ana.says("a1");
  await run(8000);
  assert.deepEqual(ben.ids(), ["a1"]);
  assert.deepEqual(ben.view().here, ["ana"]);
  ben.says("b1");
  await run(8000);
  assert.deepEqual(ana.ids(), ["a1", "b1"]);
  ana.room.do({ t: "remove", id: "b1" });
  await run(8000);
  assert.deepEqual(ben.ids(), ["a1"], "one can take off what the other put");
  ben.room.do({ t: "clear" });
  await run(8000);
  assert.deepEqual(ana.ids(), []);
  assert.equal(github.refs.get("main"), main);
  const branch = github.treeAt(BRANCH)!;
  assert.ok([...branch.keys()].every((p) => p.startsWith("live/")), "the branch holds nothing of the brain, so none of its checks run");
});

test("two who open it at the same moment, and who write at the same moment, lose nothing", async () => {
  const { run, github, enter } = meeting();
  const ana = enter("ana");
  const ben = enter("ben");
  ana.says("a1");
  ben.says("b1");
  await run(15_000);
  assert.deepEqual(github.branches(), [BRANCH]);
  assert.deepEqual([...ana.ids()].sort(), ["a1", "b1"]);
  assert.deepEqual([...ben.ids()].sort(), ["a1", "b1"]);
});

test("the last one to leave takes the branch away, and not the first", async () => {
  const { run, github, enter } = meeting();
  const ana = enter("ana");
  const ben = enter("ben");
  ana.says("a1");
  await run(12_000);
  void ana.room.leave();
  await run(5000);
  assert.deepEqual(github.branches(), [BRANCH]);
  assert.deepEqual(ben.ids(), ["a1"], "what somebody marked stays when they leave");
  assert.deepEqual(ben.view().here, []);
  void ben.room.leave();
  await run(5000);
  assert.deepEqual(github.branches(), []);
  const calls = github.asked.length;
  await run(60_000);
  assert.equal(github.asked.length, calls, "after leaving nothing more is asked");
});

test("a branch that somebody deletes in the middle comes back with everything", async () => {
  const { run, github, enter } = meeting();
  const ana = enter("ana");
  const ben = enter("ben");
  ana.says("a1");
  ben.says("b1");
  await run(15_000);
  github.refs.delete(BRANCH);
  await run(15_000);
  assert.deepEqual([...ana.ids()].sort(), ["a1", "b1"]);
  const late = enter("cas");
  await run(6000);
  assert.deepEqual([...late.ids()].sort(), ["a1", "b1"]);
});

test("the marks from before go in, the ones taken off do not come back, and closing the page says so", async () => {
  const { run, github, enter } = meeting();
  const ana = enter("ana", "ana", [mark("old", "ana"), mark("off", "ana")], ["off"]);
  await run(2000);
  const ben = enter("ben", "ben", [mark("off", "ana")]);
  await run(12_000);
  assert.deepEqual(ben.ids(), ["old"]);
  ana.room.drop();
  await run(6000);
  assert.deepEqual(ben.view().here, []);
  assert.deepEqual(ben.ids(), ["old"]);
  ben.room.drop();
  await run(1000);
  assert.deepEqual(github.branches(), []);
});

test("what a computer that was closed left behind is cleaned after 12 hours, and what is alive is not", async () => {
  const { run, github, enter } = meeting();
  const leave = (name: string) => github.refs.set(name, github.commit(github.tree(new Map([["live/x.json", github.blob("{}")]])), [], "Example"));
  leave("live/yesterday");
  leave("livestock");
  await run(12 * 3_600_000 + 1000);
  leave("live/now");
  enter("ana");
  await run(3000);
  assert.deepEqual([...github.refs.keys()].sort(), [BRANCH, "live/now", "livestock", "main"].sort());
});

test("without permission to write it stops and says why, and with no network it waits and goes on", async () => {
  const { run, github, enter } = meeting();
  globalThis.fetch = (async (url: string, init?: RequestInit) => ((init?.method ?? "GET") === "GET" ? github.fetcher(url, init) : new Response(JSON.stringify({ message: "Resource not accessible" }), { status: 403 }))) as typeof fetch;
  const ana = enter("ana");
  ana.says("a1");
  await run(60_000);
  assert.equal(ana.view().state, "closed");
  assert.deepEqual(ana.ids(), ["a1"], "what they mark stays on their screen");
  const calls = github.asked.length;
  await run(600_000);
  assert.equal(github.asked.length, calls);

  globalThis.fetch = github.fetcher;
  const ben = enter("ben");
  await run(5000);
  globalThis.fetch = () => Promise.reject(new TypeError("no network"));
  ben.says("b1");
  await run(30_000);
  assert.equal(ben.view().state, "waiting");
  globalThis.fetch = github.fetcher;
  await run(70_000);
  assert.equal(ben.view().state, "live");
  const cas = enter("cas");
  await run(6000);
  assert.deepEqual(cas.ids(), ["b1"]);
});

test("what comes from another computer is looked at before it goes on the screen", () => {
  assert.equal(readFile("not json"), null);
  assert.equal(readFile("[]"), null);
  const f = readFile(JSON.stringify({ by: "ana", beat: 1, marks: [mark("ok", "ana"), { id: "x", kind: "script", by: "ana", at: 1 }, { id: "y", kind: "highlight", by: "ana", at: 1 }, null, 7], removed: ["r", 3], noted: "no" }))!;
  assert.deepEqual(f.marks.map((m) => m.id), ["ok"]);
  assert.deepEqual(f.removed, ["r"]);
  assert.deepEqual(f.noted, []);
  assert.notEqual(branchOf("meetings/a b.md"), branchOf("meetings/a-b.md"));
  assert.match(branchOf("meetings/2027-03-16-Ümlaut & Söhne..lock.md"), /^live\/[A-Za-z0-9-]+$/);
});

// GitHub gives each person 5,000 answers an hour, and asks for no more than 500 writes an hour and 80 a minute.
const hour = async (people: number, everyMs: number) => {
  const { run, github, enter, clock } = meeting();
  const all = Array.from({ length: people }, (_, i) => enter(`p${i}`));
  await run(5000);
  let n = 0;
  const waits: number[] = [];
  for (let t = 0; t < 3_600_000; t += everyMs) {
    const from = all[n % people];
    from.says(`m${n}`);
    const at = clock.now();
    // How long until everybody has it, looked at in the first marks.
    if (n < 20) {
      while (!all.every((p) => p.ids().includes(`m${n}`))) await run(250);
      waits.push(clock.now() - at);
      if (everyMs > clock.now() - at) await run(everyMs - (clock.now() - at));
    } else await run(everyMs);
    n++;
  }
  const mine = github.asked.filter((a) => a.who === "p0");
  const writes = mine.filter((a) => a.method !== "GET");
  const perMinute = Math.max(...writes.map((w) => writes.filter((x) => x.at >= w.at && x.at < w.at + 60_000).length));
  return { asked: mine.length, counted: mine.filter((a) => a.status !== 304).length, writes: writes.length, perMinute, slowest: Math.max(...waits) };
};
test("an hour of meeting stays far from the limits of GitHub, for two people and for five", async () => {
  for (const [people, every, counted, writes] of [[2, 30_000, 500, 150], [5, 30_000, 700, 150], [5, 6000, 2500, 400]] as const) {
    const h = await hour(people, every);
    console.log(`# ${people} people, a mark each ${every / 1000} s: each one asks ${h.asked} times in an hour, ${h.counted} count, ${h.writes} are writes (${h.perMinute} in the worst minute). The slowest mark took ${h.slowest / 1000} s`);
    assert.ok(h.counted <= counted, `${people} people: ${h.counted} answers`);
    assert.ok(h.writes <= writes, `${people} people: ${h.writes} writes`);
    assert.ok(h.perMinute <= 40);
    assert.ok(h.slowest <= 12_000, `${h.slowest} ms`);
  }
});
