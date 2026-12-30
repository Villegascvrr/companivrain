import { Editor, type JSONContent, mergeAttributes, Node as TNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Paragraph } from "@tiptap/extension-paragraph";
import { TableKit } from "@tiptap/extension-table";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Marked } from "marked";
import { Fold, FOLD_OPEN, foldText, foldTitleOf, FoldTitle, type OpenPicture, Picture, Quote, Tasks } from "./blockNodes";

// A block editor over Markdown with one rule: saving does not reformat what nobody has touched. Each top level block keeps
// its original text. On saving, the untouched ones are copied as they were and only the edited ones are written again.

// A block that the editor cannot show without losing something. It is shown and saved as it is.
export const RawBlock = TNode.create({
  name: "rawBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return { raw: { default: "" }, reason: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "div[data-raw-block]" }];
  },
  renderHTML({ HTMLAttributes, node }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-raw-block": "", class: "raw-block" }), ["pre", {}, node.attrs.raw]];
  },
  renderMarkdown: (node: JSONContent) => String(node.attrs?.raw ?? "").replace(/\n+$/, ""),
  // It looks like plain text. "Edit" opens it in a box.
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement("div");
      dom.className = "raw-block";
      dom.contentEditable = "false";
      const head = document.createElement("div");
      head.className = "raw-head";
      head.textContent = "Block with special formatting, kept as it is";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "link";
      btn.textContent = "Edit";
      head.appendChild(btn);
      const pre = document.createElement("pre");
      pre.textContent = node.attrs.raw;
      dom.append(head, pre);
      btn.onclick = () => {
        if (!editor.isEditable) return;
        const ta = document.createElement("textarea");
        ta.value = current.attrs.raw;
        ta.rows = Math.min(20, current.attrs.raw.split("\n").length + 1);
        pre.replaceWith(ta);
        btn.style.display = "none";
        ta.focus();
        ta.onblur = () => {
          const pos = typeof getPos === "function" ? getPos() : undefined;
          if (pos !== undefined && ta.value !== current.attrs.raw) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, raw: ta.value.replace(/\n+$/, "") }));
          ta.replaceWith(pre);
          btn.style.display = "";
        };
      };
      return {
        dom,
        update: (n) => {
          if (n.type !== current.type) return false;
          current = n;
          pre.textContent = n.attrs.raw;
          return true;
        },
        stopEvent: (e) => e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLButtonElement,
        ignoreMutation: () => true,
      };
    };
  },
});

export const extensions = (open: OpenPicture = async (src) => src) => [
  StarterKit.configure({ link: false, codeBlock: {}, trailingNode: false, underline: false, blockquote: false, paragraph: false }),
  // A picture alone is a paragraph with a picture. The parser takes the paragraph away, and two in a row would become one.
  Paragraph.extend({ parseMarkdown: (token, h) => (token.tokens?.length === 1 && token.tokens[0].type === "image" ? h.createNode("paragraph", undefined, h.parseInline(token.tokens)) : Paragraph.config.parseMarkdown!.call({} as never, token, h)) }),
  Quote,
  ...Tasks,
  Picture.configure({ open }),
  Fold,
  FoldTitle,
  // Links go inside bold: **[text](path)**.
  Link.extend({ priority: 90 }).configure({ openOnClick: false, autolink: false }),
  // Underline is written <u>…</u> and not ++…++.
  Underline.extend({ renderMarkdown: (node: JSONContent, h: { renderChildren: (n: JSONContent) => string }) => `<u>${h.renderChildren(node)}</u>` }),
  TableKit.configure({ table: { resizable: false } }),
  RawBlock,
  Markdown.configure({ indentation: { style: "space", size: 2 } }),
];

