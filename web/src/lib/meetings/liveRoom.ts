import { KINDS_ON_TEXT, type Mark, type MarkOp, MAX_MARKS } from "./meetingMarks";
import { SourceError } from "../github/source";

// Meeting mode between several computers, with no server. While the mode is open the marks travel through a branch of their
// own, `live/...`, in the repository of the brain. It starts from nothing, so it holds none of the files of the brain and
// starts none of its checks, and main never hears of it. Each page writes one file in it, with what it has marked and what it
// has taken off, so nobody writes over anybody and the marks are what all the files say together. The last one to leave
// deletes the branch, and what a closed computer left behind goes when somebody opens the mode again.
//
// GitHub gives 5,000 answers an hour to each person. "Has it changed?" costs nothing when it has not, and it lets a person
// write 500 times an hour, so the marks of a few seconds go out together. tests/liveRoom.test.ts counts an hour of meeting.

export const FOLDER = "live";
const LOOK_MS = 4_000; // the others see a mark within this and the time to write it
const LOOK_HIDDEN_MS = 15_000;
const TOGETHER_MS = 900; // what is marked in a row goes out in one write
const WRITE_MS = 3_000;
const WRITE_SLOW_MS = 20_000; // for a person who has already written a lot in this hour
const MANY = 120;
const BEAT_MS = 120_000; // "I am still here"
const GONE_MS = 300_000; // somebody who has said nothing for this long has closed the computer
const HOUR = 3_600_000;
const LIFE_MS = 12 * HOUR;

// One file of the branch: a page that somebody has open.
type File = { by: string; beat: number; left?: boolean; marks: Mark[]; removed: string[]; noted: string[] };
type Ref = { ref: string; object: { sha: string } };
type Other = File & { sha: string; at: number };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const ids = (v: unknown) => list(v).filter((x): x is string => typeof x === "string" && x.length < 60).slice(-4 * MAX_MARKS);
// What comes from another computer is looked at before it goes on the screen.
export const readFile = (raw: string): File | null => {
  try {
    const f = JSON.parse(raw) as Partial<File>;
    if (!f || typeof f.by !== "string") return null;
    const marks = list(f.marks).flatMap((m: Partial<Mark>): Mark[] => {
      const kind = m?.kind;
      if (!m || typeof m.id !== "string" || typeof m.by !== "string" || typeof m.at !== "number" || !kind || !(kind === "message" || KINDS_ON_TEXT.includes(kind))) return [];
      if (kind === "message" ? !m.note : !m.quote) return [];
      return [{ id: text(m.id, 60), kind, by: text(m.by, 60), at: m.at, ...(m.quote && { quote: text(m.quote, 5000), before: text(m.before, 100), after: text(m.after, 100) }), ...(m.note && { note: text(m.note, 5000) }) }];
    });
    return { by: text(f.by, 60), beat: Number(f.beat) || 0, left: !!f.left, marks: marks.slice(-MAX_MARKS), removed: ids(f.removed), noted: ids(f.noted) };
  } catch {
    return null;
  }
};

// The branch of a document. Its name can be read, and the figures at the end tell two that would read the same.
export const branchOf = (doc: string) => {
  let h = 2166136261;
  for (const c of doc) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
  const name = doc.replace(/^meetings\//, "").replace(/\.md$/, "").normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${FOLDER}/${name || "page"}-${h.toString(36)}`;
};

const base64 = (s: string) => {
  let out = "";
  for (const b of new TextEncoder().encode(s)) out += String.fromCharCode(b);
  return btoa(out);
};

// Asks the API about the repository of the brain. It fails with a SourceError, as everything else.
export type Api = (path: string, init?: RequestInit, accept?: string) => Promise<Response>;
export type Clock = { now: () => number; after: (ms: number, f: () => void) => unknown; cancel: (t: unknown) => void };
const CLOCK: Clock = { now: Date.now, after: (ms, f) => setTimeout(f, ms), cancel: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) };

export type RoomState = "joining" | "live" | "waiting" | "closed";
export type View = { marks: Mark[]; removed: string[]; noted: string[]; here: string[]; state: RoomState; why: string };

const status = (e: unknown) => (e instanceof SourceError ? e.status : -1);
const RAW = "application/vnd.github.raw+json";

export class LiveRoom {
  private mine = new Map<string, Mark>();
  // Marks that this browser has and nobody has put in the branch: the ones of another tab, that writes its own.
  private heard = new Map<string, Mark>();
  private removed: Set<string>;
  private noted: Set<string>;
  private others = new Map<string, Other>();
  private sha: string | null = null;
  private etag: string | null = null;
  private beat = 0;
  private dirty = true;
  private writes: number[] = [];
  private lastWrite = -Infinity;
  private timer: unknown = null;
  private running: Promise<void> | null = null;
  private fails = 0;
  private over = false;
  private state: RoomState = "joining";
  private why = "";
  private file: string;
  hidden = false;

