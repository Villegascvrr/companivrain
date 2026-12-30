import React, { useState } from "react";
import { CalendarClock, Pause, Pencil, Play, SquarePen, Trash2 } from "lucide-react";
import { DateText } from "../../components/base/DateText";
import { DrawerHead } from "../../components/base/Drawer";
import { Blank, Ico, Owner } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import { memberName } from "../../lib/brain/config";
import type { Crm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { isDate, readable, today } from "../../lib/text/dates";
import { opAdd, opRemoveNew } from "../../lib/tables/tables";
import { useFile } from "../../lib/screen/useFile";
import { fileHref, useBrain } from "../../store";
import { dayOfWall, timeOfWall } from "./clock";
import { type Helper, helpersOf, titled } from "./helpers";
import { pathHref } from "./Refs";
import { CopyButton, LeftBehind, PersonPick, seen, span, useDraft } from "./RoutineBits";
import { EditRoutine } from "./RoutineForm";
import {
  begins, canRead, canSettle, type Changes, countsOf, GROUPS, HOW, type How, human, inWords, isThere, leftOf, LOG, LOG_TABLE, momentIn, type Moment, momentsOf, nextOf, noteOf, nowOf, opRoutine, type Routine, runsOf, SETTLED, settledRows, stamped,
  stampOf, standingOf, tookLate, type Trouble, undoRoutine, whenOf, wrongSettle, zoneOf,
} from "./routines";
import { againText, beginning, DOCS, ending, inUtc, localCron, middleOf, needsIn, needsOf, orderFor, owedBy, soon, TASKS, tellIt, WHERE, zonedCron } from "./routineTexts";
import type { Everything } from "./useRoutines";

// One routine, in the panel on the right: what it did, whether it is really scheduled, and everything that can be done with it.

export type Doing = "edit" | "pause" | "resume" | "schedule" | "settle" | "note" | "delete" | "";
type Props = { r: Routine; all: Everything; crm: Crm; helpers: Helper[]; doing: Doing; about: string; onDo: (d: Doing, about?: string) => void; onClose: () => void };
export const keyOfTrouble = (t: Trouble) => t.run?.run_id ?? `${t.group}`;
export const helperHref = (h: Helper) => `#/app/routines?tab=${h.skill ? "skills" : "agents"}&open=${h.id}`;

// ---------- Is it scheduled ----------

const Out: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const Schedule: React.FC<{ r: Routine; log: Row[]; me: string; open: boolean }> = ({ r, log, me, open }) => {
  const run = useRun();
  const standing = standingOf(r, log);
  const [by, setBy] = useState(me);
  const [where, setWhere] = useState(r.scheduled?.where ?? "cloud");
  const now = nowOf(r);
  const readable = canRead(r.cron);
  const s = r.scheduled;
  const done = s ? `${s.by ? memberName(s.by) : "Somebody"} scheduled it on ${human(momentIn(s.on))}${s.where && WHERE[s.where] ? `, ${WHERE[s.where]}` : s.where ? `, in ${s.where}` : ""}` : "";
  const say = async () => {
    const changes: Changes = { scheduled: { by, on: stamped(now), where, as: stampOf(r) } };
    const label = `the routine ${r.name} is scheduled`;
    await run(opRoutine(r, changes, label), `Noted. ${r.name} is scheduled as it is here`, undoRoutine(r, changes, `undo: ${label}`));
  };
  const drop = async () => {
    const changes: Changes = { scheduled: undefined };
    await run(opRoutine(r, changes, `the routine ${r.name} is not scheduled`), "Noted. Nobody expects it until somebody schedules it", undoRoutine(r, changes, "undo it"));
  };
  if (!readable) return <div className="notice bad">Nobody can read its hours. Write them again before you schedule it.</div>;
  const utc = inUtc(r, now);
  const text = {
    new: <><b>Not scheduled yet.</b> It is only written here, so nobody expects it and it is not late.</>,
    runs: <><b>It runs at its hours,</b> and nobody has noted who scheduled it. If you know, say it below.</>,
    scheduled: <><b>Scheduled as it is here.</b> {done}.</>,
    changed: <><b>It has changed here since.</b> {done}, and Claude Code goes on with what it was told then. Update it there.</>,
  }[standing === "paused" || standing === "deleted" ? (s ? "scheduled" : "new") : standing];
  const calm = standing === "scheduled" || standing === "paused";
  return (
    <section className={`rt-schedule ${standing}`} id="rt-schedule">
      <p>{text}</p>
      <details open={open || !calm}>
        <summary>{calm ? "Schedule it again, or in another account" : standing === "changed" ? "Update it in Claude Code" : "Schedule it in Claude Code"}</summary>
        <div className="rt-steps">
          <p>The app cannot do this for you, because the tasks live in the Claude account of a person. It gives you the text.</p>
          <div className="rt-step">
            <b>With an order, in a terminal</b>
            <ol>
              <li>Open Claude Code in the folder of this repository, signed in with your claude.ai account.</li>
              <li><CopyButton className={calm ? "" : "primary"} text={orderFor(r, by)} done="Copied. Paste it in Claude Code">Copy the order for Claude Code</CopyButton></li>
              <li>Paste it. It asks what it needs, schedules it, runs it once and shows you the line that it left.</li>
            </ol>
          </div>
          <details>
            <summary>By hand, on the web</summary>
            <ol>
              <li>Open <Out href={TASKS}>claude.ai/code/routines</Out>. {standing === "changed" ? "Open the task, and in the menu next to its name choose Edit." : "Choose New task, and then Set up manually."}</li>
              <li>Put its name and its prompt, and choose this repository. <span className="rt-copies"><CopyButton text={r.name}>Name</CopyButton><CopyButton text={r.prompt}>Prompt</CopyButton></span></li>
              <li>Under Connectors, leave only the ones that it needs. All of them are on by default.</li>
              <li>{standing === "changed" ? "Choose" : "Create it with any schedule. Then open Edit in the menu next to its name, choose"} Custom, and paste the hour. <span className="rt-copies"><CopyButton text={zonedCron(r)}>Hour</CopyButton></span></li>
              <li>Press Run now, and look here for the line that it leaves.</li>
            </ol>
          </details>
          <details>
            <summary>On this computer, in the Desktop app</summary>
            <p>A task on a computer runs only while the app is open and the computer is awake. Good for something that needs a file that is only there.</p>
            <ol>
              <li>In the Code tab, open Scheduled and make a local task in the folder of this repository.</li>
              <li>Open its Edit form, choose Custom, and paste the hour. There the hours are the ones of that computer. <span className="rt-copies"><CopyButton text={r.name}>Name</CopyButton><CopyButton text={r.prompt}>Prompt</CopyButton><CopyButton text={localCron(r)}>Hour</CopyButton></span></li>
            </ol>
          </details>
          <p className="muted small">
            The hour goes with its zone, <code>{zonedCron(r)}</code>, because five fields alone are read in UTC. In UTC it is {utc.times.slice(0, 4).join(" and ")} today{utc.moves ? ", and it moves one hour when the clocks change" : ""}.
            The task belongs to the account of whoever creates it, and what it does appears as that person. How it works: <Out href={DOCS.cloud}>scheduled tasks</Out>, <Out href={DOCS.desktop}>on a computer</Out>, <Out href={DOCS.compare}>which one to choose</Out>.
          </p>
          <div className="rt-done">
            <div className="field"><span>When it is there, in whose account</span><PersonPick value={by} onChange={setBy} /></div>
            <div className="field">
              <span>Where it runs</span>
              <div className="quick-dates" role="group">{Object.entries({ cloud: "In the cloud", desktop: "On a computer", other: "Another scheduler" }).map(([k, t]) => <button key={k} type="button" className={where === k ? "on" : ""} aria-pressed={where === k} onClick={() => setWhere(k)}>{t}</button>)}</div>
            </div>
            <div className="actions">
              <button type="button" onClick={() => void say()}>{standing === "changed" ? "I have updated it" : "It is scheduled"}</button>
              {s && <button type="button" className="link small" onClick={() => void drop()}>It is not scheduled any more</button>}
            </div>
          </div>
        </div>
      </details>
    </section>
  );
};

// ---------- What it did ----------

const History: React.FC<{ r: Routine; all: Everything; crm: Crm }> = ({ r, all, crm }) => {
  const [every, setEvery] = useState(false);
  const { log, settled, there, moment } = all;
  const now = nowOf(r, moment);
  const done = runsOf(r, log);
  const first = Math.min(begins(r, done) ?? now, done[0] ? whenOf(done[0]) : now);
  const list = first >= now ? [] : momentsOf(r, log, first, now, moment).reverse();
  const c = countsOf(r, log, 30, moment);
  const closed = (m: Moment) => settled.find((x) => (m.run && x.run_id === m.run.run_id) || (m.state === "missing" && x.routine === r.id && x.slot === `${dayOfWall(m.slot!)} ${timeOfWall(m.slot!)}`));
  const shown = every ? list : list.slice(0, 8);
  const idle = c.ran >= 4 && !c.left && !c.failed;
  return (
    <>
      <div className="sub">What it has done</div>
      {!list.length ? <div className="muted small">It has never run.</div> : (
        <>
          <p className="rt-counts"><b>Last 30 days:</b> {c.due} due, {c.ran} ran, <span className={c.missed ? "late" : ""}>{c.missed} missed</span>, {c.late} late, <span className={c.failed ? "late" : ""}>{c.failed} failed</span>, {c.left} left something{c.byHand > 0 && `, ${c.byHand} by hand`}.</p>
          {idle && <div className="notice review">It has run {c.ran} times and left nothing. Maybe it can run less often, or it is not needed.</div>}
        </>
      )}
      <ol className="rt-log">
        {shown.map((m) => {
          const s = seen(m);
          const fixed = closed(m);
          return (
            <li key={m.id}>
              <span className="muted small num">{readable(dayOfWall(m.at))}, {timeOfWall(m.at)}</span>
              <div>
                <span className={`tag ${s.tone}`}>{s.t}</span>{m.late && <span className="muted small"> {span(tookLate(m))} after {timeOfWall(m.slot!)}</span>}{m.slot === null && <span className="muted small"> outside its hours</span>} <span className="small">{m.run?.notes}</span> {m.run && <LeftBehind left={m.run.left} crm={crm} there={there} />}
                {fixed && <div className="small rt-fixed">Settled by {memberName(fixed.by)}. {HOW[fixed.how as How]}. {fixed.why} <LeftBehind left={fixed.left} crm={crm} there={there} /></div>}
              </div>
            </li>
          );
        })}
      </ol>
      {list.length > 0 && <div className="actions small">{list.length > 8 && <button className="link small" onClick={() => setEvery(!every)}>{every ? "Show less" : `See all ${list.length}`}</button>}<a className="small" href={fileHref(LOG)}>The whole log</a></div>}
    </>
  );
};

// ---------- Its panel ----------

const Facts: React.FC<{ r: Routine; all: Everything; helpers: Helper[] }> = ({ r, all, helpers }) => {
  const accounts = useFile("context/accounts.md");
  const needs = needsIn(accounts ?? "");
  const mine = needsOf(needs, r.id);
  const works = helpersOf(r, helpers);
  const name = (id: string) => all.routines.find((x) => x.id === id && !x.deleted)?.name;
  const paths = (list: string[]) => list.map((p, i) => <React.Fragment key={p}>{i > 0 && ", "}{all.there.paths.has(p) ? <a href={pathHref(p)}>{p}</a> : p}</React.Fragment>);
  return (
    <dl className="mini cp-dl">
      {works.length > 0 && <><dt>It uses</dt><dd>{works.map((h, i) => <React.Fragment key={h.path}>{i > 0 && ", "}<a href={helperHref(h)}>{titled(h.id)}</a> <span className="muted small">{h.skill ? "skill" : "agent"}</span></React.Fragment>)}</dd></>}
      {r.skill && !works.some((h) => h.skill && h.id === r.skill) && <><dt>Skill</dt><dd>{r.skill} <span className="tag bad">is not in this brain</span></dd></>}
      {r.reads.length > 0 && <><dt>It reads</dt><dd>{paths(r.reads)}</dd></>}
      {r.writes.length > 0 && <><dt>It writes</dt><dd>{paths(r.writes)}</dd></>}
      {r.stops_when && <><dt>It stops when</dt><dd>{r.stops_when}</dd></>}
      {r.never && <><dt>It never does</dt><dd>{r.never}</dd></>}
      <dt>It needs</dt>
      <dd>
        {!mine.length && <span className="muted">Nothing is written in <a href={fileHref("context/accounts.md")}>context/accounts.md</a>. Put there the mailbox or the key that it cannot work without.</span>}
        {mine.map((n) => {
          const others = n.ids.filter((x) => x !== r.id).map(name).filter(Boolean);
          return <div key={n.name}>{n.name}{n.whose && <span className="muted">, {n.whose}</span>}. <span className="muted small">{n.all ? "Without it, no routine works." : others.length ? `Without it, these stop too: ${others.join(", ")}.` : "Only this one uses it."}</span></div>;
        })}
      </dd>
    </dl>
  );
};

export const RoutinePanel: React.FC<Props> = (p) => {
  const { r, all, crm, helpers, doing, about, onDo, onClose } = p;
  const { me } = useBrain();
  const back = () => onDo("");
  if (doing === "edit") return <EditRoutine r={r} all={all.routines} log={all.log} skills={helpers.filter((h) => h.skill)} onDone={back} onClose={onClose} />;
  if (doing === "pause") return <PauseForm {...p} back={back} />;
  if (doing === "resume" && r.paused) return <Resume {...p} back={back} />;
  if (doing === "delete") return <DeleteForm {...p} back={back} />;
  if (doing === "note") return <NoteForm {...p} back={back} />;
  const troubles = all.troubles.filter((t) => t.routine === r.id);
  const trouble = troubles.find((t) => keyOfTrouble(t) === about);
  if (doing === "settle" && trouble) return <SettleForm key={about} {...p} t={trouble} back={back} />;

  const now = nowOf(r, all.moment);
  const next = nextOf(r, now);
  const note = noteOf(r);
  const middle = middleOf(r);
  return (
    <>
      <DrawerHead onClose={onClose}>{r.name}</DrawerHead>
      {r.purpose && <p className="rt-lead">{r.purpose}.</p>}
      <div className="rt-facts">
        <span><b>{inWords(r.cron)}</b>{note && `, ${note}`}</span>
        <span className="muted">{zoneOf(r)}</span>
        <span className="muted">{r.paused ? "It does not run while it is paused" : next !== null ? `Next: ${soon(next, now)}` : canRead(r.cron) ? "It does not run in the next year" : "Write its hours again"}</span>
        <Owner who={r.owner ?? ""} withName />
        <span className="muted rt-code">{r.id}</span>
      </div>
      <div className="actions rt-actions">
        <button onClick={() => onDo("edit")}><Ico i={Pencil} size={14} /> Edit</button>
        {r.paused ? <button onClick={() => onDo("resume")}><Ico i={Play} size={14} /> Start it again</button> : <button onClick={() => onDo("pause")}><Ico i={Pause} size={14} /> Pause</button>}
        <CopyButton text={againText(r, me)} done="Copied. Paste it in Claude Code">Copy to run it now</CopyButton>
        <button onClick={() => onDo("note")}><Ico i={SquarePen} size={14} /> Note a run</button>
        <button className="rt-del" onClick={() => onDo("delete")}><Ico i={Trash2} size={14} /> Delete</button>
      </div>
      {r.paused && (
        <div className="notice review">
          <b>Paused since {human(momentIn(r.paused.since))}{r.paused.by && ` by ${memberName(r.paused.by)}`}.</b> {r.paused.why}.{r.paused.until && ` Until ${human(momentIn(r.paused.until))}.`}
          <div className="notice-actions">{r.scheduled && <>If it is not paused there too, it goes on running. </>}<CopyButton className="link" text={tellIt(r, "pause")} done="Copied. Paste it in Claude Code">Copy to pause it in Claude Code</CopyButton></div>
        </div>
      )}
      {troubles.filter((t) => t.group !== "changed" && t.group !== "ended").map((t) => (
        <div key={keyOfTrouble(t)} className={`lrn-alert ${t.group === "late" || t.group === "empty" ? "" : "high"}`}>
          <div className="lrn-alert-t"><b>{GROUPS[t.group]}</b><div className="lrn-alert-d small">{t.text}</div></div>
          {canSettle(t.group) && <button className="small" onClick={() => onDo("settle", keyOfTrouble(t))}>Settle</button>}
        </div>
      ))}
      <Schedule key={r.id + String(r.scheduled?.on)} r={r} log={all.log} me={me} open={doing === "schedule"} />
      <History r={r} all={all} crm={crm} />
      <div className="sub">How it works</div>
      <Facts r={r} all={all} helpers={helpers} />
      <div className="sub">What it has to do</div>
      <p className="rt-text">{middle ?? r.prompt}</p>
      {middle !== null && <details className="rt-prompt"><summary>The beginning and the end, which are the same in all of them</summary><p>{beginning}</p><p>{ending(r.id)}</p></details>}
      <div className="actions"><CopyButton text={r.prompt}>Copy the whole text</CopyButton></div>
    </>
  );
};

// ---------- The small forms ----------

type FormProps = Props & { back: () => void };
const Foot: React.FC<{ back: () => void; busy?: boolean; label: string; onSave: () => void; error: string | null }> = ({ back, busy, label, onSave, error }) => (
  <>
    {error && <div className="error" role="alert">{error}</div>}
    <div className="drawer-foot">
      <button onClick={back}>Back</button>
      <button className="primary" disabled={busy} onClick={onSave}>{label}</button>
    </div>
  </>
);
// Saves some fields of the routine, says so and offers to undo it.
const useChange = (r: Routine) => {
  const run = useRun();
  return (changes: Changes, label: string, done: string) => run(opRoutine(r, changes, label), done, undoRoutine(r, changes, `undo: ${label}`));
};

const PauseForm: React.FC<FormProps> = ({ r, back, onClose }) => {
  const { me } = useBrain();
  const change = useChange(r);
  const d = useDraft(`pause-${r.id}`, { why: r.paused?.why ?? "", until: r.paused?.until ?? "" });
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!d.v.why.trim()) return setError("Say why. Whoever looks at it in a month will want to know.");
    if (d.v.until && d.v.until <= today()) return setError("The day to start again is after today.");
    const paused = { since: r.paused?.since ?? stamped(nowOf(r)), by: me, why: d.v.why.trim().replace(/\.$/, ""), ...(d.v.until ? { until: d.v.until } : {}) };
    if (await d.save(() => change({ paused }, `pause the routine ${r.name}`, `${r.name} is paused here. Now pause it in Claude Code`))) {
      back();
    }
  };
  return (
    <>
      <DrawerHead onClose={onClose}>{r.paused ? `Pause ${r.name} for longer` : `Pause ${r.name}`}</DrawerHead>
      {d.notice}
      <p className="muted small rt-lead">While it is paused nobody expects it, so it is never late. What it did before stays.</p>
      <label className="field"><span>Why</span><input value={d.v.why} onChange={(e) => d.set({ ...d.v, why: e.target.value })} placeholder="No campaign is running" autoFocus /></label>
      <div className="field">
        <span>Until when, if you know. On that day it asks you to start it again</span>
        <div className="quick-dates"><button type="button" className={!d.v.until ? "on" : ""} onClick={() => d.set({ ...d.v, until: "" })}>I do not know</button><DateText value={d.v.until} onDate={(until) => d.set({ ...d.v, until })} />{isDate(d.v.until) && <b className="small">{human(momentIn(d.v.until))}</b>}</div>
      </div>
      {r.scheduled && <div className="notice"><div>The real task is in Claude Code, and it goes on until you pause it there. At <Out href={TASKS}>claude.ai/code/routines</Out> it has a switch at the top of its page.</div><div className="notice-actions"><CopyButton text={tellIt(r, "pause")} done="Copied. Paste it in Claude Code">Copy to pause it there</CopyButton></div></div>}
      <Foot back={back} label={r.paused ? "Save" : "Pause it"} onSave={() => void save()} error={error} />
    </>
  );
};

