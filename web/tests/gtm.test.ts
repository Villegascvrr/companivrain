import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { parseConfig, setConfig } from "../src/lib/brain/config";
import { aDay, arithmeticOf, betsOf, type Brain, brainOf, beachheadOf, customersOf, FILES, goalIn, inWords, judgedOf, mapOf, measure, NUMBERS, numbersOf, sentOf, tableOf } from "../src/lib/gtm/gtm";
import { isOpenDeal, salesOf } from "../src/lib/crm/deals";
import { onExample, python, root, text, useExample, withCopy } from "./brain";

// The screen "Go to market" counts the same as scripts/gtm.py.
const here = (dir = root): Brain => {
  const folder = join(dir, "campaigns");
  const queues = (existsSync(folder) ? readdirSync(folder) : []).map((n) => `campaigns/${n}/queue.csv`).filter((p) => existsSync(join(dir, p))).sort();
  // The screen reads these files and no other, so one that is not in the list is a hole on the screen.
  return brainOf((p) => ([...FILES, ...queues, ...queues.map(sentOf)].includes(p) && existsSync(join(dir, p)) ? text(p, dir) : ""), queues);
};
const says = (what: string, dir = root) => JSON.parse(python(["scripts/gtm.py", what, "--json"], "", dir)) as unknown;
const near = (a: unknown, b: unknown): void => {
  if (typeof a === "number" && typeof b === "number") assert.ok(Math.abs(a - b) < 1e-9, `${a} and ${b}`);
  else if (a && b && typeof a === "object" && typeof b === "object") {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
    for (const k of Object.keys(a)) near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
  } else assert.deepEqual(a, b);
};
const alike = (dir: string) => {
  const b = here(dir);
  near(arithmeticOf(b), says("goal", dir));
  near(numbersOf(b), says("numbers", dir));
  near(betsOf(b), says("bets", dir));
  near(mapOf(b), says("map", dir));
};
const copy = (work: (dir: string) => void) => withCopy((dir) => {
  for (const p of ["campaigns", "context", "goals.md"]) cpSync(join(root, p), join(dir, p), { recursive: true });
  work(dir);
});

beforeEach(() => useExample());

onExample("the goal, the numbers, the bets and the map are the ones of the script", () => alike(root));

// Today is 2027-03-16 and a silence is a silence after 14 days, so the first message has to be from the 2nd or before. The same rule for
// the ones who answered and for the ones who did not: with only the quick answers of this week, any campaign would look good.
const COLD: [status: string, outcome: string, first: string, last: string, counts: "yes" | "recent" | "no"][] = [
  ["replied", "interested", "2027-03-10", "2027-03-10", "recent"], // answered at once, and the others of that day have had no time
  ["sent", "", "2027-03-10", "2027-03-10", "recent"],
  ["sent", "", "2027-03-02", "2027-03-02", "yes"], // the last day that counts
  ["replied", "no", "2027-03-03", "2027-03-03", "recent"],
  ["approved", "", "2027-02-25", "2027-02-25", "yes"], // the second one is approved and has not gone
  ["sent", "", "2027-02-25", "2027-03-09", "yes"], // two messages and silence: it counts from the first one
  ["replied", "interested", "2027-02-25", "2027-03-09", "yes"], // and so does an answer to the second
  ["replied", "not-now", "", "2027-02-01", "yes"], // it went out before anybody kept the texts
  ["bounced", "", "2027-02-01", "2027-02-01", "no"],
  ["proposed", "", "", "", "no"],
];
onExample("a first message counts when it has had time to be answered, answered or not, in the script, the app and the tests of a change", () => copy((dir) => {
  const head = text("campaigns/2026-11-16-first-winter/queue.csv").split("\n", 1)[0], cells = head.split(",");
  const at = (r: Record<string, string>) => cells.map((k) => r[k] ?? "").join(",");
  const queue = COLD.map(([status, outcome, , sent_at], i) => at({ queue_id: `Q000${i}`, company: `X${i}`, segment: "s", variant: "v", status, outcome, sent_at }));
  const sent = COLD.flatMap(([, , first, last], i) => [...new Set([first, last])].filter((d) => first && d).map((d, n) => `Q000${i}-${n + 1},Q000${i},${n + 1},${d},manolo,x@example.com,s,t`));
  rmSync(join(dir, "campaigns"), { recursive: true });
  mkdirSync(join(dir, "campaigns/x"), { recursive: true });
  writeFileSync(join(dir, "campaigns/x/queue.csv"), [head, ...queue, ""].join("\n"));
  writeFileSync(join(dir, "campaigns/x/sent.csv"), ["sent_id,queue_id,step,date,by,address,subject,text", ...sent, ""].join("\n"));
  const counted = COLD.filter((c) => c[4] === "yes"), recent = COLD.filter((c) => c[4] === "recent").length;
  const want = { arrived: counted.length, answered: counted.filter((c) => c[0] === "replied").length, interested: counted.filter((c) => c[1] === "interested").length, recent };
  assert.deepEqual(want, { arrived: 5, answered: 2, interested: 1, recent: 3 });
  const only = (x: object) => Object.fromEntries(Object.keys(want).map((k) => [k, (x as Record<string, unknown>)[k]]));
  assert.deepEqual(only(arithmeticOf(here(dir))!), want);
  assert.deepEqual(only(says("goal", dir) as object), want);
  alike(dir);
  const group = JSON.parse(python(["-c", "import json, sys; sys.path.insert(0, 'scripts'); import experiments; print(json.dumps(experiments.counted('campaign=x variant=v', 'answered')))"], "", dir)) as unknown;
  assert.deepEqual(group, { k: want.answered, n: want.arrived, young: recent, mix: { s: 8 } });
}));