// ---------- Writing like a person ----------
// The standard serializer escapes every _ * [ ] ~ and turns & into &amp;. These files are written by hand, so only what
// would change the meaning is escaped.
const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
export const escapeMin = (text: string) => {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const prev = text[i - 1];
    const next = text[i + 1];
    if (c === "\\") out += /[!-/:-@[-`{-~]/.test(next ?? "") ? "\\\\" : c;
    else if (c === "_") out += isWord(prev) && isWord(next) ? c : "\\_"; // inside a word it is not italics
    else if (c === "*" || c === "`") out += `\\${c}`;
    else if (c === "~") out += c; // strikethrough is checked later, with the parser itself
    else if (c === "]") out += next === "(" || next === "[" ? "\\]" : c; // only if it would look like a link
    else if (c === "[") out += /^\[[^\]]*\][([]/.test(text.slice(i)) ? "\\[" : c;
    else if (c === "<") out += /[A-Za-z/!?]/.test(next ?? "") ? "&lt;" : c; // only if it would look like a tag
    else out += c;
  }
  return out;
};

// Replaces the inner method that escapes text, which is not in the public types.
type Inner = { encodeTextForMarkdown: (t: string, n: { marks?: unknown[] }, p: { type?: string } | null) => string; codeTypes: Set<string> };
export const tune = (m: MarkdownManager) => {
  const mm = m as unknown as Inner;
  mm.encodeTextForMarkdown = function (this: Inner, text, node, parent) {
    const code = (parent?.type && this.codeTypes.has(parent.type)) || (node.marks ?? []).some((k) => this.codeTypes.has(typeof k === "string" ? k : (k as { type: string }).type));
    if (code) return text;
    let out = escapeMin(text);
    // A ~ is only escaped if the parser would read it as strikethrough.
    if (out.includes("~") && /<del>/.test(m.instance.parseInline(out, { async: false }) as string)) out = out.replace(/(?<!\\)~/g, "\\~");
    return out;
  };
  return m;
};

// Writes nodes and undoes automatic links: [x](mailto:x) goes back to x.
export const ser = (m: MarkdownManager, content: JSONContent[]) =>
  m
    .serialize({ type: "doc", content })
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (all, t: string, h: string) => {
      const plain = t.replace(/\\_/g, "_");
      const auto = h === `mailto:${plain}` || (/^https?:\/\//.test(plain) && h === plain) || (/^www\./.test(plain) && h === `http://${plain}`);
      return auto ? plain : all;
    });

export type Group = {
  raw: string; // the original text, with the blank lines after it
  kind: string; // paragraph, table, list, heading…
  mode: "rich" | "raw";
  reason?: string;
  exact: boolean; // writing it again gives the same text
  rewrite?: string; // what writing it again gives, if it is not the same
  count: number; // how many nodes of the editor it takes
};
export type Prepared = { lead: string; groups: Group[]; content: JSONContent[] };

const squash = (s: string) => s.replace(/\s+/g, "");
// The reader of the editor has pieces that cannot be turned into HTML, so the text comes from one without them.
const plain = new Marked();
const textOfMarkdown = (md: string) => {
  const html = plain.parse(md, { async: false }) as string;
  return squash(new DOMParser().parseFromString(html, "text/html").body.textContent ?? "");
};
const textOfJson = (nodes: JSONContent[]): string =>
  nodes.map((n) => (n.type === "text" ? n.text ?? "" : n.type === "hardBreak" ? "" : `${n.attrs?.notice ? `[!${n.attrs.notice}]` : ""}${textOfJson(n.content ?? [])}`)).join("");
// One form for comparing two readings: sorted keys, marks as a set and no empty contents.
const canon = (j: unknown): string => {
  if (Array.isArray(j)) return `[${j.map(canon).join(",")}]`;
  if (j && typeof j === "object") {
    const o = j as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => !(Array.isArray(o[k]) && !(o[k] as unknown[]).length) && o[k] !== null && o[k] !== undefined).sort();
    return `{${keys
      .map((k) => {
        const v = k === "marks" ? [...(o[k] as unknown[])].map(canon).sort() : o[k];
        return `${JSON.stringify(k)}:${k === "marks" ? `[${(v as string[]).join(",")}]` : canon(v)}`;
      })
      .join(",")}}`;
  }
  return JSON.stringify(j);
};

type Tok = { type: string; raw: string };
// A part that folds reaches the reader as several pieces: its start, what it has inside and its end. How many they are, or 0
// if this is not one that the editor can show.
const foldAt = (toks: Tok[], i: number): number => {
  if (toks[i].type !== "html" || !FOLD_OPEN.test(toks[i].raw)) return 0;
  for (let k = i + 1, deep = 1; k < toks.length; k++) {
    if (toks[k].type !== "html") continue;
    if (/^<details/.test(toks[k].raw)) deep++;
    if (/^<\/details>\s*$/.test(toks[k].raw) && --deep === 0) return k - i + 1;
    if (/<\/details>/.test(toks[k].raw) && !/^<\/details>\s*$/.test(toks[k].raw)) return 0;
  }
  return 0;
};
const insideOf = (raw: string) => {
  const head = raw.match(/^<details>\n<summary>([^<\n]*)<\/summary>\n*/)!;
  return { head: head[0], title: foldTitleOf(head[1]), body: raw.slice(head[0].length).replace(/<\/details>\s*$/, "") };
};

// Cuts the body into blocks and decides which ones can be edited and which ones stay as they are.
export const prepare = (m: MarkdownManager, body: string): Prepared => {
  tune(m);
  const toks = m.instance.lexer(body);
  // "[the page][p]" with its address at the end of the document. Read on its own, a block does not know where it goes.
  const refs = Object.keys(toks.links ?? {}).filter((r) => !r.startsWith("^"));
  let lead = "";
  const groups: Group[] = [];
  const content: JSONContent[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type === "space") {
      if (groups.length) groups[groups.length - 1].raw += t.raw;
      else lead += t.raw;
      continue;
    }
    const tight = t.raw.replace(/\n+$/, "");
    const trail = t.raw.slice(tight.length);
    const pieces = foldAt(toks, i);
    if (pieces) {
      const raw = toks.slice(i, i + pieces).map((x) => x.raw).join("");
      const { title, body: inside } = insideOf(raw);
      const inner = prepare(m, inside);
      const empty = !inside.trim();
      if ((inner.content.length || empty) && !refs.some((r) => inside.toLowerCase().includes(`[${r}]`))) {
        groups.push({ raw, kind: "fold", mode: "rich", exact: true, count: 1 });
        content.push({ type: "fold", content: [{ type: "foldTitle", content: title ? [{ type: "text", text: title }] : [] }, ...(empty ? [{ type: "paragraph" }] : inner.content)] });
        i += pieces - 1;
        continue;
      }
    }
    let nodes: JSONContent[] = [];
    let reason = "";
    try {
      nodes = (m.parse(tight).content ?? []).filter((n) => !(n.type === "paragraph" && !n.content?.length));
    } catch (e) {
      reason = `it cannot be read (${(e as Error).message})`;
    }
    let exact = false;
    let md2 = "";
    if (!reason && t.type === "html") reason = "HTML";
    if (!reason && t.type !== "code" && refs.some((r) => tight.toLowerCase().includes(`[${r}]`))) reason = "a link by reference";
    if (!reason && t.type === "table") {
      const n = (l: string) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).length;
      const ls = tight.split("\n");
      if (ls.some((l) => n(l) !== n(ls[0]))) reason = "a row with more cells than columns";
    }
    if (!reason && !nodes.length) reason = "empty for the editor";
    if (!reason && textOfJson(nodes).replace(/\s+/g, "") !== textOfMarkdown(tight)) reason = "the editor would lose text";
    if (!reason) {
      md2 = ser(m, nodes);
      const again = (m.parse(md2).content ?? []).filter((n) => !(n.type === "paragraph" && !n.content?.length));
      if (canon(again) !== canon(nodes)) reason = "it changes when it is written again";
      exact = md2.replace(/\n+$/, "") === tight;
    }
    if (reason) {
      groups.push({ raw: tight + trail, kind: t.type, mode: "raw", reason, exact: true, count: 1 });
      content.push({ type: "rawBlock", attrs: { raw: tight, reason } });
    } else {
      groups.push({ raw: tight + trail, kind: t.type, mode: "rich", exact, count: nodes.length, rewrite: exact ? undefined : md2 });
      content.push(...nodes);
    }
  }
  return { lead, groups, content };
};

