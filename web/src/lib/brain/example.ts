import { now } from "../text/dates";
import { parseCsv } from "../tables/csv";
import { isText, splitFront, titleOf } from "../docs/docs";
import { type Commit, type NewFile, type Source, SourceError, type TreeItem } from "../github/source";

// The example company, in memory. It behaves like a repository: every save is a commit, a document has versions and main
// only moves forward. It is all gone when the page is loaded again.

type Entry = Commit & { parent: string | null; files: Map<string, string>; changed: string[] };

export class ExampleSource implements Source {
  readonly kind = "example";
  private blobs = new Map<string, string>();
  private entries = new Map<string, Entry>();
  private main: string;
  private count = 0;
  private past: Entry[];

  constructor(files: Record<string, string>, private author: () => string) {
    const first = new Map(Object.entries(files).map(([path, text]) => [path, this.store(text)]));
    this.past = pastOf(files).map((c, i) => ({ ...c, sha: `past${i}`, parent: null, files: first }));
    this.main = "start";
    this.entries.set(this.main, { sha: this.main, parent: null, message: "The example as it comes", author: "", date: "", files: first, changed: [] });
  }

  private store(text: string) {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    const sha = `${h.toString(16)}-${text.length}`;
    this.blobs.set(sha, text);
    return sha;
  }
  private entry(sha: string) {
    const e = this.entries.get(sha) ?? this.past.find((p) => p.sha === sha);
    if (!e) throw new SourceError(404, `No commit ${sha}`);
    return e;
  }

  head = async () => this.main;
  tree = async (commit: string): Promise<TreeItem[]> => [...this.entry(commit).files].map(([path, sha]) => ({ path, sha }));
  blob = async (sha: string) => this.blobs.get(sha) ?? "";
  textAt = async (commit: string, path: string) => {
    const sha = this.entry(commit).files.get(path);
    return sha === undefined ? null : this.blobs.get(sha)!;
  };
  write = async (parent: string, files: NewFile[], message: string) => {
    const next = new Map(this.entry(parent).files);
    for (const f of files) if (f.content) next.set(f.path, this.store(f.content)); else next.delete(f.path);
    const sha = `c${++this.count}`;
    this.entries.set(sha, { sha, parent, message, author: this.author(), date: now().toISOString(), files: next, changed: files.map((f) => f.path) });
    return sha;
  };
  move = async (commit: string) => {
    if (!(await this.contains(this.main, commit))) throw new SourceError(422, "Update is not a fast forward");
    this.main = commit;
  };
  contains = async (commit: string, head: string) => {
    for (let at: string | null = head; at; at = this.entry(at).parent) if (at === commit) return true;
    return false;
  };
  commits = async (limit: number, path?: string) => {
    const mine: Entry[] = [];
    for (let e = this.entry(this.main); e.parent; e = this.entry(e.parent)) mine.push(e);
    return [...mine, ...this.past].filter((e) => !path || e.changed.includes(path)).slice(0, limit).map(({ sha, message, author, date }) => ({ sha, message, author, date }));
  };
  // Like git: the file that went away in the same commit and says most of the same.
  renamedFrom = async (commit: string, path: string) => {
    const e = this.entry(commit);
    const before = e.parent ? this.entry(e.parent).files : null;
    const text = this.blobs.get(e.files.get(path) ?? "");
    if (!before || before.has(path) || !text) return null;
    const lines = new Set(text.split("\n"));
    const share = (p: string) => { const l = this.blobs.get(before.get(p)!)!.split("\n"); return l.filter((x) => lines.has(x)).length / l.length; };
    return e.changed.filter((p) => before.has(p) && !e.files.has(p) && share(p) >= 0.5).sort((a, b) => share(b) - share(a))[0] ?? null;
  };
  filesOf = async (commit: string) => this.entry(commit).changed;
}

// The example comes without its git history, so the commits before today are told from the files themselves: when each
// document was updated, and who noted which contacts on which day. What a routine wrote has the hour of its run, and nothing
// is later than the clock of the example.
const pastOf = (files: Record<string, string>): Omit<Entry, "sha" | "parent" | "files">[] => {
  const settings = JSON.parse(files["brain.json"] ?? "{}") as { people?: { id: string; name: string }[]; today?: string; now?: string };
  const people = new Map<string, string>((settings.people ?? []).map((p) => [p.id, p.name]));
  const runs = parseCsv(files["routines/routine-log.csv"] ?? "").data;
  const at = (path: string, day: string, usual: string) => {
    const run = runs.find((r) => r.date === day && (r.left ?? "").split(";").some((x) => x.trim() === path));
    let hour = run?.time || usual;
    if (!run && day === settings.today && settings.now && hour >= settings.now) hour = `08:${settings.now.slice(3)}`;
    return { run: !!run, date: new Date(`${day}T${hour}:00`).toISOString() };
  };
  // Nobody saves everything at the same minute.
  const hourOf = (path: string) => {
    let h = 0;
    for (const c of path) h = (h * 31 + c.charCodeAt(0)) % 480;
    return `${String(9 + Math.floor(h / 60)).padStart(2, "0")}:${String(h % 60).padStart(2, "0")}`;
  };
  const out: Omit<Entry, "sha" | "parent" | "files">[] = [];
  for (const [path, text] of Object.entries(files)) {
    const { updated, source } = splitFront(text).fields;
    if (!path.endsWith(".md") || !isText(path) || !updated) continue;
    const who = [...people].find(([, name]) => source?.includes(name.split(" ")[0]))?.[1];
    const { run, date } = at(path, updated, hourOf(path));
    out.push({ message: titleOf(path, text), author: run ? "Claude" : who ?? "Claude", date, changed: [path] });
  }
  const table = "crm/interactions.csv";
  const names = new Map(parseCsv(files["crm/companies.csv"] ?? "").data.map((c) => [c.company_id, c.name]));
  const days = new Map<string, { by: string; date: string; who: Set<string>; n: number }>();
  for (const r of parseCsv(files[table] ?? "").data) {
    const key = `${r.date} ${r.by}`;
    const d = days.get(key) ?? days.set(key, { by: r.by, date: r.date, who: new Set(), n: 0 }).get(key)!;
    d.n++;
    d.who.add(names.get(r.company_id) ?? r.company_id);
  }
  for (const d of days.values()) out.push({ message: `Note ${d.n === 1 ? "a contact" : `${d.n} contacts`} with ${[...d.who].join(", ")}`, author: people.get(d.by) ?? d.by, date: at("", d.date, hourOf(d.by + d.date)).date, changed: [table] });
  return out.sort((a, b) => b.date.localeCompare(a.date));
};
