// Titles, names, days and repositories, as people write them.
import assert from "node:assert/strict";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isDate } from "../src/lib/text/dates";
import { headingOf, opNewDecision } from "../src/lib/docs/decide";
import { asHeading, fromHeading, quoted, slugify, splitFront, titleOf, unquoted } from "../src/lib/docs/docs";
import { parseDecisions } from "../src/lib/docs/learnings";
import { exactly, sameName, tokens } from "../src/lib/crm/names";
import { addWho } from "../src/lib/crm/newcomers";
import { repoFrom } from "../src/lib/github/session";
import { blankDoc, meetingDoc } from "../src/lib/docs/templates";
import { same } from "../src/screens/work/campaigns";
import { onExample, python, pythonAnswers, withCopy } from "./brain";

const common = (code: string, input: unknown) => JSON.parse(python(["-c", `import sys,json;sys.path.insert(0,'scripts');import common;print(json.dumps([${code} for x in json.load(sys.stdin)]))`], JSON.stringify(input)));

test("a title in any alphabet has its own name", () => {
  assert.equal(slugify("会议记录"), "会议记录");
  assert.equal(slugify("Встреча в четверг"), "встреча-в-четверг");
  assert.equal(slugify("Συνάντηση, 3"), "συναντηση-3");
  assert.equal(slugify("Reunión de mañana: ¿qué?"), "reunion-de-manana-que");
  assert.equal(slugify("한국어 회의").normalize("NFC"), slugify("한국어 회의"));
  assert.equal(slugify("😀"), "document");
  assert.equal([...slugify("𠮷".repeat(200))].length, 70);
  assert.ok(!slugify(`${"a".repeat(69)} b`).endsWith("-"));
});

test("names in other alphabets are not all the same", () => {
  const rows = [{ company_id: "C0001", name: "Ромашка", aliases: "" }];
  assert.equal(sameName(rows, "Берёзка").length, 0);
  assert.equal(sameName(rows, "ромашка").length, 1);
  assert.ok(!same("Иван Петров", "Пётр Иванов"));
  const people = "person_id,name,aliases,company_id,role,email,phone,prefers,notes\nP0001,Иван,,C0001,,,,,\n";
  const { ops } = addWho({ company_id: "C0001", person_id: "", person: { name: "Пётр" } });
  assert.match(ops[0].apply(people), /P0002,Пётр/, "the second person of a company is not taken for the first one");
  const names = ["Ромашка", "会议 记录", "Peña & Sons", "Straße_1", "Συνάντηση"];
  assert.deepEqual(names.map(tokens), common("common.tokens(x)", names));
});

const TITLES = ['"', "[a](b.md)", "# x #", "Prices: the new ones", "- a", "it's \"this\"", "<b>x</b>", "`code`", "a #b", "'x'", "\\", '"whole"', "!important", "a: "];
test("any title gives a header that Python reads the same", () => {
  assert.deepEqual(TITLES.map(quoted), common("common.quoted(x)", TITLES));
  for (const t of [...TITLES.map(quoted), "'it''s'", "'a", '"']) assert.equal(unquoted(t), common("common.unquoted(x)", [t])[0], t);
  for (const t of TITLES) {
    const d = blankDoc(t, "notes", "manolo");
    assert.equal(splitFront(d.text).fields.title, t.trim(), t);
    assert.equal(titleOf("notes/x.md", splitFront(d.text).body), t.trim(), "and from the heading");
    assert.equal(fromHeading(asHeading(t)), t.trim());
  }
});

onExample("validate.py accepts a document, a meeting and a decision with any title", () =>
  withCopy((dir) => {
    mkdirSync(join(dir, "notes"));
    TITLES.forEach((t, i) => {
      writeFileSync(join(dir, `notes/${i}.md`), blankDoc(t, "notes", "manolo").text);
      writeFileSync(join(dir, `meetings/2027-03-01-${i}.md`), meetingDoc({ kind: "notes", company: t, companyId: "C0001", person: "", topic: t, date: "2027-03-01", time: "", place: "", ours: "" }, "manolo").text);
    });
    const d = { date: "2027-03-16", title: "[a](b.md) and <b>", who: "Manolo", why: "Because", replaces: "" };
    const text = opNewDecision(d, "manolo").add.apply(null);
    assert.equal(parseDecisions(text)[0].title, "[a](b.md) and <b>");
    const two = opNewDecision({ ...d, title: "Another", replaces: `${d.date}. ${d.title}` }, "manolo").add.apply(text);
    assert.equal(parseDecisions(two).find((x) => x.title === d.title)!.reversed, true, "a new one can replace it");
    assert.ok(two.includes(`## ${headingOf(d)}`));
    writeFileSync(join(dir, "notes/decisions.md"), two);
    assert.doesNotMatch(pythonAnswers(["scripts/validate.py"], dir), /^- (notes|meetings\/2027-03-01-\d+\.md)/m);
  }));

test("a day that does not exist is not a day", () => {
  for (const d of ["2027-02-30", "2027-02-29", "2027-13-01", "2027-04-31", "", undefined, "tomorrow"]) assert.equal(isDate(d), false, String(d));
  for (const d of ["2027-02-28", "2028-02-29", "2027-12-31"]) assert.equal(isDate(d), true);
});

test("a repository is understood however it is copied", () => {
  for (const t of ["acme/brain", " acme/brain ", "https://github.com/acme/brain", "https://www.github.com/acme/brain", "http://github.com/acme/brain.git", "git@github.com:acme/brain", "git@github.com:acme/brain.git",
    "ssh://git@github.com/acme/brain.git", "github.com/acme/brain/", "https://github.com/acme/brain/tree/main/crm?x=1", "https://github.com/acme/brain#readme", "www.github.com/acme/brain"]) assert.equal(repoFrom(t), "acme/brain", t);
  assert.equal(repoFrom("acme/my.brain-2_x"), "acme/my.brain-2_x");
  for (const t of ["", "acme", "https://gitlab.com/acme/brain", "https://github.com/acme", "acme/..", "git@example.com:acme/brain"]) assert.equal(repoFrom(t), null, t);
});

test("the whole name of one company is that company, and the name of two is a question", () => {
  const rows = [{ company_id: "C1", name: "Carrow Grill", aliases: "The Carrow" }, { company_id: "C2", name: "Carrow Grill House", aliases: "" }, { company_id: "C3", name: "Olive", aliases: "" }, { company_id: "C4", name: "Olive", aliases: "" }];
  const id = (name: string) => exactly(rows, name)?.company_id;
  assert.deepEqual(["Carrow Grill", " carrow  grill ", "the carrow", "Carrow Grill House", "Carrow", "Olive", ""].map(id), ["C1", "C1", "C1", "C2", undefined, undefined, undefined]);
});
