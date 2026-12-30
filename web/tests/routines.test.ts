import assert from "node:assert/strict";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type Config, parseConfig, setConfig } from "../src/lib/brain/config";
import { parseRows, type Row } from "../src/lib/tables/csv";
import type { Op } from "../src/lib/github/saver";
import { opAdd } from "../src/lib/tables/tables";
import { dayOfWall, timeOfWall, wall } from "../src/screens/work/clock";
import { byArea, type Helper, helperId, helpersOf, helperText, howToCall, opHelper, partOf, readHelper, titled, usesOf, wrongHelper } from "../src/screens/work/helpers";
import {
  alive, begins, type Changes, clashes, countsOf, cronOf, dayOf, due, forPerson, GROUPS, type Group, inWords, leftOf, LOG_TABLE, momentsOf, newHours, nextOf, noteOf, nowOf, opDropRoutine, opNewRoutine, opRoutine, parseRoutines,
  type Routine, runsOf, SETTLED, settledRows, simpleOf, slots, stampOf, standingOf, type There, together, troublesOf, undoRoutine, whenWith, wrongSettle, wrongWhen, wrongWith,
} from "../src/screens/work/routines";
import { againText, inUtc, localCron, middleOf, needsIn, needsOf, orderFor, orderForAll, owedBy, promptOf } from "../src/screens/work/routineTexts";
import { onExample, python, pythonSays, root, text, useExample, withCopy } from "./brain";

// ---------- The brain of a test ----------

const COPIED = ["routines/routines.json", "routines/routine-log.csv", "routines/routine-settled.csv", "campaigns", "money", "notes", "context", "STATE.md", "goals.md", "decisions.md", "archive", "crm/do-not-contact.csv", "settings/tools.json", "settings/environment.json"];
const spoiled = (work: (dir: string) => Promise<void> | void) =>
  withCopy(async (dir) => {
    for (const p of COPIED) if (existsSync(join(root, p))) cpSync(join(root, p), join(dir, p), { recursive: true });
    useExample(dir);
    await work(dir);
  });
const put = (dir: string, path: string, t: string) => writeFileSync(join(dir, path), t);
const at = (dir: string, path: string) => (existsSync(join(dir, path)) ? text(path, dir) : "");
const thereOf = (dir: string): There => {
  const there: There = { paths: new Set(), ids: new Set() };
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(e.parentPath, e.name).slice(dir.length + 1);
    if (!e.isFile() || !/\.(md|csv|json)$/.test(path) || /(^|\/)(node_modules|web|blank|dist|\.git)\//.test(path)) continue;
    there.paths.add(path);
    if (path.endsWith(".csv")) for (const id of readFileSync(join(dir, path), "utf8").match(/^[A-Z]\d{4}(?=,)/gm) ?? []) there.ids.add(id);
  }
  return there;
};
const read = (dir = root) => ({ list: parseRoutines(at(dir, "routines/routines.json"))!, log: parseRows(at(dir, "routines/routine-log.csv")), settled: parseRows(at(dir, "routines/routine-settled.csv")) });
const one = (id: string, dir = root) => read(dir).list.find((r) => r.id === id)!;
const set = (dir: string, id: string, changes: Changes) => put(dir, "routines/routines.json", opRoutine(one(id, dir), changes, "").apply(at(dir, "routines/routines.json")));
const ran = (dir: string, ...lines: string[]) => put(dir, "routines/routine-log.csv", `${at(dir, "routines/routine-log.csv").trimEnd()}\n${lines.join("\n")}\n`);
const brain = (dir: string, changes: Partial<Config> & Record<string, unknown>) => {
  put(dir, "brain.json", JSON.stringify({ ...(JSON.parse(text("brain.json", dir)) as object), ...changes }));
  setConfig(parseConfig(text("brain.json", dir)));
};

// ---------- What both engines say ----------

