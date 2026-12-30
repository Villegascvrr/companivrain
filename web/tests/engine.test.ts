import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { configProblems, type Obj } from "../src/lib/brain/brainJson";
import { checksOf } from "../src/lib/tables/checks";
import { dealChange, withThen } from "../src/lib/crm/closing";
import { config, type FieldTable, parseConfig, setConfig } from "../src/lib/brain/config";
import { parseRows, type Row } from "../src/lib/tables/csv";
import { ExampleSource } from "../src/lib/brain/example";
import { FIELD_TABLES } from "../src/lib/brain/fields";
import { opAgain, opNotAgain, opSent, waitsToGo } from "../src/lib/crm/interactions";
import { mergeOf } from "../src/lib/tables/merge";
import { draftsOf } from "../src/lib/gtm/messages";
import { type Op, Saver } from "../src/lib/github/saver";
import { follow, staysOf, usualDays } from "../src/lib/crm/stageHistory";
import { COMPANIES, DEALS, FOLLOW_UPS, INTERACTIONS, PEOPLE, STAGE_HISTORY } from "../src/lib/tables/tables";
import { crmOf, onExample, python, pythonSays, root, text, useExample, withCopy } from "./brain";

// What the brain does by itself, in the app and in the scripts, which have to leave the same rows.
const DAY = "2027-03-16";
const apply = (ops: Op[], from: Record<string, string>) => ops.reduce((all, o) => ({ ...all, [o.path]: o.apply(all[o.path] ?? null) }), from);
const DEAL: Row = { deal_id: "D0001", company_id: "C0001", name: "Ten", stage: "talking", value_eur: "100", owner: "ana", their_move: "them", next_step: "", next_date: "", decision_maker: "", lost_reason: "", opened: "2027-01-01" };
const ON = { id: "ana", name: "Ana Ruiz" };
const STAGES = [
  { id: "lead", name: "Lead", needs: [] },
  { id: "talking", name: "Talking", needs: [], then: { what: "Call them", days: 2 } },
  { id: "quote", name: "Quote", needs: ["next_date"], then: { what: "Ask if they saw the price", days: 3, kind: "call" } },
  { id: "won", name: "Won", needs: [], closed: true, result: "won", then: { what: "Ask how it went", days: 30, kind: "call" } },
  { id: "lost", name: "Lost", needs: ["lost_reason"], closed: true, result: "lost" },
];
const ours = () => setConfig(parseConfig(JSON.stringify({ people: [ON], stages: STAGES, today: DAY })));
before(() => ours());

test("the stage says the next step, unless a person has said one that is still to come", () => {
  const to = (d: Row) => { const r = withThen({ ...DEAL, ...d, stage: "quote" }); return [r.next_step, r.next_date]; };
  assert.deepEqual(to({}), ["Ask if they saw the price", "2027-03-19"]);
  assert.deepEqual(to({ next_step: "Send it", next_date: DAY }), ["Ask if they saw the price", "2027-03-19"]);
  assert.deepEqual(to({ next_step: "Visit them", next_date: "2027-03-17" }), ["Visit them", "2027-03-17"]);
});

test("the app and crm.py move leave the same deal and the same task", async () => {
  await withCopy((dir) => {
    const c = JSON.parse(text("brain.json")) as { people: { id: string }[]; stages: object[] };
    writeFileSync(join(dir, "brain.json"), JSON.stringify({ ...c, people: [...c.people, ON], pipelines: undefined, stages: STAGES, retired: {}, today: DAY }));
    for (const [to, was] of [["quote", {}], ["quote", { next_step: "Visit them", next_date: "2027-03-20" }], ["won", { next_step: "Sign", next_date: DAY }]] as [string, Row][]) {
      ours();
      const d = { ...DEAL, ...was };
      const files = { [DEALS.path]: `${DEALS.cols.join(",")}\n${DEALS.cols.map((x) => d[x]).join(",")}\n`, [FOLLOW_UPS.path]: `${FOLLOW_UPS.cols.join(",")}\n` };
      for (const [path, t] of Object.entries(files)) writeFileSync(join(dir, path), t);
      python(["scripts/crm.py", "move", "D0001", to], "", dir);
      const moved = withThen({ ...d, stage: to });
      const app = apply(dealChange(d, Object.fromEntries(Object.entries(moved).filter(([k, v]) => v !== d[k]))).ops, files);
      for (const path of Object.keys(files)) assert.deepEqual(parseRows(app[path]), parseRows(text(path, dir)), `${to} ${path}`);
      assert.equal(parseRows(app[FOLLOW_UPS.path]).length, to === "won" ? 1 : 0);
    }
  });
});

