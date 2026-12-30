import { human, isThere, joined, momentIn, type Routine, type There, type Trouble, inFull, inWords, readCron, zoneOf } from "./routines";
import { DAY, dayOfWall, momentOf, timeOfWall, type Wall, wall } from "./clock";

// The texts of a routine: the prompt with its known beginning and end, and what is copied to paste in Claude Code.

// ---------- The prompt ----------

// Every prompt starts and ends in the same way. Each entry of routines/routines.json keeps it whole, because it is what gets pasted,
// and the app shows and changes only what is between them.
const OPENING = "You are a scheduled task of this repository, the memory of the company. Nobody reads this chat, so whatever matters has to end up in the repository. Read CLAUDE.md first and bring in the latest version of main. ";
const closing = (id: string) =>
  ` Send nothing to anybody outside the team. At the end, note this run with python3 scripts/routines.py log ${id} --result ok|nothing|failed --left "the files and ids you left, separated by ;" --notes "one sentence", and save with bash scripts/save.sh, also when there was nothing to do. That line is the only proof that you ran. Finish only when it says "Saved to main". If a step fails, or a mailbox or a file is not there, the result is failed and the note says exactly which one. Do not report success for work you could not do.`;
export const promptOf = (id: string, middle: string) => `${OPENING}${middle.trim()}${closing(id)}`;
// null when the beginning or the end are not the known ones. Then the whole text is shown, and changed as it is.
export const middleOf = (r: Pick<Routine, "id" | "prompt">): string | null => {
  const end = closing(r.id);
  return r.prompt.startsWith(OPENING) && r.prompt.endsWith(end) && r.prompt.length >= OPENING.length + end.length ? r.prompt.slice(OPENING.length, -end.length) : null;
};
export const beginning = OPENING.trim();
export const ending = (id: string) => closing(id).trim();

// ---------- For Claude Code ----------

export const DOCS = {
  cloud: "https://code.claude.com/docs/en/routines",
  desktop: "https://code.claude.com/docs/en/desktop-scheduled-tasks",
  compare: "https://code.claude.com/docs/en/scheduled-tasks#compare-scheduling-options",
};
export const TASKS = "https://claude.ai/code/routines";
export const WHERE: Record<string, string> = { cloud: "in the cloud", desktop: "on a computer, in the Desktop app", other: "in another scheduler" };

// Five fields alone are in UTC for the scheduler of the cloud, so the hour goes with its zone.
export const zonedCron = (r: Routine) => `CRON_TZ=${zoneOf(r)} ${r.cron}`;
// What these hours are in UTC today, and whether the clock of that place changes during the year.
export const inUtc = (r: Routine, now: Wall): { times: string[]; moves: boolean } => {
  const zone = zoneOf(r);
  const offset = (day: string) => momentOf(wall(day, "12:00"), zone) - wall(day, "12:00");
  const year = dayOfWall(now).slice(0, 4);
  const c = readCron(r.cron);
  return { times: c.hours.flatMap((h) => c.minutes.map((m) => timeOfWall(wall(dayOfWall(now)) + (h * 60 + m) * 60_000 + offset(dayOfWall(now))))), moves: offset(`${year}-01-15`) !== offset(`${year}-07-15`) };
};
// In the Desktop app the hours are the ones of that computer, and Sunday is 0 and not 7.
export const localCron = (r: Routine) => {
  const parts = r.cron.trim().split(/\s+/);
  return /7/.test(parts[4]) ? [...parts.slice(0, 4), [...readCron(r.cron).weekdays].sort().join(",")].join(" ") : r.cron;
};