const LABELS: Record<Group, string> = {
  missing: "DID NOT RUN", failed: "FAILED", lost: "SAID IT LEFT SOMETHING THAT IS NOT THERE", cron: "ITS HOUR CANNOT BE READ", stray: "RAN WHEN IT SHOULD NOT",
  ended: "ITS PAUSE HAS ENDED", changed: "CHANGED SINCE IT WAS SCHEDULED", late: "LATE", empty: "SAID OK AND LEFT NOTHING", unknown: "NOT IN routines/routines.json",
};
const troubles = (dir = root, days?: number) => {
  const { list, log, settled } = read(dir);
  return troublesOf(list, log, thereOf(dir), settled, days);
};
const told = (dir = root, days?: number) => {
  const all = troubles(dir, days);
  return [...new Set(all.map((x) => x.group))].flatMap((g) => [LABELS[g], ...all.filter((x) => x.group === g).map((x) => `- ${x.routine}${x.run ? `, ${x.run.run_id}` : ""}. ${x.text}`)]);
};
const checked = (dir = root, days?: number) =>
  pythonSays(["scripts/routines.py", "check", ...(days ? ["--days", String(days)] : [])], dir).split("\n").filter((l) => l && !/^NOT SCHEDULED YET|^\d+ routines, last/.test(l)).map((l) => l.replace(/ \(\d+\)$/, ""));
const counted = (dir: string, days: number) => {
  const { list, log } = read(dir);
  return alive(list).map((r) => {
    const c = countsOf(r, log, days);
    return `${r.id} ${c.due} due, ${c.ran} ran, ${c.missed} missed, ${c.late} late, ${c.failed} failed, ${c.left} left something, ${c.byHand} by hand`;
  });
};
const stats = (dir: string, days: number) => pythonSays(["scripts/routines.py", "stats", "--days", String(days)], dir).split("\n").filter((l) => / due, /.test(l)).map((l) => l.replace(/ +/g, " "));
const STANDING = { new: "Not scheduled yet", scheduled: "Scheduled", runs: "It runs, and nobody has noted where it is scheduled", changed: "Changed since it was scheduled", paused: "Paused", deleted: "" };
const listed = (dir: string) => {
  const { list, log } = read(dir);
  return alive(list).map((r) => {
    const next = nextOf(r, nowOf(r));
    const when = !inWords(r.cron).startsWith("Its hour") ? (next ? new Date(next).toUTCString().replace(/^(\w+), (\d+) (\w+) \d+ (\d\d:\d\d).*$/, "$1 $2 $3 $4") : r.paused ? "never, paused" : "nothing in the next year") : "?, its hour cannot be read";
    const last = runsOf(r, log).at(-1);
    const how = r.paused ? `Paused since ${r.paused.since.slice(0, 10)} by ${r.paused.by}: ${r.paused.why}` : STANDING[standingOf(r, log)];
    return `${r.id} next ${when}. ${inWords(r.cron)}. ${last ? `last ${last.date} ${last.time}, ${last.result}` : "never ran"}. Skill ${r.skill || "none"}. ${how}`;
  });
};
const agree = (dir: string) => {
  for (const days of [undefined, 1, 14, 40]) assert.deepEqual(told(dir, days), checked(dir, days), String(days));
  for (const days of [7, 30]) assert.deepEqual(counted(dir, days), stats(dir, days));
  assert.deepEqual(listed(dir), python(["scripts/routines.py", "list"], "", dir).trim().split("\n").map((l) => l.replace(/ +/g, " ")));
};

onExample("the example shows each case, and both engines say the same", () => {
  useExample();
  const { list, log } = read();
  assert.deepEqual(troubles().map((x) => `${x.group} ${x.routine} ${x.owner}`), ["missing sweep tom", "changed stock tom", "late morning-page manolo", "empty replies manolo"]);
  assert.deepEqual(list.map((r) => standingOf(r, log)).filter((s) => s !== "scheduled"), ["changed", "paused"]);
  assert.deepEqual(forPerson(troubles(), "bea"), []);
  agree(root);
});
onExample("and with every mistake", () =>
  spoiled((dir) => {
    put(dir, "routines/routine-log.csv", at(dir, "routines/routine-log.csv").split("\n").filter((l) => !/^R00(48|50|56|60|61),/.test(l)).join("\n"));
    ran(dir, "R0070,2027-03-16,08:59,signals,ok,I9999; notes/none.md; meetings/; a word,Late or early", "R0071,2027-03-16,09:00,stranger,ok,,", "R0072,2027-03-16,07:00,gone,ok,STATE.md,", "R0073,2027-03-15,11:40,signals,failed,,");
    const base = one("mail-to-crm", dir);
    const more: Routine[] = [
      { ...base, id: "gone", name: "Gone", deleted: { on: "2027-03-15T09:00", by: "tom", why: "Old" } },
      { ...base, id: "never-ran", scheduled: { by: "manolo", on: "2027-03-10T09:00" } },
      { ...base, id: "stock-2", cron: "61 * * * *" },
      { ...base, id: "every-half-year", cron: "0 9 1 */6 *" },
      { ...base, id: "impossible", cron: "0 9 30 2 *" },
      { ...base, id: "old-pause", paused: { since: "2027-03-01", by: "tom", why: "A closed week", until: "2027-03-12" } },
    ];
    for (const r of more) put(dir, "routines/routines.json", opNewRoutine(r, "").apply(at(dir, "routines/routines.json")));
    set(dir, "signals", { cron: "40 11 * * 1", paused: { since: "2027-03-15T10:05", by: "manolo", why: "x" } });
    const groups = new Set(troubles(dir).map((x) => x.group));
    assert.deepEqual(Object.keys(GROUPS).filter((g) => !groups.has(g as Group)), []);
    agree(dir);
    // The limits of brain.json, the one of a routine, and the time zone of the company.
    brain(dir, { routines: { late_minutes: 200, look_days: 3 }, timezone: "America/Lima" });
    put(dir, "routines/routines.json", at(dir, "routines/routines.json").replaceAll('"timezone": "Europe/Madrid",', ""));
    set(dir, "replies", { late_minutes: 1 });
    agree(dir);
    brain(dir, { timezone: undefined });
    assert.equal(nowOf(one("sweep", dir)), wall("2027-03-16", "09:30"));
    agree(dir);
  }));
