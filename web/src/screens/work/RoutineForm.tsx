import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { DrawerHead } from "../../components/base/Drawer";
import { Ico } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import { config } from "../../lib/brain/config";
import type { Row } from "../../lib/tables/csv";
import { isZone, timeOfWall } from "./clock";
import { PersonPick, useDraft } from "./RoutineBits";
import { GALLERY } from "./gallery";
import { type Helper, helperId, titled } from "./helpers";
import { type Changes, cronOf, human, inWords, LATE, newHours, nextFew, noteOf, nowOf, opDropRoutine, opNewRoutine, opRoutine, readCron, type Routine, simpleOf, type Simple, together, undoRoutine, whenWith, WEEKDAYS, wrongWith, zoneOf } from "./routines";
import { beginning, ending, middleOf, promptOf } from "./routineTexts";

// Changing a routine, and making a new one. It writes one entry of routines/routines.json and leaves the others as they are.

// ---------- Days and hours ----------

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const HourPicker: React.FC<{ r: Routine; onCron: (cron: string) => void; others: Routine[] }> = ({ r, onCron, others }) => {
  const simple = simpleOf(r.cron);
  const [byHand, setByHand] = useState(!simple);
  const s: Simple = simple ?? { of: "week", days: [1, 2, 3, 4, 5], hours: [8], minute: 7 };
  const put = (changes: Partial<Simple>) => onCron(cronOf({ ...s, ...changes }));
  const days = (list: number[]) => list.length > 0 && put({ days: list });
  const isWeek = (list: number[]) => s.of === "week" && s.days.length === list.length && list.every((d) => s.days.includes(d));
  const time = (i: number, v: string) => {
    if (!/^\d\d:\d\d$/.test(v)) return;
    put({ hours: [...new Set(s.hours.map((h, j) => (j === i ? Number(v.slice(0, 2)) : h)))], minute: Number(v.slice(3)) });
  };
  const next = nextFew(r.cron, nowOf(r));
  const same = together(r, others);
  let minutes: number[] = [];
  try {
    minutes = readCron(r.cron).minutes;
  } catch { /* it is said below */ }
  return (
    <div className="field">
      <span>Days and hours</span>
      <div className="seg nocap rt-seg" role="group" aria-label="How to choose the days">
        <button type="button" className={!byHand && s.of === "week" ? "on" : ""} onClick={() => { setByHand(false); if (s.of !== "week" || !simple) put({ of: "week", days: [1, 2, 3, 4, 5] }); }}>Days of the week</button>
        <button type="button" className={!byHand && s.of === "month" ? "on" : ""} onClick={() => { setByHand(false); if (s.of !== "month") put({ of: "month", days: [1] }); }}>Day of the month</button>
        <button type="button" className={byHand ? "on" : ""} onClick={() => setByHand(true)}>Write the cron myself</button>
      </div>
      {byHand ? (
        <>
          <input value={r.cron} onChange={(e) => onCron(e.target.value)} aria-label="Cron" spellCheck={false} className="rt-mono" />
          <span className="muted small">Five fields: minute, hour, day of the month, month, day of the week. 41 7 * * 1-5 is every working day at 07:41.</span>
        </>
      ) : (
        <>
          {s.of === "week" ? (
            <div className="quick-dates">
              <button type="button" className={isWeek([1, 2, 3, 4, 5]) ? "on" : ""} onClick={() => days([1, 2, 3, 4, 5])}>Working days</button>
              <button type="button" className={isWeek(WEEK) ? "on" : ""} onClick={() => days(WEEK)}>Every day</button>
              <span className="rt-week">
                {WEEK.map((d) => <button key={d} type="button" aria-pressed={s.days.includes(d)} aria-label={WEEKDAYS[d]} className={s.days.includes(d) ? "on" : ""} onClick={() => days(s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d])}>{WEEKDAYS[d].slice(0, 3)}</button>)}
              </span>
            </div>
          ) : (
            <div className="rt-month" role="group" aria-label="Days of the month">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <button key={d} type="button" aria-pressed={s.days.includes(d)} className={s.days.includes(d) ? "on" : ""} onClick={() => days(s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d])}>{d}</button>)}
            </div>
          )}
          {s.of === "month" && s.days.some((d) => d > 28) && <span className="cp-why small">Some months do not have this day, and then it does not run.</span>}
          <div className="quick-dates">
            {s.hours.map((h, i) => (
              <span key={i} className="rt-time">
                <input type="time" value={`${String(h).padStart(2, "0")}:${String(s.minute).padStart(2, "0")}`} onChange={(e) => time(i, e.target.value)} aria-label={`Hour ${i + 1}`} />
                {s.hours.length > 1 && <button type="button" className="link" aria-label="Remove this hour" onClick={() => put({ hours: s.hours.filter((_, j) => j !== i) })}><Ico i={X} size={14} /></button>}
              </span>
            ))}
            {s.hours.length < 6 && <button type="button" onClick={() => put({ hours: [...s.hours, [12, 17, 9, 15, 20, 6, 22].find((h) => !s.hours.includes(h))!] })}><Ico i={Plus} size={14} /> Another hour</button>}
          </div>
          {s.hours.length > 1 && <span className="muted small">All its hours share the minutes. For other minutes, make another routine.</span>}
        </>
      )}
      <div className="rt-next small" aria-live="polite">
        {next.length ? <><b>{inWords(r.cron)}</b>, {zoneOf(r)}. Next: {next.map((w) => `${human(w)} ${timeOfWall(w)}`).join(", ")}</> : <span className="cp-why block">{inWords(r.cron).startsWith("Its hour") ? "Nobody can read this, or it is a day that never comes. It needs five fields, like 41 7 * * 1-5." : "It does not run once in the next year."}</span>}
      </div>
      {minutes.length > 1 && <span className="cp-why small">Claude Code does not accept a task that runs more than once in the same hour.</span>}
      {minutes.length === 1 && minutes[0] === 0 && <span className="muted small">Exactly on the hour, Claude Code can start it several minutes late. A few minutes past is better, like {String(s.hours[0]).padStart(2, "0")}:07.</span>}
      {same.length > 0 && <span className="cp-why small">It starts in the same minute as {same.join(" and ")}. If both write the same files, leave ten minutes between them.</span>}
    </div>
  );
};

