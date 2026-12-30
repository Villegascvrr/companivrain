import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { parseConfig, setConfig } from "../src/lib/brain/config";
import { parseRows } from "../src/lib/tables/csv";
import { today } from "../src/lib/text/dates";
import { splitFront } from "../src/lib/docs/docs";
import { asData, base64Of, bytesOf, extOf, FILE_MAX, isBinary, isPicture, KINDS, kindOf, placeFile } from "../src/lib/docs/files";
import { blocksOf, hasFormat, looksLikeMarkdown, pasteMarkdown } from "../src/lib/text/paste";
import { opFile, type Op } from "../src/lib/github/saver";
import { opTick, opTickSource, sourceOf, taskAt, tasksOf } from "../src/lib/docs/tasks";
import { asTemplate, blankDoc, fromTemplate, isTemplate, readTemplate } from "../src/lib/docs/templates";
import { FOLLOW_UPS, opAdd } from "../src/lib/tables/tables";
import { joinValues, splitValues } from "../src/lib/text/values";
import { writingIn } from "../src/components/base/events";
import { lineAtEnd, onlyTitle, placeToWrite, writeAt } from "../src/lib/docs/blockEditor";
import { documents, open } from "./editor";
import { onExample, python, pythonAnswers, root, text } from "./brain";

const copy = (work: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), "pages-"));
  try {
    for (const p of ["scripts", "templates", "files", "crm", "tables", "brain.json", "routines", "settings"]) if (existsSync(join(root, p))) cpSync(join(root, p), join(dir, p), { recursive: true });
    mkdirSync(join(dir, "notes"), { recursive: true });
    work(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const example = () => setConfig(parseConfig(text("brain.json")));
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3]);

// ---------- A new page ----------
test("a new page opens with a line to write in, under its title, and that line alone changes nothing", () => {
  example();
  const body = splitFront(blankDoc("Notes on Galway", "notes", "tom").text).body;
  const { editor, text } = open(body);
  assert.ok(onlyTitle(editor));
  const at = placeToWrite(editor);
  assert.equal(text(), body, "nothing is saved because somebody opened it");
  assert.equal(placeToWrite(editor), at, "and there is one line, not two");
  writeAt(editor, at);
  assert.equal(editor.state.selection.from, at, "the cursor is in that line");
  editor.view.dispatch(editor.state.tr.insertText("Tom gave us c"));
  assert.equal(text().trim(), "# Notes on Galway\n\nTom gave us c");
});
test("in a page with text the cursor goes under the title, and the white paper at the end gives a new line", () => {
  const body = "# Plan\n\nFirst.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
  const { editor, text } = open(body);
  editor.view.dispatch(editor.state.tr.insertText("Here. ", placeToWrite(editor)));
  assert.equal(text(), body.replace("First.", "Here. First."));
  const end = lineAtEnd(editor);
  editor.view.dispatch(editor.state.tr.insertText("The end.", end));
  assert.equal(text().trim(), `${body.replace("First.", "Here. First.")}\nThe end.`);
  const other = open("# Plan\n");
  writeAt(other.editor, lineAtEnd(other.editor)); // in one go, as a click does it
  assert.equal(other.editor.state.selection.from, other.editor.state.doc.content.size - 1);
  const none = open("Only a line.\n");
  assert.ok(!onlyTitle(none.editor));
  assert.equal(placeToWrite(none.editor), 1);
});
test("no letter is a shortcut where somebody writes", () => {
  for (const [view, form, off] of [["edit", null, true], ["raw", null, true], ["create", "blank", true], ["create", null, false], ["doc", null, false], ["", null, false]] as const) assert.equal(writingIn(view, form), off, view);
});

// ---------- Boxes ----------
const PLAN = "---\ntitle: Plan\nupdated: 2027-01-01\nsource: x\nstatus: live\n---\n\n# Plan\n\n- [ ] Call the **lab** about [prices](../playbooks/pricing.md)\n- [x] Done already\n  1. [ ] Inside, of another\n> - [ ] In a quote\n- [ ] pending\n- [ ] pending\n* [X] Capital\n- [] not a box\n-[ ] not a box\n";

