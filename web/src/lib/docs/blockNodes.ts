import { type Editor, type JSONContent, mergeAttributes, Node as TNode } from "@tiptap/core";
import Blockquote from "@tiptap/extension-blockquote";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TextSelection } from "@tiptap/pm/state";
import { NOTICES, type NoticeKind } from "./notices";

// What a document can have besides text, lists and tables, each one written in the Markdown that GitHub reads: boxes to
// tick, pictures, notices and parts that fold.

type Render = { renderChildren: (n: JSONContent[]) => string; renderChild?: (n: JSONContent, i: number) => string };

// ---------- Notices ----------
// > [!NOTE]
// > The text, as GitHub writes them.
export { NOTICES, type NoticeKind };
const MARK = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/;

type Tok = { type: string; raw?: string; text?: string; tokens?: Tok[] };
// The kind of notice of a quote, and what is left of the quote without its mark. Null if it is only a quote.
const noticeOf = (tokens: Tok[]): { kind: NoticeKind; rest: Tok[] } | null => {
  const [p, ...more] = tokens;
  const [first, ...inline] = p?.type === "paragraph" ? p.tokens ?? [] : [];
  const m = first?.type === "text" ? (first.text ?? "").match(MARK) : null;
  if (!m) return null;
  const text = first.text!.slice(m[0].length);
  // A mark with nothing under it on the next line, but something else beside it, is only text.
  if (!text && inline.length && !m[0].endsWith("\n")) return null;
  const left = [...(text ? [{ ...first, text, raw: text }] : []), ...inline];
  return { kind: m[1] as NoticeKind, rest: [...(left.length ? [{ ...p, tokens: left }] : []), ...more] };
};

export const Quote = Blockquote.extend({
  addAttributes() {
    return {
      notice: { default: null, parseHTML: (el) => (el.getAttribute("data-notice") as NoticeKind | null) ?? null, renderHTML: (a) => (a.notice ? { "data-notice": a.notice, class: `notice notice-${String(a.notice).toLowerCase()}` } : {}) },
    };
  },
  parseMarkdown: (token, h) => {
    const read = h.parseBlockChildren ?? h.parseChildren;
    const n = noticeOf((token.tokens ?? []) as Tok[]);
    if (!n) return h.createNode("blockquote", undefined, read(token.tokens ?? []));
    const inside = read(n.rest as never);
    return h.createNode("blockquote", { notice: n.kind }, inside.length ? inside : [{ type: "paragraph" }]);
  },
  renderMarkdown: (node: JSONContent, h) => {
    const r = h as unknown as Render;
    const quoted = (node.content ?? []).map((c, i) => (r.renderChild?.(c, i) ?? r.renderChildren([c])).split("\n").map((l) => (l.trim() ? `> ${l}` : ">")).join("\n")).join("\n>\n");
    return node.attrs?.notice ? `> [!${node.attrs.notice}]\n${quoted}` : quoted;
  },
});

// ---------- Boxes to tick ----------
export const Tasks = [
  TaskList,
  TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => `Done: ${node.firstChild?.textContent || "task with no text"}` } }),
];

