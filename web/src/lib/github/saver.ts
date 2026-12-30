import { keyIn } from "./keys";
import { idOf, joinRecords, splitRecords } from "../tables/csvRows";
import { now } from "../text/dates";
import { isBinary } from "../docs/files";
import { hasIds } from "../tables/tables";
import { readLocal, writeLocal } from "../screen/local";
import { Shut, type Source, SourceError } from "./source";
import { type Change, diffOf, type FileDiff } from "./unsent";

// Saving. Every change is an operation on the newest text of a file and not a copy of an old one, so two people can touch
// different rows of the same table. Operations wait a couple of seconds, travel together in one commit, and go to main
// without ever forcing it: if somebody saved in between, they are replayed on top of what they left. Meanwhile the app
// shows the new text, so what you save is there at once.

export class Conflict extends Error {}

export type Op = {
  path: string;
  label: string;
  // Gets the current text, or null if the file does not exist, and returns the new one. An empty text means that the file
  // goes away. Throws Conflict if it cannot.
  apply: (text: string | null) => string;
  // Operations saved together share a group. If one of them cannot be done, none of them is.
  group?: string;
  // The id of the row that it adds, when the operation knows it better than whoever looks at the table.
  made?: () => string;
  // It already writes the new id when a row that it names gets another one.
  renames?: boolean;
  // The ids that its new rows had on the screen, and the ones that have changed since.
  gave?: string[];
  stale?: Map<string, string>;
  // It is right on its own, so it goes in even if the rest of its group cannot. The picture of a page that somebody else has
  // changed at the same time is not lost with it.
  stays?: boolean;
};
let groups = 0;

// What cannot be written on, whoever asks: a table that has lost the column of its ids, and a text whose letters did not arrive
// whole because it was not saved as UTF-8. Both would lose what others wrote.
const writable = (path: string, was: string | null, is: string) => {
  if (path.endsWith(".csv")) hasIds(path, is);
  if (was?.includes("\ufffd") && is.includes("\ufffd") && !isBinary(path)) throw new Conflict(`${path} has letters that cannot be read, because it was not saved as UTF-8, and a change here would lose them. In Excel, save it as "CSV UTF-8".`);
};

// A picture or another file, to be saved with what names it: save([opFile(f, label), theRest]). `f` comes from prepareFile
// (lib/docs/files.ts), which checks it and makes it smaller. The document or the row that it goes with keeps its path.
export const opFile = (f: { path: string; data: string }, label: string): Op => ({
  path: f.path,
  label,
  stays: true,
  apply: (was) => {
    if (was && was !== f.data) throw new Conflict("There is already another file with that name.");
    return f.data;
  },
});

// The ids that an operation gave to rows that were not there.
const given = (o: Op, before: string | null, after: string): string[] => {
  if (!o.path.endsWith(".csv")) return [];
  if (o.made) return [o.made()];
  const was = new Set(splitRecords(before ?? "").records.map(idOf));
  return splitRecords(after).records.map(idOf).filter((id) => id && !was.has(id));
};
// Somebody else took the id that a new row had here, so what was written about it names the new one: only in the rows and
// lines that the operation has written, and never the id of a row.
const named = (path: string, before: string | null, after: string, ids: Map<string, string>) => {
  const change = (t: string) => t.replace(/\b[A-Z]+\d{3,}\b/g, (id) => ids.get(id) ?? id);
  if (path.endsWith(".csv")) {
    const r = splitRecords(after);
    const was = new Set(splitRecords(before ?? "").records);
    r.records = r.records.map((x) => (was.has(x) ? x : x.slice(0, idOf(x).length) + change(x.slice(idOf(x).length))));
    return joinRecords(r);
  }
  const was = new Set((before ?? "").split("\n"));
  return path.endsWith(".md") ? after.split("\n").map((l) => (was.has(l) ? l : change(l))).join("\n") : after;
};

export type SaveState = { kind: "idle" } | { kind: "pending" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; msg: string; conflict?: boolean };
export type Saved = { commit: string; at: number; labels: string[]; files: { path: string; before: string | null; after: string }[] };

// What could not be saved because of a conflict stays in this browser: what the person wrote, when and why. Of a document,
// its text (one for each path). Of anything else, the change with its files, to be read, put in again or discarded.
export type Rescued = { id: string; path: string; msg: string; at: string; label: string; text?: string; files?: FileDiff[] };
const NONE: Rescued[] = [];
// The ones from before had no id, and were all documents.
export const loadRescued = (): Rescued[] => readLocal<Rescued[]>("rescued", NONE).map((r) => (r.id ? r : { ...r, id: r.path, label: r.label ?? "" }));
const storeRescued = (r: Rescued[]) => writeLocal("rescued", r);

