import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { where } from "../src/lib/crm/deals";
import type { Row } from "../src/lib/tables/csv";
import { contactedOf, ofCampaign } from "../src/lib/gtm/metrics";
import type { Op } from "../src/lib/github/saver";
import { afterwards, altered, approval, askOf, type Campaign, check, goingOf, inNumbers, isBlocked, notReady, opRow, resultsOf, section, sentBack, stoppedBy, wentOut, type World } from "../src/screens/work/campaigns";
import { addPlan, cannot, fromCrm, namedColumns, newFiles, newRow, opNewFile, previewOf, readList, searchQueued } from "../src/screens/work/campaignLists";
import { allowPlan, answerPlan, bouncePlan, closePlan, corrected, editable, goingBack, neverPlan, opHeader, type Plan, sentPlan, undoHeader, undoWith } from "../src/screens/work/campaignWrites";
import { commit, onExample, python, pythonAnswers, pythonSays, text, withCopy } from "./brain";
import { filesOf, load, spoiled } from "./campaignBrain";

// What the app writes against what the script writes, action by action, on two copies of the example. After each one every file
// of both has to be the same, and undoing it has to leave the files as they were.
const SPRING = "2027-03-08-spring-menus";
const play = (files: Record<string, string>, ops: Op[]) => {
  const out = { ...files };
  for (const o of ops) out[o.path] = o.apply(out[o.path] ?? null);
  return out;
};
type Step = { what: string; ours: (c: Campaign, world: World, row: (id: string) => Row, all: Campaign[]) => { ops: Op[]; undo?: Op[] }; theirs: string[][]; input?: string };
const compare = (steps: Step[], id = SPRING) =>
  spoiled((ours) =>
    withCopy(async (theirs) => {
      for (const [path, t] of Object.entries(filesOf(ours))) {
        mkdirSync(dirname(join(theirs, path)), { recursive: true });
        writeFileSync(join(theirs, path), t);
      }
      commit(theirs);
      for (const s of steps) {
        const { files, campaigns, world } = await load(ours);
        const c = campaigns.find((x) => x.id === id)!;
        const { ops, undo } = s.ours(c, world, (q) => c.rows.find((r) => r.queue_id === q)!, campaigns);
        const after = play(files, ops);
        if (undo) assert.deepEqual(play(after, undo), files, `undo of ${s.what}`);
        for (const [path, t] of Object.entries(after)) {
          mkdirSync(dirname(join(ours, path)), { recursive: true });
          writeFileSync(join(ours, path), t);
        }
        for (const args of s.theirs) python(["scripts/campaign.py", ...args], s.input ?? "", theirs);
        assert.deepEqual(filesOf(ours), filesOf(theirs), s.what);
      }
    }),
  );
const spring = (...args: string[]) => [[args[0], SPRING, ...args.slice(1)]];
const cells = (c: Campaign, r: Row, changes: Row) => ({ ops: [opRow(c, r, changes, "")] });
const plan = (p: Plan) => ({ ops: p.ops, undo: p.undo.length ? p.undo : undefined });

onExample("it went out: the row, the text as it went and the log", () =>
  compare([
    { what: "a first message", ours: (c, _w, row) => plan(sentPlan(c, row("Q0046"), "2027-03-16")), theirs: spring("sent", "Q0046") },
    { what: "yesterday", ours: (c, _w, row) => plan(sentPlan(c, row("Q0058"), "2027-03-15")), theirs: spring("sent", "Q0058", "--date", "2027-03-15") },
    { what: "yes to a second one", ours: (c, w, row) => cells(c, row("Q0041"), approval(c, row("Q0041"), w, "manolo")), theirs: spring("approve", "--by", "manolo", "Q0041") },
    { what: "the second one", ours: (c, _w, row) => plan(sentPlan(c, row("Q0041"), "2027-03-16")), theirs: spring("sent", "Q0041") },
  ]));