// Two numbers of open deals in one page look like a mistake, so the smaller one says which it leaves out.
onExample("the open deals of the goal and the ones of the first stage are all the open ones", () => {
  const b = here(), x = arithmeticOf(b)!;
  const all = salesOf(b.deals).filter(isOpenDeal).length;
  assert.ok(x.first > 0);
  assert.equal(x.open + x.first, all);
  assert.ok(mapOf(b).find((s) => s.id === "deal")!.now.startsWith(`${all} open deals`));
  assert.match(python(["scripts/gtm.py", "goal"]), new RegExp(`NOW    ${x.open} open deals .*The other ${x.first} of the ${all} open are only in Contacted`));
});

// One truth for who fits: the first step says what "Who we sell to" says, in the script and in the app, and not what a cell says.
onExample("how many fit is the same in the map, in who we sell to and in the script", () => copy((dir) => {
  const counts = (d: string) => JSON.parse(python(["-c", "import json, sys; sys.path.insert(0, 'scripts'); import market; print(json.dumps(market.best(market.World())))"], "", d)) as [number, number];
  const who = (d: string) => {
    const b = here(d), { best, buyers } = b.world.best();
    assert.deepEqual([best, buyers], counts(d));
    const now = mapOf(b)[0].now;
    assert.ok(now.startsWith(`${best} of the ${buyers} compan`), now);
    assert.equal(now, (says("map", d) as { now: string }[])[0].now);
    return now;
  };
  const group = (d: string) => {
    const [inside, all, value, of] = JSON.parse(python(["-c", "import json, sys; sys.path.insert(0, 'scripts'); import gtm; print(json.dumps(gtm.beachhead()))"], "", d)) as number[];
    assert.deepEqual(beachheadOf(here(d)), { inside, all, value, of });
    return inside;
  };
  // A bet that chooses by the fit goes by the evidence too.
  const won = (d: string) => {
    const rule = "opened fit=A since 2026-01-01 >= 1";
    const said = JSON.parse(python(["-c", `import json, sys; sys.path.insert(0, 'scripts'); import gtm; print(json.dumps(gtm.measure("${rule}", "2026-01-01", "2027-03-16")))`], "", d)) as [number, boolean];
    assert.deepEqual(measure(here(d), rule, "2026-01-01", "2027-03-16"), said);
    return said[0];
  };
  const before = [who(dir), group(dir), won(dir)];
  const cells = text("crm/companies.csv").replaceAll(",B,", ",A,"); // the cell says A of everybody who is a B
  assert.notEqual(cells, text("crm/companies.csv"));
  writeFileSync(join(dir, "crm/companies.csv"), cells);
  assert.deepEqual([who(dir), group(dir), won(dir)], before);
  // Without a profile nobody can say who fits, so the step says what is missing and no number.
  writeFileSync(join(dir, "playbooks/market.json"), text("blank/playbooks/market.json"));
  assert.equal(mapOf(here(dir))[0].now, "");
  assert.notEqual(mapOf(here(dir))[0].state, "there");
  assert.ok(group(dir) > Number(before[1]), "without a profile, the cell is all there is");
  alike(dir);
}));

