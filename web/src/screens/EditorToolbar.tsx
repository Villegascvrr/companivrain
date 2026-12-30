import React, { useMemo, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Ellipsis, ImagePlus, List, ListOrdered, ListTodo, MessageSquareText, Redo2, Table2, Undo2 } from "lucide-react";
import { MenuButton } from "../components/base/Menu";
import { Ico } from "../components/base/ui";
import { blockHere, kindHere, TURNS, type Turn, turnInto } from "../lib/docs/blockActions";
import { NOTICES } from "../lib/docs/blockNodes";
import { noAccents, relLink } from "../lib/docs/docs";
import { blockMenu } from "./editor/BlockHandle";

// The formatting bar of the block editor.
export type Target = { title: string; sub: string; path: string };

export const Btn: React.FC<{ on?: boolean; title: string; onClick: () => void; children: React.ReactNode }> = ({ on, title, onClick, children }) => (
  <button type="button" className={`tb ${on ? "on" : ""}`} title={title} aria-label={title} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
);

export const EditorToolbar: React.FC<{ ed: Editor; path: string; targets: Target[]; onPicture: () => void; onComment: () => void }> = ({ ed, path, targets, onPicture, onComment }) => {
  const [link, setLink] = useState(false);
  const c = () => ed.chain().focus();
  const kind = kindHere(ed);
  const here = blockHere(ed.state);
  return (
    <div className="toolbar-ed">
      <select value={kind} aria-label="Kind of text" onChange={(e) => turnInto(ed, e.target.value as Turn)}>
        {!kind && <option value="">Other</option>}
        {TURNS.map((t) => <option key={t.id} value={t.id}>{t.t}</option>)}
      </select>
      {kind === "note" && (
        <select value={ed.getAttributes("blockquote").notice} aria-label="Kind of notice" onChange={(e) => c().updateAttributes("blockquote", { notice: e.target.value }).run()}>
          {Object.entries(NOTICES).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select>
      )}
      <span className="tb-sep" />
      <Btn on={ed.isActive("bold")} title="Bold (Ctrl+B)" onClick={() => c().toggleBold().run()}><b>B</b></Btn>
      <Btn on={ed.isActive("italic")} title="Italic (Ctrl+I)" onClick={() => c().toggleItalic().run()}><i>I</i></Btn>
      <Btn on={ed.isActive("underline")} title="Underline (Ctrl+U)" onClick={() => c().toggleUnderline().run()}><u>U</u></Btn>
      <Btn on={ed.isActive("strike")} title="Strike out" onClick={() => c().toggleStrike().run()}><s>S</s></Btn>
      <Btn on={ed.isActive("link") || link} title="Link" onClick={() => setLink(!link)}>Link</Btn>
      <span className="tb-sep" />
      <Btn on={ed.isActive("bulletList")} title="List" onClick={() => c().toggleBulletList().run()}><Ico i={List} /></Btn>
      <Btn on={ed.isActive("orderedList")} title="Numbered list" onClick={() => c().toggleOrderedList().run()}><Ico i={ListOrdered} /></Btn>
      <Btn on={ed.isActive("taskList")} title="To-do list" onClick={() => c().toggleTaskList().run()}><Ico i={ListTodo} /></Btn>
      <Btn title="Table" onClick={() => c().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}><Ico i={Table2} /></Btn>
      <Btn title="Picture or file. Photos up to 40 MB, other files up to 10 MB" onClick={onPicture}><Ico i={ImagePlus} size={15} /> Picture</Btn>
      {here && <MenuButton className="tb" label="This block: move it, copy it, turn it into something else" items={() => blockMenu(ed, blockHere(ed.state)!)}><Ico i={Ellipsis} size={15} /> Block</MenuButton>}
      {!ed.state.selection.empty && window.matchMedia("(hover: none)").matches && <Btn title="Correct or clarify the words that are selected" onClick={onComment}><Ico i={MessageSquareText} size={15} /> Correct</Btn>}
      <span className="tb-sep" />
      <Btn title="Undo (Ctrl+Z)" onClick={() => c().undo().run()}><Ico i={Undo2} size={15} /></Btn>
      <Btn title="Redo (Ctrl+Y)" onClick={() => c().redo().run()}><Ico i={Redo2} size={15} /></Btn>
      {ed.isActive("table") && (
        <div className="tb-table">
          <span className="muted small">Table:</span>
          <Btn title="Row below" onClick={() => c().addRowAfter().run()}>+ row</Btn>
          <Btn title="Column on the right" onClick={() => c().addColumnAfter().run()}>+ column</Btn>
          <Btn title="Remove this row" onClick={() => c().deleteRow().run()}>− row</Btn>
          <Btn title="Remove this column" onClick={() => c().deleteColumn().run()}>− column</Btn>
        </div>
      )}
      {link && <LinkBox ed={ed} path={path} targets={targets} onClose={() => setLink(false)} />}
    </div>
  );
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]+$/i;
const ADDRESS = /^(https?:\/\/|www\.|mailto:)/i;
const hrefOf = (v: string) => (EMAIL.test(v) ? `mailto:${v}` : /^www\./i.test(v) ? `https://${v}` : v);

// An address is pasted, or a document is found by its name.
export const LinkBox: React.FC<{ ed: Editor; path: string; targets: Target[]; onClose: () => void }> = ({ ed, path, targets, onClose }) => {
  const [q, setQ] = useState(() => (ed.getAttributes("link").href as string | undefined) ?? "");
  const [at, setAt] = useState(0);
  const v = q.trim();
  const isAddress = ADDRESS.test(v) || EMAIL.test(v);
  const options = useMemo(() => (isAddress || v.length < 2 ? [] : targets.filter((t) => noAccents(v).split(/\s+/).every((w) => noAccents(`${t.title} ${t.sub} ${t.path}`).includes(w))).slice(0, 8)), [v, targets, isAddress]);
  const put = (href: string, text: string) => {
    if (ed.state.selection.empty && !ed.isActive("link")) ed.chain().focus().insertContent([{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
    else ed.chain().focus().extendMarkRange("link").setLink({ href }).run();
    onClose();
  };
  return (
    <div className="link-box">
      <input
        autoFocus
        value={q}
        onChange={(e) => { setQ(e.target.value); setAt(0); }}
        placeholder="Paste an address or type the name of a document"
        aria-label="Where the link goes"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setAt((n) => Math.max(0, Math.min(options.length - 1, n + (e.key === "ArrowDown" ? 1 : -1))));
          }
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (isAddress) put(hrefOf(v), v);
          else if (options[at]) put(relLink(path, options[at].path), options[at].title);
        }}
      />
      {ed.isActive("link") && <button className="link small" onClick={() => { ed.chain().focus().extendMarkRange("link").unsetLink().run(); onClose(); }}>Remove the link</button>}
      {!options.length && v.length > 1 && !isAddress && v !== ed.getAttributes("link").href && <span className="muted small">No document with that name. An address starts with https://</span>}
      {options.length > 0 && (
        <div className="opts">
          {options.map((o, i) => <button key={o.path} className={i === at ? "on" : ""} onClick={() => put(relLink(path, o.path), o.title)}>{o.title} <span className="muted small">· {o.sub}</span></button>)}
        </div>
      )}
    </div>
  );
};
