import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, FileText, Pencil, Plus, TriangleAlert } from "lucide-react";
import { Drawer } from "../components/base/Drawer";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico, Owner, PageHead, Section } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { config, memberName } from "../lib/brain/config";
import { type Crm, useCrm } from "../lib/crm/crm";
import { addDays, isDate, mondayOf, readable, today } from "../lib/text/dates";
import { opPutBack, opRemove } from "../lib/tables/tables";
import { setParams, useParam } from "../lib/screen/urlState";
import { useFile } from "../lib/screen/useFile";
import { fileHref, go, useBrain, useRoute } from "../store";
import { dayOfWall, teamZone, timeOfWall, wallIn } from "./work/clock";
import { HELPER, readHelper, titled } from "./work/helpers";
import { HelperCard, HelperForm, Helpers } from "./work/HelperPanel";
import { CopyButton, LeftBehind, seen, span } from "./work/RoutineBits";
import { type Doing, keyOfTrouble, NotFound, RoutinePanel, SettleForm } from "./work/RoutineDrawer";
import { NewRoutine } from "./work/RoutineForm";
import {
  alive, canRead, canSettle, clashes, dayOf, forPerson, GROUPS, type Group, HOW, type How, human, inFull, inWords, isBad, LOG, momentIn, type Moment, nextOf, noteOf, nowOf, opRoutine, type Routine, ROUTINES, SETTLED, standingOf, tookLate, type Trouble, undoRoutine,
} from "./work/routines";
import { againText, orderForAll, soon } from "./work/routineTexts";
import { type Everything, useRoutines } from "./work/useRoutines";
import { useTexts } from "./work/useTexts";
import "./work.css";

const longDay = (d: string) => readable(d, { weekday: "long", day: "numeric", month: "long" });
// Where the keyboard was, to give it back when the panel closes. The panel cannot know it when its first field takes the focus.
let from: HTMLElement | null = null;
const remember = () => {
  const at = document.activeElement as HTMLElement | null;
  if (!at?.closest(".drawer")) from = at;
};
const open = (id: string, doing: Doing = "", about = "") => {
  remember();
  setParams({ open: id, do: doing || null, about: about || null, new: null });
};

// ---------- The day ----------

const Entry: React.FC<{ m: Moment; crm: Crm; all: Everything; known: boolean }> = ({ m, crm, all, known }) => {
  const s = seen(m);
  const late = m.late ? tookLate(m) : 0;
  return (
    <li className={`rt-run ${s.tone} ${m.state}`}>
      <time className="num">{timeOfWall(m.at)}</time>
      <span className="rt-dot"><Ico i={s.i} size={12} /></span>
      <div className="rt-body">
        <div className="rt-t">
          {known ? <button className="link rt-name" onClick={() => open(m.routine)}>{m.name}</button> : <b>{m.name}</b>}
          <span className={`tag ${s.tone}`}>{s.t}</span>
          {late > 0 && <span className="muted small">{span(late)} after {timeOfWall(m.slot!)}</span>}
          {m.slot === null && <span className="muted small">{known ? "outside its hours" : `not in ${ROUTINES}`}</span>}
          {m.run && <span className="muted small rt-id">{m.run.run_id}</span>}
        </div>
        {m.run?.notes && <div className="rt-notes">{m.run.notes}</div>}
        {m.run?.left && <LeftBehind left={m.run.left} crm={crm} there={all.there} />}
      </div>
    </li>
  );
};

// "8 ran, 1 of them failed. 1 did not run. 4 to come."
const summary = (list: Moment[]) => {
  const n = (f: (m: Moment) => boolean) => list.filter(f).length;
  const [ran, failed, missing, coming] = [n((m) => !!m.run), n((m) => m.state === "failed"), n((m) => m.state === "missing"), n((m) => m.state === "coming" || m.state === "waiting")];
  return [ran > 0 && `${ran} ran${failed ? `, ${failed} of them failed` : ""}`, missing > 0 && `${missing} did not run`, coming > 0 && `${coming} to come`].filter(Boolean).join(" · ");
};

