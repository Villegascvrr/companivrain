import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseRows } from "../src/lib/tables/csv";
import { today } from "../src/lib/text/dates";
import { conditions, definitions, joined, LIMITS, marketOf, paidOn, opposite, readMarket, same, wrongMarket } from "../src/lib/gtm/market";
import { crmOf, onExample, python, root, text, useExample, withCopy } from "./brain";

// The app against scripts/market.py and scripts/facts.py, company by company and list by list.
const ASK = `
import json, sys
sys.path.insert(0, "scripts")
import market, facts
from common import records, SOURCES
w = market.World()
ids = lambda rows: [r["company_id"] for r in rows]
one = lambda f: f and [f["value"], f["sure"], f["source"], f["date"], f["id"], f["stale"], [r["value"] for r in f["against"]]]
places = lambda s: [[[r["source_id"], ids(m), b, n] for r, m, b, n in part] for part in market.places(w, s)]
rows, none, two = w.coverage()
models, like = market.alike(w)
groups = market.groups(w)
print(json.dumps({
  "one": {c["company_id"]: [w.tier(c), w.because(c), w.segments_of(c), [[x["id"], x["state"], x["why"], [one(p) for p in x["proof"]]] for x in w.judge(c)], [[r["id"] for r in w.missing(c)[0]], *w.missing(c)[1:]], [r["id"] for r in w.needed(c)], w.barred(c)] for c in w.companies},
  "queue": ids(w.queue()), "off": [c["company_id"] for c, _ in market.off(w)], "hanging": [d["deal_id"] for d in market.hanging(w)],
  "coverage": [[r["id"], r["companies"], r["maybe"], r["best"], r["touched"], r["answered"], r["open"], r["won"], r["money"]] for r in rows], "none": ids(none), "two": [[c["company_id"], y] for c, y in two],
  "next": [[x["company"]["company_id"], x["ask"], x["about"], x["why"]] for x in w.next()],
  "paid": sorted(w.limits),
  "plan": [[c["company_id"], p and p["person_id"], d["id"], way] for c, p, d, way, *_ in facts.plan(w, n=60)],
  "doubts": [[who, d["id"], one(f)] for who, _, _, d, f in w.doubts()],
  "check": [[x["id"], x["company_id"], x["kind"], x["text"]] for x in w.check()],
  "signals": [[c["company_id"], r["fact_id"], until, did] for c, s, r, until, did in market.signals(w)],
  "alike": [ids(models), [[c["company_id"], m["company_id"], both] for c, m, both in like]],
  "groups": {k: ids(v) for k, v in groups.items()},
  "places": {s: places(s) for s in ["", *w.by]},
  "writing": [[p["person_id"], [list(x) for x in w.before_writing(p["company_id"], p["person_id"], p["email"], s)]] for ps in w.people.values() for p in ps for s in ["", *list(w.by)[:2]]],
}))`;
const both = async (dir = root) => {
  useExample(dir);
  const theirs = JSON.parse(python(["-c", ASK], "", dir)) as Record<string, unknown>;
  const w = marketOf(await crmOf(dir), today());
  const ids = (rows: Record<string, string>[]) => rows.map((r) => r.company_id);
  const one = (f: ReturnType<typeof w.facts.now>) => f && [f.value, f.sure, f.source, f.date, f.id, f.stale, f.against.map((r) => r.value)];
  const cover = w.coverage();
  const like = w.alike();
  const people = new Map<string, Record<string, string>[]>();
  for (const p of w.tables.people) people.set(p.company_id, [...(people.get(p.company_id) ?? []), p]);
  const sources = parseRows(text("crm/sources.csv", dir));
  const ours = {
    one: Object.fromEntries(w.companies.map((c) => {
      const m = w.missing(c);
      return [c.company_id, [w.tier(c), w.because(c), w.segmentsOf(c), w.judge(c).map((x) => [x.id, x.state, x.why, x.proof.map(one)]), [m.gone.map((r) => r.id), m.want, m.have], w.needed(c).map((r) => r.id), w.barred(c)]];
    })),
    queue: ids(w.queue()), off: ids(w.off()), hanging: w.hanging().map((d) => d.deal_id),
    coverage: cover.rows.map((r) => [r.id, r.companies, r.maybe, r.best, r.touched, r.answered, r.open, r.won, r.money]), none: ids(cover.none), two: cover.two.map(([c, y]) => [c.company_id, y]),
    next: w.next().map((x) => [x.company.company_id, x.ask, x.about, x.why]),
    paid: [...paidOn(w.tables.limits)].sort(),
    plan: w.plan({ n: 60 }).map((x) => [x.company.company_id, x.person?.person_id ?? null, x.fact.id, x.way]),
    doubts: w.doubts().map((x) => [x.who, x.def.id, one(x.fact)]),
    check: w.check().map((x) => [x.id, x.company_id, x.kind, x.text]),
    signals: w.happened().map((x) => [x.company.company_id, x.row.fact_id, x.until, x.did]),
    alike: [ids(like.models), like.rows.map((x) => [x.company.company_id, x.model.company_id, x.both])],
    groups: Object.fromEntries(Object.entries(w.groups()).map(([k, v]) => [k, ids(v)])),
    places: Object.fromEntries(["", ...w.segment.keys()].map((s) => [s, Object.values(w.places(sources, s)).map((part) => part.map((x) => [x.row.source_id, ids(x.mine), x.best, x.won]))])),
    writing: [...people.values()].flat().flatMap((p) => ["", ...[...w.segment.keys()].slice(0, 2)].map((s) => [p.person_id, w.beforeWriting(p.company_id, p.person_id, p.email, s).map((x) => [x.level, x.text])])),
  };
  for (const k of Object.keys(theirs)) assert.deepEqual((ours as Record<string, unknown>)[k], theirs[k], k);
  return w;
};