onExample("a new hour does not touch the past", () =>
  spoiled((dir) => {
    const was = told(dir);
    const { log } = read(dir);
    const sweep = one("sweep", dir);
    const changes = newHours(sweep, "0 15 * * *", noteOf(sweep), log);
    assert.deepEqual(changes, { cron: "0 15 * * *", when: "Every day at 15:00", before: [{ cron: "17 12,19 * * *", until: "2027-03-16T09:30" }] });
    set(dir, "sweep", changes);
    // The only new thing is that it has changed since it was scheduled.
    assert.deepEqual(told(dir).filter((l) => !was.includes(l)), ["- sweep. It has changed here since it was scheduled on Thursday 4 March. Update it in Claude Code too."]);
    agree(dir);
    // The script writes the same, byte for byte.
    const ours = at(dir, "routines/routines.json");
    cpSync(join(root, "routines/routines.json"), join(dir, "routines/routines.json"));
    python(["scripts/routines.py", "hour", "sweep", "0 15 * * *"], "", dir);
    assert.equal(at(dir, "routines/routines.json"), ours);
    // Twice in the same minute: the second hour never came to be.
    const again = newHours(one("sweep", dir), "0 16 * * *", "", log);
    assert.equal(again.before, undefined);
    python(["scripts/routines.py", "hour", "sweep", "0 16 * * *"], "", dir);
    assert.deepEqual(one("sweep", dir).before, [{ cron: "17 12,19 * * *", until: "2027-03-16T09:30" }]);
  }));
onExample("pause, start again, schedule and delete are the ones of the script", () =>
  spoiled((dir) => {
    const same = (id: string, changes: Changes, ...args: string[]) => {
      const before = at(dir, "routines/routines.json");
      const was = one(id, dir);
      const ours = opRoutine(was, changes, "").apply(before);
      assert.deepEqual(JSON.parse(undoRoutine(was, changes, "").apply(ours)), JSON.parse(before));
      python(["scripts/routines.py", ...args], "", dir);
      assert.equal(at(dir, "routines/routines.json"), ours, args.join(" "));
    };
    same("sweep", { paused: { since: "2027-03-16T09:30", by: "tom", why: "We are at the fair", until: "2027-03-20" } }, "pause", "sweep", "--by", "tom", "--why", "We are at the fair", "--until", "2027-03-20");
    const s = one("signals", dir);
    same("signals", { paused: undefined, pauses: [{ ...s.paused!, until: "2027-03-16T09:30" }] }, "resume", "signals");
    same("stock", { scheduled: { by: "tom", on: "2027-03-16T09:30", where: "cloud", as: stampOf(one("stock", dir)) } }, "scheduled", "stock", "--by", "tom");
    same("renewals", { deleted: { on: "2027-03-16T09:30", by: "manolo", why: "Money does it" } }, "delete", "renewals", "--by", "manolo", "--why", "Money does it");
    agree(dir);
    assert.deepEqual(standingOf(one("stock", dir), read(dir).log), "scheduled");
  }));