const Day: React.FC<{ all: Everything; crm: Crm }> = ({ all, crm }) => {
  const now = today();
  const [asked, setDay] = useParam("day", now);
  const day = isDate(asked) ? asked : now;
  const { routines, log, moment } = all;
  const list = useMemo(() => dayOf(routines, log, day, moment), [routines, log, day, moment]);
  const known = new Set(alive(routines).map((r) => r.id));
  const hour = timeOfWall(wallIn(teamZone(), moment));
  // Where the line of the hour goes: before the first thing that has not happened.
  const at = day !== now ? -1 : list.findIndex((m) => timeOfWall(m.at) > hour);
  const line = <li className="rt-now" aria-label={`It is ${hour}`}><time className="num">{hour}</time><span /><span>Now</span></li>;
  return (
    <Section
      title={day === now ? "Today" : longDay(day)}
      n={summary(list) || undefined}
      extra={
        <span className="queue-nav rt-days">
          {day !== now && <button className="link" onClick={() => setDay(now)}>Back to today</button>}
          <button onClick={() => setDay(addDays(day, -1))} aria-label="The day before"><Ico i={ChevronLeft} /></button>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
          <button onClick={() => setDay(addDays(day, 1))} aria-label="The day after"><Ico i={ChevronRight} /></button>
        </span>
      }
    >
      {!list.length ? <Blank compact i={Clock} title="Nothing runs on this day" /> : (
        <ol className="rt-day">
          {list.map((m, i) => <React.Fragment key={m.id}>{i === at && line}<Entry m={m} crm={crm} all={all} known={known.has(m.routine)} /></React.Fragment>)}
          {day === now && at < 0 && line}
        </ol>
      )}
    </Section>
  );
};

// ---------- What went wrong ----------

// Its day is further down on the same page.
const see = (day: string) => {
  setParams({ day: day === today() ? null : day, open: null });
  document.getElementById("day")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
};
const TONE = (g: Group) => (isBad(g) ? "high" : "");
const TroubleRow: React.FC<{ t: Trouble; r?: Routine; me: string }> = ({ t, r, me }) => (
  <div className={`lrn-alert rt-alert ${TONE(t.group)}`}>
    <Ico i={t.group === "late" ? Clock : TriangleAlert} className="lrn-alert-i" />
    <div className="lrn-alert-t">
      <div className="lrn-alert-top">
        {r && !r.deleted ? <button className="link rt-name" onClick={() => open(r.id)}><b>{t.name}</b></button> : <b>{t.name}</b>}
        <span className={`tag ${isBad(t.group) ? "bad" : "amber"}`}>{GROUPS[t.group]}</span>
        <Owner who={t.owner} />
      </div>
      <div className="lrn-alert-d small">{t.text}</div>
    </div>
    <div className="rt-do">
        {t.group === "cron" && <button className="small" onClick={() => open(t.routine, "edit")}>Write its hours</button>}
        {t.group === "changed" && <button className="small" onClick={() => open(t.routine, "schedule")}>Update it in Claude Code</button>}
        {t.group === "ended" && <><button className="small" onClick={() => open(t.routine, "resume")}>Start it again</button><button className="small" onClick={() => open(t.routine, "pause")}>Pause it for longer</button></>}
        {r && !r.deleted && ["missing", "failed", "lost", "empty"].includes(t.group) && <CopyButton className="small" text={againText(r, me, t)} done="Copied. Paste it in Claude Code">Copy to run it again</CopyButton>}
        {canSettle(t.group) && <button className="small" onClick={() => open(t.routine, "settle", keyOfTrouble(t))}>{t.group === "late" ? "It is fine" : "Settle"}</button>}
        {canSettle(t.group) && <button className="link small" onClick={() => see(dayOfWall(t.at))}>See the day</button>}
    </div>
  </div>
);