test("taking back a deal that was won takes its task away", () => {
  const files = { [DEALS.path]: `${DEALS.cols.join(",")}\n${DEALS.cols.map((x) => DEAL[x]).join(",")}\n`, [FOLLOW_UPS.path]: `${FOLLOW_UPS.cols.join(",")}\n` };
  const c = dealChange(DEAL, { stage: "won" });
  const after = apply(c.undo, apply(c.ops, files));
  assert.equal(after[FOLLOW_UPS.path], files[FOLLOW_UPS.path]);
  assert.equal(parseRows(after[DEALS.path])[0].stage, "talking");
});

test("the app and validate.py say the same of a task that is badly written", async () => {
  const base = JSON.parse(text("brain.json")) as { pipelines: { stages: { id: string }[] }[] };
  const columns = Object.fromEntries(FIELD_TABLES.map((x) => [x.id, text(x.table.path).split("\n")[0].split(",")])) as Record<FieldTable, string[]>;
  await withCopy((dir) => {
    for (const then of ["call", { days: 3 }, { what: " ", days: 3 }, { what: "Call" }, { what: "Call", days: 1.5 }, { what: "Call", days: 400 }, { what: "Call", days: 3, kind: "smoke" }, { what: "Call", days: 3, kind: 7 }, { what: "Call", days: 0 }, null]) {
      const t = JSON.stringify({ ...base, pipelines: base.pipelines.map((p, j) => (j ? p : { ...p, stages: p.stages.map((s, i) => (i ? s : { ...s, then })) })) });
      writeFileSync(join(dir, "brain.json"), t);
      const theirs = pythonSays(["-c", "import sys; sys.path.insert(0, 'scripts'); import validate; print('\\n'.join(validate.configuration()))"], dir).split("\n").filter((l) => /the task that/.test(l));
      const mine = configProblems(JSON.parse(t) as Obj, columns).filter((p) => /the task that/.test(p));
      assert.deepEqual(mine, theirs, t.slice(0, 20) + JSON.stringify(then));
      assert.equal(mine.length, then === null || (typeof then === "object" && then.what === "Call" && then.days === 0) ? 0 : 1, JSON.stringify(then));
      assert.equal(!!parseConfig(t).stages[0].then, !!then && !mine.length || JSON.stringify(then).includes("smoke"));
    }
  });
  useExample();
  ours();
});

test("a change of stage is written in the same save, and only a change of stage", async () => {
  const start = `${DEALS.cols.join(",")}\n${DEALS.cols.map((x) => DEAL[x]).join(",")}\n`;
  const source = new ExampleSource({ [DEALS.path]: start }, () => "Somebody");
  const read = async (path: string) => source.textAt(await source.head(), path);
  const s = new Saver(source, "ana", read, async () => undefined, 1e6, undefined, follow("ana"));
  await s.enqueue(dealChange(DEAL, { next_step: "Ring", next_date: "2027-03-18" }).ops);
  assert.equal(s.overlay.get(STAGE_HISTORY.path), undefined);
  await s.enqueue(dealChange({ ...DEAL, next_step: "Ring", next_date: "2027-03-18" }, { stage: "quote" }).ops);
  assert.equal(s.overlay.get(STAGE_HISTORY.path), `${STAGE_HISTORY.cols.join(",")}\nM0001,${DAY},D0001,talking,quote,ana\n`);
  await s.flush();
  assert.equal((await source.commits(10)).length, 1);
  assert.equal(await read(STAGE_HISTORY.path), s.overlay.get(STAGE_HISTORY.path) ?? (await read(STAGE_HISTORY.path)));
});