onExample("a settled problem leaves the list, in both", () =>
  spoiled((dir) => {
    const day = "2027-03-16";
    const ours = (g: Group, v: Parameters<typeof settledRows>[3]) => settledRows(troubles(dir).find((x) => x.group === g)!, "manolo", day, v);
    let table = at(dir, "routines/routine-settled.csv");
    const add = (row: Row) => void (table = opAdd(SETTLED, row, "").apply(table));
    ours("missing", { how: "not-needed", left: "", why: "Nobody worked on Sunday" }).forEach(add);
    ours("empty", { how: "again", left: "I0140", why: "" }).forEach(add);
    ours("late", { how: "seen", left: "", why: "The machine was off, and now it is not" }).forEach(add);
    python(["scripts/routines.py", "settle", "sweep", "--slot", "2027-03-14 19:17", "--how", "not-needed", "--by", "manolo", "--why", "Nobody worked on Sunday"], "", dir);
    python(["scripts/routines.py", "settle", "replies", "--run", "R0037", "--how", "again", "--by", "manolo", "--left", "I0140"], "", dir);
    python(["scripts/routines.py", "settle", "morning-page", "--run", "R0047", "--how", "seen", "--by", "manolo", "--why", "The machine was off, and now it is not"], "", dir);
    assert.equal(at(dir, "routines/routine-settled.csv"), table);
    assert.deepEqual(troubles(dir).map((x) => x.group), ["changed"]);
    agree(dir);
    assert.match(pythonSays(["scripts/validate.py"], dir), /^OK/);
    // What the app refuses, the script refuses.
    for (const [how, left, why] of [["again", "", " "], ["seen", "STATE.md", ""], ["not-needed", "", ""]]) {
      assert.ok(wrongSettle({ how, left, why }));
      assert.equal(python(["-c", "import sys; sys.path.insert(0,'scripts'); import routines; print(routines.settled_well(*sys.argv[1:]))", how, left, why], "", dir).trim(), "False");
    }
  }));
onExample("a routine that nobody has scheduled is not late", () =>
  spoiled((dir) => {
    for (const r of read(dir).list) set(dir, r.id, { scheduled: undefined, paused: undefined });
    put(dir, "routines/routine-log.csv", `${LOG_TABLE.cols.join(",")}\n`);
    put(dir, "routines/routine-settled.csv", "");
    const { list, log } = read(dir);
    assert.ok(list.every((r) => standingOf(r, log) === "new" && begins(r, log) === null));
    assert.deepEqual(dayOf(list, log, "2027-03-15"), []);
    agree(dir);
    // A run by hand, outside its hours, does not mean that it is scheduled. One at its hour does.
    ran(dir, "R0001,2027-03-10,15:00,sweep,ok,STATE.md,By hand", "R0002,2027-03-14,12:18,stock,ok,STATE.md,", "R0003,2027-03-10,09:48,stock,ok,STATE.md,");
    assert.equal(standingOf(one("sweep", dir), read(dir).log), "new");
    assert.equal(standingOf(one("stock", dir), read(dir).log), "runs");
    agree(dir);
  }));

// ---------- Hours ----------