// Which nodes of the editor came from which block.
export type Session = { m: MarkdownManager; lead: string; spans: { group: Group; nodes: PMNode[] }[] };

// Puts a document in the editor, as it is. Undo does not go back to before it.
export const load = (editor: Editor, prep: Prepared): Session => {
  const doc = editor.schema.nodeFromJSON({ type: "doc", content: prep.content.length ? prep.content : [{ type: "paragraph" }] });
  editor.view.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, doc.content).setMeta("preventUpdate", true).setMeta("addToHistory", false));
  return bind(editor, prep);
};

// Where somebody writes when the page opens: the first line after its title. A page with only a title has none, and Markdown cannot
// say an empty one, so it is made here. It comes from no block, and until something is written in it, it is not saved.
export const placeToWrite = (editor: Editor): number => {
  const { doc } = editor.state;
  const title = doc.firstChild?.type.name === "heading" ? doc.firstChild.nodeSize : 0;
  return doc.childCount > (title ? 1 : 0) ? title + 1 : lineAtEnd(editor);
};
export const lineAtEnd = (editor: Editor): number => {
  const { doc, tr, schema } = editor.state;
  if (doc.lastChild?.type.name === "paragraph" && !doc.lastChild.content.size) return doc.content.size - 1;
  editor.view.dispatch(tr.insert(doc.content.size, schema.nodes.paragraph.create()).setMeta("preventUpdate", true).setMeta("addToHistory", false));
  return editor.state.doc.content.size - 1;
};
// The place comes first and then the commands, which begin on the document as it is when they are asked for.
export const writeAt = (editor: Editor, place: number) => editor.chain().setTextSelection(place).focus(null, { scrollIntoView: false }).run();
export const onlyTitle = (editor: Editor) => editor.state.doc.childCount === 1 && editor.state.doc.firstChild!.type.name === "heading";

