import { type Editor, Extension } from "@tiptap/core";
import { Fragment, type Node as PMNode, type ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, Selection, TextSelection } from "@tiptap/pm/state";
import type { NoticeKind } from "./blockNodes";

// What can be done with a whole block: turn it into another kind, move it, copy it and remove it. A block that only moves is
// the same object in the editor, so on saving it keeps its text letter by letter (lib/docs/blockEditor.ts).

const ITEM = /^(listItem|taskItem)$/;
// A block and where it is among its brothers: a piece of the document, or an item of a list.
export type Block = { pos: number; node: PMNode; parent: PMNode; index: number; item: boolean };
const at = ($p: ResolvedPos, depth: number): Block => ({ pos: $p.before(depth), node: $p.node(depth), parent: $p.node(depth - 1), index: $p.index(depth - 1), item: ITEM.test($p.node(depth).type.name) });
// The one that is moved from a place in the text: the closest item of a list, or else the block of the document.
export const blockOf = ($p: ResolvedPos): Block | null => {
  if (!$p.depth) {
    const node = $p.nodeAfter;
    return node ? { pos: $p.pos, node, parent: $p.parent, index: $p.index(), item: false } : null;
  }
  for (let d = $p.depth; d > 1; d--) if (ITEM.test($p.node(d).type.name)) return at($p, d);
  return at($p, 1);
};
export const topOf = ($p: ResolvedPos): Block | null => ($p.depth ? at($p, 1) : blockOf($p));
export const blockHere = (state: EditorState) => blockOf(state.selection.$from);
export const blockAt = (state: EditorState, pos: number): Block | null => {
  const node = state.doc.nodeAt(pos);
  const $p = state.doc.resolve(pos);
  return node && { pos, node, parent: $p.parent, index: $p.index(), item: ITEM.test(node.type.name) };
};
const starts = (b: Block) => {
  let from = b.pos;
  for (let i = 0; i < b.index; i++) from -= b.parent.child(i).nodeSize;
  return Array.from({ length: b.parent.childCount + 1 }, (_, i) => (i ? (from += b.parent.child(i - 1).nodeSize) : from));
};

// Puts a block in another place among its brothers: 0 is before the first one. The cursor goes with it.
export const place = (e: Editor, b: Block, to: number): boolean => {
  if (to === b.index || to === b.index + 1) return false;
  const { state } = e;
  const s = starts(b);
  if (to < 0 || to >= s.length) return false;
  const within = state.selection.from - b.pos;
  const inside = within >= 0 && within <= b.node.nodeSize;
  // Both changes at once, and only on what goes between: the nodes that do not move are the same objects.
  const [lo, hi] = to < b.index ? [to, b.index] : [b.index, to - 1];
  const kids = Array.from({ length: hi - lo + 1 }, (_, i) => b.parent.child(lo + i));
  if (to < b.index) kids.unshift(kids.pop()!);
  else kids.push(kids.shift()!);
  const tr = state.tr.replaceWith(s[lo], s[hi + 1], Fragment.fromArray(kids));
  const now = to < b.index ? s[lo] : s[hi + 1] - b.node.nodeSize;
  if (inside) tr.setSelection(Selection.near(tr.doc.resolve(now + within))).scrollIntoView();
  e.view.dispatch(tr);
  return true;
};
// One place up or down. The first or the last item of a list takes its whole list.
export const shift = (e: Editor, by: -1 | 1, from = blockHere(e.state)): boolean => {
  if (!from) return false;
  const go = (b: Block) => place(e, b, by < 0 ? b.index - 1 : b.index + 2);
  if (go(from)) return true;
  const top = topOf(e.state.doc.resolve(from.pos + 1));
  return !!top && top.pos !== from.pos && go(top);
};
export const duplicate = (e: Editor, b: Block) => void e.view.dispatch(e.state.tr.insert(b.pos + b.node.nodeSize, b.node.type.create(b.node.attrs, b.node.content, b.node.marks)));
export const remove = (e: Editor, b: Block) => {
  // The only item takes its list with it, or an empty point would be left.
  const alone = b.item && b.parent.childCount === 1 ? topOf(e.state.doc.resolve(b.pos)) ?? b : b;
  const tr = e.state.tr.delete(alone.pos, alone.pos + alone.node.nodeSize);
  if (!tr.doc.childCount) tr.insert(0, e.schema.nodes.paragraph.create());
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(alone.pos, tr.doc.content.size))));
  e.view.dispatch(tr.scrollIntoView());
  e.view.focus();
};
// The cursor inside a block, so that a command of the editor works on it.
export const stand = (e: Editor, b: Block) => {
  const to = Selection.findFrom(e.state.doc.resolve(b.pos + 1), 1, true) ?? Selection.near(e.state.doc.resolve(b.pos));
  e.view.dispatch(e.state.tr.setSelection(to));
};

