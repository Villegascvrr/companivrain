import type { Row } from "../tables/csv";
import { idOf, joinRecords, nextId, parseRecord, serializeRow, splitRecords } from "../tables/csvRows";
import { isBinary } from "../docs/files";
import { PREFIX as APP } from "../screen/local";
import { merge3, mergeDoc } from "./merge3";
import { Conflict, type Op } from "./saver";
import { human, tableAt } from "../tables/tables";

// A change that has not reached main yet, written down so that it outlives the page. An operation is a function and cannot be
// kept, so this keeps what it did: in a table the rows, cell by cell, and in any other file the text before and after. It is
// done again on whatever the file says by then, with the same care: a cell that somebody else has changed is not overwritten.

export type RowDiff = { id: string; was: Row | null; now: Row | null };
export type FileDiff = { path: string; cols: string[]; rows: RowDiff[] } | { path: string; before: string | null; after: string };
export type Change = { id: string; at: string; labels: string[]; files: FileDiff[] };

const plainTable = (text: string) => {
  const r = splitRecords(text);
  const rows = r.records.filter((x) => x.trim());
  const ids = rows.map(idOf);
  return ids.every((i) => i && !i.startsWith('"')) && new Set(ids).size === ids.length ? { ...r, records: rows, ids } : null;
};
export const diffOf = (path: string, before: string | null, after: string): FileDiff => {
  const [a, b] = path.endsWith(".csv") && after ? [plainTable(before ?? ""), plainTable(after)] : [null, null];
  if (!a || !b) return { path, before, after };
  const was = new Map(a.ids.map((id, i) => [id, a.records[i]]));
  const is = new Map(b.ids.map((id, i) => [id, b.records[i]]));
  const rows: RowDiff[] = [];
  for (const [id, x] of is) if (was.get(id) !== x) rows.push({ id, was: was.has(id) ? parseRecord(a.header, was.get(id)!) : null, now: parseRecord(b.header, x) });
  for (const [id, x] of was) if (!is.has(id)) rows.push({ id, was: parseRecord(a.header, x), now: null });
  return { path, cols: b.header.split(","), rows };
};
export const cellsOf = (d: RowDiff) => Object.keys({ ...d.was, ...d.now }).filter((c) => (d.was?.[c] ?? "") !== (d.now?.[c] ?? ""));

// The ids that a new row got when somebody else had taken the one it had here. What came with it names the new one.
export type NewIds = Map<string, string>;
const renamed = (text: string, ids: NewIds) => (ids.size ? text.replace(/\b[A-Z]+\d{3,}\b/g, (id) => ids.get(id) ?? id) : text);

const opRow = (path: string, cols: string[], d: RowDiff, label: string, ids: NewIds, mine: boolean): Op => ({
  path,
  label,
  renames: true,
  apply: (text) => {
    const r = splitRecords(text ?? `${cols.join(",")}\n`);
    r.records = r.records.filter((x) => x.trim());
    let header = r.header.split(",");
    const key = header[0];
    const fresh = cols.filter((c) => !header.includes(c) && (d.now?.[c] || d.was?.[c]));
    if (fresh.length) {
      r.header += `,${fresh.join(",")}`;
      r.records = r.records.map((x) => x + ",".repeat(fresh.length));
      header = [...header, ...fresh];
    }
    const at = (id: string) => r.records.findIndex((x) => idOf(x) === id);
    const now = d.now && Object.fromEntries(Object.entries(d.now).map(([c, v]) => [c, c === key ? v : renamed(v, ids)]));
    if (now && !d.was) {
      // It could have gone in the moment before the page was closed, with another id or with the same one.
      const same = r.records.find((x) => idOf(x) >= d.id && Object.entries(parseRecord(r.header, x)).every(([c, v]) => c === key || v === (now[c] ?? "")));
      ids.delete(d.id);
      if (same) {
        if (idOf(same) !== d.id) ids.set(d.id, idOf(same));
        return text!;
      }
      let id = d.id;
      const letter = id.match(/^([A-Z]+)\d+$/)?.[1];
      if (at(id) >= 0) {
        if (!letter) throw new Conflict(`${id} is already there.`);
        id = nextId(r.records, tableAt(path)?.letter ?? letter);
        ids.set(d.id, id);
      }
      r.records.push(serializeRow(header, { ...now, [key]: id }, r.nl));
      r.trailing = r.nl;
      return joinRecords(r);
    }
    const id = ids.get(d.id) ?? d.id;
    const i = at(id);
    if (!now) {
      if (i < 0) return text ?? "";
      const there = parseRecord(r.header, r.records[i]);
      if (!mine && Object.keys(there).some((c) => there[c] !== (d.was![c] ?? ""))) throw new Conflict(`Somebody else changed ${id}, so it was not removed.`);
      r.records.splice(i, 1);
      return joinRecords(r);
    }
    if (i < 0) throw new Conflict(`${id} is no longer there. Somebody has removed it.`);
    const there = parseRecord(r.header, r.records[i]);
    const cells = cellsOf(d).filter((c) => header.includes(c));
    const clash = mine ? [] : cells.filter((c) => (there[c] ?? "") !== (d.was![c] ?? "") && (there[c] ?? "") !== (now[c] ?? ""));
    if (clash.length) throw new Conflict(`Somebody else changed ${clash.map(human).join(", ")} of ${id} before this could be saved.`);
    r.records[i] = serializeRow(header, { ...there, ...Object.fromEntries(cells.map((c) => [c, now[c] ?? ""])) }, r.nl);
    return joinRecords(r);
  },
});
const opText = (path: string, before: string | null, after: string, label: string, ids: NewIds): Op => ({
  path,
  label,
  renames: true,
  apply: (now) => {
    const known = new Set((before ?? "").split("\n"));
    const mine = after.split("\n").map((l) => (known.has(l) ? l : renamed(l, ids))).join("\n");
    if (now === before || now === after || now === mine) return mine;
    if (now === null && !after) return "";
    if (now === null) throw new Conflict("This file is no longer there.");
    if (before === null || !after) throw new Conflict(after ? "Somebody else has written a file with the same name." : "Somebody else has changed this file, so it was not removed.");
    const both = (path.endsWith(".md") ? mergeDoc : merge3)(before, mine, now);
    if (both === null) throw new Conflict("Somebody else has changed the same lines before this could be saved.");
    return both;
  },
});
// The operations that do a change again. They go together, as they went the first time. `mine` is for somebody who has seen
// what there is now and wants their own words in its place.
export const opsOf = (c: Pick<Change, "labels" | "files">, ids: NewIds = new Map(), mine = false): Op[] => {
  const label = c.labels.join("; ");
  return c.files.flatMap((f) => ("rows" in f ? f.rows.map((d) => opRow(f.path, f.cols, d, label, ids, mine)) : [opText(f.path, f.before, f.after, label, ids)]));
};