const bind = (editor: Editor, prep: Prepared): Session => {
  const kids: PMNode[] = [];
  editor.state.doc.forEach((n) => kids.push(n));
  const spans = spansOf(prep.groups, kids);
  const i = prep.groups.reduce((n, g) => n + g.count, 0);
  // A document with nothing in it opens with an empty paragraph, which comes from no block.
  if (prep.groups.length && i !== kids.length) throw new Error(`The editor has ${kids.length} blocks and the text ${i}`);
  return { m: tune(editor.storage.markdown.manager), lead: prep.lead, spans };
};

// The final text. Untouched blocks are the same object, because ProseMirror does not make them again, and go out as they
// were. Inside a table or a list, only the row or the item that was edited is written again. Blank lines are kept.
const trailingWs = (raw: string) => raw.match(/\n*$/)![0];

const cellMd = (m: MarkdownManager, cell: PMNode) =>
  (cell.content.childCount ? cell.content.toJSON() : [])
    .map((p: JSONContent) => ser(m, [p]).replace(/\n+$/, ""))
    .join(" ")
    .replace(/\n+/g, " ")
    .replace(/(?<!\\)\|/g, "\\|")
    .trim();

// An edited table: each untouched row keeps its line.
const spliceTable = (m: MarkdownManager, orig: PMNode, raw: string, node: PMNode): string | null => {
  const lines = raw.replace(/\n+$/, "").split("\n");
  if (lines.length !== orig.childCount + 1 || node.childCount < 1) return null;
  if (node.child(0).childCount !== orig.child(0).childCount) return null; // the columns have changed
  const lineOf = new Map<PMNode, string>();
  orig.forEach((row, _o, i) => lineOf.set(row, lines[i === 0 ? 0 : i + 1]));
  const out: string[] = [];
  node.forEach((row, _o, i) => {
    out.push(lineOf.get(row) ?? `| ${Array.from({ length: row.childCount }, (_, k) => cellMd(m, row.child(k))).join(" | ")} |`);
    if (i === 0) out.push(lines[1]);
  });
  return out.join("\n");
};

