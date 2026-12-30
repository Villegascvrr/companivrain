import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import { type NoticeKind, NOTICES } from "./notices";

// What is added to a document when it is read, after the filter of its HTML: notices with their colour, and the words that
// somebody has corrected, marked.

type Parent = { children: (RootContent | ElementContent)[] };
const isEl = (n: unknown): n is Element => (n as Element)?.type === "element";
const walk = (n: Parent, f: (e: Element) => void) => n.children.forEach((c) => { if (isEl(c)) { f(c); walk(c, f); } });

// > [!NOTE] is a quote in any reader of Markdown, and a notice in GitHub and here.
export const notices = () => (tree: Root) =>
  walk(tree, (e) => {
    if (e.tagName !== "blockquote") return;
    const p = e.children.find(isEl);
    const first = p?.tagName === "p" ? p.children[0] : undefined;
    const m = first?.type === "text" ? first.value.match(/^\[!([A-Za-z]+)\][ \t]*(?:\n|$)/) : null;
    if (!m || !p || first?.type !== "text" || !(m[1].toUpperCase() in NOTICES)) return;
    const kind = m[1].toUpperCase() as NoticeKind;
    first.value = first.value.slice(m[0].length);
    if (!first.value) {
      p.children.shift();
      if (isEl(p.children[0]) && p.children[0].tagName === "br") p.children.shift();
    }
    if (!p.children.length) e.children = e.children.filter((x) => x !== p);
    e.tagName = "div";
    e.properties = { className: ["notice", `notice-${kind.toLowerCase()}`], role: "note" };
    e.children.unshift({ type: "element", tagName: "p", properties: { className: ["notice-t"] }, children: [{ type: "text", value: NOTICES[kind] }] });
  });

const BLOCKS = new Set(["p", "li", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "summary", "dt", "dd", "pre"]);
export type Quote = { id: string; quote: string };
const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();
// The words of a correction, inside one paragraph. The ones that were changed since are not marked, and stay in the list below.
export const marks = (quotes: Quote[]) => () => (tree: Root) => {
  const left = quotes.filter((q) => squeeze(q.quote).length > 1);
  if (!left.length) return;
  walk(tree, (block) => {
    if (!BLOCKS.has(block.tagName) || !left.length) return;
    const texts: { node: Text; parent: Element }[] = [];
    const gather = (e: Element) => e.children.forEach((c) => { if (c.type === "text") texts.push({ node: c, parent: e }); else if (isEl(c) && !BLOCKS.has(c.tagName) && c.tagName !== "ul" && c.tagName !== "ol") gather(c); });
    gather(block);
    for (const q of [...left]) {
      // The text of the block with each run of spaces as one, and where each letter comes from.
      let all = "";
      const from: [number, number][] = [];
      texts.forEach(({ node }, k) => [...node.value].reduce((at, ch) => {
        const c = /\s/.test(ch) ? " " : ch;
        if (c !== " " || !all.endsWith(" ")) {
          all += c;
          for (let z = 0; z < c.length; z++) from.push([k, at + z]);
        }
        return at + ch.length;
      }, 0));
      const words = squeeze(q.quote);
      const i = all.indexOf(words);
      if (i < 0) continue;
      left.splice(left.indexOf(q), 1);
      const [a, b] = [from[i], from[i + words.length - 1]];
      for (let k = b[0]; k >= a[0]; k--) {
        const { node, parent } = texts[k];
        const start = k === a[0] ? a[1] : 0;
        const end = k === b[0] ? b[1] + 1 : node.value.length;
        if (!node.value.slice(start, end).trim()) continue;
        const inside: Text = { type: "text", value: node.value.slice(start, end) };
        const mark: Element = { type: "element", tagName: "mark", properties: { dataComment: q.id, dataLast: k === b[0] ? "1" : undefined }, children: [inside] };
        const pieces = [{ type: "text", value: node.value.slice(0, start) } as Text, mark, { type: "text", value: node.value.slice(end) } as Text].filter((x) => x.type !== "text" || x.value);
        parent.children.splice(parent.children.indexOf(node), 1, ...pieces);
        texts.splice(k, 1, ...pieces.map((x) => (x.type === "text" ? { node: x, parent } : { node: inside, parent: mark })));
      }
    }
  });
};
