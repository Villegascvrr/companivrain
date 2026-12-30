import { useEffect, useState } from "react";
import { useBrain } from "../../store";
import { type Row } from "../tables/csv";
import { dayOf, daysBetween } from "../text/dates";
import { idOf, parseRecord, splitRecords } from "../tables/csvRows";
import { authorOf, type Source } from "./source";
import { DEALS } from "../tables/tables";

// The history of a deal comes from git. Every commit of main that touched crm/deals.csv is a version of the table, and
// comparing the row of the deal between versions gives its changes of stage and of whose move it is, with the day and the
// person. Nobody writes it anywhere.

export type DealEvent = { date: string; who: string; kind: "opened" | "stage" | "move"; from?: string; to: string; commit: string };
type Version = { commit: string; date: string; who: string; header: string; rows: Map<string, string> };

const MAX = 100;
let shared: { key: string; versions: Promise<Version[]> } | null = null;
// A commit never changes, so each version is split into rows only once.
let split = new Map<string, Version>();
export const forgetHistory = () => {
  shared = null;
  split = new Map();
};

const versionsOf = (source: Source, head: string) => {
  if (shared?.key === head) return shared.versions;
  const versions = (async () => {
    const commits = (await source.commits(MAX, DEALS.path)).reverse();
    const queue = [...commits];
    const next = new Map<string, Version>();
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        let v = split.get(c.sha);
        if (!v) {
          const text = await source.textAt(c.sha, DEALS.path).catch(() => null);
          if (!text) continue;
          const r = splitRecords(text);
          v = { commit: c.sha, date: c.date, who: authorOf(c), header: r.header, rows: new Map(r.records.map((x) => [idOf(x), x])) };
        }
        next.set(c.sha, v);
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    split = next;
    return commits.flatMap((c) => next.get(c.sha) ?? []);
  })();
  const entry = { key: head, versions };
  shared = entry;
  versions.catch(() => shared === entry && (shared = null));
  return versions;
};

export const eventsOf = (versions: Version[], id: string): DealEvent[] => {
  const out: DealEvent[] = [];
  let before: Row | undefined;
  let same = "";
  for (const v of versions) {
    const record = v.rows.get(id);
    if (record === undefined || record === same) continue;
    same = record;
    const row = parseRecord(v.header, record);
    const base = { date: v.date, who: v.who, commit: v.commit };
    // The first version we have can be from long after it was opened. Then nobody knows the stage it was opened in.
    if (!before) out.push({ ...base, date: row.opened || v.date, kind: "opened", to: !row.opened || (v.date && daysBetween(row.opened, dayOf(v.date)) <= 1) ? row.stage : "" });
    else {
      if (row.stage !== before.stage) out.push({ ...base, kind: "stage", from: before.stage, to: row.stage });
      if (row.their_move && row.their_move !== before.their_move) out.push({ ...base, kind: "move", from: before.their_move, to: row.their_move });
    }
    before = row;
  }
  return out;
};

export const useDealHistory = (ids: string[]) => {
  const { source, sha } = useBrain();
  const key = ids.join(",");
  const [events, setEvents] = useState<Record<string, DealEvent[]> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!source || !sha || !key) return;
    let alive = true;
    setFailed(false);
    versionsOf(source, sha).then(
      (vs) => alive && setEvents(Object.fromEntries(key.split(",").map((id) => [id, eventsOf(vs, id)]))),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [key, sha, source]);
  return { events, failed };
};