const Settled: React.FC<{ all: Everything }> = ({ all }) => {
  const run = useRun();
  const since = mondayOf(today());
  const list = all.settled.filter((x) => x.date >= since).reverse();
  const older = all.settled.length - list.length;
  if (!all.settled.length) return null;
  const name = (id: string) => all.routines.find((r) => r.id === id)?.name ?? id;
  return (
    <details className="rt-settled">
      <summary>{list.length ? `${list.length} settled this week` : "Nothing settled this week"}{older > 0 && `, ${older} before`}</summary>
      <ul>
        {(list.length ? list : [...all.settled].reverse().slice(0, 10)).map((x) => {
          const at = x.slot ? inFull(momentIn(x.slot)) : (() => { const l = all.log.find((y) => y.run_id === x.run_id); return l ? inFull(momentIn(`${l.date}T${l.time}`)) : x.run_id; })();
          return (
            <li key={x.settled_id}>
              <span><b>{name(x.routine)}</b>, {at}. {HOW[x.how as How] ?? x.how}. {x.why} <span className="muted">{memberName(x.by)}, {readable(x.date)}</span></span>
              <button className="link small" onClick={() => void run(opRemove(SETTLED, x.settled_id, `not settled: ${name(x.routine)}`), `${name(x.routine)} is to look at again`, opPutBack(SETTLED, x, `settled: ${name(x.routine)}`))}>Not settled</button>
            </li>
          );
        })}
      </ul>
    </details>
  );
};

const ToLookAt: React.FC<{ all: Everything; me: string }> = ({ all, me }) => {
  const list = all.troubles;
  const [every, setEvery] = useState(false);
  const mine = forPerson(list, me).length;
  const live = alive(all.routines);
  const fresh = live.filter((r) => standingOf(r, all.log) === "new");
  const shown = every ? list : list.slice(0, 6);
  return (
    <Section title={list.length ? `${list.length === 1 ? "1 thing needs" : `${list.length} things need`} somebody` : "To look at"} n={list.length ? (mine === list.length ? "all yours" : mine ? `${mine} yours` : "none yours") : undefined}>
      {fresh.length > 0 && (
        <div className="notice rt-fresh">
          <div>{fresh.length === live.length ? <><b>Nothing runs by itself yet.</b> These routines are ready and nobody has scheduled them. Until then nobody expects them, and none is late.</> : <><b>{fresh.length === 1 ? `${fresh[0].name} is not scheduled yet.` : `${fresh.length} routines are not scheduled yet.`}</b> Until then nobody expects {fresh.length === 1 ? "it" : "them"}.</>} Start with one or two, and see if what they leave is useful.</div>
          <div className="notice-actions actions">
            {fresh.length > 1 && <CopyButton text={orderForAll(fresh, me)} done="Copied. Paste it in Claude Code, in a terminal">Copy the order for all</CopyButton>}
            <button onClick={() => open(fresh[0].id, "schedule")}>{fresh.length > 1 ? `Start with ${fresh[0].name}` : "How to schedule it"}</button>
          </div>
        </div>
      )}
      {list.length > 0 ? (
        <div className="lrn-alerts">
          {shown.map((t) => <TroubleRow key={`${t.routine}${t.group}${keyOfTrouble(t)}`} t={t} r={all.routines.find((r) => r.id === t.routine)} me={me} />)}
          {list.length > 6 && <button className="link small" onClick={() => setEvery(!every)}>{every ? "Show less" : `See all ${list.length}`}</button>}
        </div>
      ) : fresh.length < live.length && <div className="notice merged">{all.log.length ? "All the ones that are scheduled did their work, and what they left is there." : "The ones that are scheduled have not had to run yet. Their first line will be here."}</div>}
      <Settled all={all} />
    </Section>
  );
};

// ---------- All of them, with their week ----------

