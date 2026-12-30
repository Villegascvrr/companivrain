import assert from "node:assert/strict";
import { test } from "node:test";
import { documents, find, open } from "./editor";
import { splitFront } from "../src/lib/docs/docs";
import { text } from "./brain";

// Things that people and agents write and that an editor usually breaks.
const HARD: Record<string, string> = {
  "a table with links and bars": "| Who | Where |\n|---|:--:|\n| [Ana](../crm/a.md) | `a\\|b` |\n| **Leo** | [x](https://example.com/?a=1&b=2) |\n",
  "a table with no spaces and one short row": "|a|b|\n|-|-|\n|1|2|\n|3|\n",
  "nested lists": "- One\n  - Two\n    1. Three\n    2. Four\n  - Five\n\n    With a second paragraph.\n- Six\n",
  "lists with other marks": "* One\n* Two\n\n1) First\n2) Second\n\n3. Three\n4. Four\n",
  "a loose list": "- One\n\n- Two\n\n- Three\n",
  "a list with four spaces": "1.  One\n\n    ```sh\n    ls\n    ```\n\n2.  Two\n",
  "boxes to tick": "- [ ] One\n- [x] Two, [a page](a.md)\n  - [ ] Inside\n  - Not a box\n- [X] Three\n",
  "boxes and points together": "- [ ] One\n- Two\n- [x] Three\n",
  "numbered boxes": "1. [ ] One\n2. [x] Two\n",
  "pictures": "![The stand](../files/2027-03/stand-1a2b3c.webp)\n\nText ![](a.png \"With a title\") and more.\n\n[![logo](a.png)](https://example.com)\n",
  "two pictures alone, before a table": "A line.\n\n![](a.webp)\n\n![b](b.webp)\n\n| a | b |\n|---|---|\n| 1 | 2 |\n",
  "pictures alone, inside of other things": "- ![](a.webp)\n- ![](b.webp)\n\n> ![](a.webp)\n\n| a |\n|---|\n| ![](a.webp) |\n",
  "only a picture": "![](a.webp)\n",
  "a picture with spaces": "![a](<my picture (1).png>)\n",
  "HTML": "<div align=\"center\">\n  <b>Hello</b>\n</div>\n\nText with <kbd>Ctrl</kbd> and <br> inside.\n\n<!-- a comment -->\n",
  "notices": "> [!NOTE]\n> One line, and **bold**.\n\n> [!WARNING]\n> First.\n>\n> - Second\n> - Third\n\n> [!note]\n> Not a notice for GitHub.\n\n> Only a quote.\n",
  "a notice with nothing": "> [!TIP]\n",
  "parts that fold": "<details>\n<summary>The numbers &amp; more</summary>\n\nText.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n</details>\n\nAfter.\n",
  "a fold inside another": "<details>\n<summary>One</summary>\n\n<details>\n<summary>Two</summary>\n\nDeep.\n\n</details>\n\n</details>\n",
  "folds with nothing inside yet": "<details>\n<summary>More</summary>\n\n\n\n</details>\n\nText.\n\n<details>\n<summary>Again</summary>\n\n</details>\n",
  "folds that are written in other ways": "<details><summary>One</summary>Text</details>\n\n<details open>\n<summary>**Two**</summary>\n\nText\n</details>\n\n<details>\n<summary>Never closed</summary>\n\nText\n",
  "code": "```ts\nconst a = `x` ;  \n\n<b>\n```\n\n    indented\n\n~~~\n```\n~~~\n",
  "headings of two kinds": "Title\n=====\n\nOther\n-----\n\n# With `code` #\nstuck text\n",
  "marks that mean nothing": "2 * 3 * 4, snake_case_name, a_b, ~5 and [not a link], C:\\path, 5 < 6 & 7 > 2\n",
  "line breaks": "One  \nTwo\\\nThree\nFour\n\n\n\nAfter three blank lines\n\n***\n\n___\n",
  "addresses": "https://example.com/a_b, <https://example.com>, me@example.com and [me@example.com](mailto:me@example.com)\n",
  "a footnote": "Text[^1].\n\n[^1]: The note.\n",
  "blank lines at both ends and no last line": "\n\n# Title\n\nText",
  "other alphabets": "# 价格 и цены\n\n- 张伟 (P0001)\n- [ ] Ñandú — “comillas”\n",
};

test("the hard cases come back the same when nobody touches them", () => {
  for (const [name, body] of Object.entries(HARD)) assert.equal(open(body).text(), body, name);
});

test("writing beside a hard case does not change it", () => {
  for (const [name, body] of Object.entries(HARD)) {
    const { editor, text } = open(`Before.\n\n${body.replace(/^\n+/, "").replace(/\n*$/, "\n")}\nLast.\n`);
    editor.view.dispatch(editor.state.tr.insertText("Here. ", 1));
    editor.view.dispatch(editor.state.tr.insertText(" There.", editor.state.doc.content.size - 1));
    const is = text();
    if (name === "folds that are written in other ways") continue; // what is never closed takes what comes after it
    assert.equal(is, `Here. Before.\n\n${body.replace(/^\n+/, "").replace(/\n*$/, "\n")}\nLast. There.\n`, name);
  }
});