onExample("the app and pages.py find the same boxes, tick them the same, and tie them to the same follow-up", () => copy((dir) => {
  example();
  const path = "notes/2027-01-01-plan.md";
  const lines = PLAN.split("\n");
  const ours = lines.flatMap((_, i) => { const t = taskAt(PLAN, i + 1); return t ? [[i, t.done, t.text, sourceOf(path, t)]] : []; });
  assert.equal(ours.length, 7);
  writeFileSync(join(dir, path), PLAN);
  assert.deepEqual(JSON.parse(python(["-c", `import json,sys\nsys.path.insert(0,'scripts')\nimport pages\nprint(json.dumps(pages.boxes_of('${path}')))`], "", dir)), ours);
  const run = (...a: string[]) => pythonAnswers(["scripts/pages.py", ...a], dir).trim();
  const id = run("follow", path, "pending #2", "--who", "tom", "--due", "2027-04-02");
  assert.match(id, /^F\d+$/);
  const row = parseRows(text("crm/follow-ups.csv", dir)).find((r) => r.followup_id === id)!;
  const second = taskAt(PLAN, lines.lastIndexOf("- [ ] pending") + 1)!;
  assert.deepEqual([row.what, row.source], ["pending", sourceOf(path, second)]);
  assert.match(run("follow", path, "pending #2", "--who", "tom", "--due", "2027-04-02"), /NOT ADDED/);
  assert.match(run("follow", path, "Call the lab", "--who", "nobody", "--due", "2027-04-02"), /NOT ADDED/);
  assert.match(run("tick", path, "pending"), /Several boxes|ticked: pending/);
  writeFileSync(join(dir, path), PLAN);
  assert.match(run("tick", path, "pending #2"), new RegExp(`${id} is done`));
  const [op] = opTickSource(row.source, true, "tom");
  assert.equal(splitFront(op.apply(PLAN)).body, splitFront(text(path, dir)).body);
  assert.equal(splitFront(opTick(path, second, true, "tom").apply(PLAN)).body, splitFront(text(path, dir)).body);
  assert.match(text(path, dir), new RegExp(`updated: ${today()}`));
}));

test("a box is found again when somebody writes above it, and says so when it is not there", () => {
  const t = tasksOf(PLAN)[0];
  const moved = PLAN.replace("# Plan\n", "# Plan\n\nOne more line.\n\n- [ ] Another\n");
  assert.match(opTick("a.md", t, true, "tom").apply(moved), /- \[x\] Call the/);
  assert.equal(splitFront(opTick("a.md", t, false, "tom").apply(opTick("a.md", t, true, "tom").apply(PLAN))).body, splitFront(PLAN).body);
  assert.throws(() => opTick("a.md", t, true, "tom").apply(PLAN.replace("**lab**", "bank")), /changed/);
  assert.equal(opTickSource("a.md: gone", true, "tom")[0].apply(PLAN), PLAN);
});