const CRONS: [string, string][] = [
  ["41 7 * * 1-5", "Working days at 07:41"], ["17 12,19 * * *", "Every day at 12:17 and 19:17"], ["12 8 * * 1", "Mondays at 08:12"], ["26 21 * * 7", "Sundays at 21:26"],
  ["0 9 * * 0,6", "Weekends at 09:00"], ["5 9 * * 1,3,5", "Mondays, Wednesdays and Fridays at 09:05"], ["29 10 2 * *", "The 2nd of each month at 10:29"],
  ["0 9 1 */6 *", "The 1st of January and July at 09:00"], ["0 9 1,13,22,23 * 1-5", "The 1st, 13th, 22nd and 23rd of each month, and working days at 09:00"],
  ["0 9 1 * 1", "The 1st of each month, and Mondays at 09:00"], ["*/30 7-9 * * *", "Every day, 6 times a day, from 07:00 to 09:30"], ["0 8 * 7,8 *", "Every day in July and August at 08:00"],
  ["61 * * * *", "Its hour cannot be read"], ["", "Its hour cannot be read"],
];
test("the sentence of a cron, the same in the app and in the script", () => {
  assert.deepEqual(CRONS.map(([c]) => inWords(c)), CRONS.map(([, w]) => w));
  const theirs = python(["-c", "import sys; sys.path.insert(0,'scripts'); import routines; print('\\n'.join(routines.in_words(c) for c in sys.argv[1:]))", ...CRONS.map(([c]) => c)]);
  assert.deepEqual(theirs.trimEnd().split("\n"), CRONS.map(([, w]) => w));
});
test("the buttons of the form write the cron that they read", () => {
  for (const c of ["41 7 * * 1-5", "17 12,19 * * *", "12 8 * * 1", "29 10 2,16 * *", "5 9 * * 0,6"]) assert.equal(cronOf(simpleOf(c)!), c);
  assert.equal(cronOf(simpleOf("26 21 * * 7")!), "26 21 * * 0");
  for (const c of ["*/30 7 * * *", "0 9 1 * 1", "0 9 1 */6 *", "nothing"]) assert.equal(simpleOf(c), null);
});
test("the note of a routine, and a note that lies", () => {
  const cron = "41 7 * * 1-5";
  for (const [when, note, wrong] of [["Working days at 07:41, before the morning page", "before the morning page", 0], ["Each working day, early", "Each working day, early", 0], ["", "", 0], ["Every day at 12:17 and 19:17", "", 2]] as const) {
    assert.equal(noteOf({ when, cron }), note);
    assert.equal(wrongWhen({ when, cron }).length, wrong);
    const theirs = python(["-c", "import sys; sys.path.insert(0,'scripts'); import routines; r={'when':sys.argv[1],'cron':sys.argv[2]}; print(routines.note_of(r)+'|'+str(len(routines.wrong_when(r))))", when, cron]);
    assert.equal(theirs.trimEnd(), `${note}|${wrong}`);
  }
  assert.equal(whenWith(cron, "before the morning page"), "Working days at 07:41, before the morning page");
});
test("cron, with its surprises", () => {
  const cut = (cron: string, from: string, to: string) => slots(cron, wall(from), wall(to)).map((w) => `${dayOfWall(w).slice(5)} ${timeOfWall(w)}`);
  assert.deepEqual(cut("0 9 1 * 1", "2027-03-01", "2027-03-09"), ["03-01 09:00", "03-08 09:00"]); // the 1st or a Monday
  assert.deepEqual(cut("*/30 7-8 * * 7", "2027-03-13", "2027-03-15"), ["03-14 07:00", "03-14 07:30", "03-14 08:00", "03-14 08:30"]);
  for (const bad of ["", "* * * *", "61 * * * *", "a * * * *", "*/0 * * * *"]) assert.throws(() => cut(bad, "2027-03-01", "2027-03-02"));
});
onExample("the days before a pause and after it", () => {
  useExample();
  const r: Routine = { ...one("morning-page"), pauses: [{ since: "2027-03-08T09:00", until: "2027-03-10T12:00" }], before: [{ cron: "0 6 * * *", until: "2027-03-07T12:00" }] };
  assert.deepEqual(due(r, wall("2027-03-06"), wall("2027-03-12")).map((w) => `${dayOfWall(w).slice(8)} ${timeOfWall(w)}`), ["06 06:00", "07 06:00", "08 08:07", "11 08:07"]);
});

// ---------- A day, and a history ----------

onExample("a day has what ran, what did not and what is still to come", () => {
  useExample();
  const { list, log } = read();
  const day = (d: string) => dayOf(list, log, d).map((m) => `${timeOfWall(m.at)} ${m.routine} ${m.state}${m.late ? " late" : ""}`);
  assert.deepEqual(day("2027-03-13"), ["10:52 morning-page ok late", "12:18 sweep nothing", "19:18 sweep nothing"]);
  assert.deepEqual(day("2027-03-14"), ["08:08 morning-page ok", "12:18 sweep nothing", "19:17 sweep missing", "21:27 auditor ok"]);
  assert.deepEqual(day("2027-03-16").slice(-5), ["08:08 morning-page ok", "10:23 replies coming", "12:17 sweep coming", "17:23 replies coming", "19:17 sweep coming"]);
  assert.ok(day("2027-03-12").includes("16:44 friday-review failed"));
  assert.ok(day("2027-03-11").includes("17:24 replies empty"));
  assert.ok(!day("2027-03-17").some((l) => l.includes("signals")));
  // Every run of the log is in its day, once.
  const days = [...new Set(log.map((r) => r.date))];
  assert.deepEqual(days.flatMap((d) => dayOf(list, log, d).flatMap((m) => m.run?.run_id ?? [])).sort(), log.map((r) => r.run_id).sort());
});
onExample("the history of a routine has the run that did not happen", () => {
  useExample();
  const { log } = read();
  const sweep = one("sweep");
  const list = momentsOf(sweep, log, wall("2027-03-01"), nowOf(sweep));
  assert.equal(list.filter((m) => m.state === "missing").length, 1);
  assert.deepEqual(list.flatMap((m) => m.run?.run_id ?? []).sort(), runsOf(sweep, log).map((x) => x.run_id).sort());
});
onExample("two in the same minute", () => {
  useExample();
  const { list, log } = read();
  assert.deepEqual(clashes(list, log), []);
  const found = clashes(list.map((r) => (r.id === "campaign-queue" ? { ...r, cron: "41 7 * * 2" } : r)), log);
  assert.deepEqual(together({ ...one("sweep"), id: "new", cron: "17 12 * * 3" }, list), ["Sweep"]);
  assert.deepEqual(found.map((c) => `${dayOfWall(c.at)} ${c.names.join(", ")}`), ["2027-03-23 Mail to CRM, Campaign queue"]);
});
test("a broken routines/routines.json, and what a run says it left", () => {
  assert.equal(parseRoutines("[{"), null);
  assert.deepEqual(parseRoutines(""), []);
  assert.deepEqual(leftOf("I0012; notes/a.md; campaigns/x/; two calls").map((x) => x.kind), ["id", "file", "file", "text"]);
});

