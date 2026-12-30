import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { extensions, load, manager, prepare, serialize } from "../src/lib/docs/blockEditor";
import { root } from "./brain";

// The block editor asks the browser for the text of an HTML, and here there is no browser.
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: "\u00a0" };
const textOf = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&(#\d+|\w+);/g, (all, e: string) => (e[0] === "#" ? String.fromCodePoint(Number(e.slice(1))) : entities[e] ?? all));
Object.assign(globalThis, { DOMParser: class { parseFromString = (html: string) => ({ body: { textContent: textOf(html) } }); } });

export const open = (body: string) => {
  const m = manager();
  const prep = prepare(m, body);
  const editor = new Editor({ element: null, extensions: extensions(), content: { type: "doc", content: [{ type: "paragraph" }] } });
  // The same way in as the app.
  const session = load(editor, prep);
  return { editor, session, prep, text: () => serialize(editor, session).text };
};
// Where the first node that passes starts.
export const find = (doc: PMNode, ok: (n: PMNode) => boolean) => {
  let at = -1;
  doc.descendants((n, pos) => {
    if (at < 0 && ok(n)) at = pos;
    return at < 0;
  });
  if (at < 0) throw new Error("There is no such node");
  return at;
};
// Every document of the brain around the app.
export const documents = () => {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!/^(web|dist|node_modules|\.git)$/.test(path)) walk(path);
      } else if (path.endsWith(".md")) out.push(path);
    }
  };
  walk("");
  return out;
};