// The operations on top of the texts of main. One that cannot be done takes its group with it, and in a document also the
// ones that were written after it. The rows of a table do not depend on each other, so the rest of them go on.
const replay = (originals: Map<string, string | null>, ops: Op[]) => {
  let kept = ops;
  // Each operation that is left out, with the reason.
  const dropped = new Map<Op, string>();
  for (;;) {
    const texts = new Map<string, string>();
    const ids = new Map<string, { id: string; group?: string }>();
    let bad: { op: Op; msg: string } | null = null;
    for (const o of kept) {
      try {
        const before = (texts.get(o.path) ?? originals.get(o.path)) || null;
        let after = o.apply(before);
        writable(o.path, before, after);
        const other = new Map([...(o.stale ?? []), ...[...ids].filter(([, x]) => x.group !== o.group).map(([was, x]): [string, string] => [was, x.id])]);
        if (other.size && !o.renames) after = named(o.path, before, after, other);
        if (o.gave?.length) given(o, before, after).forEach((id, i) => o.gave![i] && o.gave![i] !== id && ids.set(o.gave![i], { id, group: o.group }));
        texts.set(o.path, after);
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
        bad = { op: o, msg: e.message };
        break;
      }
    }
    if (!bad) return { texts, kept, dropped, ids };
    const out = new Set<Op>([bad.op]);
    for (let n = 0; n !== out.size; ) {
      n = out.size;
      for (const o of kept) if ([...out].some((x) => (x.group && x.group === o.group) || (x.path === o.path && x.path.endsWith(".md"))) && (!o.stays || o === bad.op)) out.add(o);
    }
    for (const o of out) dropped.set(o, bad.msg);
    kept = kept.filter((o) => !out.has(o));
  }
};

const DEBOUNCE_MS = 2500;
const ATTEMPTS = 4;
const OTHERS = "Others are saving at the same time. Try again in a moment.";
type SetAside = { label: string; msg: string };
// Where the changes that wait are written down while they wait (unsent.ts).
export type Box = { keep: (changes: Change[]) => void; close: () => void };
type Doubt = { commit: string; ops: Op[]; saved: Saved };

export class Saver {
  private queue: Op[] = [];
  // What each group of operations does, to be done again if this page is closed before it goes out.
  private waiting: Change[] = [];
  // The last error can go away by itself: no connection, a limit, others saving at the same time.
  private passing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  // A commit whose answer never arrived. Before it is repeated, look whether it went in, or it would go in twice.
  private doubt: Doubt | null = null;
  private listeners = new Set<() => void>();
  // The last commit that touched each path of the overlay.
  private commitOf = new Map<string, string>();
  overlay = new Map<string, string>();
  // Goes up when the text of a path in the overlay changes, so a screen reads again only what moved.
  private versions = new Map<string, number>();
  log: Saved[] = [];
  state: SaveState = { kind: "idle" };

  constructor(
    private source: Source,
    private person: string,
    private readHead: (path: string) => Promise<string | null>,
    private onSaved: () => Promise<unknown>,
    private delay = DEBOUNCE_MS,
    private box?: Box,
    // What else has to be written because of a change, in the same one. It gets the texts before and after.
    private follow: (before: Map<string, string | null>, after: Map<string, string>) => Op[] = () => [],
  ) {}

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private set(s: SaveState) {
    this.state = s;
    this.changed();
  }
  private changed() {
    this.listeners.forEach((f) => f());
  }
  private put(path: string, text: string) {
    if (this.overlay.get(path) === text) return;
    this.overlay.set(path, text);
    this.versions.set(path, this.version(path) + 1);
  }
  version(path: string) {
    return this.versions.get(path) ?? 0;
  }
  get busy() {
    return this.queue.length > 0 || !!this.running;
  }