// ---------- The form ----------

// What can be written in the form. The lists are one thing per line.
type Fields = { name: string; purpose: string; owner: string; cron: string; note: string; timezone: string; skill: string; reads: string; writes: string; stops_when: string; never: string; middle: string; whole: string; asWhole: boolean; late: string };
const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
const fieldsOf = (r: Routine): Fields => ({
  name: r.name, purpose: r.purpose ?? "", owner: r.owner ?? "", cron: r.cron, note: noteOf(r), timezone: r.timezone ?? "", skill: r.skill, reads: r.reads.join("\n"), writes: r.writes.join("\n"),
  stops_when: r.stops_when, never: r.never, middle: middleOf(r) ?? "", whole: middleOf(r) === null ? r.prompt : "", asWhole: !!r.prompt && middleOf(r) === null, late: r.late_minutes ? String(r.late_minutes) : "",
});
const EMPTY: Routine = {
  id: "", name: "", purpose: "", owner: "", when: "", cron: "13 9 * * 1-5", skill: "", reads: [], prompt: "", writes: ["routines/routine-log.csv"], stops_when: "", never: "",
};
const text = (v: string) => v.trim();
// The entry that the form would write. The optional fields that are empty are not written.
const entryOf = (base: Routine, f: Fields, id: string): Routine => {
  return {
    ...base, id, name: text(f.name), purpose: text(f.purpose) || undefined, owner: f.owner || undefined, when: whenWith(f.cron, f.note), cron: f.cron.trim().replace(/\s+/g, " "), timezone: text(f.timezone) || undefined,
    skill: f.skill, reads: lines(f.reads), prompt: f.asWhole ? f.whole.trim() : f.middle.trim() ? promptOf(id, f.middle) : "", writes: lines(f.writes), stops_when: text(f.stops_when), never: text(f.never), late_minutes: f.late.trim() ? Number(f.late) : undefined,
  };
};
const plain = (r: Routine) => JSON.parse(JSON.stringify(r)) as Routine; // without the fields that have no value

