import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { serialize } from "../src/lib/docs/blockEditor";
import { splitFront } from "../src/lib/docs/docs";
import { opAdd, opEdit, type Table } from "../src/lib/tables/tables";
import { companiesIn, csvProblem, findHeading, groupDocs, opTakeBack, rowEdits, searchRows } from "../src/screens/docs";
import { spaced } from "../src/lib/crm/names";
import { documents, open } from "./editor";
import { crmOf, onExample, root, text, useExample } from "./brain";

test("a document that is opened and not touched comes back the same, all of them", () => {
  const paths = documents();
  assert.ok(paths.length > 5);
  for (const path of paths) {
    const { body } = splitFront(text(path));
    const { editor, session } = open(body);
    assert.equal(serialize(editor, session).text, body, path);
  }
});

test("editing one paragraph changes one line and nothing else", () => {
  for (const path of documents()) {
    const { body } = splitFront(text(path));
    const { editor, session } = open(body);
    let at = -1;
    editor.state.doc.forEach((n, offset) => {
      if (at < 0 && n.type.name === "paragraph" && n.textContent.length > 20) at = offset + n.nodeSize - 1;
    });
    if (at < 0) continue;
    editor.view.dispatch(editor.state.tr.insertText(" Added here.", at));
    const [was, is] = [body.split("\n"), serialize(editor, session).text.split("\n")];
    const gone = was.filter((l) => !is.includes(l));
    assert.ok(gone.length <= 1, `${path}: ${gone.join(" | ")}`);
    assert.equal(is.filter((l) => l.includes("Added here.")).length, 1, path);
  }
});

test("an empty document can be opened", () => {
  const { editor, session } = open("");
  assert.equal(serialize(editor, session).text, "");
});

test("what the editor would change is kept as text inside it", () => {
  const body = "See [the page][p].\n\n<details>x</details>\n\nThe end.\n\n[p]: https://example.com\n";
  const { editor, session, prep } = open(body);
  assert.deepEqual(prep.groups.map((g) => g.mode).slice(0, 3), ["raw", "raw", "rich"]);
  assert.equal(serialize(editor, session).text, body);
});

test("a heading is found by its text and by the link that GitHub makes", () => {
  const heads = ["Decisions", "2027-02-08. No discount above 10%, and only for a year", "Prices", "Prices of last year"];
  assert.equal(findHeading(heads, "2027-02-08-no-discount-above-10-and-only-for-a-year"), 1);
  assert.equal(findHeading(heads, "2027-02-08"), 1);
  assert.equal(findHeading(heads, "prices"), 2);
  assert.equal(findHeading(heads, "last year"), 3);
  assert.equal(findHeading(heads, "nothing"), -1);
  assert.equal(findHeading(heads, "%"), -1);
});

test("the list leaves out what has its own screen, and the archive until it is asked for", () => {
  const docs = ["STATE.md", "goals.md", "notes/2027-01-01-a.md", "archive/old.md", "meetings/2027-01-01-x.md", "crm/deals.csv", "playbooks/p.md"].map((path) => ({ path, title: path }));
  assert.deepEqual(groupDocs(docs, "", false).map((g) => g.section), ["Start", "Notes", "Playbooks"]);
  assert.equal(groupDocs(docs, "", true).at(-1)?.section, "Archive");
  assert.deepEqual(groupDocs(docs, "OLD", false).map((g) => g.docs.length), [1]);
});

test("a table that would break is not saved", () => {
  assert.equal(csvProblem('a,b\n1,"x, y"\n'), null);
  assert.match(csvProblem("a,b\n1,x, y\n") ?? "", /Row 2/);
  assert.match(csvProblem('a,b\n1,"x\n2,y\n') ?? "", /quote/);
});

const T: Table = { path: "t.csv", letter: "D", cols: ["deal_id", "name", "stage"] };
const BASE = "deal_id,name,stage\nD0001,One,lead\nD0002,Two,lead\n";
test("the changes of a table are told row by row", () => {
  const edited = opEdit(T, { deal_id: "D0001", name: "One", stage: "lead" }, { stage: "won" }, "").apply(BASE);
  const after = opAdd(T, { name: "Three", stage: "lead" }, "").apply(edited);
  assert.deepEqual(rowEdits(BASE, after)?.map((r) => [r.id, r.kind, r.cells.map((c) => `${c.col}:${c.was}>${c.now}`).join()]), [["D0001", "changed", "stage:lead>won"], ["D0003", "new", "name:>Three,stage:>lead"]]);
  assert.deepEqual(rowEdits(after, BASE)?.map((r) => r.kind), ["changed", "gone"]);
  assert.equal(rowEdits("a,b\nx,1\n", "a,b\nx,2\n"), null);
});

test("taking a change back leaves what came after it", () => {
  const one = BASE.replace("One,lead", "One,won");
  const op = opTakeBack("t.csv", BASE, one, "ana", "move D0001");
  assert.equal(op.apply(one), BASE);
  const later = `${one}D0003,Three,lead\n`;
  assert.equal(op.apply(later), `${BASE}D0003,Three,lead\n`);
  assert.throws(() => op.apply(BASE + "D0003,Three,lead\n"), /already undone/);
  assert.throws(() => op.apply(one.replace("won", "lost")), /same cells/);
});

test("a company is named by its id, by the id of its people or by its name", () => {
  const companies = [{ company_id: "C0001", name: "Acme Chairs", aliases: "" }, { company_id: "C0002", name: "Bold", aliases: "" }, { company_id: "C0003", name: "Cedar Works", aliases: "Cedar" }];
  const people = [{ person_id: "P0001", company_id: "C0002" }];
  const named = (body: string) => companiesIn({ body, words: spaced(body) }, companies, people).map((c) => c.company_id);
  assert.deepEqual(named("We saw ACME chairs"), ["C0001"]);
  assert.deepEqual(named("A bold idea"), []);
  assert.deepEqual(named("Lea (P0001) and cedar"), ["C0002", "C0003"]);
});

onExample("the search finds rows of every table", async () => {
  useExample();
  const crm = await crmOf();
  const company = crm.companies[0];
  const kinds = new Set(searchRows(crm, company.name).map((r) => r.kind));
  assert.deepEqual([...kinds].sort(), ["Company", "Contact", "Deal", "Person", "To do"]);
  assert.deepEqual(searchRows(crm, "x"), []);
  assert.ok(existsSync(join(root, "crm/companies.csv")));
});