onExample("the app and the scripts say the same about every company of the example", async () => {
  const w = await both();
  assert.ok(w.companies.some((c) => w.tier(c) === "A") && w.check().length > 0);
});

onExample("a paid service is on when limits.json gives it credits, and never when that cannot be read", () =>
  withCopy(async (dir) => {
    const on = [[{ id: "hunter", month: 50 }, { id: "apollo", month: 0 }], [{ id: "hunter", month: 1 }, { id: "apollo", month: 9 }], [{ id: "hunter", month: "9" }, { id: "apollo", month: 1.5 }], [{ id: "hunter", month: true }, { month: 3 }, "apollo", null]];
    const seen = [];
    for (const t of [...on.map((providers) => JSON.stringify({ providers })), "{", "", "[]", "{}", '{"providers": {}}', "null"]) {
      writeFileSync(join(dir, LIMITS), t);
      seen.push([...paidOn((await both(dir)).tables.limits)].join(" "));
    }
    assert.deepEqual(seen, ["hunter", "hunter apollo", ...Array(8).fill("")]);
  }));

// The same numbers each time.
const dice = (seed: number) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
onExample("and the same about a market where everything is written badly", () =>
  withCopy(async (dir) => {
    mkdirSync(dir, { recursive: true });
    const roll = dice(7);
    const pick = <T,>(xs: T[]) => xs[Math.floor(roll() * xs.length)];
    const crm = await crmOf(dir);
    const defs = [...definitions(readMarket(crm.market)!).values()];
    const values = ["8", "8 to 12", "1,200", "about 8", "Unknown", "yes", "no", "Hôtel, 8", "ten", "8.5", "", "κρέας", "size unknown", "?"];
    const lines = Array.from({ length: 700 }, (_, i) => {
      const d = pick(defs);
      const [c, p] = [pick(crm.companies), pick(crm.people)];
      const value = d.criterion ? pick(["yes", "no"]) : d.signals ? pick(d.signals) : pick(values);
      const sure = pick(["told", "seen", "published", "reported", "provider", "pattern", "inferred", "nothing", "accepted"]);
      const over = roll() < 0.1 ? `K${String(1000 + Math.floor(roll() * i)).padStart(4, "0")}` : "";
      return [`K${1000 + i}`, pick(["2027-03-15", "2027-03-01", "2027-01-20", "2026-02-01", "2024-05-05", "2027-05-01"]), d.of === "person" ? p.company_id : c.company_id, d.of === "person" ? p.person_id : "", d.id, `"${value}"`, sure, pick(["search", "website", "I0012", "crm", "Hunter"]), "", "tom", over].join(",");
    });
    writeFileSync(join(dir, "crm/facts.csv"), `${text("crm/facts.csv", dir).split("\n")[0]}\n${lines.join("\n")}\n`);
    const rows = text("crm/companies.csv", dir).trimEnd().split("\n");
    const tags = ["", "", "houses", "rooms;often", "no-houses", "houses;rooms"];
    writeFileSync(join(dir, "crm/companies.csv"), `${rows[0]},segments\n${rows.slice(1).map((r) => `${r},${pick(tags)}`).join("\n")}\n`);
    writeFileSync(join(dir, "crm/do-not-contact.csv"), `address,date,reason,source\n${crm.people.filter((p) => p.email).slice(0, 6).map((p) => `${p.email},2027-01-01,no,I0001`).join("\n")}\nexample.org,2027-01-01,no,I0002\n`);
    const w = await both(dir);
    assert.ok(w.doubts().length > 20);
  }));

