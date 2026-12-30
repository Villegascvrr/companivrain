import rules from "../../../../scripts/data/pages.json";
import { asHeading, FOLDERS, fromHeading, quoted, relLink, slugify, splitFront } from "./docs";
import { today } from "../text/dates";
import { Conflict, type Op } from "../github/saver";

// Renaming, moving and archiving a page. It all goes in one save: the page in its new place, its own links corrected from
// there, and every document, table or view that named it. scripts/pages.py does the same for the agents, and tests/pages.test.ts
// compares both, byte by byte.

const top = (path: string) => (path.includes("/") ? path.split("/")[0] : "");
// Why a page cannot change its place, or null if it can.
export const whyFixed = (path: string): string | null =>
  !path.endsWith(".md") ? "This is not a page."
  : rules.fixed.includes(path) ? "The skills and the scripts look for this page by its name, so it stays where it is. What it says can be changed."
  : rules.fixed_folders.includes(top(path)) ? "This page is part of a campaign or of a table, and it stays with them."
  : !rules.folders.includes(top(path)) && top(path) !== "archive" ? "This page stays where it is."
  : null;

const NAMES = new RegExp(rules.may_name);
// The documents, tables and settings that can name a page, so their text is needed to move one.
export const mayName = (path: string) => NAMES.test(path);