onExample("each kind of answer writes the same", () =>
  compare([
    { what: "interested", ours: (c, w, row) => plan(answerPlan(c, row("Q0044"), w, { outcome: "interested", said: "Yes, \"come on the 27th\"\nat noon", date: "2027-03-16" })), theirs: spring("reply", "Q0044", "--outcome", "interested", "Yes, \"come on the 27th\"\nat noon") },
    { what: "a second answer of the same person", ours: (c, w, row) => plan(answerPlan(c, row("Q0044"), w, { outcome: "not-now", said: "Better in June", date: "2027-03-16", again: "2027-06-01" })), theirs: spring("reply", "Q0044", "--outcome", "not-now", "--again", "2027-06-01", "Better in June") },
    { what: "the same words, and it was another kind", ours: (c, w, row) => plan(answerPlan(c, row("Q0044"), w, { outcome: "interested", said: "Better in June", date: "2027-03-16" })), theirs: spring("reply", "Q0044", "--outcome", "interested", "Better in June") },
    { what: "not now, without a date", ours: (c, w, row) => plan(answerPlan(c, row("Q0054"), w, { outcome: "not-now", said: "Later", date: "2027-03-16" })), theirs: spring("reply", "Q0054", "--outcome", "not-now", "Later") },
    { what: "no", ours: (c, w, row) => plan(answerPlan(c, row("Q0055"), w, { outcome: "no", said: "No, thank you", date: "2027-03-15" })), theirs: spring("reply", "Q0055", "--outcome", "no", "--date", "2027-03-15", "No, thank you") },
    { what: "wrong person", ours: (c, w, row) => plan(answerPlan(c, row("Q0056"), w, { outcome: "wrong-person", said: "Ask my sister", date: "2027-03-16" })), theirs: spring("reply", "Q0056", "--outcome", "wrong-person", "Ask my sister") },
    { what: "a machine", ours: (c, w, row) => plan(answerPlan(c, row("Q0057"), w, { outcome: "auto-reply", said: "On holiday", date: "2027-03-16", again: "2027-04-05" })), theirs: spring("reply", "Q0057", "--outcome", "auto-reply", "--again", "2027-04-05", "On holiday") },
    { what: "a bounce", ours: (c, w, row) => plan(bouncePlan(c, row("Q0064"), w, "No such user")), theirs: spring("mark", "Q0064", "--as", "bounced", "No such user") },
  ]));
onExample("an answer is noted once, and both say so", () =>
  spoiled(async (dir) => {
    const say = (id: string, outcome: string, said: string) => [["reply", SPRING, id, "--outcome", outcome, said], { outcome, said, date: "2027-03-16" }] as const;
    for (const [id, outcome, first, again] of [["Q0044", "interested", "Come on the 27th", "They say yes, come on the 27th"], ["Q0055", "no", "No, thank you", "No, thank you"], ["Q0057", "auto-reply", "On holiday", "On holiday"]]) {
      python(["scripts/campaign.py", ...say(id, outcome, first)[0]], "", dir);
      const before = filesOf(dir);
      const { campaigns, world } = await load(dir);
      const c = campaigns.find((x) => x.id === SPRING)!;
      const [args, answer] = say(id, outcome, again);
      assert.throws(() => answerPlan(c, c.rows.find((r) => r.queue_id === id)!, world, answer), /is here already/, id);
      assert.match(pythonAnswers(["scripts/campaign.py", ...args], dir), /NOT NOTED\. The answer of .* is here already/, id);
      assert.deepEqual(filesOf(dir), before, id);
    }
  }));