const Form: React.FC<{ f: Fields; set: (f: Fields) => void; id: string; base: Routine; others: Routine[]; skills: Helper[] }> = ({ f, set, id, base, others, skills }) => {
  const put = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set({ ...f, [k]: e.target.value });
  const zone = f.timezone.trim();
  const now = entryOf(base, f, id || "new");
  return (
    <>
      <label className="field"><span>Name</span><input value={f.name} onChange={put("name")} placeholder="For example: Unpaid invoices" autoFocus={!base.id} /></label>
      <label className="field"><span>What it is for, in one sentence</span><input value={f.purpose} onChange={put("purpose")} placeholder="So that no invoice is forgotten for a month" /></label>
      <div className="field"><span>Who looks at it when it fails</span><PersonPick value={f.owner} onChange={(owner) => set({ ...f, owner })} nobody /></div>
      <HourPicker r={now} onCron={(cron) => set({ ...f, cron })} others={others} />
      <div className="field-row">
        <label className="field"><span>A note about its hour</span><input value={f.note} onChange={put("note")} placeholder="before the weekly meeting" /></label>
        <label className="field">
          <span>Time zone</span>
          <input value={f.timezone} onChange={put("timezone")} placeholder={`${config().timezone || "UTC"}, the one of the company`} spellCheck={false} />
          {zone && !isZone(zone) && <span className="cp-why small">There is no such time zone. They look like Europe/Madrid.</span>}
        </label>
      </div>
      {f.asWhole ? (
        <label className="field">
          <span>What it is told each time</span>
          <textarea rows={12} value={f.whole} onChange={put("whole")} />
          <span className="muted small">This one has its own beginning and end, so you see the whole text. It has to end with the line that notes the run, or nobody will know that it ran.</span>
        </label>
      ) : (
        <div className="field">
          <span id="rt-middle">What it has to do</span>
          <textarea rows={9} value={f.middle} onChange={put("middle")} aria-labelledby="rt-middle" placeholder="Follow the skill expense. Look for invoices that are 30 days late, and write one row in crm/follow-ups.csv for each one, with its owner." />
          <details className="rt-prompt"><summary>The beginning and the end are added for you</summary>
            <p>{beginning}</p><p className="muted">Here goes what you have written.</p><p>{ending(id || "<its name>")}</p>
          </details>
        </div>
      )}
      <label className="field">
        <span>Skill that it follows</span>
        <select value={f.skill} onChange={put("skill")}>
          <option value="">None</option>
          {f.skill && !skills.some((h) => h.id === f.skill) && <option value={f.skill}>{f.skill}, which is not in this brain</option>}
          {skills.map((h) => h.id).sort().map((s) => <option key={s} value={s}>{titled(s)}</option>)}
        </select>
      </label>
      <div className="field-row">
        <label className="field"><span>It reads, one per line</span><textarea rows={4} value={f.reads} onChange={put("reads")} placeholder={"crm/\nmoney/"} /></label>
        <label className="field"><span>It writes, one per line</span><textarea rows={4} value={f.writes} onChange={put("writes")} placeholder={"crm/follow-ups.csv\nroutines/routine-log.csv"} /></label>
      </div>
      <label className="field"><span>It stops when</span><input value={f.stops_when} onChange={put("stops_when")} placeholder="No invoice is late" /></label>
      <label className="field"><span>It never does</span><input value={f.never} onChange={put("never")} placeholder="Write to a customer, or change an invoice" /></label>
      <label className="field rt-short"><span>Minutes before it counts as late</span><input inputMode="numeric" value={f.late} onChange={put("late")} placeholder={String(config().routines?.late_minutes ?? LATE)} /></label>
    </>
  );
};

export const EditRoutine: React.FC<{ r: Routine; all: Routine[]; log: Row[]; skills: Helper[]; onDone: () => void; onClose: () => void }> = ({ r, all, log, skills, onDone, onClose }) => {
  const run = useRun();
  const d = useDraft(`edit-${r.id}`, fieldsOf(r));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = entryOf(r, d.v, r.id);
  const save = async () => {
    const wrong = wrongWith(next);
    if (wrong) return setError(wrong);
    const changes: Changes = {};
    const was = fieldsOf(r);
    const put = <K extends keyof Routine>(k: K, touched: boolean) => void (touched && (changes[k] = next[k]));
    put("name", d.v.name !== was.name);
    put("purpose", d.v.purpose !== was.purpose);
    put("owner", d.v.owner !== was.owner);
    put("timezone", d.v.timezone !== was.timezone);
    put("skill", d.v.skill !== was.skill);
    put("reads", d.v.reads !== was.reads);
    put("writes", d.v.writes !== was.writes);
    put("stops_when", d.v.stops_when !== was.stops_when);
    put("never", d.v.never !== was.never);
    put("prompt", d.v.middle !== was.middle || d.v.whole !== was.whole);
    put("late_minutes", d.v.late !== was.late);
    if (next.cron !== r.cron || d.v.note !== was.note) Object.assign(changes, newHours(r, next.cron, d.v.note, log));
    if (!Object.keys(changes).length) {
      await d.save(async () => true);
      return onDone();
    }
    setBusy(true);
    const label = `edit the routine ${r.name}`;
    if (await d.save(() => run(opRoutine(r, changes, label), `${next.name} saved`, undoRoutine(r, changes, `undo: ${label}`)))) {
      onDone();
    } else setBusy(false);
  };
  return (
    <>
      <DrawerHead onClose={onClose}>Edit {r.name}</DrawerHead>
      {d.notice}
      <Form f={d.v} set={d.set} id={r.id} base={r} others={all} skills={skills} />
      {r.scheduled && (next.cron !== r.cron || next.prompt !== r.prompt || next.name !== r.name || zoneOf(next) !== zoneOf(r)) && <div className="notice review">The task in Claude Code does not change by itself. When you save, the next screen gives you the text to update it.</div>}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="drawer-foot">
        <button onClick={onDone}>Back</button>
        <button className="primary" disabled={busy} onClick={() => void save()}>Save</button>
      </div>
    </>
  );
};

