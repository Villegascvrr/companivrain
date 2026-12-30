// The example company as the public pages need it.
import Papa from "papaparse";
import { type Pipeline, pipelinesIn, type Stage } from "../lib/brain/config";
import { parseTable } from "../lib/tables/csvRows";
import { plain } from "./context";

export type Row = Record<string, string>;
export type Doc = { path: string; title: string; status: string; body: string };
export type Sheet = { path: string; size: number; table: boolean; about: string };
export type Routine = { id: string; name: string; when: string; cron: string; skill: string; writes: string[]; stops_when: string };
export type Repo = {
  config: { company: string; what: string; currency: string; example_note?: string; example_messages?: string[]; people: { id: string; name: string }[]; pipelines: Pipeline[]; stages: Stage[]; today?: string };
  companies: Row[];
  people: Row[];
  docs: Doc[];
  sheets: Sheet[];
  routines: Routine[];
  /** every file, as text */
  files: Record<string, string>;
  /** first line of every table, for a new brain */
  headers: Record<string, string>;
  filesAbout: (companyId: string) => string[];
};

export const cells = (line: string) => Papa.parse<string[]>(line, { delimiter: "," }).data[0] ?? [];
const rows = (text: string) => parseTable(text).data as Row[];
const words = (s: string) => ` ${(plain(s).match(/[\p{L}\p{N}]+/gu) ?? []).join(" ")} `;

function document(path: string, text: string): Doc {
  const [, head = "", body = text] = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
  const field = (k: string) => head.match(new RegExp(`^${k}:\\s*(.*)$`, "m"))?.[1].replace(/^"|"$/g, "") ?? "";
  return { path, title: field("title") || path, status: field("status"), body };
}

/** The first line of each table that every company has. A folder of campaigns or of tables has what one company made, and the one of context the words it heard. */
export const headersOf = (files: Record<string, string>) =>
  Object.fromEntries(Object.keys(files).filter((p) => p.endsWith(".csv") && !/^(campaigns|tables|context)\//.test(p)).sort().map((p) => [p, files[p].split("\n", 1)[0]]));

let loading: Promise<Repo> | null = null;
export const loadRepo = () => (loading ??= load());

async function load(): Promise<Repo> {
  const { exampleFiles: files } = await import("../lib/brain/exampleFiles");
  const paths = Object.keys(files).sort();
  const tables = paths.filter((p) => p.endsWith(".csv"));
  const companies = rows(files["crm/companies.csv"]);
  const people = rows(files["crm/people.csv"]);
  const docs = paths.filter((p) => p.endsWith(".md") && !p.startsWith(".") && !["README.md", "CLAUDE.md", "AGENTS.md", "SECURITY.md"].includes(p)).map((p) => document(p, files[p]));

  const searchable = docs.map((d): [string, string] => [d.path, words(d.body)]);
  const about = new Map<string, string[]>();
  const filesAbout = (id: string) => {
    const known = about.get(id);
    if (known) return known;
    const c = companies.find((x) => x.company_id === id);
    const names = [...(c ? [c.name, ...c.aliases.split(";")] : []), ...people.filter((p) => p.company_id === id).map((p) => p.name)].filter(Boolean).map(words);
    const found = [
      ...tables.filter((p) => new RegExp(`(^|,)${id}(,|$)`, "m").test(files[p])),
      ...searchable.filter(([, text]) => names.some((n) => text.includes(n))).map(([path]) => path),
    ];
    about.set(id, found);
    return found;
  };
  const raw = JSON.parse(files["brain.json"]);
  const pipelines = pipelinesIn(raw);
  return {
    config: { ...raw, pipelines, stages: pipelines.flatMap((p) => p.stages.map((s) => ({ ...s, pipeline: p.id }))) },
    companies,
    people,
    docs,
    sheets: [
      ...tables.map((path) => ({ path, table: true, size: files[path].length / 4, about: `${rows(files[path]).length} rows` })),
      ...docs.map((d) => ({ path: d.path, table: false, size: d.body.length, about: d.title })),
    ],
    routines: JSON.parse(files["routines/routines.json"]),
    headers: headersOf(files),
    files,
    filesAbout,
  };
}