// ---------- Templates ----------
onExample("a page from a template is the same made in the app and with pages.py", () => copy((dir) => {
  example();
  writeFileSync(join(dir, "templates/hard.md"), '---\ntitle: "Hard: one"\nupdated: 2027-01-01\nsource: x\nstatus: live\nabout: For a test\nfolder: playbooks/visits\n---\n\n# {{ title }}\n\n{{company}} ({{company_id}}), {{author}}, {{date}}, {{other}}.\n\n[Prices](../playbooks/pricing.md) [Here](#a) ![x](../files/a.webp)\n');
  const companies = parseRows(text("crm/companies.csv"));
  const cases: [string, string, string | null][] = [["account-plan", "Plan for [them] <1>", "C0004"], ["hard", "A visit", null], ["hard", "Another: visit", "C0001"], ["project-plan", "Año nuevo", null]];
  for (const [id, title, company] of cases) {
    const t = readTemplate(`templates/${id}.md`, text(`templates/${id}.md`, dir));
    const c = companies.find((x) => x.company_id === company);
    const doc = fromTemplate(t, { title, folder: t.folder, company: c && { id: c.company_id, name: c.name } }, "Tom Hallam", "tom");
    const answer = pythonAnswers(["scripts/pages.py", "new", title, "--template", id, "--by", "tom", ...(company ? ["--company", company] : [])], dir).trim();
    assert.equal(answer, doc.path);
    const plain = (s: string) => s.replace(/^source: .*$/m, "");
    assert.equal(plain(text(doc.path, dir)), plain(doc.text));
  }
}));
test("a page can be used as a template, and gives a page like it", () => {
  example();
  const t = asTemplate("playbooks/demo.md", "---\ntitle: How we show it\nupdated: 2027-01-01\nsource: x\nstatus: live\n---\n\n# How we show it\n\n[a](pricing.md)\n", "tom");
  assert.ok(isTemplate(t.path));
  const back = fromTemplate(readTemplate(t.path, t.text), { title: "Again", folder: "playbooks" }, "Tom", "tom");
  assert.equal(splitFront(back.text).body, "\n# Again\n\n[a](pricing.md)\n");
});
test("a new brain has the same templates as the example", () => {
  assert.deepEqual(readdirSync(join(root, "blank/templates")).sort(), readdirSync(join(root, "templates")).filter((f) => existsSync(join(root, "blank/templates", f))).sort());
  assert.ok(readdirSync(join(root, "blank/templates")).length >= 3);
});

// ---------- Files ----------
test("a file is what it starts with, whatever its name says", () => {
  assert.equal(kindOf(PNG), "png");
  assert.equal(kindOf(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(kindOf(new TextEncoder().encode("<html>")), null);
  assert.equal(kindOf(new TextEncoder().encode("PK\u0003\u0004 word/document.xml vbaProject.bin")), "macros");
  assert.equal(kindOf(new TextEncoder().encode("PK\u0003\u0004 word/document.xml")), "docx");
  assert.ok(!("svg" in KINDS) && !("html" in KINDS) && !("zip" in KINDS));
  assert.ok(isBinary("files/a.PDF") && !isBinary("a.md") && isPicture("a.webp") && !isPicture("a.pdf"));
});
test("a file has a name that says what it is, and the same one twice is kept once", () => {
  example();
  const a = placeFile("Price list [2027].pdf", "pdf", PNG);
  assert.match(a.path, /^files\/\d{4}-\d\d\/price-list-2027-[0-9a-f]{6}\.pdf$/);
  assert.equal(placeFile("Price list [2027].pdf", "pdf", PNG).path, a.path);
  assert.notEqual(placeFile("Price list [2027].pdf", "pdf", Uint8Array.from([...PNG, 1])).path, a.path);
  assert.match(placeFile("IMG_2031.jpg", "webp", PNG).path, /\/picture-/);
  assert.deepEqual(bytesOf(asData(a.path, PNG)), PNG);
  assert.equal(atob(base64Of(asData(a.path, PNG))).length, PNG.length);
  assert.ok(FILE_MAX <= 10_000_000);
});
test("a file goes in with the page that shows it, and never on top of another one", () => {
  const f = { path: "files/2027-03/a-123456.png", data: asData("a.png", PNG) };
  const op: Op = opFile(f, 'picture "a"');
  assert.equal(op.apply(null), f.data);
  assert.equal(op.apply(f.data), f.data);
  assert.throws(() => op.apply(asData("a.png", Uint8Array.from([...PNG, 9]))), /another file/);
  assert.ok(op.stays);
});
test("pages.py puts in the files that the app takes, and validate.py finds the others", () => copy((dir) => {
  const put = (name: string, bytes: Uint8Array | string) => { writeFileSync(join(dir, name), bytes); return pythonAnswers(["scripts/pages.py", "put", name, "notes/deep/a.md"], dir); };
  const said = put("Our room_1.png", PNG);
  const [path, , line] = said.split("\n");
  assert.match(path, /^files\/\d{4}-\d\d\/our-room-1-[0-9a-f]{6}\.png$/);
  assert.equal(line, `![Our room 1](../../${path})`);
  assert.deepEqual(Uint8Array.from(readFileSync(join(dir, path))), PNG);
  assert.match(put("a.svg", "<svg/>"), /NOT PUT/);
  assert.match(put("a.pdf", PNG), /NOT PUT/);
  assert.match(put("a.docx", "PK\u0003\u0004 vbaProject.bin"), /NOT PUT/);
  const check = () => python(["-c", "import sys\nsys.path.insert(0,'scripts')\nimport validate\nprint('\\n'.join(validate.attached()))"], "", dir).trim();
  assert.equal(check(), "");
  mkdirSync(join(dir, "files/2027-01"), { recursive: true });
  writeFileSync(join(dir, "files/2027-01/x.svg"), "<svg/>");
  writeFileSync(join(dir, "files/2027-01/y.png"), "<html>");
  assert.match(check(), /x\.svg is not one of the files[\s\S]*y\.png is not what its name says/);
}));
test("a picture that a page shows can be opened by the app, in every page of the example", () => {
  for (const p of documents()) {
    for (const m of text(p).matchAll(/\]\(((?:\.\.\/)*files\/[^)]+)\)/g)) assert.ok(existsSync(join(root, dirname(p), decodeURI(m[1]))) && extOf(m[1]) in KINDS, `${p}: ${m[1]}`);
  }
});