const Resume: React.FC<FormProps> = ({ r, back, onClose }) => {
  const change = useChange(r);
  const next = nextOf({ ...r, paused: undefined }, nowOf(r));
  const save = async () => {
    const pauses = [...(r.pauses ?? []), { ...r.paused!, until: stamped(nowOf(r)) }];
    if (await change({ paused: undefined, pauses }, `start the routine ${r.name} again`, `${r.name} counts again from now`)) back();
  };
  return (
    <>
      <DrawerHead onClose={onClose}>Start {r.name} again</DrawerHead>
      <p className="rt-lead">It was paused on {human(momentIn(r.paused!.since))}{r.paused!.by && ` by ${memberName(r.paused!.by)}`}. {r.paused!.why}.</p>
      {next !== null && <p className="rt-lead">From now on somebody expects it. Its next run is {soon(next, nowOf(r)).replace(/^T/, "t")}. The days of the pause do not count as missed.</p>}
      {r.scheduled && <div className="notice"><div>Turn it on in Claude Code too. At <Out href={TASKS}>claude.ai/code/routines</Out> it has a switch at the top of its page.</div><div className="notice-actions"><CopyButton text={tellIt(r, "resume")} done="Copied. Paste it in Claude Code">Copy to turn it on there</CopyButton></div></div>}
      <Foot back={back} label="Start it again" onSave={() => void save()} error={null} />
    </>
  );
};