  constructor(private api: Api, private branch: string, private me: string, tab: string, start: { marks: Mark[]; removed: string[]; noted: string[] }, private changed: (v: View) => void, private clock: Clock = CLOCK) {
    this.file = `${tab}.json`;
    this.removed = new Set(start.removed);
    this.noted = new Set(start.noted);
    for (const m of start.marks) this.heard.set(m.id, m);
  }

  private get ref() {
    return `/git/refs/heads/${this.branch.split("/").map(encodeURIComponent).join("/")}`;
  }
  private get gone() {
    const out = new Set(this.removed);
    for (const o of this.others.values()) for (const id of o.removed) out.add(id);
    return out;
  }
  private present() {
    const now = this.clock.now();
    return [...this.others.values()].filter((o) => !o.left && now - o.at < GONE_MS);
  }
  view(): View {
    const gone = this.gone;
    const all = new Map<string, Mark>();
    for (const o of this.others.values()) for (const m of o.marks) all.set(m.id, m);
    for (const m of [...this.heard.values(), ...this.mine.values()]) all.set(m.id, m);
    return {
      marks: [...all.values()].filter((m) => !gone.has(m.id)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-MAX_MARKS),
      removed: [...gone],
      noted: [...new Set([...this.noted, ...[...this.others.values()].flatMap((o) => o.noted)])],
      here: [...new Set(this.present().map((o) => o.by))],
      state: this.state,
      why: this.why,
    };
  }
  private tell() {
    if (!this.over) this.changed(this.view());
  }

  // What somebody does on this page. With `quiet`, what another tab of this browser has done, that sends it itself.
  do(op: MarkOp, quiet = false) {
    if (op.t === "put") (quiet ? this.heard : this.mine).set(op.mark.id, op.mark);
    else for (const id of op.t === "remove" ? [op.id] : this.view().marks.map((m) => m.id)) this.removed.add(id);
    this.tell();
    if (!quiet) this.soon();
  }
  // Which marks are already in the notes of the meeting, so that two people do not write them twice.
  note(all: string[]) {
    this.noted = new Set(all);
    this.tell();
    this.soon();
  }
  private soon() {
    this.dirty = true;
    if (this.state !== "waiting") this.plan(TOGETHER_MS);
  }

  private plan(ms: number) {
    if (this.over) return;
    this.clock.cancel(this.timer);
    this.timer = this.clock.after(ms, () => void this.turn());
  }
  start() {
    void this.turn();
  }
  private room() {
    const now = this.clock.now();
    this.writes = this.writes.filter((t) => now - t < HOUR);
    return this.lastWrite + (this.writes.length > MANY ? WRITE_SLOW_MS : WRITE_MS) - now;
  }

  // One thing after another and never two at once, as GitHub asks for.
  private turn(): Promise<void> {
    return (this.running ??= this.work().finally(() => (this.running = null)));
  }
  private async work() {
    if (this.over) return;
    let next = this.hidden ? LOOK_HIDDEN_MS : LOOK_MS;
    try {
      if (this.state === "joining") await this.join();
      else await this.look();
      if (this.clock.now() - this.lastWrite >= BEAT_MS) {
        this.adopt();
        this.dirty = true;
      }
      if (this.dirty && this.room() <= 0) await this.write();
      if (this.dirty) next = Math.min(next, Math.max(this.room(), TOGETHER_MS));
      this.fails = 0;
      this.state = "live";
      this.why = "";
    } catch (e) {
      const until = e instanceof SourceError ? e.until : undefined;
      if ([401, 403, 404].includes(status(e)) && !until) {
        // It will not work by asking again.
        this.state = "closed";
        this.why = status(e) === 401 ? "The token is no longer valid." : "This token or a rule of the repository does not let it make the branch.";
        return this.tell();
      }
      if (this.state !== "joining") this.state = "waiting";
      this.why = e instanceof Error ? e.message : "";
      next = until ? until - this.clock.now() + 1000 : Math.min(60_000, LOOK_MS * 2 ** Math.min(this.fails++, 4));
    }
    this.tell();
    this.plan(next);
  }
  // What nobody has in the branch goes in with this page: what was marked before, or in a tab that has been closed.
  private adopt() {
    const there = new Set([...this.others.values()].flatMap((o) => o.marks.map((m) => m.id)));
    for (const [id, m] of this.heard) if (!there.has(id) && !this.gone.has(id)) this.mine.set(id, m);
    this.heard.clear();
  }