// ---------- Writing ----------

onExample("a change touches only its entry, and two people can change two routines", () => {
  useExample();
  const now = text("routines/routines.json");
  const [a, b] = [one("sweep"), one("stock")];
  const ops: Op[] = [opRoutine(a, { owner: "bea" }, ""), opRoutine(b, { purpose: 'With "quotes" and a {brace}' }, "")];
  const next = ops.reduce((t, op) => op.apply(t), now);
  const changed = next.split("\n").filter((l, i) => l !== now.split("\n")[i]);
  assert.deepEqual(changed, ['    "owner": "bea",', '    "purpose": "With \\"quotes\\" and a {brace}",']);
  assert.deepEqual(parseRoutines(next)!.length, 13);
  // The same field, changed by somebody else in the meantime.
  assert.throws(() => opRoutine(a, { owner: "manolo" }, "").apply(next), /Somebody else/);
  assert.equal(opRoutine(a, { owner: "bea" }, "").apply(next), next);
  assert.throws(() => opRoutine({ ...a, id: "none" }, { owner: "manolo" }, "").apply(next), /no longer there/);
  assert.throws(() => opRoutine(a, { owner: "manolo" }, "").apply("[{"), /broken/);
  // Keys that the app does not know stay.
  const odd = now.replace('"id": "sweep",', '"id": "sweep",\n    "mine": [1, { "a": "]" }],');
  assert.deepEqual((JSON.parse(opRoutine(a, { owner: "manolo" }, "").apply(odd)) as { mine?: unknown }[]).find((r) => r.mine)?.mine, [1, { a: "]" }]);
});
onExample("a new one goes at the end, and comes out as it went in", () => {
  useExample();
  const now = text("routines/routines.json");
  const r: Routine = { ...one("sweep"), id: "mine", name: "Mine" };
  const next = opNewRoutine(r, "").apply(now);
  assert.equal(parseRoutines(next)!.at(-1)!.id, "mine");
  assert.equal(opDropRoutine("mine", "").apply(next), now);
  assert.throws(() => opNewRoutine(r, "").apply(next), /already/);
  assert.equal(parseRoutines(opNewRoutine(r, "").apply(null))!.length, 1);
  assert.equal(opNewRoutine({ ...r, id: "b" }, "").apply(opNewRoutine(r, "").apply("[]\n")), `${JSON.stringify([r, { ...r, id: "b" }], null, 2)}\n`);
  assert.equal(parseRoutines(opDropRoutine("mail-to-crm", "").apply(now))![0].id, "campaign-queue");
});
onExample("what the app refuses, validate.py refuses", () =>
  spoiled((dir) => {
    const base = one("sweep", dir);
    const bad: Changes[] = [
      { owner: "nobody" }, { timezone: "Europe/Nowhere" }, { late_minutes: 0 }, { late_minutes: 1.5 }, { paused: { since: "soon", by: "tom", why: "x" } }, { paused: { since: "2027-03-01", by: "tom", why: "x", until: "2027-02-30" } },
      { paused: { since: "2027-03-01", by: "tom", why: " " } }, { scheduled: { on: "" } }, { deleted: { on: "2027-03-01" } }, { before: [{ cron: "0 9 * * *", until: "x" }] }, { pauses: [{ since: "2027-03-01" }] },
    ];
    const ours = text("routines/routines.json", dir);
    for (const changes of bad) {
      assert.ok(wrongWith({ ...base, ...changes }), JSON.stringify(changes));
      put(dir, "routines/routines.json", opRoutine(base, changes, "").apply(ours));
      assert.match(pythonSays(["scripts/validate.py"], dir), /routines\/routines\.json: sweep/, JSON.stringify(changes));
    }
    assert.equal(wrongWith(base), null);
    put(dir, "routines/routines.json", ours.replace('"id": "stock"', '"id": "sweep"'));
    assert.match(pythonSays(["scripts/validate.py"], dir), /sweep is there twice/);
    assert.ok(wrongWith(base, [base]));
    put(dir, "routines/routines.json", "[{");
    assert.match(pythonSays(["scripts/validate.py"], dir), /routines\/routines\.json cannot be read/);
    // Hours that lie in the note, and hours nobody can read, are said and not refused.
    put(dir, "routines/routines.json", ours.replace('"when": "Every day at 12:17 and 19:17"', '"when": "Every day at 15:00"'));
    assert.match(pythonSays(["scripts/validate.py"], dir), /LOOK AT THIS: routines\/routines\.json: sweep says[^]*\nOK/);
    put(dir, "routines/routine-settled.csv", `${SETTLED.cols.join(",")}\nT0001,2027-03-15,nobody,sweep,,,maybe,,\nT0002,2027-03-15,tom,sweep,,R0044,seen,,\n`);
    const said = pythonSays(["scripts/validate.py"], dir);
    for (const t of ["'nobody'", "'maybe'", "T0001 does not say which run", "T0002 does not say why"]) assert.ok(said.includes(t), t);
  }));