const Zone: React.FC = () => {
  const run = useRun();
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (config().timezone || !here || here === "UTC") return null;
  const op = {
    path: "brain.json",
    label: `the time zone is ${here}`,
    // Only a new line after the first brace, so the rest of the file stays as somebody wrote it.
    apply: (now: string | null) => {
      const next = (now ?? "").replace(/^\s*\{(\r?\n)?/, (m) => `${m}${m.includes("\n") ? "  " : " "}"timezone": ${JSON.stringify(here)},${m.includes("\n") ? "\n" : ""}`);
      JSON.parse(next);
      return next;
    },
  };
  const undo = { path: "brain.json", label: "undo the time zone", apply: (now: string | null) => (now ?? "").replace(/[ \t]*"timezone": "[^"]*",\r?\n?/, "") };
  return <div className="notice rt-fresh"><div>These hours are in UTC, because nobody has said where the company is.</div><div className="notice-actions"><button onClick={() => void run(op, `The hours are now in ${here}`, undo)}>We are in {here.replace(/_/g, " ")}</button></div></div>;
};

const Week: React.FC<{ all: Everything }> = ({ all }) => {
  const { log, moment } = all;
  const routines = alive(all.routines);
  const [week, setWeek] = useParam("week", "last");
  const ahead = week === "next";
  const now = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(now, ahead ? i : i - 6));
  const byDay = useMemo(() => new Map(days.map((d) => [d, dayOf(all.routines, log, d, moment)])), [all.routines, log, moment, now, ahead]); // eslint-disable-line react-hooks/exhaustive-deps
  const twice = ahead ? clashes(routines, log, 7, moment) : [];
  return (
    <Section
      title="All the routines" n={routines.length} id="week"
      extra={<div className="seg nocap small" role="group" aria-label="Which week">{[["last", "Last seven days"], ["next", "Next seven days"]].map(([k, t]) => <button key={k} className={week === k ? "on" : ""} aria-pressed={week === k} onClick={() => setWeek(k)}>{t}</button>)}</div>}
    >
      <Zone />
      {twice.length > 0 && <div className="notice review">{twice.length === 1 ? "Two start" : `${twice.length} times this week, two start`} in the same minute: {twice.slice(0, 3).map((x) => `${x.names.join(" and ")} on ${inFull(x.at)}`).join("; ")}. If they write the same files, move one ten minutes.</div>}
      <div className="table-wrap">
        <table className="grid rt-table">
          <thead><tr><th>Routine</th><th>Owner</th>{days.map((d) => <th key={d} className={`rt-cell ${d === now ? "now" : ""}`} title={longDay(d)}>{readable(d, { weekday: "short" })}</th>)}<th className="rt-r">Next</th><th className="rt-r">On</th><th aria-label="Edit" /></tr></thead>
          <tbody>
            {routines.map((r) => {
              const at = nowOf(r, moment);
              const next = nextOf(r, at);
              const standing = standingOf(r, log);
              const note = noteOf(r);
              return (
                <tr key={r.id} onClick={() => open(r.id)} className={r.paused ? "rt-off" : standing === "new" ? "rt-new" : ""}>
                  <td className="rt-who"><div>
                    <button className="link rt-name" onClick={(e) => { e.stopPropagation(); open(r.id); }}>{r.name}</button>
                    <span className="muted small" title={note ? `${inWords(r.cron)}, ${note}` : undefined}>{inWords(r.cron)}</span>
                    {r.paused ? <span className="small rt-why" title={r.paused.why}>Paused since {human(momentIn(r.paused.since))}{r.paused.by && `, ${memberName(r.paused.by)}`}: {r.paused.why}</span> : standing === "changed" ? <span className="small rt-why">Changed since it was scheduled</span> : null}
                  </div></td>
                  <td className="rt-own"><Owner who={r.owner ?? ""} /></td>
                  {days.map((d) => (
                    <td key={d} data-d={readable(d, { weekday: "short" })} className={`rt-cell ${d === now ? "now" : ""}`}>
                      {byDay.get(d)!.filter((m) => m.routine === r.id).map((m) => {
                        const s = seen(m);
                        return ahead && !m.run ? <span key={m.id} className="rt-hour num">{timeOfWall(m.at)}</span> : <span key={m.id} className={`rt-pip ${s.tone} ${m.state}`} title={`${timeOfWall(m.at)}. ${s.t}`}><Ico i={s.i} size={12} title={`${readable(d, { weekday: "long" })} ${timeOfWall(m.at)}, ${s.t.toLowerCase()}`} /></span>;
                      })}
                    </td>
                  ))}
                  <td className="muted num rt-r">{r.paused ? (r.paused.until ? `Not until ${human(momentIn(r.paused.until)).slice(4)}` : "Paused") : standing === "new" ? "Not scheduled" : next !== null ? soon(next, at).replace(" at ", ", ") : canRead(r.cron) ? "Not in a year" : "Cannot be read"}</td>
                  <td className="rt-r rt-on">{standing === "new" && !r.paused ? <button className="link small" onClick={(e) => { e.stopPropagation(); open(r.id, "schedule"); }} aria-label={`Schedule ${r.name}`}>Schedule</button> : <button role="switch" aria-checked={!r.paused} aria-label={r.paused ? `Start ${r.name} again` : `Pause ${r.name}`} title={r.paused ? "Start it again" : "Pause it"} className={`rt-switch ${r.paused ? "" : "on"}`} onClick={(e) => { e.stopPropagation(); open(r.id, r.paused ? "resume" : "pause"); }}><span /></button>}</td>
                  <td className="rt-edit"><button className="link" aria-label={`Edit ${r.name}`} title="Edit" onClick={(e) => { e.stopPropagation(); open(r.id, "edit"); }}><Ico i={Pencil} size={14} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Deleted all={all} />
    </Section>
  );
};

const Deleted: React.FC<{ all: Everything }> = ({ all }) => {
  const run = useRun();
  const list = all.routines.filter((r) => r.deleted);
  if (!list.length) return null;
  const back = (r: Routine) => {
    // The days without it do not count as missed.
    const changes = { deleted: undefined, pauses: [...(r.pauses ?? []), { since: r.deleted!.on, until: `${dayOfWall(nowOf(r))}T${timeOfWall(nowOf(r))}`, why: r.deleted!.why }] };
    void run(opRoutine(r, changes, `put back the routine ${r.name}`), `${r.name} is back`, undoRoutine(r, changes, `undo: put back ${r.name}`));
  };
  return (
    <details className="rt-settled">
      <summary>{list.length} deleted</summary>
      <ul>{list.map((r) => <li key={r.id}><span><b>{r.name}</b>. {r.deleted!.why}. <span className="muted">{r.deleted!.by && `${memberName(r.deleted!.by)}, `}{human(momentIn(r.deleted!.on))}</span></span><button className="link small" onClick={() => back(r)}>Put it back</button></li>)}</ul>
    </details>
  );
};

// ---------- The page ----------

const TABS = [["day", "Routines"], ["agents", "Agents"], ["skills", "Skills"]] as const;
export const Routines: React.FC = () => {
  const { tree, me } = useBrain();
  const { params } = useRoute();
  const [tab] = useParam("tab", "day");
  const crm = useCrm();
  const all = useRoutines();
  const helperPaths = useMemo(() => tree.map((f) => f.path).filter((p) => HELPER.test(p)), [tree]);
  const texts = useTexts(helperPaths);
  const helpers = useMemo(() => Object.entries(texts ?? {}).map(([p, t]) => readHelper(p, t)), [texts]);
  const state = useFile("STATE.md");
  const asked = params.get("open") ?? "";
  const doing = (params.get("do") ?? "") as Doing;
  const about = params.get("about") ?? "";
  const fresh = params.get("new");
  const close = () => setParams({ open: null, do: null, about: null, new: null });
  const isOpen = !!(asked || fresh);
  React.useEffect(() => {
    if (!isOpen && from?.isConnected) from.focus({ preventScroll: true });
    if (!isOpen) from = null;
  }, [isOpen]);

  const ready = crm && all && texts;
  const list = alive(all?.routines ?? []);
  const isHelpers = tab === "agents" || tab === "skills";
  const some = helpers.filter((h) => h.skill === (tab === "skills"));
  const count = { day: list.length, agents: helpers.filter((h) => !h.skill).length, skills: helpers.filter((h) => h.skill).length };
  const routine = !isHelpers ? list.find((r) => r.id === asked) : undefined;
  const helper = isHelpers ? some.find((h) => h.id === asked) : undefined;
  const trouble = all?.troubles.find((t) => t.routine === asked && keyOfTrouble(t) === about);
  const what = tab === "agents" ? "agent" : tab === "skills" ? "skill" : "routine";
  const goNew = () => {
    remember();
    setParams({ new: "1", open: null, do: null, about: null });
  };
  const label = routine?.name ?? (helper && titled(helper.id)) ?? `New ${what}`;
  const doThis = (d: Doing, x = "") => setParams({ do: d || null, about: x || null });

  // The page of Friday was refused because STATE.md was too long. Nobody saw it coming, so it is said here.
  const long = state && state.length > 5400 ? state.length : 0;
  return (
    <div className="page wide">
      <PageHead
        title="Routines"
        context="What the agent does by itself, at a fixed hour, and who does the work. Each run writes one line about what it did."
        more={[!!ready && !isHelpers && all.log.length > 0 && { t: "Every run, in one file", i: FileText, run: () => go(fileHref(LOG)) }]}
        actions={ready && !all.broken && <button className="primary" onClick={goNew}><Ico i={Plus} /> New {what}</button>}
      />
      <div className="tabs" role="tablist">
        {TABS.map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setParams({ tab: id === "day" ? null : id, open: null, do: null, about: null, new: null, q: null })}>{t}{ready && <span className="count"> {count[id]}</span>}</button>)}
      </div>
      {!ready ? <Skeleton title={false} lines={12} /> : isHelpers ? <Helpers list={some} every={helpers} skill={tab === "skills"} all={all} onOpen={(id) => open(id)} onNew={goNew} /> : all.broken ? (
        <div className="notice bad">{ROUTINES} is broken and cannot be read. Ask your agent to repair it.</div>
      ) : !list.length ? (
        <><Blank i={Clock} title="Nothing runs by itself yet" action={<button className="primary" onClick={goNew}>New routine</button>}>Start from one that is ready, like the page of the morning, or write your own.</Blank><Deleted all={all} /></>
      ) : (
        <>
          <ToLookAt all={all} me={me} />
          {long > 0 && list.some((r) => r.writes.includes("STATE.md")) && <div className="notice review">STATE.md has {long.toLocaleString("en-GB")} characters and the limit is 6,000. When it passes it, save.sh refuses the work of the routines that write it. <a href={fileHref("STATE.md")}>Make it shorter</a>.</div>}
          <Week all={all} />
          <div id="day"><Day all={all} crm={crm} /></div>
        </>
      )}
      {ready && !all.broken && (asked || fresh) && (
        <Drawer key={`${asked}${fresh ? "new" : ""}`} className="wide" label={label} onClose={close}>
          <PanelOf key={`${asked}${doing}${about}${fresh ?? ""}`}>
            {fresh ? (isHelpers ? <HelperForm h={null} skill={tab === "skills"} every={helpers} all={all} onDone={(id) => open(id)} onBack={close} onClose={close} />
              : <NewRoutine from={fresh} all={all.routines} skills={helpers.filter((h) => h.skill)} me={me} onFrom={(f) => setParams({ new: f })} onDone={(id) => open(id, "schedule")} onClose={close} />)
              : routine ? <RoutinePanel r={routine} all={all} crm={crm} helpers={helpers} doing={doing} about={about} onDo={doThis} onClose={close} />
                : helper ? (doing === "edit" ? <HelperForm h={helper} skill={helper.skill} every={helpers} all={all} onDone={() => doThis("")} onBack={() => doThis("")} onClose={close} /> : <HelperCard h={helper} every={helpers} all={all} onEdit={() => doThis("edit")} onClose={close} />)
                  : trouble ? <SettleForm r={null} t={trouble} all={all} back={close} onClose={close} />
                    : <NotFound what={asked} onClose={close} />}
          </PanelOf>
        </Drawer>
      )}
    </div>
  );
};
// Each screen of the panel starts at its top.
const PanelOf: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => void ref.current?.parentElement?.scrollTo({ top: 0 }), []);
  return <><span ref={ref} hidden />{children}</>;
};
