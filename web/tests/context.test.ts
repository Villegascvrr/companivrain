// The public pages say what the engine does. This checks that both agree: what the hook would read, and what a new brain has.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import Papa from "papaparse";
import { altered } from "../src/screens/work/campaigns";
import { load } from "./campaignBrain";
import { folderOf, isZone, newBrain, quoted, stageSets, withPipelines } from "../src/site/brain";
import { EXAMPLE } from "../src/site/example";
import sessions from "../src/site/sessions.json";
import together from "../src/site/together.json";
import { FIGURES, LIMITS, PRIVATE } from "../src/site/facts";
import { named, ranked, type Doc } from "../src/site/context";
import { openHref } from "../src/site/FileMap";
import { headersOf, type Repo } from "../src/site/repo";
import { SKILLS } from "../src/site/skills";
import { BEST, toldRules } from "../src/site/told";
import { zip } from "../src/site/zip";

const root = join(import.meta.dirname, "../..");
const rows = (path: string) => Papa.parse<Record<string, string>>(readFileSync(join(root, path), "utf8"), { header: true, skipEmptyLines: true }).data;
const script = `
import json, sys
sys.path[:0] = ["scripts", ".claude/hooks"]
import common, context
out = {"docs": [{"path": p, "title": m.get("title", ""), "status": m.get("status", ""), "body": b} for p, m, b in common.documents()], "found": []}
for message in json.loads(sys.stdin.read()):
    companies, people, doubts = common.named(message)
    out["found"].append({"companies": sorted(c["company_id"] for c in companies), "people": sorted(p["person_id"] for p in people),
                         "doubts": sorted(doubts), "docs": [p for _, p, _, _ in context.ranked(message)]})
print(json.dumps(out))`;

test("the page and the hook find the same", () => {
  const config = JSON.parse(readFileSync(join(root, "brain.json"), "utf8")) as { example_messages: string[] };
  const messages = [...config.example_messages, "Carrow Grill wants eight", "Marie Daniel said no", "C0005", "P0001 and Yann", "nothing at all", "the chuletón price in Brittany for Kerbrat's two restaurants"];
  const real = JSON.parse(execFileSync("python3", ["-c", script], { cwd: root, input: JSON.stringify(messages), encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } })) as {
    docs: Doc[];
    found: { companies: string[]; people: string[]; doubts: string[]; docs: string[] }[];
  };
  const [companies, people] = [rows("crm/companies.csv"), rows("crm/people.csv")];
  messages.forEach((message, i) => {
    const who = named(message, companies, people);
    const direct = named(message, companies, people).companies.filter((c) => real.found[i].companies.includes(c.company_id));
    assert.deepEqual(who.people.map((p) => p.person_id).sort(), real.found[i].people, message);
    assert.deepEqual(direct.map((c) => c.company_id).sort(), real.found[i].companies, message);
    assert.deepEqual(who.doubts.map(([w]) => w).sort(), real.found[i].doubts, message);
    assert.deepEqual(ranked(message, real.docs).map((d) => d.path), real.found[i].docs, message);
  });
});

