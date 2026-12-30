import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { openConfig } from "../src/lib/brain/brainFile";
import { config, fieldsOf, type Person, setConfig } from "../src/lib/brain/config";
import { loadCrm } from "../src/lib/crm/crm";
import { wrongWithDeal } from "../src/lib/crm/deals";
import { cut } from "../src/lib/docs/docs";
import { GitHubSource } from "../src/lib/github/github";
import { blocks, guard, NOT_CHECKED, parseRules } from "../src/lib/gtm/guard";
import { NOT_YET, passes } from "../src/lib/gtm/guardRules";
import { marketOf } from "../src/lib/gtm/market";
import { type Op, Saver } from "../src/lib/github/saver";
import { type Session, whatStays } from "../src/lib/github/session";
import { fieldListOf, hiddenOf, isUsedPerson, planOf, retiredOf, slug, stagesOf } from "../src/lib/brain/settings";
import { COMPANIES } from "../src/lib/tables/tables";
import { idFrom } from "../src/lib/brain/tools";
import { tourOf } from "../src/lib/screen/tour";
import { forgetTrouble, troubles } from "../src/lib/github/trouble";
import { folderOf } from "../src/site/brain";
import { slug as campaignSlug, newId } from "../src/screens/work/campaignLists";
import { crmOf, onExample, pythonAnswers, text, useExample, withCopy } from "./brain";
import { fakeGitHub } from "./fakeGithub";

// What is not as the app expects it: a value of another kind, a table that somebody broke, a file that does not arrive, a main
// that does not take what is saved. tests/test_odd.py does the same with the scripts.

const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout };
afterEach(() => { Object.assign(globalThis, real); forgetTrouble(); });

// ---------- Settings ----------
onExample("every person of the example can be opened, and one is used if any row names them", () => {
  useExample();
  return crmOf().then((from) => {
    const crm = { ...from, subscriptions: [], expenses: [], views: [] };
    for (const p of config().people) assert.equal(typeof isUsedPerson({ ...crm }, p.id), "boolean", p.id);
    assert.equal(isUsedPerson({ ...crm }, "manolo"), true);
    assert.equal(isUsedPerson({ ...crm }, "nobody"), false);
    // Only a table that the company made names them.
    const only = { market: "x", limits: "{}", companies: [], own: { samples: [{ row_id: "SA0001", owner: "ana" }] } } as unknown as Parameters<typeof isUsedPerson>[0];
    assert.equal(isUsedPerson(only, "ana"), true);
    assert.equal(isUsedPerson(only, "tom"), false);
  });
});

test("a brain.json with a value of another kind opens, and what cannot be a list is none", async () => {
  const base = JSON.parse(text("brain.json")) as Record<string, unknown>;
  const odd = [null, "text", 7, true, {}, [], [null], ["text"], [7], [{}], { a: "b" }, { a: [1] }];
  const keys = [...new Set([...Object.keys(base), "fields", "retired", "sidebar", "channels", "kinds", "fits", "lost_reasons", "expense_categories", "campaigns", "saving", "mail", "gtm", "routines", "stages"])];
  const rows = { deals: [], companies: [], people: [], interactions: [], followUps: [], subscriptions: [], expenses: [], views: [] };
  for (const key of keys)
    for (const value of odd) {
      const raw = { ...base, [key]: value } as Parameters<typeof stagesOf>[0];
      const what = `${key}: ${JSON.stringify(value)}`;
      try {
        setConfig(openConfig(JSON.stringify(raw)));
      } catch (e) {
        assert.match((e as Error).message, /brain\.json/, what); // refused with its name
        continue;
      }
      const c = config();
      for (const x of [c.people, c.stages, c.pipelines, c.channels, c.kinds, c.fits, c.lost_reasons, c.expense_categories, c.company_types ?? [], c.tables ?? [], c.sidebar?.hidden ?? [], c.retired?.stages ?? [], fieldsOf("deals")]) assert.ok(Array.isArray(x), what);
      for (const p of c.people as Person[]) assert.ok(typeof p === "object" && p, what);
      for (const f of [stagesOf, retiredOf, hiddenOf, (r: typeof raw) => fieldListOf(r, "deals")]) assert.ok(Array.isArray(f(raw)), what);
      // And another value can be changed in Settings, or it is said what is wrong first.
      const planned = planOf({ config: raw }, { config: { ...raw, quiet_days: 21 } }, { rows, columns: { companies: [], people: [], deals: [] }, day: "2027-03-16", me: "manolo", has: () => false });
      assert.ok(key === "quiet_days" || planned.says.length || planned.wrong.length, what);
      assert.ok(await loadCrm(async () => "", () => false, []), what);
    }
  useExample();
});

