import React, { useMemo, useState } from "react";
import { CalendarDays, Mic, PenLine, Plus, Search } from "lucide-react";
import { meetingInCrm, MeetingToCrm } from "../components/meetings/MeetingToCrm";
import { RecordedList } from "../components/meetings/RecordedCalls";
import { Skeleton } from "../components/base/Skeleton";
import { toastError } from "../components/base/Toast";
import { useRun } from "../components/base/useRun";
import { Blank, Ico, PageHead, relDate } from "../components/base/ui";
import { type Crm, useCrm } from "../lib/crm/crm";
import { readable, today } from "../lib/text/dates";
import { noAccents, plainText } from "../lib/docs/docs";
import type { Op } from "../lib/github/saver";
import { type Meeting, type MeetingState, opHeld, opNotHeld, stateOf } from "../lib/meetings/meetings";
import { useParam } from "../lib/screen/urlState";
import { editHref, fileHref, go, useBrain } from "../store";
import { undoOf } from "./rhythm";
import "./rhythm.css";

// Coming meetings with their preparation, and the ones already held with what was said. A held one without notes stands out,
// because nobody else knows what happened in it.

const TAG: Record<MeetingState, { t: string; cls: string }> = {
  coming: { t: "prepared", cls: "grey" },
  held: { t: "notes", cls: "grey" },
  "no-notes": { t: "no notes", cls: "amber" },
};
const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
const meetingHref = (path: string) => `#/app/meeting/${encodeURI(path)}`;

const MeetingRow: React.FC<{ m: Meeting; state: MeetingState; crm: Crm; add: (m: Meeting) => void }> = ({ m, state, crm, add }) => {
  const inCrm = state === "held" && !m.off ? meetingInCrm(crm, m) : null;
  const { me, read } = useBrain();
  const run = useRun();
  const close = async (op: Op, done: string) => void (await run(op, done, undoOf(op, await read(m.path))));
  return (
    <div className="mtg-row">
      <a className="mtg-link" href={fileHref(m.path)}>
        <span className="mtg-date">{readable(m.date, DATE)}{m.time ? ` · ${m.time}` : ""} <span className="muted small">{relDate(m.date)}</span></span>
        <span className="mtg-t">{m.title}{state === "coming" && m.goal && <span className="muted small mtg-goal">{plainText(m.goal)}</span>}</span>
        <span className={`tag ${TAG[state].cls}`}>{m.off ? "did not happen" : TAG[state].t}</span>
      </a>
      {state === "coming" && <span className="mtg-actions small"><a href={meetingHref(m.path)}>Meeting mode</a> · <a href={`#/app/record?meeting=${encodeURIComponent(m.path)}`}>Record it</a></span>}
      {inCrm && (inCrm.contact
        ? <span className="mtg-actions small muted" title={`It is ${inCrm.contact.interaction_id} in the contacts of ${inCrm.company.name}`}><a href={`#/app/company/${inCrm.company.company_id}`}>{inCrm.company.name}</a></span>
        : <span className="mtg-actions small"><button className="link" onClick={() => add(m)} title="Its contact, and a follow-up for each thing that was agreed">Add to the CRM</button></span>)}
      {state === "no-notes" && (
        <span className="mtg-actions small">
          <a href={editHref(m.path)}>Write the notes</a> · <button className="link" onClick={() => void close(opHeld(m.path, me), "Noted that it needs no notes").catch(toastError)}>No notes needed</button> · <button className="link" onClick={() => void close(opNotHeld(m.path, me), "Noted that it did not take place").catch(toastError)}>It did not take place</button>
        </span>
      )}
    </div>
  );
};

export const Meetings: React.FC = () => {
  const crm = useCrm();
  const [q, setQ] = useParam("q");
  const day = today();
  const [adding, setAdding] = useState<Meeting | null>(null);
  const { coming, held, without } = useMemo(() => {
    const all = (crm?.meetings ?? []).map((m) => ({ m, state: stateOf(m, day) }));
    return {
      coming: all.filter((x) => x.state === "coming").sort((a, b) => a.m.date.localeCompare(b.m.date) || (a.m.time ?? "99").localeCompare(b.m.time ?? "99")),
      held: all.filter((x) => x.state !== "coming").sort((a, b) => b.m.date.localeCompare(a.m.date)),
      without: all.filter((x) => x.state === "no-notes").length,
    };
  }, [crm, day]);
  if (!crm) return <div className="page wide"><Skeleton /></div>;

  const words = noAccents(q).split(/\s+/).filter(Boolean);
  const matching = (xs: typeof held) => xs.filter(({ m }) => words.every((w) => noAccents(`${m.text} ${m.date}`).includes(w)));
  const groups = [
    { id: "coming", t: "Coming", rows: matching(coming) },
    { id: "held", t: "Held", rows: matching(held) },
  ].filter((g) => g.rows.length > 0 || (g.id === "coming" && !q));

  return (
    <div className="page wide">
      <PageHead
        title="Meetings"
        context={!coming.length && !held.length ? "What you talked about with each customer, and what comes next." : <>{coming.length} coming · {held.length} held{without > 0 && <> · <span className="late">{without} without notes</span></>}</>}
        more={[{ t: "Record a call", i: Mic, run: () => go("#/app/record") }, { t: "Write down a meeting that you had", i: PenLine, run: () => go("#/app/create?t=notes") }, { t: "Find what was said", i: Search, run: () => go("#/app/said") }]}
        actions={<a className="btn primary" href="#/app/create?t=prepare"><Ico i={Plus} /> New meeting</a>}
      />
      {crm.meetings.length === 0 ? (
        <>
        <Blank i={CalendarDays} title="No meetings yet" action={<><a className="btn primary" href="#/app/create?t=prepare">Prepare one</a><a className="btn" href="#/app/record">Record a call</a></>}>
          Prepare the next one, or give the agent your notes of the last one. Each meeting is a file in the folder meetings.
        </Blank>
        <RecordedList q="" notes={false} />
        <RecordedList q="" notes />
        </>
      ) : (
        <>
          <div className="toolbar"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by company, person or subject" aria-label="Filter the meetings" /></div>
          <RecordedList q={q} notes={false} />
          {groups.map((g) => (
            <section key={g.id} className="fu-group">
              <h3>{g.t} <span className="count">{g.rows.length}</span></h3>
              {g.rows.length ? g.rows.map(({ m, state }) => <MeetingRow key={m.path} m={m} state={state} crm={crm} add={setAdding} />) : <div className="muted small empty">Nothing ahead. A prepared meeting shows up here until its day.</div>}
            </section>
          ))}
          <RecordedList q={q} notes />
          {adding && <MeetingToCrm m={adding} onClose={() => setAdding(null)} />}
          {q && groups.length === 0 && <Blank compact title={`No meeting matches "${q}"`} action={<button onClick={() => setQ("")}>Show them all</button>} />}
        </>
      )}
    </div>
  );
};
