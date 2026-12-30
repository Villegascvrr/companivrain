import React from "react";
import { Markdown } from "../components/docs/Markdown";
import { ask } from "../components/base/Dialog";
import { toastError } from "../components/base/Toast";
import { Blank, PageHead } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { memberName } from "../lib/brain/config";
import { copyText } from "../lib/screen/copy";
import { splitFront } from "../lib/docs/docs";
import type { Rescued } from "../lib/github/saver";
import { human, tableAt } from "../lib/tables/tables";
import { cellsOf, type FileDiff, opsOf } from "../lib/github/unsent";
import { fileHref, useBrain } from "../store";

// What was written and could not be saved, because somebody else changed the same at the same time. It is only in this
// browser until it is put in again, copied where it goes, or discarded.

const linesOf = (before: string | null, after: string) => {
  const was = new Set((before ?? "").split("\n"));
  return after.split("\n").filter((l) => l.trim() && !was.has(l));
};
// The change of each file, cell by cell.
const Wrote: React.FC<{ files: FileDiff[] }> = ({ files }) => (
  <>
    {files.map((f) =>
      "rows" in f ? (
        <div key={f.path} className="table-wrap">
          <table className="grid">
            <thead><tr><th>{human(tableAt(f.path)?.path.replace(/^.*\/|\.csv$/g, "") ?? f.path)}</th><th>What</th><th>It was</th><th>You wrote</th></tr></thead>
            <tbody>
              {f.rows.flatMap((r) => {
                const cells = cellsOf(r).filter((c) => c !== f.cols[0]);
                const name = r.now?.name || r.was?.name;
                return (r.now ? cells : [""]).map((c, i) => (
                  <tr key={`${r.id} ${c}`}>
                    <td>{i === 0 && <>{r.was ? r.id : "New"}{name && ` · ${name}`}</>}</td>
                    <td>{c ? human(c) : "You removed it"}</td>
                    <td className="muted">{c && r.was?.[c]}</td>
                    <td>{c && (r.now?.[c] || <span className="muted">nothing</span>)}</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div key={f.path}><div className="muted small">{f.path}</div><pre className="rescued">{f.after ? linesOf(f.before, f.after).join("\n") || "You took lines away." : "You removed it."}</pre></div>
      ),
    )}
  </>
);
const textOf = (files: FileDiff[]) =>
  files.flatMap((f) => ("rows" in f ? f.rows.map((r) => `${r.id}: ${r.now ? cellsOf(r).map((c) => `${human(c)} = ${r.now![c] ?? ""}`).join(", ") : "removed"}`) : [`${f.path}\n${linesOf(f.before, f.after).join("\n")}`])).join("\n");

export const NotSaved: React.FC = () => {
  const { rescued, discardRescued, titleFor, leftByOthers, discardLeft } = useBrain();
  const run = useRun();
  const when = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const discard = async (r: Rescued) => {
    if (await ask("Discard what you wrote? It cannot be brought back.", "Discard")) discardRescued(r.id);
  };
  const again = async (r: Rescued) => {
    try {
      if (await run(opsOf({ labels: [r.label], files: r.files! }, new Map(), true), "What you wrote is in", undefined, true)) discardRescued(r.id);
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <div className="page">
      <PageHead title="Not saved" context="What you wrote and could not go in, because somebody else changed the same at the same time. It is only in this browser." />
      {!rescued.length && !leftByOthers.length && <Blank title="Everything is saved">If a change cannot be saved because of somebody else's, what you wrote waits here.</Blank>}
      {rescued.map((r) => (
        <section key={r.id} className="card rescued">
          <h2>{r.text !== undefined ? titleFor(r.path) : r.label}</h2>
          <div className="muted small">{when(r.at)} · {r.msg}</div>
          {r.text !== undefined ? (
            <>
              <div className="actions">
                <button className="primary" onClick={() => void copyText(splitFront(r.text!).body)}>Copy the text</button>
                <a className="btn" href={fileHref(r.path)}>Open the document as it is now</a>
                <button onClick={() => void discard(r)}>Discard</button>
              </div>
              <details><summary className="small">What you wrote</summary><Markdown text={splitFront(r.text).body} from={r.path} /></details>
            </>
          ) : (
            <>
              <Wrote files={r.files ?? []} />
              <div className="actions">
                <button className="primary" onClick={() => void again(r)} title="In place of what there is now in those same cells">Put it in now</button>
                <button onClick={() => void copyText(textOf(r.files ?? []))}>Copy it</button>
                <a className="btn" href={fileHref(r.path)}>Open the table as it is now</a>
                <button onClick={() => void discard(r)}>Discard</button>
              </div>
            </>
          )}
        </section>
      ))}
      {leftByOthers.map((l) => (
        <section key={l.key} className="card rescued">
          <h2>{memberName(l.person)} has changes here that were not sent</h2>
          <div className="muted small">{when(l.changes[0].at)} · They go out when {memberName(l.person)} connects again in this browser.</div>
          <details><summary className="small">{l.changes.map((c) => c.labels.join("; ")).join("; ")}</summary>{l.changes.map((c) => <Wrote key={c.id} files={c.files} />)}</details>
          <div className="actions"><button onClick={async () => { if (await ask(`Discard what ${memberName(l.person)} wrote? It cannot be brought back.`, "Discard")) discardLeft(l.key); }}>Discard</button></div>
        </section>
      ))}
    </div>
  );
};
