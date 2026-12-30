import { today } from "../text/dates";

// What the app shows of a repository, and how its documents are written (CLAUDE.md of the brain).

export const FOLDERS: Record<string, string> = {
  context: "Context",
  crm: "CRM",
  meetings: "Meetings",
  notes: "Notes",
  playbooks: "Playbooks",
  tables: "Tables",
  campaigns: "Campaigns",
  money: "Money",
  templates: "Templates",
  files: "Files",
  archive: "Archive",
};
const ROOT_FILES = ["STATE.md", "goals.md", "decisions.md", "routines/routine-log.csv", "routines/routine-settled.csv", "README.md", "CLAUDE.md"];

const ABOUT = /^(crm|routines|settings)\/README\.md$/; // what the folder is, for who looks at it on GitHub
const hidden = (path: string) => ABOUT.test(path) || path.split("/").some((s) => s.startsWith(".")) || /^(web|dist|blank|scripts|tests|node_modules)\//.test(path);
export const visible = (path: string) => !hidden(path) && (path.split("/")[0] in FOLDERS || ROOT_FILES.includes(path));
export const isText = (path: string) => /\.(md|csv|tsv|txt)$/i.test(path);
export const isArchive = (path: string) => path.startsWith("archive/");
// Agents and skills are read in the app and changed in the repository.
export const readOnly = (path: string) => path.startsWith(".claude/") || path.startsWith(".github/");

// Where a file lives, in words: "Playbooks › outreach".
export const sectionOf = (path: string) => {
  const parts = path.split("/");
  if (parts.length === 1) return "Start";
  const out = [FOLDERS[parts[0]] ?? parts[0]];
  if (parts.length > 2) out.push(parts[1].replace(/[-_]/g, " "));
  return out.join(" › ");
};

export const noAccents = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
// Letters of the id of something new. It is the name of a file too, and no computer takes one of more than 255. common.py has the same.
export const LONGEST_ID = 60;
export const cut = (id: string) => id.slice(0, LONGEST_ID).replace(/[-_]+$/, "");
// The name of a file, from a title. The letters of any alphabet stay: only the accents of the Latin ones go.
export const slugify = (t: string) =>
  [...t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+/, "")]
    .slice(0, 70).join("").replace(/-+$/, "") || "document";

// The link from one file to another, as the documents write it: ../folder/file.md
export const relLink = (from: string, to: string) => {
  const a = from.split("/").slice(0, -1);
  const b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array<string>(a.length - i).fill(".."), ...b.slice(i)].join("/");
};
export const resolveLink = (from: string, href: string) => {
  if (/^[a-z]+:/i.test(href) || href.startsWith("#")) return null;
  const [p, hash] = href.split("#");
  const parts = from.split("/").slice(0, -1);
  let plain = p;
  try {
    plain = decodeURI(p);
  } catch {
    /* a % that is only a % */
  }
  for (const seg of plain.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return { path: parts.join("/"), hash: hash as string | undefined };
};

// A value of the header, as scripts/common.py reads and writes it. Quotes that are around all of it are not part of it.
export const unquoted = (v: string) =>
  v.length > 1 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1).replace(/\\(["\\])/g, "$1") : v.length > 1 && v.startsWith("'") && v.endsWith("'") ? v.slice(1, -1).replace(/''/g, "'") : v;
export const quoted = (v: string) => {
  const t = v.replace(/\s+/g, " ").trim();
  return /^[-?:,[\]{}#&*!|>'"%@`]|:(\s|$)|\s#/.test(t) ? `"${t.replace(/["\\]/g, "\\$&")}"` : t;
};
// A title that somebody typed, as a heading: one line, and with nothing in it that is a link, code or a label of HTML.
export const asHeading = (title: string) => title.replace(/\s+/g, " ").trim().replace(/[[\]<`\\]/g, "\\$&").replace(/^#|#$/g, "\\#");
export const fromHeading = (text: string) => text.replace(/\\([[\]<`\\#])/g, "$1");

export type Front = { raw: string; fields: Record<string, string>; body: string };
export const splitFront = (text: string): Front => {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { raw: "", fields: {}, body: text };
  const fields: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) fields[line.slice(0, i).trim()] = unquoted(line.slice(i + 1).trim());
  }
  return { raw: m[0], fields, body: text.slice(m[0].length) };
};

// A section called "Always in sight" leaves the body and stays fixed at the top while the rest scrolls. It ends at the
// next heading of its level or higher.
export const splitPinned = (body: string): { pinned: string | null; rest: string } => {
  const lines = body.split("\n");
  let code = false;
  let start = -1;
  let end = lines.length;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) code = !code;
    if (code) continue;
    if (start < 0) {
      const m = lines[i].match(/^(#{2,3})\s+always in sight\s*#*\s*$/i);
      if (m) [start, level] = [i, m[1].length];
      continue;
    }
    const h = lines[i].match(/^(#{1,6})\s/);
    if (h && h[1].length <= level) {
      end = i;
      break;
    }
  }
  const pinned = start < 0 ? "" : lines.slice(start + 1, end).join("\n").trim();
  if (!pinned) return { pinned: null, rest: body };
  return { pinned, rest: [...lines.slice(0, start), ...lines.slice(end)].join("\n") };
};

// When a document is saved: today's date and, once a day, who edited it.
export const stampFront = (text: string, person: string) => {
  const m = text.match(/^---(\r?\n)([\s\S]*?)\r?\n---/);
  if (!m) return text;
  const nl = m[1];
  let head = m[2];
  const day = today();
  head = /^updated:/m.test(head) ? head.replace(/^updated:.*$/m, `updated: ${day}`) : `${head}${nl}updated: ${day}`;
  const by = `edited in the web by ${person}, ${day}`;
  if (!head.includes(by)) {
    const old = /, edited in the web by [\w-]+, \d{4}-\d{2}-\d{2}/;
    head = head.replace(/^source:[ \t]*(.*?)[ \t]*$/m, (_, was: string) => {
      const [, quote = "", inner = ""] = was.match(/^(")?(.*?)"?$/) ?? [];
      return `source: ${quote}${inner.replace(old, "")}${inner ? ", " : ""}${by}${quote}`;
    });
  }
  return `---${nl}${head}${nl}---${text.slice(m[0].length)}`;
};
export const newFront = (title: string, source: string) => `---\ntitle: ${quoted(title)}\nupdated: ${today()}\nsource: ${source}\nstatus: live\n---\n`;

export const titleOf = (path: string, text?: string) => {
  if (text !== undefined && !path.endsWith(".csv")) {
    const { fields, body } = splitFront(text);
    if (fields.title) return fields.title;
    const h = body.match(/^#\s+(.+)$/m);
    if (h) return fromHeading(h[1].trim());
    if (fields.name) return fields.name;
  }
  const name = (path.split("/").pop() ?? path).replace(/\.(md|csv)$/i, "").replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/[-_]/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

// The first sentences of a text without its marks, for one line of a list.
export const plainText = (md: string) =>
  md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();

// The first sentence of a long note, for one line of a list.
export const firstSentence = (text: string, max = 160) => {
  const t = plainText(text);
  const end = t.slice(40).search(/[.;:](\s|$)/);
  const cut = end < 0 ? t : t.slice(0, end + 40);
  return cut.length > max ? `${cut.slice(0, max).replace(/\s+\S*$/, "")}…` : cut;
};
