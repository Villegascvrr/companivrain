import React, { useEffect, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import { ChevronRight, FileText } from "lucide-react";
import { PageHelp } from "../components/first/Guide";
import { Markdown } from "../components/docs/Markdown";
import { SaveBadge } from "../components/frame/Sidebar";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico } from "../components/base/ui";
import { readOnly, sectionOf, splitFront } from "../lib/docs/docs";
import { tableAt } from "../lib/tables/tables";
import { editHref, fileHref, useBrain } from "../store";
import { csvProblem } from "./docs";
import { EditorNotices } from "./EditorNotices";
import { lf, useSaving } from "./useSaving";
import "./docs.css";

const PROSE = [markdown(), EditorView.lineWrapping];
const PLAIN = [EditorView.lineWrapping];

// The text of a file with its marks. The header of a document is not shown, because it is written when it is saved.
export const RawEditor: React.FC<{ path: string; why?: string }> = ({ path, why }) => {
  const { read, blobOf, flush, titleFor } = useBrain();
  const there = !!blobOf(path);
  const doc = path.endsWith(".md");
  const table = /\.(csv|tsv)$/.test(path);
  const closed = !there || readOnly(path) || !!tableAt(path) || !(doc || table);
  const front = useRef("");
  const lastBreak = useRef(""); // a file that ends in a line break goes on doing it
  const [body, setBody] = useState<string | null>(null);
  const live = useRef("");
  const [left, setLeft] = useState<{ base: string; text: string } | null>(null);
  const [preview, setPreview] = useState(true);
  const [round, setRound] = useState(0);
  const problem = table && body !== null ? csvProblem(body) : null;
  const typed = () => `${front.current}${live.current}${live.current.endsWith("\n") ? "" : lastBreak.current}`;
  const saving = useSaving(path, () => (table && csvProblem(live.current) ? null : typed()), typed);

  const show = (text: string) => {
    const f = splitFront(lf(text));
    front.current = doc ? f.raw : "";
    live.current = doc ? f.body : lf(text);
    lastBreak.current = /\n$/.test(text) ? "\n" : "";
    setBody(live.current);
  };
  useEffect(() => {
    if (closed) return;
    let alive = true;
    void read(path).then((t) => {
      if (!alive) return;
      show(t);
      setLeft(saving.open(t));
    });
    return () => {
      alive = false;
    };
  }, [path, closed, round]); // eslint-disable-line react-hooks/exhaustive-deps

  if (closed)
    return (
      <div className="page">
        <Blank i={FileText} title={there ? "This file is not edited as text" : "This document does not exist"} action={there && <a className="btn primary" href={fileHref(path)}>Open it</a>}>
          {!there ? "It may have been moved or removed." : tableAt(path) ? "The rows of this table are edited one by one, from its own screen or from the table itself." : "It is part of how the brain works, so it is changed in the repository."}
        </Blank>
      </div>
    );
  if (body === null) return <Skeleton page lines={14} />;

  const change = (v: string) => {
    live.current = v;
    setBody(v);
    saving.touched();
  };
  return (
    <div className="editor-page">
      <div className="doc-bar">
        <div className="crumbs">{sectionOf(path)} <Ico i={ChevronRight} size={14} /> <b>{titleFor(path)}</b> <PageHelp /></div>
        <div className="actions">
          {saving.dirty ? <span className="save pending">Changes not saved yet…</span> : <SaveBadge />}
          {doc && !why && <button className="btn ghost" onClick={() => void saving.leaveTo(editHref(path))} title="Back to the editor with formatting">With formatting</button>}
          {doc && <button onClick={() => setPreview(!preview)}>{preview ? "Hide the preview" : "Preview"}</button>}
          <button className="primary" disabled={!!problem} onClick={() => void saving.done()}>Done</button>
        </div>
      </div>
      {why && <div className="notice">{why}</div>}
      <EditorNotices
        path={path}
        saving={saving}
        left={!!left}
        onRecover={() => { show(left!.text); saving.recover(left!); setLeft(null); }}
        onDiscard={() => { saving.forgetDraft(); setLeft(null); }}
        onReload={() => void saving.push(true).then(flush).then(() => setRound(round + 1))}
      />
      {problem && <div className="notice review">{problem} It is saved when this is right.</div>}
      <div className={`split ${table || !preview ? "single" : ""}`}>
        <div className="pane">
          <CodeMirror value={body} autoFocus={!matchMedia("(hover: none)").matches} onChange={change} extensions={doc ? PROSE : PLAIN} basicSetup={{ lineNumbers: table, foldGutter: false }} height="100%" aria-label="Text of the document" />
        </div>
        {doc && preview && <div className="pane preview"><Markdown text={body} from={path} /></div>}
      </div>
    </div>
  );
};