// ---------- Pictures ----------
// ![what it shows](../files/2027-03/stand.webp). A file of the repository is shown through `open`, which gives its address.
export type OpenPicture = (src: string) => Promise<string | null>;
const mdUrl = (src: string) => (/[\s()<>]/.test(src) ? `<${src}>` : src);
export const Picture = TNode.create<{ open: OpenPicture }>({
  name: "picture",
  group: "inline",
  inline: true,
  draggable: true,
  selectable: true,
  addOptions: () => ({ open: async (src) => src }),
  addAttributes: () => ({ src: { default: "" }, alt: { default: "" }, title: { default: null } }),
  parseHTML: () => [{ tag: "img[src]" }],
  renderHTML: ({ HTMLAttributes }) => ["img", mergeAttributes(HTMLAttributes)],
  markdownTokenName: "image",
  parseMarkdown: (token, h) => h.createNode("picture", { src: token.href ?? "", alt: token.text ?? "", title: token.title || null }),
  renderMarkdown: (node: JSONContent) => `![${String(node.attrs?.alt ?? "").replace(/[[\]]/g, "\\$&").replace(/\n+/g, " ")}](${mdUrl(String(node.attrs?.src ?? ""))}${node.attrs?.title ? ` "${String(node.attrs.title).replace(/"/g, '\\"')}"` : ""})`,
  addNodeView() {
    return ({ node }) => {
      let current = node;
      const dom = document.createElement("span");
      dom.className = "picture";
      const img = document.createElement("img");
      const note = document.createElement("span");
      note.className = "picture-note";
      const show = async () => {
        const src = String(current.attrs.src);
        img.alt = String(current.attrs.alt);
        dom.dataset.state = "loading";
        note.textContent = "Picture…";
        const at = await this.options.open(src).catch(() => null);
        if (src !== current.attrs.src) return;
        if (at) img.src = at;
        dom.dataset.state = at ? "" : "missing";
        note.textContent = at ? "" : /^https?:/.test(src) ? `A picture from ${src.split("/")[2]}. ${current.attrs.alt}` : `This picture is not there: ${src}`;
      };
      dom.append(img, note);
      void show();
      return {
        dom,
        update: (n) => {
          if (n.type !== current.type) return false;
          const moved = n.attrs.src !== current.attrs.src;
          current = n;
          img.alt = String(n.attrs.alt);
          if (moved) void show();
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },
});

// ---------- Parts that fold ----------
// <details> with its <summary>, which GitHub folds too. In the editor they are always open.
const inTitle = (editor: Editor) => {
  const { $from, empty } = editor.state.selection;
  return empty && $from.parent.type.name === "foldTitle" ? $from : null;
};
export const FoldTitle = TNode.create({
  name: "foldTitle",
  content: "text*",
  marks: "",
  defining: true,
  parseHTML: () => [{ tag: "summary" }],
  renderHTML: () => ["div", { class: "fold-title" }, 0],
  renderMarkdown: (node: JSONContent) => (node.content ?? []).map((c) => c.text ?? "").join(""),
  addKeyboardShortcuts() {
    return {
      // From the title to what it folds.
      Enter: () => {
        const at = inTitle(this.editor);
        if (!at) return false;
        const body = at.after();
        return this.editor.commands.command(({ tr, dispatch }) => {
          dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(body + 1))).scrollIntoView());
          return true;
        });
      },
      // At the start of the title, the fold goes and what it had stays.
      Backspace: () => {
        const at = inTitle(this.editor);
        if (!at || at.parentOffset > 0) return false;
        const fold = at.node(-1);
        const from = at.before(-1);
        return this.editor.commands.command(({ tr, state, dispatch }) => {
          const title = at.parent.textContent;
          const inside = fold.content.cut(at.parent.nodeSize);
          const all = title ? inside.addToStart(state.schema.nodes.paragraph.create(null, state.schema.text(title))) : inside;
          dispatch?.(tr.replaceWith(from, from + fold.nodeSize, all).setSelection(TextSelection.near(tr.doc.resolve(from + 1))));
          return true;
        });
      },
    };
  },
});
export const Fold = TNode.create({
  name: "fold",
  group: "block",
  content: "foldTitle block+",
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: "details" }],
  renderHTML: () => ["div", { class: "fold" }, 0],
  renderMarkdown: (node: JSONContent, h) => {
    const [title, ...rest] = node.content ?? [];
    const r = h as unknown as Render;
    return foldText((title?.content ?? []).map((c) => c.text ?? "").join(""), rest.map((c) => r.renderChildren([c]).replace(/\n+$/, "")).join("\n\n"));
  },
});
export const foldText = (title: string, body: string) => `<details>\n<summary>${title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, " ")}</summary>\n\n${body.replace(/^\n+|\n+$/g, "")}\n\n</details>`;
export const FOLD_OPEN = /^<details>\n<summary>([^<\n]*)<\/summary>\n*$/;
export const foldTitleOf = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
