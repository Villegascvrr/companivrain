// A new brain, made in the page. The same files that scripts/start.py leaves, and tests/context.test.ts compares them.
import type { Pipeline } from "../lib/brain/config";
import { cut } from "../lib/docs/docs";
import { fresh, type Ready } from "../lib/brain/settings";
import { ascii } from "./context";

export type Person = { name: string; email: string; role: string };
export type Answers = { company: string; what: string; currency: string; timezone: string; pipelines: Pipeline[]; crew: Person[] };

/** The version of the formats that a new brain has. scripts/migrate.py says it, and a test compares both. */
const SCHEMA = 3;

export const slug = (s: string) => cut(ascii(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
/** "S.L." is one word, and so is "Mary's". */
export const folderOf = (company: string) => `${slug(company.replace(/['\u2019]/g, "").replace(/(?<!\p{L})(\p{L}\.)+(\p{L}(?!\p{L}))?/gu, (x) => x.replace(/\./g, "") + " ")) || "company"}-brain`;
export const stageSets = (engine: Record<string, string>) => JSON.parse(engine["scripts/data/stages.json"]) as Ready[];
/** The pipelines of these ready sets, one after another. Ids stay different in the whole brain. */
export const withPipelines = (sets: Ready[], ids: string[]) =>
  ids.flatMap((id) => sets.find((s) => s.id === id)!.pipelines).reduce<Pipeline[]>((all, p) => [...all, fresh(p, { pipelines: all as never })], []);

/** Python and the browser both know the names of the cities. The browser also takes "+02:00", and Python does not. */
export const isZone = (name: string) => {
  if (!/^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/.test(name)) return false;
  try {
    return !!new Intl.DateTimeFormat("en", { timeZone: name });
  } catch {
    return false;
  }
};

/** What the person typed, between quotes that a terminal reads as text and nothing else. */
export const quoted = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** `engine` has the files of the public repository, and `headers` the first line of each table. */
export function newBrain(engine: Record<string, string>, headers: Record<string, string>, a: Answers, day: string) {
  const taken = new Set(["agent", "company"]); // the tool uses these
  const people = a.crew.map((p) => {
    let id = slug(p.name.trim().split(" ")[0]) || "person";
    while (taken.has(id)) id += "2";
    taken.add(id);
    return { id, name: p.name.trim(), email: p.email.trim(), role: p.role.trim() };
  });
  const values: Record<string, string> = { company: a.company, what: a.what, today: day, owner: people[0].name, people: people.map((p) => `- ${p.name} (\`${p.id}\`): ${p.role}`).join("\n") };
  const files = { ...engine };
  for (const [path, text] of Object.entries(engine)) {
    if (path.startsWith("blank/")) files[path.slice(6)] = text.replace(/\{\{(\w+)\}\}/g, (all, k: string) => (path.startsWith("blank/templates/") && k !== "today" ? all : values[k]));
  }
  for (const [path, header] of Object.entries(headers)) files[path] ??= header + "\n";
  // A field like the ones that each company adds. Whoever does not want it takes it off in Settings.
  const linkedin = { id: "linkedin", name: "LinkedIn page", type: "text" };
  const table = "crm/people.csv";
  if (files[table]) files[table] = files[table].replace(/\n$/, `,${linkedin.id}\n`);
  const checks = ".github/workflows/test.yml"; // without the app there is nothing of it to check
  if (files[checks]) files[checks] = files[checks].split(/^  web:$/m)[0];
  files["brain.json"] = JSON.stringify({ schema_version: SCHEMA, company: a.company, what: a.what, currency: a.currency, timezone: a.timezone, quiet_days: 14, people, pipelines: a.pipelines, fields: { people: [linkedin] } }, null, 2) + "\n";
  return files;
}