onExample("a header that nobody can obey stops the campaign, in both and in the same words", () =>
  spoiled(async (dir) => {
    const page = join(dir, `campaigns/${SPRING}/README.md`);
    const good = readFileSync(page, "utf8");
    const flat = (s: string) => s.replace(/['"\\]/g, "");
    for (const [key, value, bad] of [
      ["hours", "9-17", true], ["hours", "17:00-09:00", true], ["hours", "", false], ["daily_limit", "", false], ["daily_limit", "ten", true], ["daily_limit", "0", true], ["daily_limit", "2.5", true],
      ["second_after", "a week", true], ["second_after", "", false], ["stop_if", "bounced = three; no = 4", true], ["stop_if", "when three say no", true], ["stop_if", "", false],
    ] as const) {
      writeFileSync(page, good.replace(new RegExp(`^${key}:.*$`, "m"), `${key}: ${value}`));
      const { campaigns, world } = await load(dir);
      const c = campaigns.find((x) => x.id === SPRING)!;
      const what = `${key}: ${value}`;
      assert.equal(c.wrong.length, bad ? 1 : 0, what);
      const next = pythonAnswers(["scripts/campaign.py", "next", SPRING], dir);
      const checked = pythonAnswers(["scripts/validate.py"], dir);
      assert.equal(/that nobody can obey/.test(goingOf(c, world).why ?? ""), bad, what);
      assert.equal(/that nobody can obey/.test(next), bad, `${what}\n${next}`);
      for (const w of c.wrong) for (const s of [next, checked]) assert.ok(flat(s).includes(flat(w)), `${what}\n${s}`);
      for (const command of ["show", "check", "results", "due"]) assert.doesNotMatch(pythonAnswers(["scripts/campaign.py", command, SPRING], dir), /Traceback/, `${command}, ${what}`);
      assert.doesNotMatch(pythonAnswers(["scripts/campaign.py", "list"], dir), /Traceback/, what);
    }
  }));
onExample("somebody who had messages of two campaigns gets all of them in the log", () =>
  compare([
    // A copy of Q0002, who had two messages in the winter, goes in the spring one.
    { what: "add", ours: (c, w) => addPlan(c, [newRow(c, { company: "Another name", email: "manuel.outes@example.com", segment: "arousa", evidence: "C0025", reason: "Something" })], w), theirs: spring("add"), input: "company,email,segment,evidence,reason\nAnother name,manuel.outes@example.com,arousa,C0025,Something\n" },
    { what: "answer of the winter", ours: (_c, w, _r, all) => { const f = all.find((x) => x.phase === "finished")!; return plan(answerPlan(f, f.rows.find((r) => r.queue_id === "Q0002")!, w, { outcome: "interested", said: "Now yes", date: "2027-03-16" })); }, theirs: [["reply", "first", "Q0002", "--outcome", "interested", "Now yes"]] },
  ]));
onExample("taking back a yes, sending back and correcting", () =>
  compare([
    { what: "take back", ours: (c, _w, row) => cells(c, row("Q0046"), goingBack(c, row("Q0046"), "manolo", "")), theirs: spring("back", "Q0046", "--by", "manolo") },
    { what: "send back", ours: (c, _w, row) => cells(c, row("Q0048"), goingBack(c, row("Q0048"), "manolo", "Count the days again")), theirs: spring("back", "Q0048", "--by", "manolo", "Count the days again") },
    { what: "yes to a second one", ours: (c, w, row) => cells(c, row("Q0041"), approval(c, row("Q0041"), w, "manolo")), theirs: spring("approve", "--by", "manolo", "Q0041") },
    { what: "take back a second one", ours: (c, _w, row) => cells(c, row("Q0041"), goingBack(c, row("Q0041"), "manolo", "")), theirs: spring("back", "Q0041", "--by", "manolo") },
    { what: "send back a second one", ours: (c, _w, row) => cells(c, row("Q0043"), goingBack(c, row("Q0043"), "manolo", "Too long")), theirs: spring("back", "Q0043", "--by", "manolo", "Too long") },
    { what: "the row that came back is corrected", ours: (c, _w, row) => cells(c, row("Q0048"), corrected(c, row("Q0048"), { reason: " Another   reason " })), theirs: spring("edit", "Q0048", "reason= Another   reason ") },
    { what: "another address takes back the yes", ours: (c, _w, row) => cells(c, row("Q0058"), corrected(c, row("Q0058"), { email: "New@Example.com" })), theirs: spring("edit", "Q0058", "email=New@Example.com") },
  ]));
onExample("what was sent back waits for whoever corrects it", () =>
  spoiled(async (dir) => {
    python(["scripts/campaign.py", "back", SPRING, "Q0048", "--by", "manolo", "Count again"], "", dir);
    const { campaigns } = await load(dir);
    const c = campaigns.find((x) => x.id === SPRING)!;
    const r = c.rows.find((x) => x.queue_id === "Q0048")!;
    assert.ok(sentBack(c, r) && askOf(c, r) === null);
    assert.match(pythonSays(["scripts/campaign.py", "show", SPRING], dir), /1 sent back with a note.*Q0048/);
    assert.deepEqual(editable(r).slice(0, 2), ["company", "email"]);
    assert.ok(!editable(c.rows.find((x) => x.queue_id === "Q0041")!).includes("email"));
    assert.deepEqual(editable(c.rows.find((x) => x.queue_id === "Q0042")!), []);
  }));
onExample("who we do not write to: in, until a day, out, and for good", () =>
  compare([
    { what: "add", ours: (_c, w) => plan(neverPlan("new.example", "They asked", "phone", "", w.never)), theirs: [["never", "add", "new.example", "--why", "They asked", "--source", "phone"]] },
    { what: "add until", ours: (_c, w) => plan(neverPlan("a@new2.example", "Not this year", "", "2028-01-01", w.never)), theirs: [["never", "add", "A@new2.example", "--why", "Not this year", "--until", "2028-01-01"]] },
    { what: "remove", ours: (_c, w) => plan(allowPlan(w.never.get("herve@example.com")!, "He bought another restaurant", "manolo")), theirs: [["never", "remove", "herve@example.com", "--why", "He bought another restaurant", "--by", "manolo"]] },
    { what: "in again", ours: (_c, w) => plan(neverPlan("herve@example.com", "He asked", "I0001", "", w.never)), theirs: [["never", "add", "herve@example.com", "--why", "He asked", "--source", "I0001"]] },
  ]));
onExample("a date that has passed only warns", async () => {
  const { world } = await load();
  const never = new Map(world.never);
  assert.equal(stoppedBy(never, "ANXO@example.com")[0].level, "block");
  never.set("anxo@example.com", { ...never.get("anxo@example.com")!, until: "2027-03-16" });
  assert.equal(stoppedBy(never, "anxo@example.com")[0].level, "warn");
  never.set("example.com", { address: "example.com", date: "2027-01-01", reason: "All", source: "" });
  assert.deepEqual(stoppedBy(never, "anxo@example.com").map((s) => s.level), ["warn", "block"]);
});
onExample("pause, start and close", () =>
  compare([
    { what: "pause", ours: (c) => ({ ops: [opHeader(c, { phase: "paused" }, "")] }), theirs: spring("pause") },
    { what: "start", ours: (c) => ({ ops: [opHeader(c, { phase: "running" }, "")] }), theirs: spring("start") },
    { what: "a yes to a second one, that never goes", ours: (c, w, row) => cells(c, row("Q0041"), approval(c, row("Q0041"), w, "manolo")), theirs: spring("approve", "--by", "manolo", "Q0041") },
    { what: "close", ours: (c) => plan(closePlan(c, { learned: "Rivers first.\n\nAnd quiet hours.", title: "Rivers first.", rule: "Ask which river.", writing: "Open with the river" })), theirs: spring("close", "--learned", "Rivers first.\n\nAnd quiet hours.", "--title", "Rivers first.", "--rule", "Ask which river.", "--writing", "Open with the river") },
  ]));
onExample("closing is undone whole, or not at all", async () => {
  const { files, campaigns } = await load();
  const p = closePlan(campaigns.find((c) => c.id === SPRING)!, { learned: "x", title: "", rule: "", writing: "y" });
  const after = play(files, p.ops);
  assert.deepEqual(play(after, undoWith(p.ops, files)), files);
  assert.throws(() => play({ ...after, "playbooks/outreach.md": "changed" }, undoWith(p.ops, files)), /changed it since/);
  assert.throws(() => closePlan(campaigns.find((c) => c.phase === "draft")!, { learned: "x", title: "", rule: "", writing: "" }), /nothing to close/);
});
onExample("the settings change only their lines, and not over somebody else", async () => {
  const { files, campaigns } = await load();
  const c = campaigns.find((x) => x.id === SPRING)!;
  const path = `${c.folder}/README.md`;
  files[path] = files[path].replace(/updated: .*/, "updated: 2027-03-08"); // so that the day changes too
  const v = { daily_limit: "9", days_off: "" };
  const after = opHeader(c, v, "").apply(files[path]);
  assert.equal(after.split("\n").filter((l, i) => l !== files[path].split("\n")[i]).length, 3);
  assert.equal(opHeader(c, v, "").apply(files[path].replace("second_after: 7", "second_after: 5")).includes("second_after: 5"), true);
  assert.throws(() => opHeader(c, v, "").apply(files[path].replace("daily_limit: 6", "daily_limit: 3")), /daily limit/);
  assert.equal(undoHeader(c, v, "").apply(after).replace(/updated: .*/, ""), files[path].replace(/updated: .*/, ""));
});
onExample("what is missing before it starts", async () => {
  for (const c of (await load()).campaigns.filter((x) => x.phase !== "running" && x.phase !== "finished")) {
    const say = pythonSays(["scripts/campaign.py", "show", c.id]).split("BEFORE IT STARTS\n")[1];
    assert.deepEqual(say.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).replace(/'/g, "")), notReady(c).map((l) => l.replace(/"/g, "")));
  }
});
onExample("a new campaign, empty and from another one", () =>
  compare([
    { what: "empty", ours: () => ({ ops: files(newFiles({ name: "chairs for schools", sender: "tom", segment: "schools", country: "Spain", zone: "Atlantic/Canary", language: "Spanish" })) }), theirs: [["new", "chairs for schools", "--sender", "tom", "--segment", "schools", "--country", "Spain", "--zone", "Atlantic/Canary", "--language", "Spanish"]] },
    { what: "with nothing said", ours: () => ({ ops: files(newFiles({ name: "Ñandú & co", sender: "bea" })) }), theirs: [["new", "Ñandú & co", "--sender", "bea"]] },
    { what: "from the spring one", ours: (c) => ({ ops: files(newFiles({ name: "Second try", sender: "manolo", from: c })) }), theirs: [["new", "Second try", "--sender", "manolo", "--from", SPRING]] },
  ]));
const files = (f: Record<string, string>) => Object.entries(f).map(([path, t]) => opNewFile(path, t, ""));

// What spreadsheets and other CRMs leave when they are copied or exported.
const LISTS: [string, string, string?, string?][] = [
  ["the names of an export", "Company Name,First Name,Last Name,Work Email,Country,Phone\nLough Grill,Ana,Brown,ANA@lough.example,Ireland,123\n\"Grill, Dupont\",Luc,Dupont,luc@dupont.example,France,\n"],
  ["semicolons", "organisation;full name;e-mail;why;source\nX;Y Z;y@x.example;Because;https://x.example\n", "irish-west"],
  ["tabs and a mark at the start", "\ufeffAccount\tContact\tEmail Address\r\nX\tY\ty@x.example\r\n\r\n", "arousa", "a list"],
  ["ours", "company,segment,reason,evidence,language,name,greeting,email,notes\nX,arousa,Because,C0001,Galician,Y Z,Don Y,y@x.example,a note\n"],
];
onExample("a pasted list becomes the rows that the script makes", () =>
  compare(LISTS.map(([what, list, segment = "", evidence = ""]) => ({
    what,
    ours: (c, w) => addPlan(c, rowsOf(c, list, segment, evidence), w),
    theirs: spring("add", ...(segment ? ["--segment", segment] : []), ...(evidence ? ["--evidence", evidence] : [])),
    input: list,
  }))));
const rowsOf = (c: Campaign, pasted: string, segment = "", evidence = "") => {
  const { heads, rows } = readList(pasted);
  const columns = namedColumns(heads);
  return rows.map((r) => newRow(c, Object.fromEntries(Object.entries(columns).map(([f, h]) => [f, r[heads.indexOf(h)]])), segment, evidence));
};
onExample("the preview says who cannot get it, also when the list has them twice", async () => {
  const { campaigns, world } = await load();
  const c = campaigns.find((x) => x.id === SPRING)!;
  const seen = previewOf(c, rowsOf(c, "company,email,segment\nNew one,new@one.example,arousa\nNew One,other@one.example,arousa\nHerve,herve@example.com,morbihan\nCarrow Grill,x@y.example,irish-west\n"), world);
  assert.deepEqual(seen.map((p) => p.stops.length > 0), [false, true, true, true]);
});
onExample("who of the CRM could get a message, and why not the others", async () => {
  const { campaigns, world } = await load();
  const c = campaigns.find((x) => x.id === SPRING)!;
  const say = pythonSays(["scripts/campaign.py", "find", SPRING]);
  const [good, bad] = say.split("\nCANNOT (");
  for (const p of world.crm.people.filter((x) => x.company_id)) {
    const why = cannot(c, fromCrm(c, world, p), world);
    assert.ok((why.length ? bad : good).includes(`- ${p.person_id} ${p.name}`), p.name);
    if (why.length) assert.ok(bad.replace(/['"]/g, "").includes(why.join(". ").replace(/['"]/g, "")), why.join(". "));
  }
});
onExample("somebody of the CRM goes in as the script puts them", () =>
  spoiled(async (dir) => {
    const { campaigns, world } = await load(dir);
    const c = campaigns.find((x) => x.id === SPRING)!;
    const free = world.crm.people.find((p) => p.company_id && p.email && !cannot(c, fromCrm(c, world, p), world).length);
    if (!free) return;
    const ours = addPlan(c, [fromCrm(c, world, free, "arousa")], world).ops[0].apply(text(c.queue, dir));
    python(["scripts/campaign.py", "add", SPRING, "--people", free.person_id, "--segment", "arousa"], "", dir);
    assert.equal(ours, text(c.queue, dir));
  }));
onExample("what came afterwards is what the script counts", async () => {
  const { campaigns, world } = await load();
  for (const c of campaigns) {
    const say = pythonSays(["scripts/campaign.py", "results", c.id]);
    assert.ok(say.includes(inNumbers(resultsOf(c))));
    const deals = afterwards(c, world);
    assert.equal(say.split("WHAT CAME AFTERWARDS\n")[1].split("\n").filter((l) => l.startsWith("- D")).join("\n"), deals.map((d) => `- ${d.deal.deal_id} ${d.deal.name}, ${where(d.deal.stage)}, ${d.end}, ${d.value}. From ${d.row.queue_id}`).join("\n"));
    assert.equal(say.split("WHAT WE EXPECTED\n")[1].split("\n\nWHAT CAME")[0], section(c.page, "What we expect") || "Nobody wrote it.");
  }
  assert.equal(afterwards(campaigns.find((c) => c.phase === "finished")!, world).length, 2);
});
onExample("every text of the example is kept as it went out", async () => {
  for (const c of (await load()).campaigns) {
    for (const r of c.rows) for (const w of wentOut(c, r)) assert.ok(w.kept, `${r.queue_id}-${w.step}`);
    const days = new Map<string, number>();
    for (const s of c.gone) days.set(s.date, (days.get(s.date) ?? 0) + 1);
    for (const [d, n] of days) assert.ok(n <= c.limit, `${c.id}, ${d}`);
    for (const r of c.rows) if (r.sent_at) assert.equal(c.gone.filter((s) => s.queue_id === r.queue_id).at(-1)!.date, r.sent_at, r.queue_id);
  }
});
onExample("the app refuses what the script refuses", async () => {
  const { campaigns, world } = await load();
  const c = campaigns.find((x) => x.id === SPRING)!;
  const row = (id: string) => c.rows.find((r) => r.queue_id === id)!;
  assert.throws(() => sentPlan(c, row("Q0048"), "2027-03-16"), /Nobody approved/);
  assert.ok(altered(c, row("Q0059")));
  assert.throws(() => sentPlan(c, row("Q0059"), "2027-03-16"), /new yes/);
  assert.throws(() => sentPlan(c, row("Q0046"), "2027-03-17"), /not come yet/);
  assert.throws(() => answerPlan(c, row("Q0048"), world, { outcome: "no", said: "x", date: "2027-03-16" }), /never wrote/);
  assert.throws(() => goingBack(c, row("Q0042"), "manolo", "x"), /nothing of it waits/);
  assert.throws(() => approval({ ...c, only: "bea" }, row("Q0048"), world, "manolo"), /only Bea/);
  assert.throws(() => neverPlan("herve@example.com", "x", "", "", world.never).ops[0].apply(text("crm/do-not-contact.csv")), /is there since/);
  assert.ok(isBlocked(check(c, row("Q0068"), world)));
});

onExample("a company that came from a campaign does not count as one that answers", async () => {
  const { world } = await load();
  const crm = world.crm;
  const from = crm.interactions.filter(ofCampaign);
  assert.ok(from.length > 0, "the example has first messages of campaigns in the CRM");
  const counted = new Set(contactedOf(crm, "2027-03-16").map((c) => c.company_id));
  for (const i of from) {
    const first = crm.interactions.filter((x) => x.company_id === i.company_id).sort((a, b) => a.date.localeCompare(b.date) || a.interaction_id.localeCompare(b.interaction_id))[0];
    if (ofCampaign(first)) assert.ok(!counted.has(i.company_id), i.company_id);
  }
});

onExample("the rows of the queues are found by name, by address and by id", async () => {
  const queued = (await load()).campaigns.flatMap((c) => c.rows.map((row) => ({ id: c.id, row })));
  assert.deepEqual(searchQueued(queued, "Lettermoyle").map((h) => h.href), ["#/app/campaign/2027-03-08-spring-menus?row=Q0047"]);
  assert.equal(searchQueued(queued, "q0047 flaherty").length, 1);
  assert.equal(searchQueued(queued, "ciara.flaherty@example.com").length, 1);
  assert.equal(searchQueued(queued, "").length, 0);
});

onExample("an address with a mistake does not get in from a list", async () => {
  const { campaigns, world } = await load();
  const c = campaigns.find((x) => x.id === SPRING)!;
  const row = { ...newRow(c, { company: "Chair House", email: "ana at chairs" }), segment: "irish-west" };
  assert.deepEqual(cannot(c, row, world), ["ana at chairs is not an address"]);
  assert.deepEqual(cannot(c, { ...row, email: "" }, world), ["no address"]);
});
