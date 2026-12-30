import { config, member } from "../../lib/brain/config";
import type { Row } from "../../lib/tables/csv";
import { Conflict, type Op } from "../../lib/github/saver";
import type { Table } from "../../lib/tables/tables";
import { clock, DAY, dayOfWall, isZone, MINUTE, timeOfWall, type Wall, wall, wallIn } from "./clock";
import { sha256 } from "./sha256";

// Routines, with the rules of scripts/routines.py. tests/routines.test.ts compares both. A scheduler says "success" when a
// session ends, also when it could do nothing, so what counts is the line that each run writes and what it left.

export const ROUTINES = "routines/routines.json";
export const LOG = "routines/routine-log.csv";
export const LOG_TABLE: Table = { path: LOG, letter: "R", cols: ["run_id", "date", "time", "routine", "result", "left", "notes"] };
export const SETTLED: Table = { path: "routines/routine-settled.csv", letter: "T", cols: ["settled_id", "date", "by", "routine", "slot", "run_id", "how", "left", "why"] };
export const LATE = 45; // minutes. Before that, it is the queue of the scheduler
export const LOOK = 7; // days that are still worth looking at
const AHEAD = 400; // days. A routine can run once a year

export type Pause = { since: string; by?: string; why?: string; until?: string };
export type Routine = {
  id: string;
  name: string;
  purpose?: string; // what it is for, in one sentence
  owner?: string; // who looks at it when it fails
  when: string; // its hours in words, and a note like "before the morning page". The app writes the hours from the cron
  cron: string;
  timezone?: string; // without it, the one of brain.json
  skill: string;
  reads: string[];
  writes: string[];
  prompt: string;
  stops_when: string;
  never: string;
  late_minutes?: number;
  before?: { cron: string; until: string }[]; // the hours it had, and until when
  paused?: Pause;
  pauses?: Pause[]; // the ones that ended
  scheduled?: { by?: string; on: string; where?: string; as?: string } | null; // what the real task was told, and in whose account
  deleted?: { on: string; by?: string; why?: string };
};
// null if the file cannot be read.
export const parseRoutines = (text: string): Routine[] | null => {
  try {
    const all = JSON.parse(text || "[]") as Partial<Routine>[];
    return all.filter((r) => r.id).map((r) => ({ when: "", cron: "", skill: "", reads: [], writes: [], prompt: "", stops_when: "", never: "", ...r, id: r.id!, name: r.name || r.id! }));
  } catch {
    return null;
  }
};
// The deleted ones keep their entry, so that the runs they left keep a name.
export const alive = (list: Routine[]) => list.filter((r) => !r.deleted);

// ---------- Cron, the five fields of always ----------

// "1-5", "12,19", "*/15" or "*" as a set of numbers.
const field = (text: string, low: number, high: number): Set<number> => {
  const out = new Set<number>();
  for (const part of text.split(",")) {
    const m = part.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
    if (!m) throw new Error(text);
    const first = m[1] === "*" ? low : Number(m[1]);
    const last = m[2] ? Number(m[2]) : m[1] === "*" || m[3] ? high : first;
    if (!(low <= first && first <= last && last <= high) || m[3] === "0") throw new Error(text);
    for (let i = first; i <= last; i += Number(m[3] ?? 1)) out.add(i);
  }
  return out;
};
const up = (s: Iterable<number>) => [...s].sort((a, b) => a - b);
export type Cron = { minutes: number[]; hours: number[]; days: Set<number>; months: Set<number>; weekdays: Set<number>; anyDay: boolean; anyWeekday: boolean };
// It throws if nobody can read it.
export const readCron = (cron: string): Cron => {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(cron);
  const [minutes, hours, days, months] = ([[0, 59], [0, 23], [1, 31], [1, 12]] as const).map(([a, b], i) => field(parts[i], a, b));
  // The 30th of February never comes.
  if (parts[2] !== "*" && parts[4] === "*" && Math.min(...days) > Math.max(...[...months].map((m) => (m === 2 ? 29 : [4, 6, 9, 11].includes(m) ? 30 : 31)))) throw new Error(cron);
  // 0 and 7 are both Sunday.
  return { minutes: up(minutes), hours: up(hours), days, months, weekdays: new Set([...field(parts[4], 0, 7)].map((d) => d % 7)), anyDay: parts[2] === "*", anyWeekday: parts[4] === "*" };
};
export const canRead = (cron: string) => {
  try {
    return !!readCron(cron);
  } catch {
    return false;
  }
};
// Every moment between two others in which this cron starts, one by one.
function* eachSlot(cron: string, first: Wall, last: Wall): Generator<Wall> {
  const c = readCron(cron);
  for (let day = wall(dayOfWall(first)); day <= last; day += DAY) {
    const d = new Date(day);
    const inMonth = c.days.has(d.getUTCDate());
    const inWeek = c.weekdays.has(d.getUTCDay());
    // With both fields set, cron runs when either is true. It surprises everybody once.
    if (!(!c.anyDay && !c.anyWeekday ? inMonth || inWeek : inMonth && inWeek) || !c.months.has(d.getUTCMonth() + 1)) continue;
    for (const h of c.hours) for (const m of c.minutes) {
      const slot = day + (h * 60 + m) * MINUTE;
      if (slot >= first && slot <= last) yield slot;
    }
  }
}
export const slots = (cron: string, first: Wall, last: Wall): Wall[] => [...eachSlot(cron, first, last)];