// ---------- Turn into ----------
export type Turn = "p" | "h1" | "h2" | "h3" | "ul" | "ol" | "todo" | "quote" | "note" | "fold" | "code";
export const TURNS: { id: Turn; t: string }[] = [
  { id: "p", t: "Text" },
  { id: "h1", t: "Title of the document" },
  { id: "h2", t: "Heading" },
  { id: "h3", t: "Subheading" },
  { id: "ul", t: "List" },
  { id: "ol", t: "Numbered list" },
  { id: "todo", t: "To-do list" },
  { id: "quote", t: "Quote" },
  { id: "note", t: "Notice" },
  { id: "fold", t: "Folding part" },
  { id: "code", t: "Code" },
];
export const kindHere = (e: Editor): Turn | "" => {
  const h = ([1, 2, 3] as const).find((l) => e.isActive("heading", { level: l }));
  if (h) return `h${h}`;
  if (e.isActive("codeBlock")) return "code";
  if (e.isActive("taskList")) return "todo";
  if (e.isActive("orderedList")) return "ol";
  if (e.isActive("bulletList")) return "ul";
  if (e.isActive("blockquote")) return e.getAttributes("blockquote").notice ? "note" : "quote";
  if (e.isActive("table") || e.isActive("picture") || e.isActive("rawBlock")) return "";
  return e.isActive("fold") ? "fold" : "p";
};
const wrap = (e: Editor, type: string, attrs?: object) => e.chain().focus().wrapIn(type, attrs).run();
export const turnInto = (e: Editor, to: Turn): void => {
  const now = kindHere(e);
  if (now === to || (to === "p" && now === "fold")) return;
  // A quote that becomes a notice, or the other way round, keeps all that it has.
  if ((now === "quote" && to === "note") || (now === "note" && to === "quote")) return void e.chain().focus().updateAttributes("blockquote", { notice: to === "note" ? "NOTE" : null }).run();
  // From one list to another, all its items go.
  const LISTS = { ul: "toggleBulletList", ol: "toggleOrderedList", todo: "toggleTaskList" } as const;
  if (to in LISTS && now in LISTS) return void e.chain().focus()[LISTS[to as keyof typeof LISTS]]().run();
  if (to !== "fold" && now !== "p" && now !== "fold") {
    if (now === "code") e.chain().focus().toggleCodeBlock().run();
    else if (now[0] === "h") e.chain().focus().setParagraph().run();
    else if (now === "quote" || now === "note") e.chain().focus().lift("blockquote").run();
    else e.chain().focus().liftListItem(now === "todo" ? "taskItem" : "listItem").run();
  }
  if (to === "p") return;
  if (to === "code") return void e.chain().focus().setCodeBlock().run();
  if (to[0] === "h") return void e.chain().focus().setHeading({ level: Number(to[1]) as 1 | 2 | 3 }).run();
  if (to === "quote" || to === "note") return void wrap(e, "blockquote", { notice: to === "note" ? "NOTE" : null });
  if (to === "fold") return foldHere(e);
  e.chain().focus()[LISTS[to as keyof typeof LISTS]]().run();
};
// The blocks that are selected go inside a part that folds, and the cursor to its title.
const foldHere = (e: Editor) => {
  const { state } = e;
  const { $from, $to } = state.selection;
  const [a, b] = [$from.before(1), $to.after(1)];
  const { fold, foldTitle } = state.schema.nodes;
  const inside = state.doc.slice(a, b).content;
  const tr = state.tr.replaceWith(a, b, fold.create(null, inside.addToStart(foldTitle.create())));
  tr.setSelection(TextSelection.create(tr.doc, a + 2));
  e.view.dispatch(tr.scrollIntoView());
  e.view.focus();
};
export const NEW_NOTICE = (kind: NoticeKind = "NOTE") => ({ type: "blockquote", attrs: { notice: kind }, content: [{ type: "paragraph" }] });

// Alt and the arrows move the block where the cursor is.
export const MoveKeys = Extension.create({
  name: "moveKeys",
  priority: 1000,
  addKeyboardShortcuts() {
    return { "Alt-ArrowUp": () => (shift(this.editor, -1), true), "Alt-ArrowDown": () => (shift(this.editor, 1), true), "Mod-Shift-d": () => { const b = blockHere(this.editor.state); if (b) duplicate(this.editor, b); return true; } };
  },
});