const DeleteForm: React.FC<FormProps> = ({ r, all, back, onDo, onClose }) => {
  const { me } = useBrain();
  const change = useChange(r);
  const d = useDraft(`delete-${r.id}`, { why: "" });
  const [error, setError] = useState<string | null>(null);
  const n = runsOf(r, all.log).length;
  const save = async () => {
    if (!d.v.why.trim()) return setError("Say why. Somebody will ask in a year.");
    if (await d.save(() => change({ deleted: { on: stamped(nowOf(r)), by: me, why: d.v.why.trim() } }, `delete the routine ${r.name}`, `${r.name} deleted`))) {
      onClose();
    }
  };
  return (
    <>
      <DrawerHead onClose={onClose}>Delete {r.name}</DrawerHead>
      {d.notice}
      <p className="muted small rt-lead">It leaves the lists{n > 0 && `, and its ${n} ${n === 1 ? "run keeps" : "runs keep"} its name in the log`}. You can put it back from the foot of the page. If it is only for some weeks, <button className="link small" onClick={() => onDo("pause")}>pause it instead</button>.</p>
      <label className="field"><span>Why</span><input value={d.v.why} onChange={(e) => d.set({ why: e.target.value })} placeholder="The Friday review already does this" autoFocus /></label>
      {(r.scheduled || standingOf(r, all.log) === "runs") && <div className="notice">Delete it in Claude Code too, or it goes on running. At <Out href={TASKS}>claude.ai/code/routines</Out>, open it, and in the menu next to its name choose Delete.</div>}
      <Foot back={back} label="Delete it" onSave={() => void save()} error={error} />
    </>
  );
};