export const joined = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const nth = (n: number) => `${n}${n > 10 && n < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const hhmm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

// "41 7 * * 1-5" is "Working days at 07:41". The sentence comes from the cron, so it cannot say something else.
export const inWords = (cron: string): string => {
  if (!canRead(cron)) return "Its hour cannot be read";
  const c = readCron(cron);
  const times = c.hours.flatMap((h) => c.minutes.map((m) => hhmm(h, m)));
  const few = times.length <= 4;
  const at = few ? `at ${joined(times)}` : `${times.length} times a day, from ${times[0]} to ${times.at(-1)}`;
  const set = up(c.weekdays).join("");
  const week = set === "0123456" ? "Every day" : set === "12345" ? "Working days" : set === "06" ? "Weekends" : joined([1, 2, 3, 4, 5, 6, 0].filter((d) => c.weekdays.has(d)).map((d) => `${WEEKDAYS[d]}s`));
  const months = up(c.months).map((m) => MONTHS[m - 1]);
  let day = months.length === 12 ? week : `${week} in ${joined(months)}`;
  if (!c.anyDay) {
    day = `The ${joined(up(c.days).map(nth))} of ${months.length === 12 ? "each month" : joined(months)}`;
    if (!c.anyWeekday) day += `, and ${["Every day", "Working days", "Weekends"].includes(week) ? week.toLowerCase() : week}`;
  }
  return few ? `${day} ${at}` : `${day}, ${at}`;
};
// What the buttons of the form can write: some days of the week or of the month, and one or more hours that share the minute.
export type Simple = { of: "week" | "month"; days: number[]; hours: number[]; minute: number };
export const simpleOf = (cron: string): Simple | null => {
  if (!canRead(cron)) return null;
  const c = readCron(cron);
  if (c.minutes.length !== 1 || c.hours.length > 6 || c.months.size < 12 || (!c.anyDay && !c.anyWeekday)) return null;
  return { of: c.anyDay ? "week" : "month", days: up(c.anyDay ? c.weekdays : c.days), hours: c.hours, minute: c.minutes[0] };
};
export const cronOf = (s: Simple): string => {
  const days = up(s.days).join(",");
  const week = days === "0,1,2,3,4,5,6" ? "*" : days === "1,2,3,4,5" ? "1-5" : days;
  return `${s.minute} ${up(s.hours).join(",")} ${s.of === "month" ? days : "*"} * ${s.of === "week" ? week : "*"}`;
};
// The other ones that start in the same minute, in the days that come.
export const together = (r: Routine, others: Routine[], days = 7, moment = clock()): string[] => {
  if (!canRead(r.cron)) return [];
  const at = (x: Routine) => slots(x.cron, nowOf(x, moment) + MINUTE, nowOf(x, moment) + days * DAY).map((s) => s - nowOf(x, moment));
  const mine = new Set(at(r));
  return others.filter((x) => x.id !== r.id && !x.paused && !x.deleted && canRead(x.cron) && at(x).some((s) => mine.has(s))).map((x) => x.name);
};
// The hours that the note of a routine says and its cron does not have.
export const wrongWhen = (r: Pick<Routine, "when" | "cron">): string[] => {
  if (!canRead(r.cron)) return [];
  const c = readCron(r.cron);
  return [...r.when.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].filter((m) => !c.hours.includes(Number(m[1])) || !c.minutes.includes(Number(m[2]))).map((m) => m[0]);
};
// What `when` says besides the hours, like "before the morning page".
export const noteOf = (r: Pick<Routine, "when" | "cron">): string => {
  const said = r.when.trim();
  const words = inWords(r.cron);
  if (said.toLowerCase().startsWith(words.toLowerCase())) return said.slice(words.length).replace(/^[ ,.]+|[ ,.]+$/g, "");
  return wrongWhen(r).length ? "" : said;
};
export const whenWith = (cron: string, note: string) => [inWords(cron), note.trim()].filter(Boolean).join(", ");

// ---------- Runs ----------

const setting = (key: "late_minutes" | "look_days", initial: number) => config().routines?.[key] || initial;
export const lookDays = () => setting("look_days", LOOK);
export const lateAfter = (r: Pick<Routine, "late_minutes">) => (r.late_minutes || setting("late_minutes", LATE)) * MINUTE;
export const zoneOf = (r: Pick<Routine, "timezone">) => r.timezone || config().timezone || "UTC";
export const momentIn = (text: string): Wall => wall(text.slice(0, 10), text.slice(11, 16));
export const stamped = (w: Wall) => `${dayOfWall(w)}T${timeOfWall(w)}`;
export const whenOf = (run: Row): Wall => wall(run.date, run.time);
export const nowOf = (r: Routine, moment = clock()): Wall => wallIn(zoneOf(r), moment);
export const runsOf = (r: Routine, log: Row[]) => log.filter((x) => x.routine === r.id).sort((a, b) => whenOf(a) - whenOf(b));

export type Left = { text: string; kind: "id" | "file" | "text" };
export const leftOf = (left: string): Left[] =>
  left
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((text) => ({ text, kind: /^[A-Z]\d{4,}$/.test(text) ? "id" : /^[\p{L}\p{N}_./-]+(\.(md|csv|json)|\/)$/u.test(text) ? "file" : "text" }));
// What there is in the brain: every file, and the id of every row.
export type There = { ids: Set<string>; paths: Set<string> };
export const isThere = (x: Left, there: There) =>
  x.kind === "text" || (x.kind === "id" ? there.ids.has(x.text) : there.paths.has(x.text) || [...there.paths].some((p) => p.startsWith(`${x.text.replace(/\/$/, "")}/`)));

// ---------- When it had to run ----------

// When it did not have to run: its pauses, and all the time since it was deleted.
const off = (r: Routine): [Wall, Wall][] => [
  ...(r.pauses ?? []).map((p): [Wall, Wall] => [momentIn(p.since), momentIn(p.until!)]),
  ...(r.paused ? [[momentIn(r.paused.since), Infinity] as [Wall, Wall]] : []),
  ...(r.deleted ? [[momentIn(r.deleted.on), Infinity] as [Wall, Wall]] : []),
];
// Every moment in which it had to start, with the hours that it had on each day.
export const due = (r: Routine, first: Wall, last: Wall, asleep = true): Wall[] => {
  const out: Wall[] = [];
  let start = first;
  for (const old of [...(r.before ?? [])].sort((a, b) => a.until.localeCompare(b.until))) {
    const until = momentIn(old.until);
    if (canRead(old.cron)) out.push(...slots(old.cron, start, Math.min(last, until - MINUTE)));
    start = Math.max(start, until);
  }
  out.push(...slots(r.cron, start, last));
  const closed = asleep ? off(r) : [];
  return out.filter((s) => !closed.some(([a, b]) => a <= s && s < b));
};
// The moment that explains a run which started at its hour.
const onTime = (r: Routine, run: Row, asleep = true): Wall | undefined => due(r, whenOf(run) - lateAfter(r), whenOf(run), asleep).at(-1);
// Since when it runs by itself: the day somebody said that it is scheduled, or its first run at its hour. null if nobody has
// scheduled it, and then nothing is missing.
export const begins = (r: Routine, done: Row[]): Wall | null => {
  if (!canRead(r.cron)) return null;
  const known = r.scheduled ? [momentIn(r.scheduled.on)] : [];
  for (const x of done) {
    const slot = onTime(r, x);
    if (slot === undefined) continue;
    known.push(slot);
    break;
  }
  return known.length ? Math.min(...known) : null;
};
// The next time it runs. null if it is paused, if nobody can read its cron, or if there is none in more than a year.
export const nextOf = (r: Routine, now: Wall): Wall | null => (r.paused || r.deleted || !canRead(r.cron) ? null : eachSlot(r.cron, now + MINUTE, now + AHEAD * DAY).next().value ?? null);
// The next ones of a cron, also while somebody is writing it.
export const nextFew = (cron: string, now: Wall, n = 3): Wall[] => {
  const out: Wall[] = [];
  if (canRead(cron)) for (const s of eachSlot(cron, now + MINUTE, now + AHEAD * DAY)) if (out.push(s) >= n) break;
  return out;
};
// Each time it had to run with the run that answers it: the last slot before it, and never one from before a pause.
const matched = (r: Routine, done: Row[], first: Wall, last: Wall): [Wall, Row | null][] => {
  const all = due(r, first, last);
  // The one that comes after the last also closes it.
  const limits = up([...all, ...off(r).map(([a]) => a), ...nextFew(r.cron, last, 1)]);
  return all.map((slot) => {
    const following = limits.find((x) => x > slot) ?? Infinity;
    return [slot, done.find((x) => slot <= whenOf(x) && whenOf(x) < following) ?? null];
  });
};

// ---------- Whether it is scheduled ----------

// What was scheduled, in twelve letters. If it changes, the task in Claude Code is no longer the one of this file.
export const stampOf = (r: Pick<Routine, "id" | "name" | "cron" | "timezone" | "prompt">) => sha256([r.name || r.id, r.cron, zoneOf(r), r.prompt].join("\n")).slice(0, 12);
export type Standing = "new" | "scheduled" | "runs" | "changed" | "paused" | "deleted";
export const standingOf = (r: Routine, log: Row[]): Standing =>
  r.deleted ? "deleted" : r.paused ? "paused" : r.scheduled ? (r.scheduled.as && r.scheduled.as !== stampOf(r) ? "changed" : "scheduled") : begins(r, runsOf(r, log)) !== null ? "runs" : "new";

// ---------- What went wrong ----------

// The worst first.
export const GROUPS = {
  missing: "Did not run",
  failed: "Failed",
  lost: "Said it left something that is not there",
  cron: "Its hour cannot be read",
  stray: "Ran when it should not",
  ended: "Its pause has ended",
  changed: "Changed since it was scheduled",
  late: "Late",
  empty: "Said ok and left nothing",
  unknown: "Not in routines/routines.json",
};
export type Group = keyof typeof GROUPS;
const ORDER = Object.keys(GROUPS) as Group[];
export const isBad = (g: Group) => g === "missing" || g === "failed" || g === "lost" || g === "cron";
// These are settled by changing the routine, and the rest by saying what was done about it.
export const canSettle = (g: Group) => g !== "cron" && g !== "ended" && g !== "changed";
export type Trouble = { group: Group; text: string; routine: string; name: string; owner: string; at: Wall; run?: Row; slots: Wall[] };

const dayInWords = (w: Wall) => `${WEEKDAYS[new Date(w).getUTCDay()]} ${new Date(w).getUTCDate()} ${MONTHS[new Date(w).getUTCMonth()]}`;
export const inFull = (w: Wall) => `${dayInWords(w)} at ${timeOfWall(w)}`;
// "Fri 19 Mar"
export const human = (w: Wall) => `${WEEKDAYS[new Date(w).getUTCDay()].slice(0, 3)} ${new Date(w).getUTCDate()} ${MONTHS[new Date(w).getUTCMonth()].slice(0, 3)}`;
export const slotKey = (w: Wall) => `${dayOfWall(w)} ${timeOfWall(w)}`;
const full = (text: string) => text.trim().replace(/([^.!?])$/, "$1.");
type Closed = { runs: Set<string>; slots: Set<string> };
export const closedBy = (settled: Row[]): Closed => ({ runs: new Set(settled.map((x) => x.run_id).filter(Boolean)), slots: new Set(settled.filter((x) => x.slot).map((x) => `${x.routine} ${x.slot}`)) });

export const problemsOf = (r: Routine, log: Row[], there: There, settled: Row[] = [], days = lookDays(), moment = clock()): Trouble[] => {
  const now = nowOf(r, moment);
  const done = runsOf(r, log);
  const closed = closedBy(settled);
  const window = now - days * DAY;
  const recent = done.filter((x) => whenOf(x) >= window && !closed.runs.has(x.run_id));
  const out: Trouble[] = [];
  const say = (group: Group, text: string, at: Wall, run?: Row, missing: Wall[] = []) => void out.push({ group, text: text.trim(), routine: r.id, name: r.name, owner: r.owner ?? "", at, run, slots: missing });
  if (r.deleted) {
    for (const x of recent) if (whenOf(x) > momentIn(r.deleted.on)) say("stray", `It ran on ${inFull(whenOf(x))}, after it was deleted here. Delete it in Claude Code too.`, whenOf(x), x);
    return out;
  }
  if (!canRead(r.cron)) say("cron", `Nobody can read its hours, "${r.cron}". Write them again.`, now);
  const begin = begins(r, done);
  const expected = begin === null ? [] : matched(r, done, Math.max(window, begin), now);
  const late = lateAfter(r);
  const missing = expected.filter(([s, x]) => !x && now - s > late && !closed.slots.has(`${r.id} ${slotKey(s)}`)).map(([s]) => s);
  if (missing.length) {
    const lastOne = missing.at(-1)!;
    const after = done.find((x) => whenOf(x) > lastOne);
    const last = done.filter((x) => whenOf(x) < missing[0]).at(-1);
    const times = missing.length === 1 ? `on ${inFull(missing[0])}` : `${missing.length} times, the first on ${inFull(missing[0])} and the last on ${inFull(lastOne)}`;
    const then = after ? `It ran again on ${inFull(whenOf(after))}.` : last ? `The last run was on ${inFull(whenOf(last))}.` : "It has never run.";
    say("missing", `It did not run ${times}. ${then}`, lastOne, undefined, missing);
  }
  for (const [slot, x] of expected) {
    if (x && whenOf(x) - slot > late && !closed.runs.has(x.run_id)) say("late", `On ${dayInWords(whenOf(x))} it ran at ${x.time} instead of ${dayOfWall(slot) === x.date ? timeOfWall(slot) : inFull(slot)}. ${full(x.notes)}`, whenOf(x), x);
  }
  for (const x of recent) {
    const at = `On ${inFull(whenOf(x))}`;
    if (x.result === "failed") say("failed", `${at} it failed. ${full(x.notes) || "It does not say why."}`, whenOf(x), x);
    else if (x.result === "ok" && !x.left.trim()) say("empty", `${at} it said that all went well and left nothing. ${x.notes ? `It wrote "${x.notes.replace(/\.+$/, "")}".` : "It wrote nothing."}`, whenOf(x), x);
    const lost = leftOf(x.left).filter((l) => !isThere(l, there)).map((l) => l.text);
    if (lost.length) say("lost", `${at} it said that it left ${joined(lost)}, and ${lost.length === 1 ? "it is" : "they are"} not there.`, whenOf(x), x);
    if (r.paused && canRead(r.cron) && whenOf(x) >= momentIn(r.paused.since) && onTime(r, x, false) !== undefined) say("stray", `It ran on ${inFull(whenOf(x))}, and here it is paused. Pause it in Claude Code too.`, whenOf(x), x);
  }
  if (r.paused?.until && momentIn(r.paused.until) <= now) say("ended", `Its pause ended on ${dayInWords(momentIn(r.paused.until))}. Start it again, or pause it for longer.`, momentIn(r.paused.until));
  if (standingOf(r, log) === "changed") say("changed", `It has changed here since it was scheduled on ${dayInWords(momentIn(r.scheduled!.on))}. Update it in Claude Code too.`, momentIn(r.scheduled!.on));
  return out;
};
// The worst first, and inside each kind the newest first.
export const troublesOf = (routines: Routine[], log: Row[], there: There, settled: Row[] = [], days = lookDays(), moment = clock()): Trouble[] => {
  const known = new Set(routines.map((r) => r.id));
  const closed = closedBy(settled);
  const strangers = new Map([...log].sort((a, b) => whenOf(a) - whenOf(b)).filter((x) => !known.has(x.routine) && !closed.runs.has(x.run_id)).map((x) => [x.routine, x]));
  return [
    ...routines.flatMap((r) => problemsOf(r, log, there, settled, days, moment)),
    ...[...strangers.values()].map((x): Trouble => ({ group: "unknown", text: `It ran on ${inFull(whenOf(x))}, and it is not in routines/routines.json. If the account is lost, nobody will know that it existed.`, routine: x.routine, name: x.routine, owner: "", at: whenOf(x), run: x, slots: [] })),
  ].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.at - a.at || (a.routine < b.routine ? -1 : a.routine > b.routine ? 1 : 0));
};
// What waits for one person: theirs, and what has no owner.
export const forPerson = (list: Trouble[], me: string) => list.filter((x) => x.owner === me || !member(x.owner));

// ---------- One day, and one routine ----------

export type State = "ok" | "nothing" | "failed" | "empty" | "missing" | "waiting" | "coming";
export type Moment = { id: string; routine: string; name: string; at: Wall; slot: Wall | null; run: Row | null; late: boolean; state: State };
const stateOfRun = (x: Row): State => (x.result === "failed" ? "failed" : x.result === "nothing" ? "nothing" : x.left.trim() ? "ok" : "empty");
const byHand = (x: Row, name: string): Moment => ({ id: x.run_id, routine: x.routine, name, at: whenOf(x), slot: null, run: x, late: false, state: stateOfRun(x) });

// What one routine had to do between two moments and what it did, in order. Built from its hours and not from the log, so a
// run that did not happen is there too.
export const momentsOf = (r: Routine, log: Row[], from: Wall, to: Wall, moment = clock()): Moment[] => {
  const now = nowOf(r, moment);
  const done = runsOf(r, log);
  const begin = begins(r, done);
  const used = new Set<Row>();
  const out: Moment[] = [];
  // Before it was scheduled, nothing was due.
  for (const [slot, run] of begin === null ? [] : matched(r, done, Math.max(from - 7 * DAY, begin), to)) {
    if (run) used.add(run);
    if (slot < from) continue;
    const state = run ? stateOfRun(run) : slot > now ? "coming" : now - slot > lateAfter(r) ? "missing" : "waiting";
    out.push({ id: `${r.id} ${slotKey(slot)}`, routine: r.id, name: r.name, at: run && run.date === dayOfWall(slot) ? whenOf(run) : slot, slot, run, late: !!run && whenOf(run) - slot > lateAfter(r), state });
  }
  // Runs that no hour explains, because somebody did it by hand.
  for (const x of done) if (!used.has(x) && whenOf(x) >= from && whenOf(x) <= to) out.push(byHand(x, r.name));
  return out.sort((a, b) => a.at - b.at);
};
export const dayOf = (routines: Routine[], log: Row[], day: string, moment = clock()): Moment[] => {
  const known = new Set(routines.map((r) => r.id));
  return [
    ...routines.flatMap((r) => momentsOf(r, log, wall(day), wall(day) + DAY - MINUTE, moment)),
    ...log.filter((x) => x.date === day && !known.has(x.routine)).map((x) => byHand(x, x.routine)),
  ].sort((a, b) => a.at - b.at);
};
export const tookLate = (m: Moment) => (m.run && m.slot !== null ? Math.round((whenOf(m.run) - m.slot) / MINUTE) : 0);

// How many times it had to run in the last days, and what came of it. Counts and never a percentage.
export type Counts = { due: number; ran: number; missed: number; late: number; failed: number; left: number; byHand: number };
export const countsOf = (r: Routine, log: Row[], days = 30, moment = clock()): Counts => {
  const now = nowOf(r, moment);
  const done = runsOf(r, log);
  const first = now - days * DAY;
  const begin = begins(r, done);
  const late = lateAfter(r);
  const pairs = (begin === null ? [] : matched(r, done, Math.max(first, begin), now)).filter(([s, x]) => x || now - s > late);
  const ran = pairs.filter((p): p is [Wall, Row] => !!p[1]);
  const recent = done.filter((x) => whenOf(x) >= first);
  return {
    due: pairs.length,
    ran: ran.length,
    missed: pairs.length - ran.length,
    late: ran.filter(([s, x]) => whenOf(x) - s > late).length,
    failed: recent.filter((x) => x.result === "failed").length,
    left: recent.filter((x) => x.result === "ok" && x.left.trim()).length,
    byHand: recent.length - ran.filter(([, x]) => whenOf(x) >= first).length,
  };
};
// Two that start in the same minute, in the days that come. They read and write the same files at the same time.
export const clashes = (routines: Routine[], log: Row[], days = 7, moment = clock()): { at: Wall; names: string[] }[] => {
  const at = new Map<number, { at: Wall; names: string[] }>();
  for (const r of routines) {
    const now = nowOf(r, moment);
    if (!canRead(r.cron) || r.paused || r.deleted || standingOf(r, log) === "new") continue;
    for (const s of slots(r.cron, now + MINUTE, now + days * DAY)) at.set(s - now, { at: s, names: [...(at.get(s - now)?.names ?? []), r.name] });
  }
  return [...at.values()].filter((x) => x.names.length > 1).sort((a, b) => a.at - b.at);
};

// ---------- Changing one entry of routines/routines.json ----------

// The start and the end of each object of the list, so that one of them changes and the rest keep their exact text.
const spans = (text: string): [number, number][] => {
  const out: [number, number][] = [];
  let depth = 0;
  let start = 0;
  let inside = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inside) {
      if (c === "\\") i++;
      else if (c === '"') inside = false;
    } else if (c === '"') inside = true;
    else if (c === "{" || c === "[") {
      if (++depth === 2) start = i;
    } else if ((c === "}" || c === "]") && --depth === 1) out.push([start, i + 1]);
  }
  return out;
};
type Entry = Record<string, unknown>;
const written = (entry: Entry, margin: string) => JSON.stringify(entry, null, 2).replace(/\n/g, `\n${margin}`);
const parsed = (text: string | null): { text: string; list: { entry: Entry; at: [number, number] }[] } => {
  const t = text?.trim() ? text : "[]\n";
  try {
    JSON.parse(t);
  } catch {
    throw new Conflict(`${ROUTINES} is broken and cannot be read. Ask your agent to repair it.`);
  }
  return { text: t, list: spans(t).map((at) => ({ at, entry: JSON.parse(t.slice(...at)) as Entry })) };
};
const same = (a: unknown, b: unknown) => {
  const plain = (v: unknown) => JSON.stringify(v === "" || v === null || (Array.isArray(v) && !v.length) ? undefined : v) ?? "";
  return plain(a) === plain(b);
};
export type Changes = { [K in keyof Routine]?: Routine[K] | undefined };
// Some fields of one routine, on the newest text of the file. A field that somebody else has changed since is not overwritten.
export const opRoutine = (was: Routine, changes: Changes, label: string): Op => ({
  path: ROUTINES,
  label,
  apply: (now) => {
    const { text, list } = parsed(now);
    const found = list.find((x) => x.entry.id === was.id);
    if (!found) throw new Conflict(`The routine ${was.name} is no longer there. Somebody has removed it.`);
    const { entry, at } = found;
    const touched = (Object.keys(changes) as (keyof Routine)[]).filter((k) => !same(changes[k], was[k]));
    if (touched.some((k) => !same(entry[k], was[k]) && !same(entry[k], changes[k]))) throw new Conflict(`Somebody else has changed ${was.name} while you were looking at it. Open it again.`);
    const next: Entry = { ...entry };
    for (const k of touched) if (changes[k] === undefined) delete next[k];
      else next[k] = changes[k];
    const margin = text.slice(0, at[0]).match(/[ \t]*$/)![0];
    return text.slice(0, at[0]) + (text.slice(...at).includes("\n") ? written(next, margin) : JSON.stringify(next)) + text.slice(at[1]);
  },
});
export const undoRoutine = (was: Routine, changes: Changes, label: string): Op =>
  opRoutine({ ...was, ...changes } as Routine, Object.fromEntries(Object.keys(changes).map((k) => [k, was[k as keyof Routine]])) as Changes, label);
export const opNewRoutine = (r: Routine, label: string): Op => ({
  path: ROUTINES,
  label,
  apply: (now) => {
    const { text, list } = parsed(now);
    if (list.some((x) => x.entry.id === r.id)) throw new Conflict(`There is already a routine called ${r.id}. Give this one another name.`);
    const last = list.at(-1);
    if (!last) return `[\n  ${written(r, "  ")}\n]\n`;
    const margin = text.slice(0, last.at[0]).match(/[ \t]*$/)![0];
    return `${text.slice(0, last.at[1])},\n${margin}${written(r, margin)}${text.slice(last.at[1])}`;
  },
});
export const opDropRoutine = (id: string, label: string): Op => ({
  path: ROUTINES,
  label,
  apply: (now) => {
    const { text, list } = parsed(now);
    const i = list.findIndex((x) => x.entry.id === id);
    if (i < 0) throw new Conflict("It is no longer there.");
    if (list.length === 1) return "[]\n";
    return i ? text.slice(0, list[i - 1].at[1]) + text.slice(list[i].at[1]) : text.slice(0, list[0].at[0]) + text.slice(list[1].at[0]);
  },
});

// What has to be written when the hours change: the old ones stay for the days that have passed.
export const newHours = (r: Routine, cron: string, note: string, log: Row[], moment = clock()): Changes => {
  const now = nowOf(r, moment);
  const begin = begins(r, runsOf(r, log));
  const from = Math.max(begin ?? now, ...(r.before ?? []).map((b) => momentIn(b.until)));
  // Hours that never came to be are not part of the past.
  const used = cron !== r.cron && begin !== null && due(r, from, now, false).length > 0;
  return { cron, when: whenWith(cron, note), ...(used ? { before: [...(r.before ?? []), { cron: r.cron, until: stamped(now) }] } : {}) };
};

// Why a routine cannot be saved, or null. scripts/validate.py refuses the same, except for the hours, which it lets pass.
export const wrongWith = (r: Routine, others: Pick<Routine, "id">[] = []): string | null => {
  const bad = (d: unknown) => typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/.test(d) || Number.isNaN(momentIn(d)) || dayOfWall(momentIn(d)) !== d.slice(0, 10);
  if (!r.id) return "Give it a name.";
  if (others.some((x) => x.id === r.id)) return "There is already a routine with this name.";
  if (!r.name.trim()) return "Give it a name.";
  if (r.owner && !member(r.owner)) return `${r.owner} is not in brain.json.`;
  if (!canRead(r.cron)) return "Nobody can read its hours. A cron has five fields, like 41 7 * * 1-5.";
  if (r.timezone && !isZone(r.timezone)) return `There is no time zone ${r.timezone}. They look like Europe/Madrid.`;
  if (r.late_minutes !== undefined && (!Number.isInteger(r.late_minutes) || r.late_minutes < 1)) return "The minutes before it is late are a whole number.";
  if ([...(r.before ?? []), ...(r.pauses ?? [])].some((x) => bad(x.until)) || (r.pauses ?? []).some((x) => bad(x.since)) || (r.scheduled && bad(r.scheduled.on)) || (r.deleted && bad(r.deleted.on)) || (r.paused && (bad(r.paused.since) || (r.paused.until && bad(r.paused.until))))) return "One of its dates cannot be read.";
  if (r.paused && !r.paused.why?.trim()) return "Say why it is paused.";
  if (r.deleted && !r.deleted.why?.trim()) return "Say why it is deleted.";
  if (!r.prompt.trim()) return "Write what it has to do.";
  return null;
};
// Why something cannot be settled, or null.
export const HOW = { again: "It was done again", seen: "I looked at it", "not-needed": "It was not needed" };
export type How = keyof typeof HOW;
export const wrongSettle = (x: { how: string; left: string; why: string }): string | null =>
  !(x.how in HOW) ? "Say what was done about it." : x.why.trim() || (x.how === "again" && x.left.trim()) ? null : x.how === "again" ? "Write what it left, or how it was done." : "Write the reason. In a month nobody will remember it.";
// One row for a run, or one for each time that it did not run.
export const settledRows = (t: Trouble, by: string, day: string, v: { how: How; left: string; why: string }): Row[] =>
  (t.run ? [{ slot: "", run_id: t.run.run_id }] : t.slots.map((s) => ({ slot: slotKey(s), run_id: "" }))).map((k) => ({ date: day, by, routine: t.routine, ...k, how: v.how, left: v.left.trim(), why: v.why.trim() }));