// ---------- Texts ----------

test("every prompt has the known beginning and end, also in a new brain", () => {
  for (const path of ["routines/routines.json", "blank/routines/routines.json"]) {
    if (!existsSync(join(root, path))) continue;
    for (const r of parseRoutines(text(path))!) {
      const middle = middleOf(r);
      if (path === "routines/routines.json" && !(JSON.parse(text("brain.json")) as Config).example) continue;
      assert.ok(middle && middle.length > 60, r.id);
      assert.equal(promptOf(r.id, middle), r.prompt);
    }
  }
  assert.equal(middleOf({ id: "a", prompt: "Do this" }), null);
  assert.equal(middleOf({ id: "a", prompt: promptOf("b", "Do this") }), null);
});
onExample("the order for Claude Code has the hour with its zone and the whole prompt", () => {
  useExample();
  const r = one("sweep");
  const order = orderFor(r, "tom");
  assert.ok(order.startsWith("/schedule update") && order.includes("CRON_TZ=Europe/Madrid 17 12,19 * * *") && order.includes(r.prompt) && order.includes("scheduled sweep --by tom"));
  assert.ok(orderFor({ ...r, scheduled: undefined }, "tom").startsWith("/schedule create"));
  assert.ok(orderForAll([r, one("stock")], "tom").includes("(id stock): CRON_TZ=Europe/Madrid 47 9 * * 3"));
  assert.deepEqual(inUtc(r, nowOf(r)), { times: ["11:17", "18:17"], moves: true });
  assert.deepEqual(inUtc({ ...r, timezone: "Asia/Shanghai" }, nowOf(r)), { times: ["04:17", "11:17"], moves: false });
  assert.equal(localCron({ ...r, cron: "0 9 * * 5-7" }), "0 9 * * 0,5,6");
});
onExample("the text to run one again says why, and what it should have left", () => {
  useExample();
  const [missing] = troubles();
  const again = againText(one("sweep"), "tom", missing);
  assert.ok(again.startsWith(one("sweep").prompt) && again.includes("This replaces the run of Sunday 14 March at 19:17, which did not happen.") && again.includes('--slot "2027-03-14 19:17" --how again --by tom'));
  assert.ok(againText(one("sweep"), "tom").includes("by hand"));
  const { list, log } = read();
  const failed = troublesOf(list, log, thereOf(root)).find((x) => x.group === "failed")!;
  assert.match(againText(one("friday-review"), "manolo", failed), /It failed: save\.sh refused it.*Fix that first/);
  assert.deepEqual(owedBy(one("friday-review"), "2027-03-12", thereOf(root)).slice(0, 2), [{ text: "notes/2027-03-12-week.md", path: "notes/2027-03-12-week.md", there: false }, { text: "goals.md", path: "goals.md", there: true }]);
});
onExample("what each one needs to work", () => {
  const needs = needsIn(text("context/accounts.md"));
  assert.deepEqual(needsOf(needs, "replies").map((n) => n.name), ["This repository", "Mailbox manolo@example.com"]);
  assert.deepEqual(needs.find((n) => n.name.includes("manolo@"))!.ids, ["mail-to-crm", "replies", "monthly-receipts"]);
  assert.deepEqual(needsIn("No table"), []);
});