const NoteForm: React.FC<FormProps> = ({ r, all, back, onClose }) => {
  const run = useRun();
  const now = nowOf(r);
  const d = useDraft(`note-${r.id}`, { date: dayOfWall(now), time: timeOfWall(now), result: "ok", left: "", notes: "" });
  const [error, setError] = useState<string | null>(null);
  const lost = leftOf(d.v.left).filter((x) => !isThere(x, all.there));
  const put = (k: keyof typeof d.v, v: string) => d.set({ ...d.v, [k]: v });
  const save = async () => {
    const wrong = wrongRun(d.v, dayOfWall(now), timeOfWall(now));
    if (wrong) return setError(wrong);
    const row: Row = { ...d.v, routine: r.id, left: d.v.left.trim(), notes: d.v.notes.replace(/\s+/g, " ").trim() };
    if (await d.save(() => run(opAdd(LOG_TABLE, row, `note a run of ${r.name}`), "Run noted", opRemoveNew(LOG_TABLE, row, `undo: note a run of ${r.name}`)))) {
      back();
    }
  };
  return (
    <>
      <DrawerHead onClose={onClose}>Note a run of {r.name}</DrawerHead>
      {d.notice}
      <p className="muted small rt-lead">For when somebody did it by hand. A task notes its own runs.</p>
      <div className="field-row">
        <label className="field"><span>Day</span><input type="date" value={d.v.date} max={dayOfWall(now)} onChange={(e) => put("date", e.target.value)} /></label>
        <label className="field"><span>Hour when it began</span><input type="time" value={d.v.time} onChange={(e) => put("time", e.target.value)} /></label>
      </div>
      <div className="field"><span>How it went</span><div className="seg nocap" role="group">{Object.entries({ ok: "Done", nothing: "Nothing to do", failed: "Failed" }).map(([k, t]) => <button key={k} type="button" className={d.v.result === k ? "on" : ""} aria-pressed={d.v.result === k} onClick={() => put("result", k)}>{t}</button>)}</div></div>
      <LeftField value={d.v.left} onChange={(v) => put("left", v)} lost={lost.map((x) => x.text)} />
      {d.v.result === "ok" && !d.v.left.trim() && <span className="cp-why small">If it left nothing, choose Nothing to do. One that says Done and left nothing goes to the list of things to look at.</span>}
      <label className="field"><span>{d.v.result === "failed" ? "What failed, with its name" : "In one sentence"}</span><input value={d.v.notes} onChange={(e) => put("notes", e.target.value)} /></label>
      <Foot back={back} label="Note it" onSave={() => void save()} error={error} />
    </>
  );
};
const LeftField: React.FC<{ value: string; onChange: (v: string) => void; lost: string[] }> = ({ value, onChange, lost }) => (
  <label className="field">
    <span>What it left, separated by ;</span>
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="STATE.md; F0017" spellCheck={false} />
    {lost.length > 0 && <span className="cp-why small">{lost.join(", ")} {lost.length === 1 ? "is" : "are"} not in the brain. Look if the name is right.</span>}
  </label>
);
const wrongRun = (v: { date: string; time: string; result: string; notes: string }, day: string, time: string) =>
  !isDate(v.date) || !/^\d\d:\d\d$/.test(v.time) ? "Say the day and the hour." : v.date > day || (v.date === day && v.time > time) ? "That moment has not come yet." : v.result === "failed" && !v.notes.trim() ? "Say what failed, with its name." : null;