  // Applies the change to what is on the screen, and sends it after a pause. If it cannot be applied, whoever asked is told.
  // Several operations are one change, also in different files: all of them are done, or none.
  async enqueue(asked: Op | Op[], atOnce = false) {
    const list = [asked].flat();
    if (!list.length) return;
    const group = `g${++groups}`;
    const ops = list.map((o) => ({ ...o, group }));
    const heads = new Map<string, string | null>();
    for (const path of new Set(ops.map((o) => o.path))) if (!this.overlay.has(path)) heads.set(path, await this.readHead(path));
    const texts = new Map<string, string>();
    const before = (path: string) => (this.overlay.get(path) ?? heads.get(path)) || null;
    const run = (o: Op & { group: string }) => {
      const was = (texts.get(o.path) ?? before(o.path)) || null;
      const is = o.apply(was);
      writable(o.path, was, is);
      const key = keyIn(is);
      if (key && key !== keyIn(was ?? "")) throw new Error(`This has something that looks like ${key}, and what is saved here stays in the history for everybody. Take it out. Keys go in the password manager.`);
      o.gave = given(o, was, is);
      texts.set(o.path, is);
    };
    ops.forEach(run);
    const more = this.follow(new Map([...texts.keys()].map((path) => [path, before(path)])), texts).map((o) => ({ ...o, group }));
    for (const path of new Set(more.map((o) => o.path))) if (!this.overlay.has(path) && !heads.has(path)) heads.set(path, await this.readHead(path));
    more.forEach(run);
    ops.push(...more);
    const files = [...texts].filter(([path, text]) => text !== (before(path) ?? "")).map(([path, text]) => diffOf(path, before(path), text));
    for (const [path, text] of texts) this.put(path, text);
    this.queue.push(...ops);
    if (files.length) this.waiting.push({ id: group, at: new Date().toISOString(), labels: [...new Set(ops.map((o) => o.label))], files });
    this.box?.keep(this.waiting);
    this.set({ kind: "pending" });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), atOnce ? 0 : this.delay);
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.running) {
      await this.running;
      return this.state.kind === "error" && !this.state.conflict ? undefined : this.flush();
    }
    if (!this.queue.length) return;
    this.running = this.push(this.queue.splice(0)).finally(() => (this.running = null));
    await this.running;
  }
  retry() {
    this.source.again?.();
    void this.flush();
  }
  // The connection is back, or main can be read again.
  nudge() {
    if (this.passing && this.queue.length && !this.running) void this.flush();
  }
  // What is written down is only what has not gone out.
  private tidy(also: Op[] = []) {
    const left = new Set([...this.queue, ...also].map((o) => o.group));
    this.waiting = this.waiting.filter((c) => left.has(c.id));
    this.box?.keep(this.waiting);
  }

  private async push(ops: Op[], attempt = 1, before: SetAside[] = []): Promise<void> {
    this.set({ kind: "saving" });
    let sent = ops;
    let aside = before;
    try {
      const parent = await this.source.head();
      if (this.doubt) {
        const { commit, ops: was, saved } = this.doubt;
        const went = await this.source.contains(commit, parent);
        this.doubt = null;
        if (went) {
          this.note(saved);
          sent = ops = ops.filter((o) => !was.includes(o));
        }
      }
      const originals = new Map<string, string | null>();
      for (const path of new Set(ops.map((o) => o.path))) originals.set(path, await this.source.textAt(parent, path));
      const { texts, kept, dropped, ids } = replay(originals, ops);
      const files = [...texts].filter(([path, text]) => text !== (originals.get(path) ?? "")).map(([path, content]) => ({ path, content, before: originals.get(path)! }));
      sent = kept;
      if (dropped.size) {
        aside = [...before, ...this.setAside(dropped)];
        this.tidy(sent);
      }
      for (const [path, original] of originals) if (!this.queue.some((o) => o.path === path)) this.show(path, texts.get(path) ?? original, original);
      if (files.length) {
        const labels = [...new Set(sent.map((o) => o.label))];
        const more = labels.length > 3 ? ` and ${labels.length - 3} more` : "";
        const message = `Web (${this.person}): ${labels.slice(0, 3).join("; ")}${more}`;
        const commit = await this.source.write(parent, files.map(({ path, content }) => ({ path, content })), message);
        const saved: Saved = { commit, at: now().getTime(), labels, files: files.map((f) => ({ path: f.path, before: f.before, after: f.content })) };
        try {
          await this.source.move(commit).catch(async (e: unknown) => {
            // Main is where it was, so nobody saved in between. It is protected, and says no to everybody who writes in it.
            if (!(e instanceof SourceError) || e.until || ![403, 409, 422].includes(e.status) || !this.source.through || (await this.source.head()) !== parent) throw e;
            saved.commit = await this.source.through(commit, message);
          });
        } catch (e) {
          const status = e instanceof SourceError ? e.status : 0;
          // Somebody saved in between: again from the start, on top of theirs.
          if ((status === 422 || status === 409) && !(e instanceof Shut)) {
            if (attempt < ATTEMPTS) return this.push(sent, attempt + 1, aside);
            throw new SourceError(status, OTHERS);
          }
          if (status && status < 500) throw e;
          // No answer. It could have gone in.
          this.doubt = { commit, ops: sent, saved };
          if (!(await this.source.head().then((h) => this.source.contains(commit, h)).catch(() => false))) throw e;
          this.doubt = null;
        }
        this.note(saved);
      }
      this.passing = false;
      // What was written meanwhile still names the ids from before.
      if (ids.size) for (const o of this.queue) o.stale = new Map([...(o.stale ?? []), ...[...ids].map(([was, x]): [string, string] => [was, x.id])]);
      this.tidy();
      this.set(aside.length ? this.conflictState(aside) : this.queue.length ? { kind: "pending" } : { kind: "saved" });
      await this.onSaved();
    } catch (e) {
      // What did not go out goes back to the queue. Nothing is lost.
      this.queue.unshift(...sent);
      const { status = 0, until } = e instanceof SourceError ? e : {};
      this.passing = !!until || (![401, 403, 404].includes(status) && !(e instanceof Shut));
      if (until) {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), Math.max(0, until - Date.now()) + 1000);
      }
      const msg =
        until ? (e as Error).message
        : status === 401 ? "The token is no longer valid. Connect again."
        : status === 403 || status === 404 ? "This token cannot write in the repository."
        : status === 422 || status === 409 ? (e as Error).message // others are saving, or what GitHub does not take and why
        : "It could not be saved. Check the connection and try again.";
      this.set({ kind: "error", msg: `${aside.length ? `${told(aside)} And also: ` : ""}${msg} What is waiting is kept in this browser.` });
    }
  }
  private note(s: Saved) {
    this.log.push(s);
    for (const f of s.files) this.commitOf.set(f.path, s.commit);
  }

  // Once the tree on the screen includes a commit, its files no longer need the overlay.
  async settle(head: string) {
    let changed = false;
    for (const commit of new Set(this.commitOf.values())) {
      if (commit !== head && !(await this.source.contains(commit, head).catch(() => false))) continue;
      for (const [path, c] of this.commitOf) {
        if (c !== commit) continue;
        this.commitOf.delete(path);
        if (this.queue.some((o) => o.path === path)) continue;
        this.overlay.delete(path);
        changed = true;
      }
    }
    if (changed) this.changed();
  }

  // The text of main once a save has been worked out. If nothing of ours is left in it, the overlay lets go of the file, or
  // it would hide what others write there later.
  private show(path: string, text: string | null, original: string | null) {
    if (text !== null && (text !== original || this.commitOf.has(path))) return this.put(path, text);
    if (this.overlay.delete(path)) this.versions.set(path, this.version(path) + 1);
  }

  // What cannot be done leaves the screen, and stays in this browser with its reason.
  private setAside(dropped: Map<Op, string>): SetAside[] {
    // What was still in the queue for a document stood on what has been set aside.
    for (const [o, msg] of [...dropped]) {
      if (!o.path.endsWith(".md")) continue;
      const gone = new Set(this.queue.filter((q) => q.path === o.path).map((q) => q.group));
      for (const q of this.queue) if (gone.has(q.group)) dropped.set(q, msg);
      this.queue = this.queue.filter((q) => !gone.has(q.group));
    }
    const reasons = new Map([...dropped].map(([o, msg]) => [o.group, msg]));
    return this.waiting.filter((c) => reasons.has(c.id)).map((c) => {
      for (const f of c.files) if (f.path.endsWith(".md")) this.commitOf.delete(f.path);
      return this.rescue(c, reasons.get(c.id)!, (path) => this.overlay.get(path));
    });
  }
  // Keeps a change that could not go in. A document, with all that has been written in it since.
  rescue(c: Change, msg: string, textOf: (path: string) => string | undefined = () => undefined): SetAside {
    const at = new Date().toISOString();
    const label = c.labels.join("; ");
    let kept = loadRescued();
    for (const f of c.files) {
      if ("rows" in f || !f.path.endsWith(".md")) continue;
      const text = textOf(f.path) ?? f.after;
      if (text) kept = [...kept.filter((r) => r.id !== f.path), { id: f.path, path: f.path, label, msg, at, text }];
    }
    const files = c.files.filter((f) => "rows" in f || (!f.path.endsWith(".md") && !isBinary(f.path)));
    if (files.length) kept = [...kept, { id: `${at} ${c.id}`, path: files[0].path, label, msg, at, files }];
    storeRescued(kept);
    return { label, msg };
  }
  private conflictState(aside: SetAside[]): SaveState {
    return { kind: "error", conflict: true, msg: told(aside) };
  }
  discardRescued(id: string) {
    storeRescued(loadRescued().filter((r) => r.id !== id));
    this.changed();
  }

  // How many changes have not gone out.
  get unsent() {
    return this.waiting.length;
  }
  // Leaving: nothing is written down any more, and what was is removed.
  forget() {
    this.waiting = [];
    this.box?.keep([]);
    this.box = undefined;
  }
  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.listeners.clear();
    this.box?.close();
  }
}
// Every change that was set aside, by its name and with its reason.
const told = (aside: SetAside[]) => {
  const one = (a: SetAside) => `${a.label}. ${a.msg}`;
  return aside.length === 1 ? `Not saved: ${one(aside[0])} It is kept in Not saved.` : `${aside.length} changes were not saved. ${aside.map((a, i) => `${i + 1}) ${one(a)}`).join(" ")} They are kept in Not saved.`;
};
