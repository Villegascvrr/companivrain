import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Editor } from "@tiptap/core";
import { ChevronRight } from "lucide-react";
import { PageHelp } from "../components/first/Guide";
import { SaveBadge } from "../components/frame/Sidebar";
import { Skeleton } from "../components/base/Skeleton";
import { Ico } from "../components/base/ui";
import { safeHref } from "../lib/text/address";
import { extensions, lineAtEnd, load, onlyTitle, placeToWrite, writeAt, prepare, serialize, type Session, tune } from "../lib/docs/blockEditor";
import { useCrm } from "../lib/crm/crm";
import { readable } from "../lib/text/dates";
import { isArchive, readOnly, relLink, resolveLink, sectionOf, splitFront } from "../lib/docs/docs";
import { MoveKeys } from "../lib/docs/blockActions";
import { filterItems, insertLink, makeMenu, type MenuItem, slashItems } from "../lib/docs/editorMenus";
import { companyName } from "../lib/tables/lookup";
import { hasFormat, pasteMarkdown } from "../lib/text/paste";
import { type Op } from "../lib/github/saver";
import { blankDoc, FOLDERS_FOR_NEW } from "../lib/docs/templates";
import { toast, toastError } from "../components/base/Toast";
import { fileHref, go, useBrain } from "../store";
import { EditorNotices } from "./EditorNotices";
import { EditorToolbar, type Target } from "./EditorToolbar";
import { BlockHandle } from "./editor/BlockHandle";
import { type BarMode, SelectionBar } from "./editor/SelectionBar";
import { useFiles } from "./editor/useFiles";
import { lf, useSaving } from "./useSaving";
import "./docs.css";
import "./editor/editor.css";

const RawEditor = React.lazy(() => import("./RawEditor").then((m) => ({ default: m.RawEditor })));
const NOT_SAFE = "This document has something that the editor with formatting would change, so it is edited as text.";

