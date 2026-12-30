import { type Editor, Extension, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { NEW_NOTICE, turnInto } from "./blockActions";
import { noAccents } from "./docs";

// Menus that open when a character is typed: "/" to insert a block and "@" to link a document or a company.
// `asks` is for something that is done only if it is chosen on purpose, and not because somebody pressed Enter to go on.
export type MenuItem = { title: string; sub?: string; kind?: string; asks?: boolean; run: (editor: Editor, range: Range) => void };

export const makeMenu = (name: string, char: string, getItems: (q: string, editor: Editor) => MenuItem[], empty: string) =>
  Extension.create({
    name,
    addProseMirrorPlugins() {
      return [
        Suggestion<MenuItem, MenuItem>({
          pluginKey: new PluginKey(name),
          editor: this.editor,
          char,
          allowSpaces: char === "@",
          items: ({ query, editor }) => getItems(query, editor).slice(0, 24),
          command: ({ editor, range, props }) => props.run(editor, range),
          render: () => {
            let el: HTMLDivElement | null = null;
            let sel = 0;
            let cur: SuggestionProps<MenuItem, MenuItem> | null = null;
            const first = () => (cur?.items[0]?.asks ? -1 : 0);
            const place = () => {
              const r = cur?.clientRect?.();
              if (!el || !r) return;
              // Under the cursor, or above it if there is no room.
              const h = el.offsetHeight || 240;
              const below = r.bottom + 6 + h <= window.innerHeight;
              el.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 336))}px`;
              el.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - h - 6)}px`;
            };
            const draw = () => {
              if (!el || !cur) return;
              el.innerHTML = "";
              cur.editor.view.dom.removeAttribute("aria-activedescendant");
              if (!cur.items.length) {
                const d = document.createElement("div");
                d.className = "menu-empty";
                d.textContent = empty;
                el.appendChild(d);
              }
              cur.items.forEach((it, i) => {
                const b = document.createElement("button");
                b.className = `menu-item${i === sel ? " on" : ""}`;
                b.type = "button";
                b.id = `${name}-${i}`;
                b.setAttribute("role", "option");
                b.setAttribute("aria-selected", String(i === sel));
                b.tabIndex = -1;
                const t = document.createElement("span");
                t.className = "menu-title";
                t.textContent = it.title;
                b.appendChild(t);
                if (it.sub) {
                  const s = document.createElement("span");
                  s.className = "menu-sub";
                  s.textContent = it.sub;
                  b.appendChild(s);
                }
                b.onmousedown = (e) => {
                  e.preventDefault();
                  cur?.command(it);
                };
                el!.appendChild(b);
                if (i !== sel) return;
                cur!.editor.view.dom.setAttribute("aria-activedescendant", b.id);
                b.scrollIntoView({ block: "nearest" });
              });
              place();
            };
            return {
              onStart: (p) => {
                cur = p;
                sel = first();
                el = document.createElement("div");
                el.className = "menu-pop";
                el.setAttribute("role", "listbox");
                el.setAttribute("aria-label", char === "/" ? "What to insert" : "What to name");
                document.body.appendChild(el);
                draw();
              },
              onUpdate: (p) => {
                cur = p;
                sel = first();
                draw();
              },
              onKeyDown: ({ event }) => {
                if (!cur) return false;
                if (event.key === "ArrowDown") {
                  if (!cur.items.length) return false;
                  sel = Math.min(sel + 1, cur.items.length - 1);
                  draw();
                  return true;
                }
                if (event.key === "ArrowUp") {
                  if (sel < 0) return false;
                  sel = Math.max(sel - 1, 0);
                  draw();
                  return true;
                }
                if (event.key === "Enter" && cur.items[sel]) {
                  cur.command(cur.items[sel]);
                  return true;
                }
                if (event.key === "Escape") {
                  el?.remove();
                  el = null;
                  return true;
                }
                return false;
              },
              onExit: (p) => {
                p.editor.view?.dom.removeAttribute("aria-activedescendant");
                el?.remove();
                el = null;
                cur = null;
              },
            };
          },
        }),
      ];
    },
  });

export const filterItems = (items: MenuItem[], q: string) => {
  const n = noAccents(q.trim());
  return n ? items.filter((i) => noAccents(`${i.title} ${i.sub ?? ""} ${i.kind ?? ""}`).includes(n)) : items;
};

// The blocks that "/" can insert. `pick` opens the files of the device.
const clear = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
export const slashItems = (pick?: (what: "picture" | "file") => void): MenuItem[] => [
  { title: "Text", sub: "A normal paragraph", run: (e, r) => clear(e, r).setParagraph().run() },
  { title: "Heading", sub: "The title of a section", run: (e, r) => clear(e, r).setHeading({ level: 2 }).run() },
  { title: "Subheading", sub: "A smaller heading", run: (e, r) => clear(e, r).setHeading({ level: 3 }).run() },
  { title: "To-do list", sub: "Boxes to tick, that can become follow-ups", kind: "task checkbox check", run: (e, r) => clear(e, r).toggleTaskList().run() },
  { title: "List", sub: "Bullet points", run: (e, r) => clear(e, r).toggleBulletList().run() },
  { title: "Numbered list", sub: "1, 2, 3…", run: (e, r) => clear(e, r).toggleOrderedList().run() },
  { title: "Table", sub: "Two columns and three rows", run: (e, r) => clear(e, r).insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run() },
  ...(pick
    ? [
        { title: "Picture", sub: "Or paste it, or drop it here. Up to 40 MB, and it is made smaller", kind: "image photo", run: (e: Editor, r: Range) => { clear(e, r).run(); pick("picture"); } },
        { title: "File", sub: "PDF, Word, Excel or PowerPoint, up to 10 MB", kind: "attach pdf", run: (e: Editor, r: Range) => { clear(e, r).run(); pick("file"); } },
      ]
    : []),
  { title: "Notice", sub: "A box that stands out", kind: "note callout warning", run: (e, r) => clear(e, r).insertContent(NEW_NOTICE()).run() },
  { title: "Folding part", sub: "A title that opens and closes what is under it", kind: "toggle details", run: (e, r) => { clear(e, r).run(); turnInto(e, "fold"); } },
  { title: "Quote", sub: "The words of somebody", run: (e, r) => clear(e, r).toggleBlockquote().run() },
  { title: "Code", sub: "Letters of the same width, with nothing changed", kind: "pre", run: (e, r) => clear(e, r).setCodeBlock().run() },
  { title: "Divider", sub: "A horizontal line", run: (e, r) => clear(e, r).setHorizontalRule().run() },
  { title: "Link to a document or company", sub: "Type @ and the name", run: (e, r) => clear(e, r).insertContent("@").run() },
];

// A link with its text, and a space after it to go on writing.
export const insertLink = (e: Editor, r: Range, text: string, href: string) =>
  e
    .chain()
    .focus()
    .deleteRange(r)
    .insertContent([{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }])
    .run();