test("what is written on every block of every document can be read again and stays the same", () => {
  for (const path of documents()) {
    const { body } = splitFront(text(path));
    const { editor, text: out } = open(body);
    // A letter at the start of each text: every block is written again.
    const places: number[] = [];
    editor.state.doc.descendants((n, pos) => void (n.isTextblock && n.content.size && places.push(pos + 1)));
    const tr = editor.state.tr;
    for (const p of places.reverse()) tr.insertText("Z", p);
    editor.view.dispatch(tr);
    const once = out();
    const again = open(once);
    assert.equal(again.text(), once, path);
    const words = (d: typeof editor) => { const l: string[] = []; d.state.doc.descendants((n) => void (n.isText && l.push(n.text!))); return l.join("").replace(/\s+/g, ""); };
    assert.equal(words(again.editor), words(editor), path);
  }
});

test("a box that is ticked changes its line and nothing else", () => {
  const body = HARD["boxes to tick"];
  const { editor, text } = open(body);
  const at = find(editor.state.doc, (n) => n.type.name === "taskItem" && n.textContent.startsWith("Two"));
  editor.view.dispatch(editor.state.tr.setNodeAttribute(at, "checked", false));
  assert.equal(text(), body.replace("[x] Two", "[ ] Two"));
});

const move = (body: string, from: number, to: number) => {
  const { editor, text } = open(body);
  const doc = editor.state.doc;
  const starts: number[] = [];
  doc.forEach((_n, o) => void starts.push(o));
  const node = doc.child(from);
  const tr = editor.state.tr.delete(starts[from], starts[from] + node.nodeSize);
  tr.insert(tr.mapping.map(to < starts.length ? starts[to] : doc.content.size), node);
  editor.view.dispatch(tr);
  return text();
};
test("a block that is moved keeps its text, and so do the others", () => {
  const body = "# T\nstuck\n\n* a\n* b\n\n| x |\n|-|\n| 1 |";
  assert.equal(move(body, 3, 1), "# T\n\n| x |\n|-|\n| 1 |\n\nstuck\n\n* a\n* b");
  assert.equal(move(body, 0, 4), "stuck\n\n* a\n* b\n\n| x |\n|-|\n| 1 |\n\n# T");
});

test("an item that is moved keeps its text and the numbers go on in order", () => {
  const moveItem = (body: string, from: number, to: number) => {
    const { editor, text } = open(body);
    const list = editor.state.doc.child(0);
    const kids = Array.from({ length: list.childCount }, (_, i) => list.child(i));
    const [it] = kids.splice(from, 1);
    kids.splice(to, 0, it);
    editor.view.dispatch(editor.state.tr.replaceWith(1, list.nodeSize - 1, kids));
    return text();
  };
  assert.equal(moveItem("* One\n* Two\n  * Inside", 1, 0), "* Two\n  * Inside\n* One");
  assert.equal(moveItem("1. One\n2. Two\n3. Three\n", 2, 0), "1. Three\n2. One\n3. Two\n");
  assert.equal(moveItem("1. One\n1. Two\n", 1, 0), "1. Two\n1. One\n");
  assert.equal(moveItem("- [ ] One\n- [x] Two\n", 1, 0), "- [x] Two\n- [ ] One\n");
  assert.equal(moveItem("9. Nine\n   - under\n10. Ten\n", 1, 0), "9. Ten\n10. Nine\n    - under\n");
});

test("inside a part that folds, only what is edited is written again", () => {
  const body = "<details>\n<summary>The numbers</summary>\n\n* one\n* two\n\n| a |\n|-|\n| 1 |\n\n</details>\n\nAfter.\n";
  const { editor, text, prep } = open(body);
  assert.deepEqual(prep.groups.map((g) => [g.kind, g.mode]), [["fold", "rich"], ["paragraph", "rich"]]);
  editor.view.dispatch(editor.state.tr.insertText("!", find(editor.state.doc, (n) => n.isText && n.text === "two") + 3));
  assert.equal(text(), body.replace("two", "two!"));
  editor.view.dispatch(editor.state.tr.insertText("All ", 2));
  assert.equal(text(), body.replace("two", "two!").replace("The numbers", "All The numbers"));
});

test("a notice is one block with its kind", () => {
  const { editor, text } = open(HARD.notices);
  const kinds: unknown[] = [];
  editor.state.doc.forEach((n) => void kinds.push(n.attrs.notice ?? null));
  assert.deepEqual(kinds, ["NOTE", "WARNING", null, null]);
  editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "notice", "TIP"));
  assert.equal(text(), HARD.notices.replace("[!NOTE]", "[!TIP]"));
});

test("a fold saved with only its title is still a fold, and it can be filled", () => {
  const { editor, prep, text } = open("<details>\n<summary>More</summary>\n\n\n\n</details>\n\nAfter.\n");
  assert.equal(prep.content[0].type, "fold");
  const at = find(editor.state.doc, (n) => n.type.name === "paragraph");
  editor.view.dispatch(editor.state.tr.insertText("Now it says something", at + 1));
  assert.equal(text(), "<details>\n<summary>More</summary>\n\nNow it says something\n\n</details>\n\nAfter.\n");
});