onExample("the deals that hang on one person are the same ones in both pages", () => {
  const b = here();
  const hanging = b.world.hanging();
  assert.ok(hanging.length > 0 && hanging.every((d) => new Set(b.log.filter((i) => i.company_id === d.company_id && ["in", "both"].includes(i.direction) && i.person_id).map((i) => i.person_id)).size < 2));
  assert.ok(numbersOf(b).alone.says.startsWith(`${hanging.length} of `));
  assert.match(python(["scripts/market.py"]), new RegExp(`Deals that hang on one person: ${hanging.length},`));
});

// Each pipeline by its own steps. The day that a partner says yes and a customer renews, nobody has one customer more.
onExample("a partner who says yes is never a customer, and a renewal is not one more", () => copy((dir) => {
  const py = (code: string) => JSON.parse(python(["-c", `import json, sys; sys.path.insert(0, 'scripts'); ${code}`], "", dir)) as unknown;
  const count = () => {
    const b = here(dir);
    const ids = customersOf(b).map(([c]) => c.company_id);
    assert.deepEqual(ids, py("import accounts; print(json.dumps([c['company_id'] for c, _ in accounts.customers()]))"));
    assert.deepEqual(b.companies.filter((c) => b.world.bought(c)).map((c) => c.company_id), py("import market; w = market.World(); print(json.dumps([c['company_id'] for c in w.companies if w.bought(c)]))"));
    assert.deepEqual([...ids].sort(), b.companies.filter((c) => b.world.bought(c)).map((c) => c.company_id));
    const n = numbersOf(b);
    return { ids, now: goalIn(b)!.now, won: arithmeticOf(b)!.won, open: arithmeticOf(b)!.open, rate: n.win_rate.says, value: n.value.says, start: mapOf(b).find((s) => s.id === "start")!.now, judged: judgedOf(b.forecasts, b.deals, "2027-03-16").length };
  };
  const before = count();
  assert.equal(before.ids.length, 4);
  const was = text("crm/deals.csv");
  const close = (rows: string, id: string, from: string, to: string) => {
    const line = rows.split("\n").find((l) => l.startsWith(`${id},`))!;
    assert.ok(line.includes(`,${from},`) && /,,,,(partners|expansion)$/.test(line), line);
    return rows.replace(line, line.replace(`,${from},`, `,${to},`).replace(/,,,,(\w+)$/, ",2027-03-15,,,$1"));
  };
  writeFileSync(join(dir, "crm/deals.csv"), close(close(was, "D0003", "terms", "active"), "D0025", "review", "renewed"));
  writeFileSync(join(dir, "crm/forecasts.csv"), `${text("crm/forecasts.csv").trimEnd()}\nJ0900,2027-02-01,2027-03-15,D0003,could,14560,the price is not on the table yet,manolo\n`);
  assert.deepEqual(count(), before);
  alike(dir);
  assert.match(python(["scripts/forecast.py", "score"], "", dir), new RegExp(`, ${before.judged} deals in`));
  assert.ok(!python(["scripts/accounts.py"], "", dir).includes("Penfoul"));
  // A bet can be about any pipeline, and it counts the deals of that one.
  for (const [rule, n] of [["reached active >= 1", 1], ["reached terms >= 1", 2], ["reached renewed >= 1", 1], ["reached won since 2027-03-01 >= 1", 0]] as const) {
    assert.equal(measure(here(dir), rule, "2026-01-01", "2027-03-16")?.[0], n, rule);
    assert.deepEqual(measure(here(dir), rule, "2026-01-01", "2027-03-16"), py(`import gtm; print(json.dumps(gtm.measure("${rule}", "2026-01-01", "2027-03-16")))`), rule);
  }
}));

onExample("and also with a brain that has nearly nothing", () => copy((dir) => {
  for (const p of ["crm/deals.csv", "crm/interactions.csv", "money/expenses.csv", "crm/buyers.csv", "crm/sources.csv"]) writeFileSync(join(dir, p), `${text(p).split("\n")[0]}\n`);
  writeFileSync(join(dir, "goals.md"), "---\ntitle: Goals\n---\n\n## The goal\n\nUnknown.\n");
  for (const p of ["plan", "positioning", "growth", "negotiation", "inbound"]) writeFileSync(join(dir, `playbooks/${p}.md`), text(`blank/playbooks/${p}.md`));
  alike(dir);
  const b = here(dir);
  assert.equal(arithmeticOf(b), null);
  assert.ok(mapOf(b).some((s) => s.state === "missing"));
}));