// ---------- Pasting ----------
test("a text with marks of Markdown is read as Markdown, and any other is left as it is", () => {
  for (const t of ["# Title\n\ntext", "- one\n- two", "1. one\n2. two", "| a | b |\n|---|---|\n| 1 | 2 |", "Some **bold** words", "- [ ] a box", "[link](https://example.com)", "> quoted\n\ntext", "```\ncode\n```"]) assert.ok(looksLikeMarkdown(t), t);
  for (const t of ["Hello, how are you?", "3 * 4 * 5", "#1 in sales", "a_b_c", "Total: 5 - 3", "2027-03-01"]) assert.ok(!looksLikeMarkdown(t), t);
  assert.ok(hasFormat("<p><b>x</b></p>") && !hasFormat("<p><span>x</span></p>"));
});
test("what is pasted goes in once, with its blocks, and the rest of the page keeps its bytes", () => {
  const body = "# Title\n\nFirst   line,  with  spaces.\n\n*  odd list\n\nLast.\n";
  const { editor, text: out } = open(body);
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  assert.ok(pasteMarkdown(editor, "## New\n\n- [ ] one\n- [x] two\n"));
  const after = out();
  assert.ok(after.startsWith(body.trimEnd()), after);
  assert.equal(after.match(/## New/g)?.length, 1);
  assert.match(after, /- \[ \] one\n- \[x\] two/);
  assert.ok(blocksOf(editor.storage.markdown.manager, "---\ntitle: x\n---\n\ntext").length === 1, "the header of a page is not pasted");
});

// ---------- Filters ----------
test("two values of a filter are one address, also when a value has the mark that joins them", () => {
  for (const vs of [["a"], ["a", "b"], ["a|b", "c"], ["100%"], [""]]) if (vs.join("")) assert.deepEqual(splitValues(joinValues(vs)), vs);
  assert.deepEqual(splitValues(null), []);
  assert.deepEqual(splitValues("Won"), ["Won"], "the views that were saved before are read the same");
});

test("a follow-up from a box is a row like any other", () => {
  example();
  const op = opAdd(FOLLOW_UPS, { due: "2027-04-02", owner: "tom", company_id: "", what: "Call the lab", kind: "call", status: "open", source: "notes/a.md: Call the lab" }, "x");
  assert.match(op.apply(text("crm/follow-ups.csv")), /notes\/a\.md: Call the lab\n$/);
});
