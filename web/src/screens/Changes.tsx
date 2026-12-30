import React, { useEffect, useState } from "react";
import { History } from "lucide-react";
import { Skeleton } from "../components/base/Skeleton";
import { toastError } from "../components/base/Toast";
import { Blank, Ico, PageHead } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { commitWhen, Diff } from "../components/docs/Versions";
import { columnName, inWords } from "../lib/tables/columns";
import { useRetry } from "../lib/screen/useFile";
import { memberName } from "../lib/brain/config";
import { useCrm } from "../lib/crm/crm";
import { splitFront } from "../lib/docs/docs";
import { companyName, personById } from "../lib/tables/lookup";
import type { Saved } from "../lib/github/saver";
import { authorOf, type Commit, messageOf } from "../lib/github/source";
import { tableAt } from "../lib/tables/tables";
import { fileHref, useBrain } from "../store";
import { clearToasts } from "../components/base/Toast";
import { opTakeBack, rowEdits, type RowEdit, type Standing, standingOf } from "./docs";
import "./docs.css";

type FileEdit = Saved["files"][number];
const KIND = { new: "New row", gone: "Removed", changed: "" };

// A row of a table, cell by cell and in words.
const RowChange: React.FC<{ path: string; r: RowEdit }> = ({ path, r }) => {
  const crm = useCrm();
  const words = (col: string, v: string) => (!v ? "empty" : crm && col === "company_id" ? companyName(crm, v) : crm && col === "person_id" ? personById(crm, v)?.name ?? v : inWords(tableAt(path), col, v));
  const name = r.row.name || (crm && r.row.company_id ? companyName(crm, r.row.company_id) : "");
  return (
    <div className="row-change">
      <div className="small"><b>{r.id}</b>{name && ` · ${name}`}{KIND[r.kind] && <span className="tag grey">{KIND[r.kind]}</span>}</div>
      {r.cells.map((c) => (
        <div key={c.col} className="cell-change">
          <span className="muted small">{columnName(c.col)}</span>
          <span>{r.kind === "changed" && <><span className="d-del">{words(c.col, c.was)}</span> </>}<span className="d-add">{words(c.col, c.now)}</span></span>
        </div>
      ))}
    </div>
  );
};

const FileChange: React.FC<{ f: FileEdit; label: string; state: Standing | undefined; alone: boolean }> = ({ f, label, state, alone }) => {
  const { me, titleFor } = useBrain();
  const run = useRun();
  const [open, setOpen] = useState(state !== "undone");
  const rows = tableAt(f.path) ? rowEdits(f.before ?? `${f.after.split("\n", 1)[0]}\n`, f.after || `${(f.before ?? "").split("\n", 1)[0]}\n`) : null;
  const body = (t: string) => (f.path.endsWith(".md") ? splitFront(t).body : t);
  const undo = () => void run(opTakeBack(f.path, f.before, f.after, me, label), "This file is as it was", undefined, true);
  return (
    <div className="file-change">
      <div className="row-between">
        <div><button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{titleFor(f.path)}</button> <a className="muted small" href={fileHref(f.path)}>{f.path}</a></div>
        <span className="file-change-state">
          {f.before === null && <span className="tag grey">New file</span>}{f.after === "" && <span className="tag grey">Removed</span>}
          {state === "undone" && !alone && <span className="tag grey">Undone</span>}
          {state === "changed" && <span className="tag amber" title="The same lines have changed since, so it cannot be taken back by itself">Changed since</span>}
          {state === "there" && !alone && <button className="link small" onClick={undo} title="Take back only this file. What was done afterwards stays">Undo only this file</button>}
        </span>
      </div>
      {open && (rows ? rows.map((r) => <RowChange key={r.id} path={f.path} r={r} />) : <Diff before={body(f.before ?? "")} after={body(f.after)} max={80} />)}
    </div>
  );
};