onExample("and with one that is badly written", () => copy((dir) => {
  writeFileSync(join(dir, "goals.md"), "## Goal\n\n**1,200 boxes a month by June. Today: 4**\n");
  writeFileSync(join(dir, "crm/deals.csv"), text("crm/deals.csv").replace(/,2027-0\d-\d\d((?:,[^,\n]*){4})\n/g, ",soon$1\n"));
  writeFileSync(join(dir, "playbooks/plan.md"), [
    "---", "beachhead: colour=red", "---", "", "## The bets", "", "| Bet | Starts | Right if | Stop if | By | Owner |", "|---|---|---|---|---|---|",
    "| No day | | `opened >= 1` | `lost >= 1` | 2027-04-01 | |", "| No rule | 2027-01-01 | they like us | | 2027-04-01 | |", "| Unknown stage | 2027-01-01 | `reached moon >= 1` | | 2027-04-01 | |",
    "| Later | 2027-04-01 | `opened >= 1` | `lost >= 1` | 2027-05-01 | |", "| Money | 2026-01-01 | `spent category=travel|meat <= 5` | `spent >= 90000` | 2027-04-01 | |",
    "| Two countries | 2026-01-01 | `opened country=France since 2026-10-01 >= 3` | `lost source=Lorient >= 9` | 2027-05-01 | manolo |", "| Short", ""].join("\n"));
  writeFileSync(join(dir, "crm/interactions.csv"), `${text("crm/interactions.csv")}I9001,2027-13-40,C0001,,email,in,A day that does not exist,manolo\n`);
  alike(dir);
  assert.equal(beachheadOf(here(dir)), null);
}));

test("a day is found in a sentence", () => {
  for (const [t, d] of [["10 by 2027-06-30", "2027-06-30"], ["10 by 30 June", "2027-06-30"], ["by June 30th, 2028", "2028-06-30"], ["by December", "2027-12-31"], ["by 5 January", "2028-01-05"], ["soon", null]] as const) assert.equal(aDay(t, "2027-01-20"), d, t);
});

test("a title with no table is passed over", () => {
  assert.deepEqual(tableOf("# Why us, in one page\n\nText.\n\n## Why us\n\n| A | B |\n|---|---|\n| 1 | a \\| b |\n", "why us"), [["1", "a | b"]]);
});

test("a rule that nobody can count is not a rule", () => {
  setConfig(parseConfig(JSON.stringify({ company: "A", stages: [{ id: "a", name: "A", needs: [] }] })));
  const b = brainOf(() => "", []);
  assert.equal(measure(b, "opened colour=red >= 1", "2027-01-01", "2027-02-01"), null);
  assert.deepEqual(measure(b, "opened <= 1", "2027-01-01", "2027-02-01"), [0, true]);
  assert.deepEqual(Object.keys(numbersOf(b)).sort(), NUMBERS.map((n) => n.id).sort());
});

onExample("how right the forecasts were is what the script says", () => {
  const b = here(), said = python(["scripts/forecast.py", "score"]);
  const judged = judgedOf(b.forecasts, b.deals, "2027-03-16");
  assert.match(said, new RegExp(`, ${judged.length} deals in`));
  for (const call of ["in", "could", "out"]) {
    const those = judged.filter((j) => j.row.call === call);
    assert.ok(said.includes(`- ${call}: ${those.filter((j) => j.came === "won").length} of ${those.length} were won`), call);
  }
});

test("a rule is said in words, and what is not a rule stays as it is", () => {
  assert.equal(inWords("lost country=France >= 2"), "2 or more deals lost, France");
  assert.equal(inWords("spent category=travel|meat <= 500 "), "500 or fewer spent, travel or meat");
  assert.equal(inWords("They ask us to stop"), "They ask us to stop");
});

onExample("with a second pipeline, its deals are no new customers", () => copy((dir) => {
  const first = text("crm/deals.csv").split("\n")[0].split(",");
  const again = (id: string, stage: string) => first.map((c) => ({ deal_id: id, company_id: "C0005", name: "Again", stage, value_eur: "9000", owner: "manolo", opened: "2027-01-10", closed: stage === "renewed" ? "2027-03-01" : "" })[c] ?? "").join(",");
  writeFileSync(join(dir, "crm/deals.csv"), `${text("crm/deals.csv")}${again("D9001", "renewed")}\n${again("D9002", "review")}\n`);
  const before = python(["scripts/gtm.py", "goal"]);
  assert.equal(python(["scripts/gtm.py", "goal"], "", dir), before);
  assert.ok(!python(["scripts/forecast.py"], "", dir).includes("D9002"));
  alike(dir);
}));