// The order to paste, for one that is new and for one that has changed.
export const orderFor = (r: Routine, by: string): string => {
  const first = r.scheduled
    ? `/schedule update the scheduled task called "${r.name}", so that its name, its hours and its prompt are exactly these. If it is not there, create it.`
    : `/schedule create a scheduled task called "${r.name}" for this repository. If there is already one with this name, change that one and do not make a second one.`;
  return `${first}

Hours, as a custom cron expression: ${zonedCron(r)}
In words: ${inWords(r.cron)}, ${zoneOf(r)}.

When it is there, run it once and show me the line that it wrote in routines/routine-log.csv. Then note it with python3 scripts/routines.py scheduled ${r.id} --by ${by} --where cloud, and save with bash scripts/save.sh.

Its prompt is everything below this line, word for word.

${r.prompt}
`;
};
// The order for many at once: the first day, or a new account.
export const orderForAll = (list: Routine[], by: string): string => `/schedule create one scheduled task for this repository for each routine of this list. If there is already one with the same name, change that one and do not make a second one.

The prompt of each task is the field "prompt" of its entry in routines/routines.json, word for word. The hours are custom cron expressions.

${list.map((r) => `- ${r.name} (id ${r.id}): ${zonedCron(r)}`).join("\n")}

Do one at a time. After each one, note it with python3 scripts/routines.py scheduled <id> --by ${by} --where cloud. When all of them are there, run the first one once, show me the line that it wrote in routines/routine-log.csv, and save with bash scripts/save.sh. Tell me which ones you could not create, and why.
`;
// For the real task, when the one of this file is paused, started again or deleted.
export const tellIt = (r: Routine, what: "pause" | "resume" | "delete") =>
  `/schedule ${what === "pause" ? `pause the scheduled task called "${r.name}". Do not delete it.` : what === "resume" ? `turn the scheduled task called "${r.name}" on again.` : `find the scheduled task called "${r.name}" and tell me how to delete it.`}`;

// ---------- To run it again ----------

// "notes/YYYY-MM-DD-week.md" is another file each time.
export type Owed = { text: string; path: string | null; there: boolean };
export const owedBy = (r: Routine, day: string, there: There): Owed[] =>
  r.writes.map((w) => {
    const path = w.replace("YYYY-MM-DD", day);
    const known = /^[\w./-]+(\.(md|csv|json)|\/)$/.test(path);
    return { text: path, path: known ? path : null, there: known && isThere({ text: path, kind: "file" }, there) };
  });
const reason = (t: Trouble) =>
  t.group === "missing"
    ? `This replaces the run of ${joined(t.slots.map(inFull))}, which did not happen.`
    : `This replaces the run of ${inFull(t.at)} (${t.run!.run_id}). ${t.group === "failed" ? `It failed: ${t.run!.notes || "it does not say why"}. Fix that first.` : t.text}`;
export const againText = (r: Routine, by: string, t?: Trouble): string => {
  const how = !t
    ? "Somebody is asking for this run by hand, outside its hours. Say it in the note of the run."
    : `${reason(t)} It should have left: ${r.writes.join("; ")}. When it is done, settle the old one with python3 scripts/routines.py settle ${r.id} ${t.run ? `--run ${t.run.run_id}` : t.slots.map((s) => `--slot "${dayOfWall(s)} ${timeOfWall(s)}"`)[0]} --how again --by ${by} --left "the files and ids you left"${t.slots.length > 1 ? ", and do the same with each of the other hours" : ""}.`;
  return `${r.prompt}\n\n${how}\n`;
};

// ---------- What it needs to work ----------

export type Need = { name: string; what: string; whose: string; ids: string[]; all: boolean };
// The tables of context/accounts.md that have a column "Who needs it", with the ids of the routines.
export const needsIn = (text: string): Need[] => {
  const out: Need[] = [];
  let head: string[] | null = null;
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim().startsWith("|")) {
      head = null;
      continue;
    }
    const cells = l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    if (!head) head = cells.map((c) => c.toLowerCase());
    else if (!cells.every((c) => /^:?-+:?$/.test(c))) {
      const at = (name: string) => cells[head!.indexOf(name)] ?? "";
      const who = at("who needs it");
      if (who) out.push({ name: at("name").replace(/`/g, ""), what: at("what it is for"), whose: at("whose account"), ids: [...who.matchAll(/`([\w-]+)`/g)].map((m) => m[1]), all: /\ball\b/i.test(who) });
    }
  }
  return out.filter((n) => n.all || n.ids.length);
};
export const needsOf = (needs: Need[], id: string) => needs.filter((n) => n.all || n.ids.includes(id));

// ---------- Small ones ----------

// "Today at 08:07", "Tomorrow at 07:41", "Fri 19 Mar at 16:43".
export const soon = (w: Wall, now: Wall): string => {
  const days = Math.round((wall(dayOfWall(w)) - wall(dayOfWall(now))) / DAY);
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : human(w);
  return `${day} at ${timeOfWall(w)}`;
};
export const since = (iso: string) => human(momentIn(iso));