// The items of a list as they are written, each one with what hangs from it.
const itemsOf = (tight: string, tasks: boolean): string[] | null => {
  if (!tasks) {
    const tok = plain.lexer(tight).find((t) => t.type === "list") as { items: { raw: string }[] } | undefined;
    return tok?.items.map((i) => i.raw) ?? null;
  }
  const out: string[] = [];
  const indent = tight.match(/^\s*/)![0];
  for (const line of tight.split(/(?<=\n)/)) {
    if (line.startsWith(indent) && /^[-*+]\s+\[[ xX]\]/.test(line.slice(indent.length))) out.push(line);
    else if (out.length) out[out.length - 1] += line;
    else return null;
  }
  return out;
};
const MARKER = /^(\s*)([-*+]|\d+[.)])(\s+)/;
// Another number for an item. What hangs from it moves with it if the number is wider.
const numbered = (raw: string, n: number) => {
  const k = raw.match(MARKER);
  if (!k || Number.parseInt(k[2]) === n) return raw;
  const mark = `${n}${k[2].at(-1)}`;
  const more = mark.length - k[2].length;
  const [first, ...rest] = raw.slice(k[0].length).split("\n");
  return [k[1] + mark + k[3] + first, ...rest.map((l) => (!l.trim() ? l : more > 0 ? " ".repeat(more) + l : l.replace(new RegExp(`^ {0,${-more}}`), "")))].join("\n");
};

// An edited list: each untouched item keeps its text wherever it goes, and the edited one keeps its marker.
const spliceList = (m: MarkdownManager, orig: PMNode, raw: string, node: PMNode): string | null => {
  const tight = raw.replace(/\n+$/, "");
  const items = itemsOf(tight, node.type.name === "taskList");
  if (!items || items.join("") !== tight || items.length !== orig.childCount) return null;
  const itemOf = new Map<PMNode, string>();
  orig.forEach((it, _o, i) => itemOf.set(it, items[i]));
  // 1, 2, 3 goes on being 1, 2, 3. Whoever writes 1, 1, 1 keeps it.
  const nums = items.map((r) => Number.parseInt(r.match(MARKER)?.[2] ?? ""));
  const count = nums.length > 0 && nums.every((n, i) => n === nums[0] + i) && (nums.length > 1 || nums[0] !== 1 || node.childCount > 1);
  let out = "";
  node.forEach((it, _o, i) => {
    const ref = items[Math.min(i, items.length - 1)];
    const known = itemOf.get(it);
    let md = known;
    if (md === undefined) {
      const marker = ref.match(MARKER);
      md = ser(m, [{ type: node.type.name, attrs: node.attrs, content: [it.toJSON()] }]).replace(/\n+$/, "");
      if (marker) md = md.replace(MARKER, `${marker[1]}${marker[2]}${marker[3]}`);
      md += (i < items.length ? trailingWs(items[i]) : "") || "\n";
    } else if (!md.endsWith("\n")) md += "\n"; // it was the last one
    out += count ? numbered(md, nums[0] + i) : md;
  });
  return out.replace(/\n+$/, "");
};

// An edited part that folds: what it has inside is one more text with blocks.
const spliceFold = (m: MarkdownManager, orig: PMNode, raw: string, node: PMNode): string | null => {
  const { head, body } = insideOf(raw);
  const tail = raw.match(/<\/details>\s*$/)![0].replace(/\n+$/, "");
  const kids = (n: PMNode) => Array.from({ length: n.childCount - 1 }, (_, i) => n.child(i + 1));
  const prep = prepare(m, body);
  const was = kids(orig);
  if (prep.content.length !== was.length) return null;
  const { text } = write({ m, lead: prep.lead, spans: spansOf(prep.groups, was) }, kids(node));
  const title = node.child(0).textContent;
  const start = title === orig.child(0).textContent ? head : `${foldText(title, "x").split("\n\nx")[0]}\n\n`;
  return `${start}${text.replace(/\n*$/, text.trim() ? trailingWs(body) || "\n\n" : "")}${tail}`;
};

const spansOf = (groups: Group[], kids: PMNode[]) => {
  let i = 0;
  return groups.map((group) => ({ group, nodes: kids.slice(i, (i += group.count)) }));
};

export const serialize = (editor: Editor, s: Session): { text: string; rewritten: number } => {
  const kids: PMNode[] = [];
  editor.state.doc.forEach((n) => kids.push(n));
  return write(s, kids);
};