  private async join() {
    const found = (await (await this.api(`/git/matching-refs/heads/${FOLDER}/`)).json()) as Ref[];
    if (!found.some((f) => f.ref === `refs/heads/${this.branch}`) || !(await this.look(true))) await this.make();
    this.adopt();
    void this.clean(found).catch(() => undefined);
  }
  // Reads what has changed. False if there is no branch.
  private async look(first = false): Promise<boolean> {
    let r: Response;
    try {
      r = await this.api(`/contents/${FOLDER}?ref=${encodeURIComponent(this.branch)}`, this.etag ? { headers: { "If-None-Match": this.etag } } : undefined);
    } catch (e) {
      if (status(e) !== 404) throw e;
      if (!first) {
        // Somebody left and thought they were the last one. What the others had marked goes back with this page.
        this.sha = this.etag = null;
        for (const o of this.others.values()) {
          for (const m of o.marks) this.heard.set(m.id, m);
          for (const id of o.removed) this.removed.add(id);
          for (const id of o.noted) this.noted.add(id);
        }
        this.others.clear();
        await this.make();
      }
      return false;
    }
    if (r.status === 304) return true;
    const files = ((await r.json()) as { name: string; sha: string }[]).filter((f) => f.name.endsWith(".json"));
    for (const name of [...this.others.keys()]) if (!files.some((f) => f.name === name)) this.others.delete(name);
    for (const f of files) {
      if (f.name === this.file) {
        this.sha ??= f.sha;
        continue;
      }
      if (this.others.get(f.name)?.sha === f.sha) continue;
      const read = readFile(await (await this.api(`/git/blobs/${f.sha}`, undefined, RAW)).text());
      if (read) this.others.set(f.name, { ...read, sha: f.sha, at: this.clock.now() });
    }
    // Only now, so that a page that could not be read is asked for again.
    this.etag = r.headers.get("etag");
    return true;
  }

  private body(left = false) {
    const gone = this.gone;
    for (const id of gone) this.mine.delete(id);
    return JSON.stringify({ by: this.me, beat: ++this.beat, ...(left && { left }), marks: [...this.mine.values()], removed: [...this.removed], noted: [...this.noted] } satisfies File);
  }
  private wrote() {
    this.lastWrite = this.clock.now();
    this.writes.push(this.lastWrite);
  }
  private send = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) });
  private put(left = false): RequestInit {
    return this.send("PUT", { message: "Meeting mode, temporary [skip ci]", branch: this.branch, content: base64(this.body(left)), ...(this.sha && { sha: this.sha }) });
  }

  // The branch starts from a commit with no past, with the file of this page in it.
  private async make() {
    this.adopt();
    this.dirty = false;
    try {
      const { sha: tree } = (await (await this.api("/git/trees", this.send("POST", { tree: [{ path: `${FOLDER}/${this.file}`, mode: "100644", type: "blob", content: this.body() }] }))).json()) as { sha: string };
      const { sha } = (await (await this.api("/git/commits", this.send("POST", { message: "Meeting mode, temporary [skip ci]", tree, parents: [] }))).json()) as { sha: string };
      await this.api("/git/refs", this.send("POST", { ref: `refs/heads/${this.branch}`, sha }));
      this.wrote();
    } catch (e) {
      this.dirty = true;
      // Two people opened it at the same moment, and the other one was first.
      if (status(e) !== 422) throw e;
      await this.look(true);
    }
  }
  private async write(attempt = 1): Promise<void> {
    this.dirty = false;
    try {
      const r = await this.api(`/contents/${FOLDER}/${this.file}`, this.put());
      this.sha = ((await r.json()) as { content: { sha: string } }).content.sha;
      this.wrote();
    } catch (e) {
      this.dirty = true;
      if (status(e) === 404) return this.make();
      if (![409, 422].includes(status(e)) || attempt > 3) throw e;
      // Somebody else was writing in the branch at the same moment.
      this.sha = null;
      this.wrote();
      await new Promise<void>((done) => this.clock.after(300 + Math.random() * 900 * attempt, done));
      await this.look();
      return this.write(attempt + 1);
    }
  }

  // Branches of meetings that ended with a computer closed.
  private async clean(found: Ref[]) {
    for (const { ref, object } of found) {
      if (ref === `refs/heads/${this.branch}`) continue;
      const { committer } = (await (await this.api(`/git/commits/${object.sha}`)).json()) as { committer: { date: string } };
      if (this.clock.now() - Date.parse(committer.date) > LIFE_MS) await this.api(`/git/${ref}`, { method: "DELETE" });
    }
  }

  private stop() {
    this.over = true;
    this.clock.cancel(this.timer);
  }
  // Leaving. The last one takes the branch away.
  async leave() {
    if (this.over) return;
    const closed = this.state === "closed";
    this.stop();
    await this.running?.catch(() => undefined);
    if (closed) return;
    try {
      await this.look().catch(() => undefined);
      if (this.present().length) {
        this.adopt();
        await this.api(`/contents/${FOLDER}/${this.file}`, this.put(true));
        await this.look();
      }
      // Two who leave at the same moment see each other here.
      if (!this.present().length) await this.api(this.ref, { method: "DELETE" });
    } catch {
      /* the next one to open the mode cleans it */
    }
  }
  // The page is closing and nothing can be waited for.
  drop() {
    if (this.over || this.state === "closed" || this.state === "joining") return this.stop();
    this.stop();
    const alone = !this.present().length;
    if (!alone) this.adopt();
    void this.api(...((alone ? [this.ref, { method: "DELETE", keepalive: true }] : [`/contents/${FOLDER}/${this.file}`, { ...this.put(true), keepalive: true }]) as [string, RequestInit])).catch(() => undefined);
  }
}
