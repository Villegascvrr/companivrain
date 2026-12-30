import React, { useMemo } from "react";
import { type Crm, useCrm } from "../../lib/crm/crm";
import { readable, shortDate } from "../../lib/text/dates";
import { type Recorded, recordedCalls } from "../../lib/docs/twins";
import { notesPrompt, preparedFor } from "../../lib/meetings/questions";
import { companyHref, fileHref, useBrain } from "../../store";
import { CopyAsk } from "../first/Guide";
import { relDate } from "../base/ui";

// The calls that were recorded and turned into text, and whether somebody has made their notes.

export const useRecorded = (): Recorded[] => {
  const crm = useCrm();
  const { files } = useBrain();
  return useMemo(() => (crm ? recordedCalls(files.map((f) => f.path), crm) : []), [crm, files]);
};
export const askNotes = (r: Recorded, crm: Crm | null) => notesPrompt(r.path, null, (crm && r.company && preparedFor(crm, r.company.company_id, r.date)?.path) || "");

const NotesTag: React.FC<{ r: Recorded }> = ({ r }) => <span className={`tag ${r.notes.length ? "grey" : "amber"}`}>{r.notes.length ? "notes" : "no notes yet"}</span>;

// In Meetings.
export const RecordedList: React.FC<{ q: string; notes: boolean }> = ({ q, notes }) => {
  const crm = useCrm();
  const all = useRecorded().filter((r) => !!r.notes.length === notes);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = all.filter((r) => words.every((w) => `${r.name} ${r.date}`.toLowerCase().includes(w)));
  if (!rows.length) return null;
  return (
    <section className="fu-group">
      <h3>{notes ? "Recorded" : "Recorded, without notes yet"} <span className="count">{rows.length}</span></h3>
      {rows.map((r) => (
        <div key={r.path} className="mtg-row">
          <a className="mtg-link" href={fileHref(r.path)}>
            <span className="mtg-date">{readable(r.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} <span className="muted small">{relDate(r.date)}</span></span>
            <span className="mtg-t">{r.name}</span>
            <NotesTag r={r} />
          </a>
          <span className="mtg-actions small">{r.notes.length ? <a href={fileHref(r.notes[0])}>Read the notes</a> : <CopyAsk t="Ask the agent for the notes" p={askNotes(r, crm)} />}</span>
        </div>
      ))}
    </section>
  );
};

// In the page of a company.
export const RecordedOf: React.FC<{ id: string }> = ({ id }) => {
  const rows = useRecorded().filter((r) => r.company?.company_id === id);
  return (
    <>
      {rows.map((r) => <a key={r.path} className="row-link" href={fileHref(r.path)}><span className="date">{shortDate(r.date)}</span><span className="row-link-t">What was said, word for word {!r.notes.length && <NotesTag r={r} />}</span></a>)}
      <span className="side-acts"><a className="link small" href={`#/app/record?company=${id}`}>Record a call</a><a className="link small" href={`#/app/said?company=${id}`}>Everything that was said</a></span>
    </>
  );
};

// At the top of the transcript itself.
export const RecordedCall: React.FC<{ path: string }> = ({ path }) => {
  const crm = useCrm();
  const r = useRecorded().find((x) => x.path === path || x.twins.some((t) => t.path === path));
  if (!r) return null;
  return (
    <div className="notice tr-notice call-head no-print">
      <span>{r.company ? <>A call with <a href={companyHref(r.company.company_id)}>{r.name}</a>. </> : ""}{r.notes.length ? <a href={fileHref(r.notes[0])}>Read its notes</a> : <b>Nobody has made its notes yet.</b>}</span>
      {!r.notes.length && <CopyAsk primary t="Copy what to ask the agent" p={askNotes(r, crm)} />}
    </div>
  );
};