const write = (s: Session, kids: PMNode[]): { text: string; rewritten: number } => {
  const m = s.m;
  const startOf = new Map<PMNode, number>();
  s.spans.forEach((sp, i) => sp.nodes.length && startOf.set(sp.nodes[0], i));

  // Pieces: untouched blocks, and gaps with new or edited nodes.
  type Piece = { span: number } | { nodes: PMNode[] };
  const pieces: Piece[] = [];
  const used = new Set<number>();
  for (let i = 0; i < kids.length; ) {
    const si = startOf.get(kids[i]);
    if (si !== undefined && !used.has(si) && s.spans[si].nodes.every((n, k) => kids[i + k] === n)) {
      pieces.push({ span: si });
      used.add(si);
      i += s.spans[si].nodes.length;
      continue;
    }
    const last = pieces[pieces.length - 1];
    if (last && "nodes" in last) last.nodes.push(kids[i]);
    else pieces.push({ nodes: [kids[i]] });
    i++;
  }
  // Nobody has touched anything.
  if (used.size === s.spans.length && pieces.every((p, i) => "span" in p && p.span === i)) return { text: s.lead + s.spans.map((x) => x.group.raw).join(""), rewritten: 0 };

  let out = s.lead;
  let rewritten = 0;
  let prevSpan = -1;
  // A blank line between two blocks that were not together before.
  const apart = () => {
    if (out.length > s.lead.length && !out.endsWith("\n\n")) out += out.endsWith("\n") ? "\n" : "\n\n";
  };
  pieces.forEach((pc, pi) => {
    if ("span" in pc) {
      if (pc.span !== prevSpan + 1) apart();
      out += s.spans[pc.span].group.raw;
      prevSpan = pc.span;
      return;
    }
    const next = pieces[pi + 1];
    const nextSpan = next && "span" in next ? next.span : s.spans.length;
    const gap = s.spans.slice(prevSpan + 1, nextSpan).filter((_, i) => !used.has(prevSpan + 1 + i)); // the original blocks that were in this gap
    const nodes = pc.nodes.filter((n) => !(n.type.name === "paragraph" && n.content.size === 0));
    if (!nodes.length) return;
    // One block in place of another of the same type: only what was touched is written again.
    let body: string | null = null;
    if (nodes.length === 1 && gap.length === 1 && gap[0].nodes.length === 1 && gap[0].nodes[0].type === nodes[0].type) {
      const t = nodes[0].type.name;
      const [was, raw] = [gap[0].nodes[0], gap[0].group.raw];
      if (t === "table") body = spliceTable(m, was, raw, nodes[0]);
      else if (t === "bulletList" || t === "orderedList" || t === "taskList") body = spliceList(m, was, raw, nodes[0]);
      else if (t === "fold") body = spliceFold(m, was, raw, nodes[0]);
    }
    if (body === null) body = nodes.map((n) => ser(m, [n.toJSON()]).replace(/\n+$/, "")).join("\n\n");
    // One space at the end of a line goes, two stay because they are a line break. The code is left as it is.
    if (!nodes.some((n) => n.type.name === "codeBlock" || n.type.name === "rawBlock")) body = body.replace(/(?<=\S) (?=\n|$)/g, "");
    rewritten += nodes.length;
    // Before: only when a new block is against another one with no blank line.
    if (!gap.length || prevSpan === s.spans.length - 1) apart();
    // After: what the last original block of the gap had.
    const tail = gap.length ? trailingWs(gap[gap.length - 1].group.raw) : nextSpan < s.spans.length ? "\n\n" : "\n";
    out += body + tail;
    if (gap.length) prevSpan = Math.max(prevSpan, s.spans.indexOf(gap[gap.length - 1]));
    else prevSpan = nextSpan - 1;
  });
  // The document ends as it ended.
  const end = s.spans.length ? trailingWs(s.spans[s.spans.length - 1].group.raw) : "\n";
  return { text: out.length > s.lead.length ? out.replace(/\n*$/, end) : out, rewritten };
};

// The Markdown parser on its own, to prepare the blocks.
export const manager = () => new MarkdownManager({ extensions: extensions() });