const DATED = /^\d{4}-\d{2}-\d{2}-/;
const nameOf = (path: string) => path.split("/").pop()!;
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
// Where a page goes with another title. A date at the start of its name stays.
export const renamed = (path: string, title: string) => [folderOf(path), `${nameOf(path).match(DATED)?.[0] ?? ""}${slugify(title)}.md`].filter(Boolean).join("/");
export const archived = (path: string) => `archive/${path}`;
// Back to where it was, or to the notes if that folder is not one for pages.
export const restored = (path: string) => {
  const was = path.replace(/^archive\//, "");
  return rules.folders.includes(top(was)) ? was : `notes/${nameOf(was)}`;
};
// What is wrong with a place, in words, or null.
export const wrongPlace = (path: string): string | null =>
  top(path) === "meetings" && (!DATED.test(nameOf(path)) || folderOf(path) !== "meetings") ? "A page in Meetings needs its day at the start of its name, like 2027-03-01-company-visit.md."
  : ![...rules.folders, "archive"].includes(top(path)) ? `A page can go to ${rules.folders.join(", ")}.`
  : !/^[\p{L}\p{M}\p{N}_./-]+\.md$/u.test(path) || /\/\/|\.\./.test(path) ? "The name of a folder has letters, numbers and dashes."
  : null;

// In the notes and the meetings, the name of the file starts with its day.
export const placeOf = (title: string, folder: string, day = today()) => `${folder}/${["notes", "meetings"].includes(top(`${folder}/`)) ? `${day}-` : ""}${slugify(title)}.md`;
// The folders there are, each one with the ones it is inside, for the lists where one is chosen.
export const foldersIn = (paths: string[]): string[] => {
  const out = new Set(rules.folders);
  for (const p of paths) if (p.endsWith(".md") && rules.folders.includes(top(p))) for (let f = folderOf(p); f; f = folderOf(f)) out.add(f);
  return [...out].sort((a, b) => rules.folders.indexOf(top(`${a}/`)) - rules.folders.indexOf(top(`${b}/`)) || a.localeCompare(b));
};
const spoken = (s: string) => s.replace(/[-_]+/g, " ").replace(/^\p{L}/u, (c) => c.toUpperCase());
export const folderName = (folder: string) => (folder.includes("/") ? spoken(nameOf(folder)) : FOLDERS[folder] ?? spoken(folder));
// "notes/prices" as people say it: Notes › Prices.
export const folderPath = (folder: string) => folder.split("/").map((_, i, all) => folderName(all.slice(0, i + 1).join("/"))).join(" › ");
export const folderSlug = (name: string) => (name.trim() ? slugify(name) : "");

// ---------- The links ----------
// The code of a text is left alone, as outside_code does in scripts/common.py.
const CODE = /^ {0,3}(`{3,}|~{3,})[^`\n]*(?:\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))|(?![\s\S]))|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\2(?!`)/gm;
export const outsideCode = (text: string, change: (t: string) => string) => {
  let out = "";
  let at = 0;
  for (const m of text.matchAll(CODE)) {
    out += change(text.slice(at, m.index)) + m[0];
    at = m.index + m[0].length;
  }
  return out + change(text.slice(at));
};
const ADDRESS = /(\]\()(<[^>\n]+>|[^)\s]+)|(^ {0,3}\[[^\]\n]+\]:[ \t]*)(<[^>\n]+>|\S+)|(\b(?:src|href)=")([^"\n]+)/gm;
const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const resolve = (from: string, p: string) => {
  const out = folderOf(from).split("/").filter(Boolean);
  for (const seg of p.split("/")) if (seg === "..") out.pop(); else if (seg && seg !== ".") out.push(seg);
  return out.join("/");
};
// Changes each address of a text that goes to a file of the brain. `to` gets the file and gives its new address, or null.
const readdress = (text: string, from: string, to: (path: string) => string | null) =>
  outsideCode(text, (t) =>
    t.replace(ADDRESS, (all, a, b, c, d, e, f) => {
      const [lead, raw] = [a ?? c ?? e, b ?? d ?? f] as [string, string];
      const href = raw.startsWith("<") ? raw.slice(1, -1) : raw;
      const [p, ...hash] = href.split("#");
      if (!p || p.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(p)) return all;
      const now = to(resolve(from, decode(p)));
      if (now === null) return all;
      const full = [now, ...hash].join("#");
      return lead + ((/[\s()<>]/.test(full) || raw !== href) && !e ? `<${full}>` : full);
    }),
  );
// The text of a page as it would be in another place: only its links change.
export const relocated = (text: string, from: string, to: string) => (from === to ? text : readdress(text, from, (p) => relLink(to, p)));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A path written as it is, in a sentence, in a cell or in the address of a view.
const rename = (text: string, from: string, to: string) => text.replace(new RegExp(`(?<![A-Za-z0-9_./-]|\\]\\()((?:#/app/(?:doc|edit|raw|meeting)/)?)${esc(from)}(?![A-Za-z0-9_/-])`, "g"), (_, a: string) => a + to);

// A title as the words of a link, where a bracket would close them.
const words = (title: string) => title.replace(/[[\]]/g, "");

type Titles = { was: string; now: string };
// A document or a table that names the page.
const pointing = (text: string, path: string, from: string, to: string, t: Titles) => {
  if (!text.includes(nameOf(from)) && !text.includes(encodeURI(nameOf(from)))) return text;
  if (!path.endsWith(".md")) return rename(text, from, to);
  const href = relLink(path, to);
  let out = readdress(text, path, (p) => (p === from ? href : null));
  // A link whose words were the title, or the name of the file, says the new one.
  if (out !== text) for (const [was, now] of [[t.was, t.now], [nameOf(from), nameOf(to)]]) if (was !== now) for (const said of new Set([was, words(was)])) for (const open of ["", "<"]) out = out.split(`[${said}](${open}${href}`).join(`[${words(now)}](${open}${href}`);
  return rename(out, from, to);
};
// A line of the header, or a new one at its end. The rest of the text is not looked at.
const header = (text: string, key: string, value: string) => {
  const m = text.match(/^---\n([\s\S]*?)\n---(?=\n|$)/);
  if (!m) return text;
  const lines = m[1].split("\n");
  const at = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (at < 0) lines.push(`${key}: ${value}`);
  else lines[at] = `${key}: ${value}`;
  return `---\n${lines.join("\n")}\n---${text.slice(m[0].length)}`;
};
// The page itself.
const itself = (text: string, from: string, to: string, t: Titles, status: string | undefined) => {
  let out = readdress(text, from, (p) => (p === from ? nameOf(to) : relLink(to, p)));
  if (t.was !== t.now) {
    out = header(out, "title", quoted(t.now));
    const head = out.match(/^#[ \t]+(.+)$/m);
    if (head && fromHeading(head[1].trim()) === t.was) out = out.replace(head[0], () => `# ${asHeading(t.now)}`);
  }
  if (status) out = header(out, "status", status);
  return rename(out, from, to);
};

export type Move = { from: string; to: string; title?: string; status?: "live" | "archived"; label: string };
// The operations of a move, and the ones that take it back. `texts` has every document, table and settings file that could
// name the page. What somebody writes in them meanwhile stays.
export const opsMove = (texts: Map<string, string>, m: Move): { ops: Op[]; undo: Op[]; touched: string[] } => {
  const before = texts.get(m.from);
  if (before === undefined) throw new Error("This page is not there any more.");
  const titles = (text: string): Titles => {
    const was = splitFront(text).fields.title || fromHeading(text.match(/^#\s+(.+)$/m)?.[1].trim() ?? "");
    return { was, now: m.title?.replace(/\s+/g, " ").trim() || was };
  };
  const t = titles(before);
  const back = splitFront(before).fields.status as Move["status"];
  const one = (from: string, to: string, t: Titles, status: Move["status"], label: string, known: Map<string, string>, others: [string, (text: string) => string][]): Op[] => {
    const change = (text: string) => known.get(text) ?? itself(text, from, to, t, status);
    let taken = "";
    const page: Op[] =
      from === to
        ? [{ path: from, label, apply: (now) => { if (now === null) throw new Conflict("This page is not there any more."); return change(now); } }]
        : [
            { path: from, label, apply: (now) => { if (now === null) throw new Conflict("Somebody has moved or removed this page."); taken = now; return ""; } },
            { path: to, label, apply: (now) => { if (now !== null) throw new Conflict("There is already a page with that name there."); return change(taken); } },
          ];
    return [...page, ...others.map(([path, f]): Op => ({ path, label, apply: (now) => (now === null ? "" : f(now)) }))];
  };
  const after = itself(before, m.from, m.to, t, m.status);
  const changed = [...texts].filter(([p]) => p !== m.from).map(([p, text]) => [p, text, pointing(text, p, m.from, m.to, t)] as const).filter(([, a, b]) => a !== b);
  return {
    ops: one(m.from, m.to, t, m.status, m.label, new Map(), changed.map(([p]) => [p, (text) => pointing(text, p, m.from, m.to, t)])),
    // What nobody has touched since goes back letter by letter.
    undo: one(m.to, m.from, { was: t.now, now: t.was }, m.status && (back ?? "live"), `undo ${m.label}`, new Map([[after, before]]), changed.map(([p, a, b]) => [p, (text) => (text === b ? a : pointing(text, p, m.to, m.from, { was: t.now, now: t.was }))])),
    touched: changed.map(([p]) => p),
  };
};