test("rules are read, turned round and joined as the script does", () => {
  const rules = ["size >= 4", "region has Arousa|Vigo", "size empty", "size known", "size >= four", "size", "country = France; size <= 5", "country = Spain", "country != Spain", "size <= 8", "size >= 9", "size hasnt inn", "size known x"];
  const said = python(["-c", `
import json, sys
sys.path.insert(0, "scripts")
import market, facts
def t(f, *a):
    try: return f(*a)
    except ValueError as e: return "! " + str(e)
rules = json.loads(sys.stdin.read())
print(json.dumps([[t(market.conditions, r) for r in rules], [t(market.opposite, r) for r in rules], [t(market.joined, a, b) for a in rules for b in rules]]))`], JSON.stringify(rules));
  const t = <T,>(f: () => T) => {
    try {
      return f();
    } catch (e) {
      return `! ${(e as Error).message}`;
    }
  };
  assert.deepEqual([rules.map((r) => t(() => conditions(r))), rules.map((r) => t(() => opposite(r))), rules.flatMap((a) => rules.map((b) => t(() => joined(a, b))))], JSON.parse(said));
});

test("two values are the same in both, or in none", () => {
  const values = ["8", "8 to 12", "10", "1,200", "1200", "about 8", "Bar Peña", "bar pena", "", "-", "Κρέας", "κρεασ", "8.0", "size 8", "11", "https://www.bar.example.com/", "bar.example.com", "http://bar.example.com/menu", "https://"];
  const said = python(["-c", `
import json, sys
sys.path.insert(0, "scripts")
import facts
v = json.loads(sys.stdin.read())
print(json.dumps([[facts.same(a, b, n) for a in v for b in v] for n in (0, 20)]))`], JSON.stringify(values));
  assert.deepEqual([0, 20].map((n) => values.flatMap((a) => values.map((b) => same(a, b, n)))), JSON.parse(said));
});

onExample("what is wrong with the file, in the same words", () => {
  useExample();
  const good = JSON.parse(text("playbooks/market.json")) as Record<string, Record<string, unknown>[]>;
  const columns = text("crm/companies.csv").split("\n")[0].split(",").concat("segments");
  const spoil: ((d: typeof good) => unknown)[] = [
    () => 0, (d) => (d.criteria[0].kind = "maybe"), (d) => (d.criteria[0].read = "nights >> 3"), (d) => (d.criteria[1].id = d.criteria[0].id), (d) => (d.segments[0].rule = "colour = red"), (d) => (d.segments[0].by = "shape"),
    (d) => (d.tiers = d.tiers.slice(0, 2)), (d) => (d.facts[0].why = ""), (d) => (d.facts[0].from = ["linkedin"]), (d) => (d.segments[0].market = { n: 3 }), (d) => (d.criteria[2].name = ""), (d) => d.criteria.pop(),
    (d) => (d.criteria[0].read = "decides = yes"), (d) => ((d as Record<string, unknown>).facts = {}), (d) => (d.facts[0].id = "van"), (d) => (d.criteria[0].id = "9 lives"), (d) => (d.tiers[0].effort = "all"),
  ];
  const cases = spoil.map((s) => {
    const d = structuredClone(good);
    s(d);
    return d;
  });
  const said = python(["-c", `
import json, sys
sys.path.insert(0, "scripts")
import market
cases, columns = json.loads(sys.stdin.read())
print(json.dumps([market.wrong(d, columns) for d in cases]))`], JSON.stringify([cases, columns]));
  assert.deepEqual(cases.map((d) => wrongMarket(d as never, columns)), JSON.parse(said));
});