// A document, written over its formatting and never over its Markdown. Only the blocks that somebody touches are written
// again (lib/docs/blockEditor.ts). The header is not shown and is written when it is saved.
export const DocEditor: React.FC<{ path: string }> = ({ path }) => {
  const { me, read, blobOf, flush, save, titleFor, files } = useBrain();
  const crm = useCrm();
  const there = !!blobOf(path) && !readOnly(path);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<Editor | null>(null);
  const blocks = useRef<Session | null>(null);
  const front = useRef("");
  const [ed, setEd] = useState<Editor | null>(null);
  const [, redraw] = useState(0);
  const [left, setLeft] = useState<{ base: string; text: string } | null>(null);
  const [raw, setRaw] = useState(false);
  const [round, setRound] = useState(0);
  const [mode, setMode] = useState<BarMode>("marks");
  const [pressed, setPressed] = useState(false);
  const put = useFiles(path, () => void soon.current());
  const write = () => (editor.current && blocks.current ? front.current + serialize(editor.current, blocks.current).text : null);
  const saving = useSaving(path, write, write, put.beside);
  // A picture goes to the brain at once, because the copy of the draft that this browser keeps has only the text.
  const soon = useRef(async () => undefined as void);
  soon.current = () => saving.push(true);

  // What "@" offers. A document goes in as a link. A company or a person, as its name and its id.
  const docs = useMemo<Target[]>(() => files.filter((f) => f.path.endsWith(".md") && !isArchive(f.path) && f.path !== path).map((f) => ({ title: titleFor(f.path).replace(/[[\]]/g, ""), sub: sectionOf(f.path), path: f.path })), [files, titleFor, path]);
  const mentions = useMemo<MenuItem[]>(() => {
    const text = (t: string): MenuItem["run"] => (e, r) => void e.chain().focus().insertContentAt(r, `${t} `).run();
    return [
      ...(crm?.companies ?? []).map((c) => ({ title: c.name, sub: "Company", run: text(`${c.name} (${c.company_id})`) })),
      ...docs.map((d) => ({ title: d.title, sub: d.sub, run: (e: Editor, r: Parameters<MenuItem["run"]>[1]) => void insertLink(e, r, d.title, relLink(path, d.path)) })),
      ...(crm?.people ?? []).map((p) => ({ title: p.name, sub: p.company_id && crm ? companyName(crm, p.company_id) : "Person", run: text(`${p.name} (${p.person_id})`) })),
    ];
  }, [crm, docs, path]);
  // The last one of "@": a page that does not exist yet, with its link already in place.
  const newPage = (q: string): MenuItem[] => {
    const title = q.trim().replace(/\s+/g, " ");
    if (title.length < 2 || mentions.some((m) => m.title.toLowerCase() === title.toLowerCase())) return [];
    const folder = FOLDERS_FOR_NEW.some((f) => path.startsWith(`${f}/`)) ? path.split("/").slice(0, -1).join("/") : "notes";
    const doc = blankDoc(title, folder, me);
    return [{
      title: `Create the page "${title}"`,
      sub: `In ${sectionOf(doc.path)}. ${matchMedia("(hover: none)").matches ? "Touch it" : "Arrow down and Enter"}`,
      asks: true,
      run: (e, r) => {
        const href = relLink(path, doc.path);
        const link = () => void insertLink(e, r, title.replace(/[[\]]/g, ""), href);
        if (blobOf(doc.path)) return link();
        const label = `new document "${title}"`;
        const op: Op = { path: doc.path, label, apply: (now) => now ?? doc.text };
        link();
        void save(op).then(() => toast(`"${title}" is in ${sectionOf(doc.path)}${matchMedia("(hover: none)").matches ? "" : ". Ctrl and a click on its name open it"}`, () => {
          void save({ path: doc.path, label: `take back ${label}`, apply: (now) => (now === doc.text ? "" : now ?? "") }).catch(toastError);
          if (e.isDestroyed) return;
          const tr = e.state.tr;
          e.state.doc.descendants((n, pos) => void n.marks.forEach((k) => k.type.name === "link" && k.attrs.href === href && tr.removeMark(pos, pos + n.nodeSize, k)));
          e.view.dispatch(tr);
        }), toastError);
      },
    }];
  };
  const offered = useRef<(q: string) => MenuItem[]>(() => []);
  offered.current = (q) => [...filterItems(mentions, q).slice(0, 11), ...newPage(q)];

  const putRef = useRef(put);
  putRef.current = put;

  const show = (text: string) => {
    editor.current?.destroy();
    editor.current = blocks.current = null;
    const f = splitFront(lf(text));
    front.current = f.raw;
    const e: Editor = new Editor({
      element: host.current,
      extensions: [
        ...extensions((src) => putRef.current.open(src)),
        MoveKeys,
        makeMenu("slashMenu", "/", (q, ed) => filterItems(slashItems((what) => putRef.current.pick(ed, what)), q), "Nothing with that name"),
        makeMenu("mentionMenu", "@", (q) => offered.current(q), "Type two letters of a document, a company or a person"),
      ],
      content: { type: "doc", content: [{ type: "paragraph" }] },
      editorProps: {
        attributes: { class: "md tiptap-doc", spellcheck: "true", role: "textbox", "aria-multiline": "true", "aria-label": "Text of the document" },
        // Text with the marks of Markdown goes in with its formatting. With Shift, it stays as it is written.
        handlePaste: (view, ev) => {
          const d = ev.clipboardData;
          if (!d) return false;
          const [html, text] = [d.getData("text/html"), d.getData("text/plain")];
          const words = html.replace(/<style[\s\S]*?<\/style>|<[^>]*>/g, "").trim();
          // Word and Excel send a picture of the text too. The text is worth more.
          if (d.files.length && !words) return void putRef.current.add(e, [...d.files]), true;
          if (/<img[^>]+src=["']?(data|blob|file):/i.test(html)) setTimeout(() => void putRef.current.adopt(e));
          if (hasFormat(html) || (view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey || e.isActive("codeBlock") || e.isActive("table")) return false;
          return pasteMarkdown(e, text);
        },
        handleDrop: (view, ev, _slice, moved) => {
          const dropped = [...(ev.dataTransfer?.files ?? [])];
          if (moved || !dropped.length) return false;
          ev.preventDefault();
          putRef.current.add(e, dropped, view.posAtCoords({ left: ev.clientX, top: ev.clientY })?.pos).catch(toastError);
          return true;
        },
        // Ctrl K is the search of the app. With words selected, or on a link, it is the link.
        handleKeyDown: (_view, ev) => {
          if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== "k" || (e.state.selection.empty && !e.isActive("link"))) return false;
          ev.preventDefault();
          ev.stopPropagation();
          setMode("link");
          return true;
        },
        // A click puts the cursor. With Ctrl or Cmd, it opens the link.
        handleClick: (_view, _pos, ev) => {
          const a = ev.target instanceof Element && ev.target.closest("a");
          if (!a || !(ev.ctrlKey || ev.metaKey)) return false;
          const href = a.getAttribute("href") ?? "";
          const to = resolveLink(path, href);
          if (to) go(fileHref(to.path, to.hash));
          else if (safeHref(href)) window.open(href, "_blank", "noopener");
          return true;
        },
      },
    });
    try {
      const s = load(e, prepare(tune(e.storage.markdown.manager), f.body));
      // Before anybody touches it, it has to give back exactly what it was given.
      if (serialize(e, s).text !== f.body) throw new Error("It does not come back the same");
      blocks.current = s;
    } catch {
      e.destroy();
      return setRaw(true);
    }
    e.on("update", saving.touched);
    e.on("transaction", () => redraw((n) => n + 1));
    e.on("focus", () => redraw((n) => n + 1));
    e.on("blur", () => redraw((n) => n + 1));
    editor.current = e;
    setEd(e);
    // The cursor is where one writes. On a phone that brings the keyboard, so there it is only for a page with nothing in it yet.
    if (onlyTitle(e) || !matchMedia("(hover: none)").matches) writeAt(e, placeToWrite(e));
  };
  useEffect(() => {
    if (!there) return;
    let alive = true;
    void read(path).then((t) => {
      if (!alive || !host.current) return;
      show(t);
      if (editor.current) setLeft(saving.open(t));
    });
    return () => {
      alive = false;
      editor.current?.destroy();
      editor.current = null;
      setEd(null);
    };
  }, [path, there, round]); // eslint-disable-line react-hooks/exhaustive-deps

  // The raw editor says what is wrong with a path that cannot be edited.
  if (raw || !there) return <Suspense fallback={<Skeleton page lines={14} />}><RawEditor path={path} why={raw ? NOT_SAFE : undefined} /></Suspense>;
  const { fields } = splitFront(front.current);
  return (
    <div className="doc-editor">
      <div className="doc-bar">
        <div className="crumbs">{sectionOf(path)} <Ico i={ChevronRight} size={14} /> <b>{titleFor(path)}</b> <PageHelp /></div>
        <div className="actions">
          {put.busy ? <span className="save pending">Preparing {put.busy === 1 ? "a file" : `${put.busy} files`}…</span> : saving.dirty ? <span className="save pending">Changes not saved yet…</span> : <SaveBadge />}
          <button className="btn ghost" onClick={() => void saving.leaveTo(`#/app/raw/${encodeURI(path)}`)} title="Edit the text with its marks">As text</button>
          <button className="primary" onClick={() => void saving.done()}>Done</button>
        </div>
      </div>
      {ed && <EditorToolbar ed={ed} path={path} targets={docs} onPicture={() => put.pick(ed, "file")} onComment={() => setMode("comment")} />}
      {ed && <SelectionBar ed={ed} path={path} targets={docs} mode={mode} setMode={setMode} pressed={pressed} />}
      <EditorNotices
        path={path}
        saving={saving}
        left={!!left}
        onRecover={() => { show(left!.text); saving.recover(left!); setLeft(null); }}
        onDiscard={() => { saving.forgetDraft(); setLeft(null); }}
        onReload={() => void saving.push(true).then(flush).then(() => setRound((n) => n + 1))}
      />
      <div className="doc-page" onPointerDown={() => { setPressed(true); setMode("marks"); window.addEventListener("pointerup", () => setPressed(false), { once: true }); }}>
        {ed && <BlockHandle ed={ed} host={host} />}
        {fields.updated && <div className="meta"><span>Updated {readable(fields.updated, { day: "numeric", month: "long", year: "numeric" })}</span></div>}
        {!ed && <Skeleton lines={12} />}
        <div ref={host} className="tiptap-host" onClick={(ev) => {
          // Under the last line there is white paper, and whoever presses there wants to go on writing.
          const last = ed?.view.dom.lastElementChild;
          if (ed && last && ev.clientY > last.getBoundingClientRect().bottom) writeAt(ed, lineAtEnd(ed));
        }} />
        <div className="hint">Type <kbd>/</kbd> for a heading, a to-do list, a picture or a table, and <kbd>@</kbd> to name a company, a person or another document. Paste or drop pictures (up to 40 MB, made smaller here) and files (up to 10 MB). Alt and the arrows move a block. Ctrl and a click open a link.</div>
      </div>
    </div>
  );
};