// ---------- Agents and skills ----------

const helpers = (): Helper[] => ["skills", "agents"].flatMap((d) => readdirSync(join(root, ".claude", d)).map((f) => `.claude/${d}/${f}${d === "skills" ? "/SKILL.md" : ""}`)).map((p) => readHelper(p, text(p)));
onExample("every skill and every agent has its area", () => {
  const all = helpers();
  assert.deepEqual(byArea(all).map(([a]) => a), ["Sell", "Operate", "Remember", "Look after it"]);
  assert.ok(all.every((h) => h.description && h.body));
  assert.equal(readHelper(".claude/agents/mine.md", "---\nname: mine\narea: Finance\n---\nHi").area, "Finance");
});
onExample("who uses each agent", () => {
  const all = helpers();
  const { list } = read();
  const used = (id: string) => {
    const u = usesOf(all.find((h) => !h.skill && h.id === id)!, all, list);
    return `${u.skills.map((h) => h.id).sort().join(" ")}|${u.routines.map((r) => r.id).join(" ")}`;
  };
  const want: Record<string, string> = {
    skeptic: "board campaign incident judge position quote what-works win-loss|", "message-critic": "campaign first-contact judge outreach|", qualifier: "campaign qualify|", "list-builder": "campaign collect|", "inbox-reader": "campaign daily inbound take-in|replies", "deal-reviewer": "pipeline|pipeline-review",
    researcher: "competitors event signals|signals", juror: "apply judge|", adviser: "board|", listener: "judge position rehearse|", auditor: "|auditor", filer: "outreach save take-in|",
  };
  for (const [id, w] of Object.entries(want)) assert.equal(used(id), w, id);
  assert.deepEqual(helpersOf(one("replies"), all).map((h) => h.id).sort(), ["campaign", "inbox-reader", "outreach"]);
  for (const h of all) for (const part of h.skill ? [/^never/i] : [/receive/i, /hand back/i, /must not/i]) assert.ok(partOf(h.body, part), `${h.id} ${part}`);
  assert.match(howToCall(all.find((h) => h.id === "listener")!), /cannot open files/);
  assert.equal(titled("deal-reviewer"), "Deal reviewer");
});
onExample("an agent changes and keeps the rest of its header", () => {
  const all = helpers();
  for (const h of all) assert.equal(helperText(h, h), h.text, h.id);
  const h = all.find((x) => x.id === "listener")!;
  const next = helperText(h, { ...h, description: "Hears it: once", area: "Finance" });
  assert.deepEqual([readHelper(h.path, next).description, readHelper(h.path, next).area, readHelper(h.path, next).without.length], ["Hears it: once", "Finance", h.without.length]);
  const long = readHelper(".claude/skills/a/SKILL.md", "---\nname: a\ndescription: >\n  One\n  two\ntools: Read\n---\n\nHi\n");
  assert.equal(helperText(long, { ...long, description: "New" }), "---\nname: a\ndescription: New\ntools: Read\n---\n\nHi\n");
  const d = { id: helperId("Más clientes!"), description: "When somebody asks", area: "Your own", body: "Do it" };
  assert.equal(d.id, "mas-clientes");
  assert.equal(wrongHelper(d, true, all, true), null);
  assert.ok(wrongHelper({ ...d, id: "sweep" }, true, all, true));
  assert.ok(wrongHelper({ ...d, description: " " }, true, all, true));
});
test("the app writes agents and skills, and nothing else of .claude", () => {
  for (const p of [".claude/settings.json", ".claude/hooks/session_start.py", ".claude/skills/a/run.py", ".claude/skills/../settings.json/SKILL.md/x", ".claude/agents/a/b.md", ".claude/agents/../../CLAUDE.md"]) assert.throws(() => opHelper(p, null, "x", ""), p);
  const op = opHelper(".claude/agents/mine.md", null, "x", "");
  assert.equal(op.apply(null), "x");
  assert.throws(() => op.apply("y"), /already|just made/);
  assert.throws(() => opHelper(".claude/agents/mine.md", "a", "x", "").apply("b"), /Somebody else/);
});
