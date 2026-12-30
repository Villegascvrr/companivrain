import { splitFront } from "../../lib/docs/docs";
import { Conflict, type Op } from "../../lib/github/saver";
import type { Routine } from "./routines";

// Agents and skills: the files of .claude/agents and .claude/skills, read and written.

export type Helper = { id: string; path: string; skill: boolean; description: string; tools: string[]; without: string[]; area: string; body: string; text: string };
// "deal-reviewer" is for the machine. A person reads "Deal reviewer".
export const titled = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]/g, " ");
export const AREAS = ["Sell", "Operate", "Remember", "Look after it"];
export const OTHERS = "Your own";
const AREA_OF: Record<string, string> = Object.fromEntries(
  ([
    ["Sell", "plan position market enrich deal inbound collect prospect qualify signals campaign take-in field first-contact outreach prepare meeting quote pipeline win-loss discovery value event network demo competitors partners what-works list-builder researcher qualifier message-critic inbox-reader deal-reviewer"],
    ["Operate", "onboard accounts renewal incident buy expense ops-review apply rehearse brand judge deck board contract skeptic juror listener adviser"],
    ["Remember", "start-here import save page table correct state handover filer"],
    ["Look after it", "daily week sweep rebuild settings auditor"],
  ] as const).flatMap(([area, ids]) => ids.split(" ").map((id) => [id, area])),
);
export const HELPER = /^\.claude\/(?:agents\/([^/]+)\.md|skills\/([^/]+)\/SKILL\.md)$/;
export const editHelper = (path: string) => {
  const m = path.match(HELPER)!;
  return `#/app/routines?tab=${m[1] ? "agents" : "skills"}&open=${m[1] ?? m[2]}&do=edit`;
};
// Its header can say its area. If not, the ones that come with the brain have theirs, and the rest are yours.
export const readHelper = (path: string, text: string): Helper => {
  const { fields, body } = splitFront(text);
  const m = path.match(HELPER)!;
  const id = m[1] ?? m[2];
  const list = (x = "") => x.split(",").map((t) => t.trim()).filter(Boolean);
  return { id, path, skill: !m[1], description: fields.description ?? "", tools: list(fields.tools), without: list(fields.disallowedTools), area: fields.area || AREA_OF[id] || OTHERS, body: body.trim(), text };
};
export const byArea = (list: Helper[]): [string, Helper[]][] => {
  const areas = [...new Set([...AREAS, ...list.map((h) => h.area).filter((a) => a !== OTHERS), OTHERS])];
  return areas.map((a): [string, Helper[]] => [a, list.filter((h) => h.area === a).sort((x, y) => x.id.localeCompare(y.id))]).filter(([, l]) => l.length > 0);
};