// One thing that was done, with every file that it wrote. It is taken back whole, in one save.
const Card: React.FC<{ e: Saved }> = ({ e }) => {
  const { me, read, blobOf, stamp } = useBrain();
  const run = useRun();
  const [states, setStates] = useState<Record<string, Standing>>({});
  const [busy, setBusy] = useState(false);
  const key = e.files.map((f) => stamp(f.path)).join("|");
  useEffect(() => {
    let alive = true;
    void Promise.all(e.files.map(async (f) => [f.path, standingOf(f, blobOf(f.path) ? await read(f.path).catch(() => null) : null)] as const)).then((x) => alive && setStates(Object.fromEntries(x)));
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = e.labels.join("; ");
  const known = Object.keys(states).length > 0;
  const there = e.files.filter((f) => states[f.path] === "there");
  const undone = known && e.files.every((f) => states[f.path] === "undone");
  const blocked = e.files.some((f) => states[f.path] === "changed");
  const undo = async () => {
    setBusy(true);
    clearToasts();
    await run(there.map((f) => opTakeBack(f.path, f.before, f.after, me, label)), there.length === 1 ? "Undone" : `Undone, in ${there.length} files`, undefined, true);
    setBusy(false);
  };
  return (
    <section className={`card saved-change ${undone ? "undone" : ""}`}>
      <div className="row-between">
        <h2>{label}</h2>
        {undone ? <span className="tag grey">Undone</span> : there.length > 0 && !blocked && <button className="small" disabled={busy} onClick={() => void undo()} title="Take it back in every file it wrote. What was done afterwards stays">{e.files.length > 1 ? "Undo all of this" : "Undo"}</button>}
      </div>
      <div className="muted small">{new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {e.files.length === 1 ? "one file" : `${e.files.length} files, saved together`}</div>
      {!undone && e.files.map((f) => <FileChange key={f.path} f={f} label={label} state={states[f.path]} alone={e.files.length === 1} />)}
    </section>
  );
};

// A change of before, from anybody. Its files are asked for when somebody opens it.
const Earlier: React.FC<{ c: Commit }> = ({ c }) => {
  const { source, titleFor, blobOf } = useBrain();
  const [files, setFiles] = useState<string[] | null>(null);
  const [open, setOpen] = useState(false);
  const toggle = () => {
    setOpen(!open);
    if (!files) source?.filesOf(c.sha).then(setFiles, (e: unknown) => { setOpen(false); toastError(e); });
  };
  return (
    <div className="commit">
      <button className="link commit-t" aria-expanded={open} onClick={toggle}>{messageOf(c)}</button>
      <div className="muted small"><b>{memberName(authorOf(c))}</b> · {commitWhen(c.date)}</div>
      {open && <div className="commit-files small">{!files ? "Looking…" : files.map((p) => <div key={p}>{blobOf(p) ? <a href={fileHref(p)}>{titleFor(p)}</a> : p} <span className="muted">{p}</span></div>)}</div>}
    </div>
  );
};

// What you have saved since you opened the app, with what it was before, and under it the changes of everybody.
export const Changes: React.FC = () => {
  const { edits, source, sha, session } = useBrain();
  const [commits, setCommits] = useState<Commit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { attempt, again } = useRetry();
  useEffect(() => {
    let alive = true;
    let stop = () => {};
    source?.commits(60).then((c) => alive && (setCommits(c), setFailed(false)), () => alive && (setFailed(true), (stop = again())));
    return () => {
      alive = false;
      stop();
    };
  }, [source, sha, attempt]);
  const mine = new Set(edits.map((e) => e.commit));
  const earlier = commits?.filter((c) => !mine.has(c.sha) && !/^Merge /.test(c.message));
  return (
    <div className="page">
      <PageHead title="Changes" context={session?.kind === "example" ? "What you have saved since you opened the app. In the example it is lost when you reload the page." : "What you have saved since you opened the app, and what everybody has changed before."} />
      {!edits.length && <Blank i={History} title="You have not changed anything yet">Each thing you save appears here with what it was before, and you can take it back.</Blank>}
      {[...edits].reverse().map((e) => <Card key={e.commit} e={e} />)}
      <section className="sec">
        <div className="sec-h"><h2><Ico i={History} /> Before that</h2></div>
        {failed && !earlier && <div className="muted small">What was changed before could not be read. It is asked for again in a moment.</div>}
        {!failed && !earlier && <Skeleton title={false} lines={6} />}
        {earlier?.length === 0 && <div className="muted small">Nothing else yet.</div>}
        {earlier?.slice(0, 40).map((c) => <Earlier key={c.sha} c={c} />)}
      </section>
    </div>
  );
};