// ---------- A new one ----------

const freeId = (name: string, all: Routine[]) => {
  const id = helperId(name);
  if (!id || !all.some((r) => r.id === id)) return id;
  for (let n = 2; ; n++) if (!all.some((r) => r.id === `${id}-${n}`)) return `${id}-${n}`;
};
const START = "routine-from";
export const NewRoutine: React.FC<{ from: string; all: Routine[]; skills: Helper[]; me: string; onFrom: (from: string) => void; onDone: (id: string) => void; onClose: () => void }> = ({ from, all, skills, me, onFrom, onDone, onClose }) => {
  const own = all.filter((r) => !r.deleted);
  const [kind, id] = from.split(":");
  const base = kind === "gallery" ? GALLERY.find((r) => r.id === id) : kind === "copy" ? own.find((r) => r.id === id) : kind === "zero" ? EMPTY : undefined;
  if (base) return <Write key={from} base={base} from={from} all={all} skills={skills} me={me} onBack={() => onFrom(START)} onDone={onDone} onClose={onClose} />;
  const have = new Set(own.map((r) => r.id));
  const missing = GALLERY.filter((r) => !have.has(r.id));
  const card = (key: string, r: Routine, tag?: string) => (
    <button key={key} type="button" className="rt-pick" onClick={() => onFrom(key)}>
      <span className="rt-pick-t"><b>{r.name}</b>{tag && <span className="tag">{tag}</span>}</span>
      <span className="muted small">{inWords(r.cron)}. {r.purpose}</span>
    </button>
  );
  return (
    <>
      <DrawerHead onClose={onClose}>New routine</DrawerHead>
      <p className="muted small rt-lead">Something that is done alone, at its hour, and leaves its result in the brain. You write it here, and then you copy it to Claude Code, which is what runs it.</p>
      <div className="rt-picks">
        <button type="button" className="rt-pick zero" onClick={() => onFrom("zero:")}>
          <span className="rt-pick-t"><b>From zero</b></span>
          <span className="muted small">You write only what it has to do. The careful beginning and end are added for you.</span>
        </button>
      </div>
      {missing.length > 0 && <><div className="sub">Ready to use</div><div className="rt-picks">{missing.map((r) => card(`gallery:${r.id}`, r))}</div></>}
      {own.length > 0 && <><div className="sub">A copy of one that you have</div><div className="rt-picks">{own.map((r) => card(`copy:${r.id}`, r))}</div></>}
    </>
  );
};

const Write: React.FC<{ base: Routine; from: string; all: Routine[]; skills: Helper[]; me: string; onBack: () => void; onDone: (id: string) => void; onClose: () => void }> = ({ base, from, all, skills, me, onBack, onDone, onClose }) => {
  const run = useRun();
  const copy = from.startsWith("copy");
  const start: Routine = { ...EMPTY, ...base, owner: base.owner || me };
  const d = useDraft(`new-${from}`, { ...fieldsOf(start), name: copy ? `${base.name}, copy` : base.name });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The one of the gallery keeps its id, because the documents name it.
  const id = d.v.name.trim() === base.name && !all.some((r) => r.id === base.id) ? base.id : freeId(d.v.name, all);
  // A copy starts its own life, without the past or the schedule of the first one.
  const clean: Routine = { ...EMPTY, prompt: base.prompt };
  const save = async () => {
    const f = d.v.asWhole ? { ...d.v, whole: d.v.whole.replaceAll(`routines.py log ${base.id} `, `routines.py log ${id} `) } : d.v;
    const r = plain(entryOf(clean, f, id));
    const wrong = wrongWith(r, all);
    if (wrong) return setError(wrong);
    setBusy(true);
    if (await d.save(() => run(opNewRoutine(r, `new routine ${r.name}`), `${r.name} created`, opDropRoutine(id, `undo: new routine ${r.name}`)))) {
      onDone(id);
    } else setBusy(false);
  };
  return (
    <>
      <DrawerHead onClose={onClose}>New routine</DrawerHead>
      {d.notice}
      <Form f={d.v} set={d.set} id={id} base={clean} others={all} skills={skills} />
      {error && <div className="error" role="alert">{error}</div>}
      <div className="drawer-foot">
        <button onClick={onBack}>Back</button>
        <button className="primary" disabled={busy} onClick={() => void save()}>Create it</button>
      </div>
    </>
  );
};