// ---------- Where they wait ----------
// Each page keeps its own in this browser, in localStorage because that is written at once, also when the page is closing.
// A page holds a lock with its name while it is open, so another one can tell what was left behind from what is on its way.

type Kept = { repo: string; person: string; changes: Change[] };
export type Left = Kept & { key: string };
const PREFIX = `${APP}unsent-`;
const sameRepo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const locks = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

export const openBox = (repo: string, person: string) => {
  const key = PREFIX + Date.now().toString(36) + Math.random().toString(36).slice(2);
  let release = () => undefined as void;
  void locks()?.request(key, () => new Promise<void>((done) => (release = done)));
  return {
    key,
    keep: (changes: Change[]) => {
      const put = (list: Change[]) => {
        if (list.length) localStorage.setItem(key, JSON.stringify({ repo, person, changes: list } satisfies Kept));
        else localStorage.removeItem(key);
      };
      try {
        put(changes);
      } catch {
        // No storage, or no room in it. A picture can take it all, so what is written is kept without them, and the browser
        // still asks before the page is closed.
        try {
          put(changes.map((c) => ({ ...c, files: c.files.filter((f) => !isBinary(f.path)) })).filter((c) => c.files.length));
        } catch {
          /* no storage */
        }
      }
    },
    close: () => release(),
  };
};
export const leftIn = (repo: string): Left[] => {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((key) => ({ key, ...(JSON.parse(localStorage.getItem(key)!) as Kept) }))
      .filter((l) => sameRepo(l.repo, repo) && l.changes?.length)
      .sort((a, b) => a.changes[0].at.localeCompare(b.changes[0].at));
  } catch {
    return [];
  }
};
// All that a page left, or only one of its changes.
export const dropLeft = (key: string, id?: string) => {
  try {
    const kept = id ? (JSON.parse(localStorage.getItem(key) ?? "null") as Kept | null) : null;
    const changes = kept?.changes.filter((c) => c.id !== id) ?? [];
    if (kept && changes.length) localStorage.setItem(key, JSON.stringify({ ...kept, changes }));
    else localStorage.removeItem(key);
  } catch {
    /* no storage */
  }
};
// What pages that are no longer open left for this brain. One page at a time looks, so nothing is taken twice. A browser
// that does not say which pages are open has to wait a minute, and what is done twice changes nothing the second time.
export const takeLeft = async (repo: string, mine: string, work: (left: Left[]) => Promise<void>) => {
  const orphans = async () => {
    const l = locks();
    const held = new Set(((await l?.query())?.held ?? []).map((x) => x.name));
    return leftIn(repo).filter((x) => x.key !== mine && !held.has(x.key) && (l || Date.now() - Date.parse(x.changes.at(-1)!.at) > 60_000));
  };
  const go = async () => {
    const left = await orphans();
    if (left.length) await work(left);
  };
  if (!leftIn(repo).some((x) => x.key !== mine)) return;
  const l = locks();
  if (l) await l.request(`${PREFIX}look`, go);
  else await go();
};