const WAYS: [How, string][] = [["again", "Somebody did the work after all, by hand or with Claude Code"], ["seen", "It is fine, or it will not happen again"], ["not-needed", "The work of that day was not necessary"]];
export const SettleForm: React.FC<{ r: Routine | null; t: Trouble; all: Everything; back: () => void; onClose: () => void }> = ({ r, t, all, back, onClose }) => {
  const { me } = useBrain();
  const run = useRun();
  const d = useDraft(`settle-${t.routine}-${keyOfTrouble(t)}-${t.at}`, { how: (t.group === "late" || t.group === "unknown" ? "seen" : "again") as How, left: "", why: "" });
  const [error, setError] = useState<string | null>(null);
  const lost = leftOf(d.v.left).filter((x) => !isThere(x, all.there)).map((x) => x.text);
  const owed = r ? owedBy(r, dayOfWall(t.at), all.there).filter((o) => o.path !== LOG) : [];
  const save = async () => {
    const wrong = wrongSettle(d.v);
    if (wrong) return setError(wrong);
    const rows = settledRows(t, me, today(), d.v);
    if (await d.save(() => run(rows.map((x) => opAdd(SETTLED, x, `settle ${t.name}`)), `${t.name} is settled`, [...rows].reverse().map((x) => opRemoveNew(SETTLED, x, `undo: settle ${t.name}`))))) {
      onClose();
    }
  };
  return (
    <>
      <DrawerHead onClose={onClose}>Settle {t.name}</DrawerHead>
      {d.notice}
      <div className={`lrn-alert ${t.group === "late" || t.group === "empty" ? "" : "high"}`}><div className="lrn-alert-t"><b>{GROUPS[t.group]}</b><div className="lrn-alert-d small">{t.text}</div></div></div>
      {t.group !== "late" && r && (
        <div className="rt-owed">
          <div className="small">{owed.length > 0 && <>It should have left: {owed.map((o, i) => <React.Fragment key={o.text}>{i > 0 && ", "}{o.there ? <a href={pathHref(o.path!)}>{o.text}</a> : o.text}{o.path && !o.there && <span className="late"> (not there)</span>}</React.Fragment>)}.</>}</div>
          <CopyButton text={againText(r, me, t)} done="Copied. Paste it in Claude Code">Copy to run it again</CopyButton>
        </div>
      )}
      <div className="field">
        <span>What was done about it</span>
        <div className="rt-ways" role="radiogroup" aria-label="What was done about it">
          {WAYS.map(([k, text]) => <button key={k} type="button" role="radio" aria-checked={d.v.how === k} className={`rt-pick ${d.v.how === k ? "on" : ""}`} onClick={() => d.set({ ...d.v, how: k })}><b>{HOW[k]}</b><span className="muted small">{text}</span></button>)}
        </div>
      </div>
      {d.v.how === "again" && <LeftField value={d.v.left} onChange={(left) => d.set({ ...d.v, left })} lost={lost} />}
      <label className="field"><span>{d.v.how === "again" ? "How it was done, if it needs a word" : "Why"}</span><input value={d.v.why} onChange={(e) => d.set({ ...d.v, why: e.target.value })} placeholder={{ again: "Tom and I did it by hand on Monday", seen: "The laptop was closed. It runs in the cloud now", "not-needed": "It was a holiday" }[d.v.how]} /></label>
      <Foot back={back} label="Settle it" onSave={() => void save()} error={error} />
    </>
  );
};
export const NotFound: React.FC<{ what: string; onClose: () => void }> = ({ what, onClose }) => <><DrawerHead onClose={onClose}>{what}</DrawerHead><Blank i={CalendarClock} title="It is not here any more">Somebody may have deleted it or changed its name.</Blank></>;