// ---------- The rules for messages ----------
const BAD = "I hope this email finds you well. Our price is 1 euro, I guarantee it!";
test("a message that nobody has checked never passes", () => {
  for (const [file, how] of [["", "are not there"], ["  \n", "are not there"], ["[{,}]", "cannot be read"], ['{"id": 1}', "cannot be read"], ['[{"id":"x","level":"block","pattern":"("}]', "cannot be read"]]) {
    const found = guard(BAD, "email", parseRules(file));
    assert.deepEqual(found.map((p) => p.id), [NOT_CHECKED], file);
    assert.ok(blocks(found) && found[0].found.includes(how), file);
    assert.equal(passes(BAD, () => found, found), false);
  }
  const waiting = NOT_YET(BAD, "email");
  assert.ok(blocks(waiting));
  assert.equal(passes(BAD, null, []), false, "the rules have not arrived");
  assert.equal(passes("Hello", () => [], []), true);
  assert.ok(!parseRules(text("playbooks/guard.json")).some((r) => r.id === NOT_CHECKED));
});

onExample("with who we sell to unread, no campaign message can be approved as if it had been looked at", async () => {
  useExample();
  const crm = await crmOf();
  const p = crm.people.find((x) => x.email)!;
  const ask = (market: string) => marketOf({ ...crm, market }, "2027-03-16").beforeWriting(p.company_id, p.person_id, p.email);
  assert.ok(ask("{,").some((x) => x.level === "block" && x.text.includes("market.json cannot be read")));
  assert.ok(!ask(crm.market).some((x) => x.text.includes("cannot be read")));
});

// ---------- A table that somebody broke ----------
test("a table without its ids is named, and nothing takes its place", async () => {
  const files: Record<string, string> = { "crm/companies.csv": "name,type\nOne,bar\n" };
  const load = () => loadCrm(async (p) => files[p], (p) => p in files, []);
  await assert.rejects(load(), /crm\/companies\.csv has no column company_id/);
  assert.deepEqual(troubles().map((t) => [t.path, t.damaged]), [["crm/companies.csv", true]]);
  files["crm/companies.csv"] = `${COMPANIES.cols.join(",")}\nC0001,"One\n`;
  await assert.rejects(load(), /quote that is not closed/);
  // With another column missing, the rest is shown and it is said.
  files["crm/companies.csv"] = "company_id,name\nC0001,One\n";
  assert.equal((await load()).companies[0].notes, "");
  assert.match(troubles()[0].why, /^has no column .*notes\.$/);
  files["crm/companies.csv"] = `${COMPANIES.cols.join(",")}\nC0001,One\n`;
  await load();
  assert.deepEqual(troubles(), [], "it is right again");
});

// ---------- Names ----------
test("a very long name gives an id that every computer can write", () => {
  const long = "A very long name ".repeat(20);
  for (const [what, id] of [["table", slug(long)], ["campaign", newId(long)], ["tool", idFrom(long)], ["folder", folderOf(long)]] as const) assert.ok(id.length <= 80 && !/[-_]$/.test(id), `${what}: ${id}`);
  assert.equal(cut("short"), "short");
});
test("the ids are the ones that the scripts give", () =>
  withCopy((dir) => {
    for (const name of ["A very long name ".repeat(20), "春季拜访", "Spring visits", "Año nuevo"]) {
      const said = pythonAnswers(["-c", 'import sys; sys.path.insert(0, "scripts"); import campaign, settings; print(campaign.slug(sys.argv[1]) + "|" + settings.slug(sys.argv[1]))', name], dir).trim();
      assert.equal(`${campaignSlug(name)}|${slug(name)}`, said, name.slice(0, 20));
    }
  }));
test("a campaign with a name in another alphabet has an id", () => {
  const first = newId("春季拜访");
  assert.match(first, /^\d{4}-\d\d-\d\d-campaign$/);
  assert.equal(newId("春季拜访", [first]), `${first}-2`);
  assert.equal(newId("Весна", [first, `${first}-2`]), `${first}-3`);
  assert.equal(newId("Spring", [newId("Spring")]), newId("Spring"), "one with letters is not given another name in silence");
});

onExample("a value with more digits than a number holds is refused", () => {
  useExample();
  const deal = { deal_id: "D9999", company_id: "C0001", name: "Chops", stage: config().stages[0].id, owner: "manolo", value_eur: "1".repeat(20), their_move: "us" };
  assert.match(wrongWithDeal(deal)!, /15 digits/);
  assert.doesNotMatch(wrongWithDeal({ ...deal, value_eur: "1234.50" }) ?? "", /digits/);
});

// ---------- The example ----------
onExample("only the example of the page says that what changes comes back", async () => {
  useExample();
  const mine: Session = { kind: "github", person: "manolo", repo: "acme/brain", token: "x", login: "manolo", expires: null, remember: false };
  assert.match(whatStays({ kind: "example", person: "" }), /comes back when you reload/);
  assert.equal(whatStays(mine), "What you change is saved in acme/brain, and everybody there sees it.");
  const crm = await crmOf();
  assert.ok(tourOf(crm, "manolo", whatStays(mine)).d.includes("is saved in acme/brain"));
  assert.ok(!tourOf(crm, "manolo", whatStays(null)).d.includes("is saved in"));
});

