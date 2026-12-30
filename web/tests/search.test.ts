import assert from "node:assert/strict";
import { test } from "node:test";
import { splitFront, titleOf } from "../src/lib/docs/docs";
import { opNewDecision } from "../src/lib/docs/decide";
import { DECISIONS_PATH, parseDecisions } from "../src/lib/docs/learnings";
import type { Library } from "../src/lib/docs/library";
import { findByName, type Found, searchTexts } from "../src/lib/text/search";
import { around, pieces, termsOf } from "../src/lib/text/words";
import { onExample, text } from "./brain";

const actions: Found[] = [
  { kind: "Create", title: "Note a call or message", words: "log contact" },
  { kind: "Create", title: "New company", words: "add customer" },
  { kind: "Go to", title: "Companies" },
  { kind: "Go to", title: "Decisions" },
  { kind: "Help", title: "Help" },
];
const first = (q: string, decisions = "") => findByName(q, null, [], actions, [], (p) => p, decisions)[0].title;
const doc = (path: string, body: string) => ({ path, title: titleOf(path, body), updated: "", status: "", source: "", archived: false, body: splitFront(body).body, words: "" });
const library = (...docs: ReturnType<typeof doc>[]): Library => ({ docs, byPath: new Map(docs.map((d) => [d.path, d])) });

const DECIDED = `---\ntitle: Decisions\nupdated: 2027-01-01\nsource: x\nstatus: live\n---\n\n# Decisions\n\nNewest first.\n\n## 2027-02-08. No discount above 10%\n\n- **Who:** Ana\n- **Why:** they talk to each other.\n\n## 2026-12-01. Deliveries on Tuesdays\n\n- **Who:** Ana\n- **Why:** the van.\n`;

test("what one types is understood, whatever words it uses", () => {
  assert.equal(first("log a call"), "Note a call or message");
  assert.equal(first("how do I add a customer"), "New company");
  assert.equal(first("help"), "Help");
  assert.equal(first("company"), "Companies", "the singular finds the plural");
  assert.equal(first("what did we decide about discounts", DECIDED), "No discount above 10%");
  assert.equal(first("decisions", DECIDED), "Decisions", "the page, before each one of them");
  assert.deepEqual(termsOf("the").map((t) => t[0]), ["the"], "with nothing but small words, they count");
});

test("the search gives the decision and not only its document", () => {
  const lib = library(doc(DECISIONS_PATH, DECIDED), doc("playbooks/pricing.md", "# Prices\n\n## Discounts\n\nWe give a discount for paying the year in advance."));
  const [a, b] = searchTexts(lib, "what did we decide about discounts");
  assert.match(a.title, /^Decided on 8 Feb.*: No discount above 10%$/);
  assert.equal(a.anchor, "2027-02-08. No discount above 10%");
  assert.equal(b, undefined, "the page of prices decides nothing");
  assert.equal(searchTexts(lib, "discount")[1].anchor, "Discounts", "a long document opens at the heading that has it");
  assert.equal(searchTexts(lib, "discount zebra").length, 2, "without all the words, what is closest");
  assert.deepEqual(searchTexts(lib, "zebra"), []);
});

test("the words found are marked and the text is cut at spaces", () => {
  assert.deepEqual(pieces("No discounts here", termsOf("discount")).filter((p) => p.on).map((p) => p.t), ["discounts"]);
  const cut = around(`${"word ".repeat(60)}discount ${"more ".repeat(60)}`, termsOf("discount"), 100);
  assert.match(cut, /^…word .*discount.* more…$/);
});

test("a new decision goes first, and the one that it replaces says so", () => {
  const op = opNewDecision({ date: "2027-03-16", title: "Five per cent for everybody", who: "Ana", why: "Ten was too much.", replaces: "2027-02-08. No discount above 10%" }, "ana");
  const after = op.add.apply(DECIDED);
  const all = parseDecisions(after);
  assert.deepEqual(all.map((d) => [d.date, d.who, d.reversed]), [["2027-03-16", "Ana", false], ["2027-02-08", "Ana", true], ["2026-12-01", "Ana", false]]);
  assert.match(after, /Newest first\.\n\n## 2027-03-16\. Five per cent/);
  assert.equal(parseDecisions(op.undo.apply(after)).map((d) => `${d.title}${d.reversed}`).join(), parseDecisions(DECIDED).map((d) => `${d.title}${d.reversed}`).join());
  assert.throws(() => op.add.apply(after), /already/);
});

onExample("a new decision is read back from the document of the example", () => {
  const before = text(DECISIONS_PATH);
  const op = opNewDecision({ date: "2027-03-16", title: "Something new", who: "Manolo", why: "A reason.", replaces: "" }, "manolo");
  const after = op.add.apply(before);
  assert.equal(parseDecisions(after).length, parseDecisions(before).length + 1);
  assert.equal(parseDecisions(after)[0].title, "Something new");
  assert.equal(parseDecisions(after)[0].reversed, false);
});