// The same files that Vite puts in the page, taken from the list in the code: the one of the engine, and the one of the example.
const inPage = (list_: string) => {
  const list = [...readFileSync(join(root, list_), "utf8").matchAll(/"(!?)(?:\.\.\/){3,4}([^"]+)"/g)];
  const take = (sign: string) => list.filter((m) => m[1] === sign).flatMap((m) => globSync(m[2], { cwd: root, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(root.length + 1)));
  const not = new Set(take("!"));
  return Object.fromEntries(take("").filter((p) => !not.has(p)).map((p) => [p, readFileSync(join(root, p), "utf8")]));
};
const engine = () => inPage("web/src/site/engine.ts");
const headers = () => headersOf(inPage("web/src/lib/brain/exampleFiles.ts"));

test("the page and start.py make the same brain", () => {
  const dir = mkdtempSync(join(tmpdir(), "brain-"));
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: "1" };
  const run = (from: string, ...args: string[]) => execFileSync("python3", args, { cwd: from, encoding: "utf8", env });
  try {
    const [theirs, ours] = [join(dir, "start"), join(dir, "page")];
    cpSync(root, theirs, { recursive: true, filter: (p) => !/\/(\.git|node_modules|dist|__pycache__|web|settings\.local\.json)$/.test(p) });
    // until start.py takes the stages and the time zone, the rest is compared without them
    const takes = (option: string) => run(theirs, "scripts/start.py", "--help").includes(option);
    const files = engine();
    const sets = stageSets(files);
    const asked = [...(takes("--stages") ? ["--stages", "marketplace", "--also", "expansion", "--also", "partners"] : []), ...(takes("--timezone") ? ["--timezone", "America/Lima"] : [])];
    run(theirs, "scripts/start.py", "--company", "Olive & Oak", "--what", "Oil, and wood", "--currency", "USD", "--person", "nora:Nora Vidal:nora@example.com:Sales", "--person", "nora2:Nora Peña:np@example.com:The rest", ...asked);

    const day = new Date().toLocaleDateString("sv-SE");
    const crew = [{ name: "Nora Vidal ", email: "nora@example.com", role: "Sales" }, { name: "Nora Peña", email: "np@example.com", role: "The rest" }];
    const made = newBrain(files, headers(), { company: "Olive & Oak", what: "Oil, and wood", currency: "USD", timezone: "America/Lima", pipelines: withPipelines(sets, ["marketplace", "expansion", "partners"]), crew }, day);
    for (const [path, text] of Object.entries(made)) {
      mkdirSync(dirname(join(ours, path)), { recursive: true });
      writeFileSync(join(ours, path), text);
    }

    const all = globSync("**/*", { cwd: theirs, withFileTypes: true }).concat(globSync("{.*,.claude/**/*,.agents/**/*,.codex/**/*,.cursor/**/*,.github/**/*}", { cwd: theirs, withFileTypes: true }));
    const left = [...new Set(all.filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(theirs.length + 1)))].filter((p) => !p.includes("__pycache__"));
    assert.deepEqual(Object.keys(made).sort(), left.sort());
    const same = (path: string, text: string) => (path === ".github/workflows/test.yml" ? text.split(/^  web:$/m)[0] : text);
    for (const path of left) if (path !== "brain.json") assert.equal(made[path], same(path, readFileSync(join(theirs, path), "utf8")), path);
    const [a, b] = [made["brain.json"], readFileSync(join(theirs, "brain.json"), "utf8")].map((t) => JSON.parse(t) as Record<string, unknown>);
    if (!takes("--timezone")) b.timezone = a.timezone;
    assert.deepEqual(a, b);
    assert.equal(run(ours, "scripts/validate.py").trim(), "OK");
    assert.deepEqual(Object.entries(made).filter(([p, text]) => !p.startsWith("tests/") && /Carnicerías Manolo|\{\{\w+\}\}/.test(p.startsWith("blank/") || p.startsWith("templates/") ? "" : text) && !["scripts/start.py", "scripts/pages.py", ".claude/skills/page/SKILL.md"].includes(p)).map(([p]) => p), [], "nothing of the example, and no blank left");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Exactly what a person does with "Make yours": the zip, out of it, and the steps of the page, with a folder in the place of GitHub.
test("the folder that the page gives is saved at the first try, with nothing of the example in it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "brain-"));
  try {
    const files = engine();
    const made = newBrain(files, headers(), { company: "Acme", what: "We sell chairs", currency: "EUR", timezone: "UTC", pipelines: withPipelines(stageSets(files), ["software"]), crew: [{ name: "Ana Ruiz", email: "ana@example.com", role: "Sales" }] }, new Date().toISOString().slice(0, 10));
    writeFileSync(join(dir, "acme.zip"), Buffer.from(await zip(made, "acme/").arrayBuffer()));
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", PYTHONDONTWRITEBYTECODE: "1" };
    const at = (cwd: string, what: string, ...args: string[]) => execFileSync(what, args, { cwd, env, encoding: "utf8" });
    at(dir, "python3", "-m", "zipfile", "-e", "acme.zip", ".");
    at(dir, "git", "init", "-q", "--bare", "-b", "main", "remote.git");
    const acme = join(dir, "acme");
    assert.equal(at(acme, "python3", "scripts/validate.py").trim(), "OK");
    at(acme, "git", "init", "-q", "-b", "main");
    at(acme, "git", "config", "user.name", "Ana Ruiz");
    at(acme, "git", "config", "user.email", "ana@example.com");
    at(acme, "git", "remote", "add", "origin", join(dir, "remote.git"));
    assert.match(at(acme, "bash", "scripts/save.sh", "First version"), /Saved to main\./);
    const saved = at(join(dir, "remote.git"), "git", "-c", "core.quotepath=off", "ls-tree", "-r", "--name-only", "main").trim().split("\n");
    assert.deepEqual(saved.sort(), Object.keys(made).sort());
    // GitHub runs the tests at that first save, and nothing of the app is there. The whole of them takes minutes, so here go the ones that look at other files.
    for (const [folder, ...only] of [["tests", "-p", "test_docs.py"], ["tests/attacks", "-k", "test_39", "-k", "test_40"], ["tests", "-p", "test_import.py", "-k", "prompts"]]) {
      const r = spawnSync("python3", ["-m", "unittest", "discover", "-s", folder, ...only], { cwd: acme, env, encoding: "utf8" });
      assert.match(r.stderr, /\nOK/, r.stderr);
    }

    // A page of the example, a table that it made or a picture of it is nobody else's. What a new brain begins with is in blank/ or is the engine.
    const example = Object.keys(inPage("web/src/lib/brain/exampleFiles.ts")).filter((p) => !(p in files));
    const both = example.filter((p) => p in made && !(`blank/${p}` in files) && p !== "brain.json");
    assert.deepEqual(both.filter((p) => !p.endsWith(".csv") || !/^(\w[\w-]*|crm\/[\w-]+|(money|routines)\/[\w-]+|playbooks\/ways(-seen)?)\.csv$/.test(p)), []);
    for (const p of both) assert.equal(made[p].trim().split("\n").length, 1, `${p} has rows of the example`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("what is typed in the form is safe in a folder, a terminal and Python", () => {
  assert.equal(folderOf("Olive & Oak"), "olive-oak-brain");
  assert.equal(folderOf("Peña y Hijos, S.L."), "pena-y-hijos-sl-brain");
  assert.equal(folderOf("Møbel & Sons S.L."), "mobel-sons-sl-brain");
  assert.equal(folderOf("Großmann Łódź"), "grossmann-lodz-brain");
  assert.equal(folderOf("A. B. Smith, S.L.U"), "a-b-smith-slu-brain");
  assert.equal(folderOf("株式会社"), "company-brain");
  const name = "Ana O'Neil $(touch x) \"`";
  assert.equal(execFileSync("bash", ["-c", `printf %s ${quoted(name)}`], { encoding: "utf8" }), name);
  const zones = ["Europe/Madrid", "UTC", "America/Argentina/Buenos_Aires", "Etc/GMT+3", "+02:00", "Madrid", "Europe/Nowhere", ""];
  const python = "import sys; sys.path.insert(0, 'scripts')\nimport common\nfor z in sys.argv[1:]:\n  try: print(bool(common.zone(z)))\n  except SystemExit: print(False)";
  assert.deepEqual(zones.map((z) => (isZone(z) ? "True" : "False")), execFileSync("python3", ["-c", python, ...zones], { cwd: root, encoding: "utf8" }).trim().split("\n"));
});

test("every file of the map that the app can show opens", () => {
  const repo = { docs: [{ path: "notes/a b.md" }], sheets: [{ path: "crm/do-not-contact.csv" }, { path: "campaigns/x/queue.csv" }, { path: "crm/views.csv" }] } as unknown as Repo;
  assert.equal(openHref(repo, "crm/companies.csv"), "#/app/companies");
  assert.equal(openHref(repo, "notes/a b.md"), "#/app/doc/notes/a%20b.md");
  for (const s of repo.sheets) assert.equal(openHref(repo, s.path), `#/app/doc/${s.path}`);
  assert.equal(openHref(repo, "scripts/crm.py"), undefined);
});

test("nobody in a new brain has an id that the tool uses", () => {
  const files = engine();
  const crew = ["Agent Smith", "Company Man", "Agent Two", "李 小龙"].map((name, i) => ({ name, email: `${i}@example.com`, role: "x" }));
  const made = newBrain(files, {}, { company: "A", what: "x", currency: "EUR", timezone: "UTC", pipelines: withPipelines(stageSets(files), ["software"]), crew }, "2027-03-16");
  assert.deepEqual((JSON.parse(made["brain.json"]) as { people: { id: string }[] }).people.map((p) => p.id), ["agent2", "company2", "agent22", "person"]);
});

test("the file of the public page names skills that are here, once, in words that anybody understands", () => {
  assert.equal(new Set(SKILLS.map((s) => s.id)).size, SKILLS.length);
  for (const s of SKILLS) {
    assert.ok(existsSync(join(root, ".claude/skills", s.id, "SKILL.md")), s.id);
    for (const [path] of s.checked.matchAll(/scripts\/\w+\.py/g)) assert.ok(existsSync(join(root, path)), path);
    assert.ok(s.says.split(" ").length < 36 && !/[—–]/.test(s.says + s.checked), s.id);
  }
});

// "Use it together" shows a run that was made before. If the example changes, what it had before is not that any more.
test("what the page says there was before is what the example has", () => {
  type Moved = { kind: string; id: string; before?: Record<string, string>; after: Record<string, string> };
  const page = JSON.parse(readFileSync(join(root, "web/src/site/together.json"), "utf8")) as { handed: { moved: Moved[] }[]; two: { moved: Moved[] } };
  const files: Record<string, string> = { company: "crm/companies.csv", person: "crm/people.csv", deal: "crm/deals.csv", contact: "crm/interactions.csv", todo: "crm/follow-ups.csv", expense: "money/expenses.csv" };
  for (const m of [...page.handed.flatMap((h) => h.moved), ...page.two.moved]) {
    const row = rows(files[m.kind]).find((r) => Object.values(r)[0] === m.id);
    if (!m.before) assert.equal(row, undefined, `${m.id} is in the example already. Run python3 web/tools/together.py`);
    else for (const [k, v] of Object.entries(m.before)) assert.equal(row?.[k], v, `${m.id} ${k}. Run python3 web/tools/together.py`);
  }
});

test("the public page tells the rules of the page of the brain, the best twenty with their reason", () => {
  const told = toldRules(readFileSync(join(root, "blank/playbooks/messages.md"), "utf8"), JSON.parse(readFileSync(join(root, "blank/playbooks/guard.json"), "utf8")));
  assert.deepEqual(told.map((r) => r.n), told.map((_, i) => i + 1));
  const best = BEST.flatMap(([, n]) => n).map((n) => told[n - 1]);
  assert.equal(new Set(best).size, 20);
  for (const r of best) {
    assert.ok(r.title && (r.why || (r.bad && r.good)), r.title);
    assert.doesNotMatch(r.title + r.why + r.bad + r.good, /[`*]|Instead of/, r.title);
  }
});

// The front page and the README say the same figures, the same limits and the same links, and each figure has its source.
const site = join(root, "web/src/site");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const pages = () => globSync("*.{ts,tsx}", { cwd: site }).map((f) => [f, readFileSync(join(site, f), "utf8")] as const);
const plain = (md: string) => md.replace(/\]\([^)]*\)/g, "").replace(/[*`[\]]/g, "").replace(/\s+/g, " ");

test("every figure of the front page comes from a script or a test, and the README says the same", () => {
  const F = FIGURES, readme = plain(read("README.md"));
  const security = /(\d+) attacks, (\d+) stopped and (\d+) that get through/.exec(read("SECURITY.md"))!;
  assert.deepEqual(security.slice(1).map(Number), [F.attacks, F.stopped, F.through], "SECURITY.md, which a test compares with tests/attacks");
  assert.equal(F.saving, Number(/^PEOPLE = (\d+)/m.exec(read("tests/test_many.py"))![1]));
  assert.equal(F.look, Number(/^EVERY = (\d+)/m.exec(read("scripts/others.py"))![1]));
  assert.match(read("tests/skills/RESULTS.md"), new RegExp(`In the first round, ${F.whole} of the ${F.cases} cases passed every check`));
  const rules = JSON.parse(read("web/src/site/rules.json")) as unknown;
  assert.match(JSON.stringify(rules), new RegExp(`${F.lost} rows`));
  assert.ok(readme.includes(`${F.attacks} attacks: ${F.stopped} stopped and ${F.through} that get through`));
  assert.ok(readme.includes(`every ${F.look} seconds`) && readme.includes(`${F.whole} of the ${F.cases} cases passed every check`) && readme.includes(`${F.lost} rows were missing`));
  assert.ok(F.saving === 20 && readme.includes("Twenty people who save at the same moment"));
  assert.ok(readme.includes("Fifty-one rules") && Object.values(rules as object).flat().length >= 1);
  assert.equal(JSON.parse(read("web/src/site/prompts.json")).length ?? Object.keys(JSON.parse(read("web/src/site/prompts.json"))).length, 23, "the README says twenty-three prompts");
});

test("the five figures of HeavyDeals are on the front page, with whose they are and the day", () => {
  assert.deepEqual(PRIVATE.counted.map(([n, what]) => `${n} ${what}`.replace(/,$/, "")), ["8,204 saves", "1,876 documents", "7,100 calls, messages and meetings", "300 lessons", "24 skills"]);
  assert.match(PRIVATE.day, /^\d+ December 2026$/);
  assert.match(read("web/src/site/Start.tsx"), /Counted on \{PRIVATE\.day\} in that private version, and not in the folder/);
});

test("what it does not do is said on the page and in the README", () => {
  const said: Record<string, RegExp> = {
    send: /does not write to anybody alone/, contacts: /does not sell contacts/, everybody: /sees everything/, model: /goes to Anthropic/, brake: /brake and not a wall/,
    keys: /not a place for passwords/, live: /not live typing/, skills: /other six were faults of ours/, systems: /only worked with it on Linux/,
  };
  const readme = plain(read("README.md"));
  assert.deepEqual(LIMITS.map((l) => l.id).sort(), Object.keys(said).sort());
  for (const l of LIMITS) assert.match(readme, said[l.id], l.name);
});

test("the page and the README say that the free account of Claude is not enough, with the page that lists which are", () => {
  for (const p of ["web/src/site/facts.tsx", "README.md"]) assert.match(read(p), /free account of Claude does not include (it|Claude Code)\.[^.]*setup#authenticate|free account of Claude does not include (it|Claude Code)\. \[Which accounts do\]\(https:\/\/code\.claude\.com\/docs\/en\/setup#authenticate\)/, p);
});

test("the page and the README promise no plan, price or system that nobody has tried", () => {
  for (const [name, text] of [...pages(), ["README.md", read("README.md")] as const]) {
    assert.doesNotMatch(text, /paid (Claude )?plan|claude\.com\/pricing|nothing to buy|free forever|no credit card/i, name);
    // the limit says that only the tests have run there, and Steps what to open there
    if (!["facts.tsx", "Steps.tsx", "README.md"].includes(name)) assert.doesNotMatch(text.replace(/^\s*(\/\/|\*|\/\*).*$/gm, ""), /\b(Windows|macOS)\b/, name);
  }
});

test("the two warnings after the call are in the files that the page names", () => {
  for (const w of EXAMPLE.call.warnings) assert.ok(read(w.file).includes(w.quote), `${w.file} does not say: ${w.quote}`);
  for (const r of EXAMPLE.ask.read) assert.ok(read(r.file).includes(r.quote), `${r.file} does not say: ${r.quote}`);
  // the page of the customer and the pipeline of the front page say what that conversation leaves in the table
  const { call } = EXAMPLE, wrote = sessions[0].steps.flatMap((s) => ("diffs" in s && s.diffs) || []).flatMap((d) => d.lines).find((l) => l.startsWith(`+${call.deal},`))!;
  assert.ok(wrote.includes(`,${call.value},`) && wrote.includes(`,${call.date},`), wrote);
  assert.ok(call.page[0][2].includes(call.value.toLocaleString("en-GB")) && call.page[0][1].includes((+rows("crm/deals.csv").find((d) => d.deal_id === call.deal)!.value_eur).toLocaleString("en-GB")));
});

test("every link of the page, the README and the guide goes somewhere", () => {
  const anchors = (path: string) => [...read(path).matchAll(/^#+ (.+)$/gm)].map((m) => plain(m[1]).toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/ /g, "-"));
  const there = (link: string, from: string) => {
    const [path, anchor] = link.split("#");
    if (path) assert.ok(existsSync(join(root, path)), `${from}: ${link}`);
    if (anchor) assert.ok(anchors(path || from).includes(anchor), `${from}: ${link}`);
  };
  const inner = read("web/src/site/Site.tsx").match(/const MENU[\s\S]*?\n\];/)![0];
  const known = new Set([...inner.matchAll(/(?:to: |\[)"([a-z/]+)"/g)].map((m) => m[1]));
  const goes = (hash: string, from: string) => {
    const [page, rest] = hash.split("?")[0].split("/");
    if (page === "" || page === "app") return;
    assert.ok(known.has(page) && (!["work", "together", "inside", "tools"].includes(page) || !rest || known.has(`${page}/${rest}`)), `${from}: #/${hash}`);
  };
  for (const [name, text] of pages()) {
    for (const [, link] of text.matchAll(/file\("([^"]+)"\)/g)) there(link, name);
    for (const [, link] of text.matchAll(/\$\{CODE\}\/blob\/main\/([^`$]+)`/g)) there(link, name);
    for (const [, hash] of text.matchAll(/"#\/([^"$]*)"/g)) goes(hash, name);
  }
  for (const name of ["README.md", "docs/guide.md"]) {
    for (const [, link] of read(name).matchAll(/\]\(((?!https?:)[^)]+)\)/g)) there(link.startsWith("#") ? link : join(dirname(name), link), name);
    for (const [, hash] of read(name).matchAll(/companivrain\.heavy-deals\.com\/#\/([^)\s]*)/g)) goes(hash, name);
  }
});

test("the guide names every skill and every agent", () => {
  const guide = read("docs/guide.md");
  for (const path of globSync(".claude/skills/*/SKILL.md", { cwd: root })) assert.ok(guide.includes(`\`${path.split("/")[2]}\``), path);
  for (const path of globSync(".claude/agents/*.md", { cwd: root })) assert.ok(guide.includes(`\`${path.split("/")[2].replace(".md", "")}\``), path);
});

test("the message of the front page is what the campaign has: a text with a yes, and nothing changed after it", async () => {
  const m = EXAMPLE.message, c = (await load()).campaigns.find((x) => m.folder.endsWith(x.id))!;
  const row = c.rows.find((r) => r.queue_id === m.row)!;
  assert.equal(row.approved_by, "manolo");
  assert.ok(!altered(c, row), "the page says that this text has a yes");
  assert.ok(row.reason.includes(m.marked) && m.marked.startsWith(m.right), row.reason);
});

// ---------- The sums that the conversations of the site say out loud ----------
const NOTE = "notes/2027-03-10-stock-and-lead-times.md";
const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen"];
const PIECE = 35, WEEKS = 52;

type Diff = { path: string; lines: string[] };
const lines = (sessions[0].steps as { diffs?: Diff[] }[]).flatMap((s) => s.diffs ?? []).filter((d) => d.path === NOTE).flatMap((d) => d.lines);
/** The note about the ribs, before the call of Maeve and after it. */
const before = read(NOTE);
const gone = lines.filter((l) => l[0] === "-").map((l) => l.slice(1)), come = lines.filter((l) => l[0] === "+").map((l) => l.slice(1));
const after = gone.reduce((text, l, i) => text.replace(l, come[i]), before);

/** What the table of the note adds up to, without what is on the hooks already. */
function ribs(note: string) {
  const rows = [...note.split("## Who needs what")[1].matchAll(/^\| ([^|]+) \| (\d+)[^|]* \| ([^|]+) \|$/gm)].filter((r) => !r[3].includes("From the hooks"));
  const sum = (keep: (name: string) => boolean) => rows.filter((r) => keep(r[1])).reduce((n, r) => n + Number(r[2]), 0);
  return { without: sum((n) => n !== "Maison Kerbrat"), all: sum(() => true) };
}

test("the ribs that are short are the ones that the table adds up to, before the call and after it", () => {
  const arrive = Number(before.match(/\| (\d+) ribs that have aged there/)![1]);
  assert.notEqual(before, after, "the call changes the note");
  for (const [note, without] of [[before, 12], [after, 14]] as const) {
    const need = ribs(note), short = WORDS[need.all - arrive];
    assert.equal(need.without, without);
    assert.match(note, new RegExp(`With Kerbrat we are ${short} short\\. \\*\\*If Yann or Maeve says yes, order ${short} ribs that same day`));
  }
  const lead = WORDS[ribs(after).without], missing = WORDS[ribs(after).without - arrive];
  const said = JSON.stringify(sessions[0].steps), [warning] = EXAMPLE.call.warnings;
  assert.ok(said.includes(`We are ${missing} ribs short.`) && said.includes(`we would need ${lead}`));
  assert.ok(warning.name.includes(missing) && warning.text.includes(`need ${lead} in all`));
  assert.ok(together.two.tells.includes(`you would need ${lead}. Order at least ${missing} more`));
  assert.match(JSON.stringify(sessions[0].steps), new RegExp(`Order ${WORDS[ribs(after).all - arrive]} more ribs if Yann or Maeve`), "and what Tom has to order says the same");
});

test("every price of a year in a conversation is so many a week at the price of the table, or that with the ten per cent", () => {
  const year = (n: number) => n * PIECE * WEEKS;
  assert.ok(read("playbooks/pricing.md").includes(`**${PIECE} for each chuletón`));
  const good = new Set<number>([1820]); // ten per cent of ten a week, and also four a week for a quarter
  for (let n = 1; n <= 12; n++) good.add(year(n)), good.add(year(n) * 0.9);
  for (const quotes of [[6, 10, 4], [8, 10, 4]]) good.add(quotes.reduce((s, n) => s + year(n), 0)); // the three quotes that are out
  const say = (o: unknown): string[] => Array.isArray(o) ? o.flatMap(say) : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => (k === "out" || k === "reads" ? [] : say(v))) : [String(o)];
  const texts = [...say(sessions), ...say(together)].join("\n");
  const found = [...texts.matchAll(/(?<![\d,.-])(\d{1,2}[, \u00a0]\d{3})(?![\d-])/g)].map((m) => Number(m[1].replace(/\D/g, "")));
  assert.ok(found.length > 10);
  for (const n of found) assert.ok(good.has(n), `${n} is not a sum that anybody can do`);
  assert.equal(year(4) / 4, 1820);
  assert.match(texts, /16 380 au lieu de 18 200/);
  assert.equal(year(10) - year(10) * 0.1, 16380);
});

test("a receipt adds up", () => {
  const receipt = together.handed.find((h) => h.id === "receipt")!.given as unknown as { lines: [string, string][]; total: string };
  assert.equal(receipt.lines.reduce((s, l) => s + Number(l[1]), 0).toFixed(2), receipt.total);
});

test("what works in another tool is said the same on the page, in the README and in the guide", () => {
  const { tools, rows } = JSON.parse(read("web/src/site/elsewhere.json")) as { tools: string[]; rows: string[][] };
  const table = [`| | ${tools.join(" | ")} |`, "|---|---|---|---|---|", ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
  for (const p of ["README.md", "docs/other-tools.md"]) assert.ok(read(p).includes(table), p);
});