test("how long a deal stays in a stage: only finished stays, no slips, and nothing with few deals", () => {
  const m = (n: number, date: string, deal_id: string, from: string, to: string): Row => ({ move_id: `M000${n}`, date, deal_id, from, to, by: "ana" });
  const deals = [DEAL, { ...DEAL, deal_id: "D0002", opened: "2027-02-01" }];
  const moves = [
    m(1, "2027-01-11", "D0001", "lead", "talking"), m(2, "2027-01-31", "D0001", "talking", "quote"),
    m(3, "2027-02-03", "D0002", "lead", "won"), m(4, "2027-02-03", "D0002", "won", "lead"), m(5, "2027-02-06", "D0002", "lead", "talking"),
    m(6, "2027-02-09", "D0009", "lead", "talking"),
  ];
  assert.deepEqual(staysOf(moves, deals), [{ deal: "D0001", stage: "lead", days: 10 }, { deal: "D0001", stage: "talking", days: 20 }, { deal: "D0002", stage: "lead", days: 5 }]);
  assert.deepEqual([...usualDays(moves, deals, 2)], [["lead", { days: 7.5, deals: 2 }]]);
  assert.equal(usualDays(moves, deals, 5).size, 0);
  // A gap in the history is not filled in: nobody knows when it came into the quote.
  assert.deepEqual(staysOf([m(1, "2027-01-11", "D0001", "lead", "talking"), m(2, "2027-02-11", "D0001", "quote", "won")], deals).map((s) => s.stage), ["lead"]);
  assert.equal(config().stages.length, 5);
  // Each pipeline has its own first stage, and a deal that was opened further on has a start that nobody wrote down.
  setConfig(parseConfig(JSON.stringify({ people: [ON], today: DAY, pipelines: [{ id: "sales", name: "Sales", stages: STAGES }, { id: "partners", name: "Partners", customers: false, stages: STAGES.map((s) => ({ ...s, id: `p_${s.id}` })) }] })));
  assert.deepEqual(staysOf([m(1, "2027-01-11", "D0001", "p_lead", "p_talking"), m(2, "2027-02-11", "D0002", "talking", "quote")], deals), [{ deal: "D0001", stage: "p_lead", days: 10 }]);
  ours();
});

test("two rows made into one are the same in the app and in crm.py merge", async () => {
  useExample();
  const crm = await crmOf();
  const pairs: [typeof COMPANIES, Row[]][] = [[COMPANIES, crm.companies], [PEOPLE, crm.people]];
  for (const [table, rows] of pairs) {
    const key = table.cols[0];
    // The company with a row in a table of your own too. That row follows it.
    const own = "tables/ageing_room.csv", inOwn = table === COMPANIES && existsSync(join(root, own)) ? parseRows(text(own)).find((r) => r.company_id)?.company_id : undefined;
    for (const [keep, drop] of [[rows[0], rows[1]], [rows.at(-1)!, rows[2]], [rows[1], rows.find((r) => r.company_id === inOwn)!]]) {
      if (!drop || keep === drop) continue;
      await withCopy((dir) => {
        const paths = ["crm/people.csv", "crm/deals.csv", "crm/interactions.csv", "crm/facts.csv", "crm/buyers.csv", "crm/follow-ups.csv", "crm/comments.csv", own, table.path].filter((p, i, all) => all.indexOf(p) === i && existsSync(join(root, p)));
        python(["scripts/crm.py", "merge", keep[key], drop[key], "--write"], "", dir);
        const app = apply(mergeOf(crm, table, keep, drop, {}, paths).ops, Object.fromEntries(paths.map((p) => [p, text(p)])));
        for (const p of paths) assert.deepEqual(parseRows(app[p]), parseRows(text(p, dir)), `${keep[key]} ${drop[key]} ${p}`);
        if (table === COMPANIES && drop[key] === inOwn) assert.ok(!text(own, dir).includes(drop[key]) && text(own, dir).includes(keep[key]), "the table of your own");
      });
    }
  }
  ours();
});

onExample("an old draft is not asked about, in the app and in crm.py, and is not a contact either", async () => {
  await withCopy(async (dir) => {
    useExample();
    const cols = [...INTERACTIONS.cols, "expired"];
    const row = (id: string, expired: string) => cols.map((c) => ({ interaction_id: id, date: "2027-03-01", company_id: "C0001", channel: "email", direction: "draft", summary: "Hello", by: "agent", expired })[c] ?? "").join(",");
    writeFileSync(join(dir, INTERACTIONS.path), `${cols.join(",")}\n${row("I0001", "")}\n${row("I0002", "2027-03-12")}\n`);
    const crm = await crmOf(dir);
    assert.deepEqual(draftsOf(crm, DAY).map((d) => d.row.interaction_id), ["I0001"]);
    const mine = checksOf(crm, DAY).map((c) => c.id).filter((id) => id.startsWith("I"));
    assert.deepEqual(mine, ["I0001"]);
    assert.equal(python(["scripts/crm.py", "check"], "", dir).match(/\(I\d+\)/g)?.join(), "(I0001)");
    const old = crm.interactions[1];
    const again = parseRows(opAgain(old).apply(text(INTERACTIONS.path, dir)))[1];
    assert.deepEqual([again.expired, again.date, waitsToGo(again)], ["", DAY, true]);
    assert.equal(opNotAgain(old).apply(opAgain(old).apply(text(INTERACTIONS.path, dir))), text(INTERACTIONS.path, dir));
    assert.equal(parseRows(opSent(old).apply(text(INTERACTIONS.path, dir)))[1].expired, "");
  });
  ours();
});