// The text under a heading of the file, like "You must not", or "".
export const partOf = (body: string, heading: RegExp): string => {
  const parts = body.split(/^## +/m).slice(1);
  const found = parts.find((p) => heading.test(p.split("\n", 1)[0]));
  return found ? found.slice(found.indexOf("\n") + 1).trim() : "";
};
const named = (text: string, id: string) => new RegExp(`(^|[^\\w/-])${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w/-])`).test(text);
// The names between `…` of a text. Skills and prompts write the agents and the skills in this way, or after the word.
const ticks = (text: string) => new Set([...text.matchAll(/`\/?([\w-]+)`/g)].map((m) => m[1]));
const says = (prompt: string, what: "agent" | "skill", id: string) => named(prompt.replace(/`/g, ""), `${what} ${id}`);

export type Uses = { skills: Helper[]; routines: Routine[]; agents: Helper[] };
// Who calls this one, and in a skill also which agents it calls. It is read from the files, so it cannot be out of date.
export const usesOf = (h: Helper, all: Helper[], routines: Routine[]): Uses => ({
  skills: h.skill ? [] : all.filter((x) => x.skill && ticks(x.body).has(h.id)),
  agents: h.skill ? all.filter((x) => !x.skill && ticks(h.body).has(x.id)) : [],
  routines: routines.filter((r) => (h.skill ? r.skill === h.id || says(r.prompt, "skill", h.id) : says(r.prompt, "agent", h.id))),
});
// What a routine puts to work.
export const helpersOf = (r: Routine, all: Helper[]) => all.filter((h) => usesOf(h, [], [r]).routines.length > 0);

// What to paste in Claude Code to put it to work.
export const howToCall = (h: Helper) =>
  h.skill ? `/${h.id} ` : `Use the agent ${h.id} on: \n\nGive it what it needs in the message, ${h.without.includes("Read") ? "because it cannot open files" : "with the names of the files"}, and not your own conclusion.`;

// ---------- Writing one ----------

export const pathOfHelper = (skill: boolean, id: string) => (skill ? `.claude/skills/${id}/SKILL.md` : `.claude/agents/${id}.md`);
export const helperId = (name: string) => name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const START = {
  agent: "One sentence that says who you are and what you look at.\n\n## You receive\n\nWhat the message brings, and what to do if something is missing.\n\n## How you work\n\n1. The first step.\n\n## You hand back\n\nWhat you answer, and in which form.\n\n## You must not\n\n- Write to anybody, or change a file.",
  skill: "What this is for, in one sentence.\n\n## 1. Start\n\nWhat to read first, and when to stop.\n\n## 2. Do it\n\n1. The first step.\n\n## Never\n\n- Send anything to anybody without the yes of a person.",
};
export const startOf = (skill: boolean) => START[skill ? "skill" : "agent"];

export type HelperDraft = { id: string; description: string; area: string; body: string };
const line = (text: string) => text.replace(/\s+/g, " ").trim();
// The file with what changed. The rest of its header, like the tools, stays as it was.
export const helperText = (was: Helper | null, d: HelperDraft): string => {
  const quoted = (v: string) => (/^["'[{>|*&!%#`@]|: | #/.test(v) ? JSON.stringify(v) : v);
  const description = `description: ${quoted(line(d.description))}`;
  const area = d.area && d.area !== OTHERS && d.area !== AREA_OF[d.id] ? `area: ${line(d.area)}` : "";
  if (!was) return `---\n${[`name: ${d.id}`, description, area].filter(Boolean).join("\n")}\n---\n\n${d.body.trim()}\n`;
  const front = was.text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const lines = front ? front[1].split(/\r?\n/) : [`name: ${d.id}`];
  const put = (key: string, value: string) => {
    const i = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (i < 0) return void (value && lines.push(value));
    // A value can go on in the lines below, with a margin.
    let n = 1;
    while (i + n < lines.length && /^\s+\S/.test(lines[i + n])) n++;
    lines.splice(i, n, ...(value ? [value] : []));
  };
  if (line(d.description) !== line(was.description)) put("description", description);
  if (d.area !== was.area) put("area", area);
  return `---\n${lines.join("\n")}\n---\n\n${d.body.trim()}\n`;
};
// Why it cannot be saved, or null.
export const wrongHelper = (d: HelperDraft, isNew: boolean, all: Helper[], skill: boolean): string | null => {
  if (isNew && !/^[a-z0-9][a-z0-9-]*$/.test(d.id)) return "Give it a name.";
  if (isNew && all.some((h) => h.skill === skill && h.id === d.id)) return `There is already ${skill ? "a skill" : "an agent"} called ${d.id}.`;
  if (!line(d.description)) return "Say when to use it. It is what Claude reads to choose it.";
  if (line(d.description).length > 1500) return "The description is too long. Claude Code cuts it after 1,536 characters.";
  if (!d.body.trim()) return "Write what it has to do.";
  return null;
};
// The only files of .claude that the app can write. Hooks and settings.json stay closed.
export const opHelper = (path: string, was: string | null, text: string, label: string): Op => {
  if (!HELPER.test(path)) throw new Conflict("The app only changes agents and skills.");
  return {
    path,
    label,
    apply: (now) => {
      if (was === null && now !== null) throw new Conflict("Somebody has just made one with this name. Give yours another one.");
      if (was !== null && now !== was) throw new Conflict("Somebody else has changed this file while you were writing. Open it again.");
      return text;
    },
  };
};