onExample("the page of a company always explains a fit that is not the one that is written", async () => {
  useExample();
  const crm = await crmOf();
  const world = marketOf(crm, "2027-03-16");
  let kept = 0;
  for (const c of crm.companies) {
    const tier = world.tier(c);
    const said = world.differs(c);
    assert.equal(!!said, !!tier && tier !== c.fit, `${c.company_id} ${c.name}`);
    if (!said) continue;
    assert.ok(said.text.includes(`written as ${c.fit || "nothing"}`) && said.text.includes(`points to ${tier}`), said.text);
    assert.equal(said.change, !world.bought(c) && !world.over(c), c.name);
    if (!said.change) kept++, assert.match(said.text, /so it stays as it is written/);
  }
  assert.ok(kept > 0);
  assert.match(world.differs(crm.companies.find((c) => c.name === "Asador Rande")!)!.text, /written as A, and what we know points to B\. They are a customer/);
});

// ---------- A main that is protected ----------
const FILES = { "brain.json": "{}", "a.md": "one\n" };
const set = (from: string, to: string): Op => ({ path: "a.md", label: `${from} to ${to}`, apply: (t) => t!.replace(from, to) });
const onGitHub = () => {
  const github = fakeGitHub(FILES);
  // GitHub needs a moment, and here nobody waits for it.
  Object.assign(globalThis, { fetch: github.fetcher, setTimeout: ((f: () => void, ms = 0) => { const t = real.setTimeout(f, ms >= 1000 && ms < 10_000 ? 0 : ms); if (ms >= 10_000) t.unref(); return t; }) as typeof setTimeout });
  const source = new GitHubSource("acme/brain", "manolo");
  const saver = new Saver(source, "manolo", async (p) => (await source.textAt(await source.head(), p)) ?? "", async () => undefined, 1e6);
  return { github, source, saver, now: () => github.blobs.get(github.treeAt("main")!.get("a.md")!), left: () => [...github.refs.keys()] };
};

test("with main protected, what is saved goes in with a pull request and leaves no branch", async () => {
  for (const ways of [["merge", "squash", "rebase"], ["squash"], ["rebase"]]) {
    const { github, saver, now, left } = onGitHub();
    Object.assign(github.main, { rule: "pull request", ways, waits: 1 });
    await saver.enqueue(set("one", "two"));
    await saver.flush();
    assert.equal(saver.state.kind, "saved", ways.join());
    assert.equal(now(), "two\n");
    assert.deepEqual([github.pulls.length, github.pulls[0].title], [1, "Web (manolo): one to two"]);
    assert.deepEqual(left(), ["main"]);
  }
});

test("if the token cannot, or somebody has to approve, it says that and not that others are saving", async () => {
  for (const [how, says] of [[{ rule: "pull request", pulls: false }, /Main is protected on GitHub, and this token cannot open a pull request.*Contents and Pull requests in Read and write/], [{ rule: "approval" }, /Main is protected on GitHub, and does not let this in by itself\. .*At least 1 approving review.*bypass list/s]] as const) {
    const { github, saver, now, left } = onGitHub();
    Object.assign(github.main, how);
    await saver.enqueue(set("one", "two"));
    await saver.flush();
    const state = saver.state as { kind: string; msg: string };
    assert.equal(state.kind, "error");
    assert.match(state.msg, says);
    assert.match(state.msg, /What is waiting is kept in this browser\.$/);
    assert.doesNotMatch(state.msg, /Others are saving/);
    assert.equal(now(), "one\n");
    assert.deepEqual(left(), ["main"], "no branch stays behind");
    // It does not ask again by itself, and it does when the person says so and it is put right.
    const n = github.asked.filter((a) => a.path.endsWith("/pulls")).length;
    await saver.flush();
    assert.equal(github.asked.filter((a) => a.path.endsWith("/pulls")).length, n);
    Object.assign(github.main, { rule: "pull request", pulls: true });
    saver.retry();
    await saver.flush();
    assert.equal(now(), "two\n");
  }
});

test("when others really are saving, that is what it says", async () => {
  const { github, source, saver } = onGitHub();
  let n = 0;
  source.move = async () => {
    github.refs.set("main", github.commit(github.tree(new Map(github.treeAt("main")!).set("b.md", github.blob(`${n++}`))), [github.refs.get("main")!], "Another"));
    throw new (await import("../src/lib/github/source")).SourceError(422, "Update is not a fast forward");
  };
  await saver.enqueue(set("one", "two"));
  await saver.flush();
  assert.match((saver.state as { msg: string }).msg, /^Others are saving at the same time/);
  assert.equal(github.pulls.length, 0);
});
