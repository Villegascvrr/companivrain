import { useMemo } from "react";
import { useRun } from "../../components/base/useRun";
import { configProblems, type Json, type Obj, opJson, readJson } from "../../lib/brain/brainJson";
import { CONFIG_PATH } from "../../lib/brain/config";
import { opColumns, type OwnTable, pathOf, withoutTable, withTable } from "../../lib/brain/ownTables";
import type { Op } from "../../lib/github/saver";
import { useBrain } from "../../store";

// What a table is lives in brain.json and its rows in its own file, so making one, changing its columns or removing it is one
// save of both.
const PART = "brain.json, Your own tables:";
const wrongIn = (c: Json) => configProblems(c as Obj, { companies: [], people: [], deals: [] }).filter((w) => w.startsWith(PART));

export const useDescribe = () => {
  const { read, blobOf } = useBrain();
  const run = useRun();
  return useMemo(() => {
    const now = async () => readJson(await read(CONFIG_PATH)) as Obj;
    const both = (before: Obj, after: Obj, label: string): [Op, Op] => [opJson(CONFIG_PATH, before, after, label, wrongIn), opJson(CONFIG_PATH, after, before, `undo ${label}`)];
    return {
      // Says what is wrong before anything is saved, or null.
      wrong: async (t: OwnTable) => wrongIn(withTable(await now(), t))[0]?.slice(PART.length + 1) ?? null,
      // `rows` are the records to start with, already in the form of the file.
      save: async (t: OwnTable, done: string, rows = "") => {
        const path = pathOf(t.id);
        const fresh = !blobOf(path);
        const before = await now();
        const label = `${fresh ? "new table" : "table"} "${t.name}"`;
        const [op, undo] = both(before, withTable(before, t), label);
        const file = opColumns(t, label);
        return run([{ ...file, apply: (text) => file.apply(text) + (text ? "" : rows) }, op], done, fresh ? [undo, { path, label: `undo ${label}`, apply: () => "" }] : undo, true);
      },
      remove: async (t: OwnTable, text: string) => {
        const before = await now();
        const label = `remove the table "${t.name}"`;
        const [op, undo] = both(before, withoutTable(before, t.id), label);
        const path = pathOf(t.id);
        return run([op, { path, label, apply: () => "" }], `${t.name} is removed`, [{ path, label: `undo ${label}`, apply: () => text }, undo], true);
      },
    };
  }, [read, blobOf]); // eslint-disable-line react-hooks/exhaustive-deps
};
