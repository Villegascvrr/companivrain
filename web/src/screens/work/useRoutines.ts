import { useMemo } from "react";
import type { Row } from "../../lib/tables/csv";
import { TABLES } from "../../lib/tables/tables";
import { useFile, useTable } from "../../lib/screen/useFile";
import { useBrain } from "../../store";
import { campaignIds } from "./campaigns";
import { clock } from "./clock";
import { forPerson, isBad, LOG, parseRoutines, type Routine, ROUTINES, SETTLED, type There, type Trouble, troublesOf } from "./routines";
import { useTexts } from "./useTexts";

// Everything that the routines are checked against. The page, the sidebar and Today ask for it here, so they say the same.

const useThere = (): There | null => {
  const { tree } = useBrain();
  // Every table that has ids: the ones that the app edits, the log, and the queue of each campaign.
  const paths = useMemo(() => {
    const all = tree.map((f) => f.path);
    const tables = new Set([...TABLES.map((t) => t.path), LOG, SETTLED.path, ...campaignIds(all).map((id) => `campaigns/${id}/queue.csv`)]);
    return { all: new Set(all), tables: all.filter((p) => tables.has(p)) };
  }, [tree]);
  const texts = useTexts(paths.tables);
  return useMemo(() => (texts ? { paths: paths.all, ids: new Set(Object.values(texts).flatMap((t) => t.match(/^[A-Z]\d{4,}(?=,)/gm) ?? [])) } : null), [texts, paths]);
};

export type Everything = { routines: Routine[]; broken: boolean; log: Row[]; settled: Row[]; there: There; troubles: Trouble[]; moment: number };
export const useRoutines = (): Everything | null => {
  const text = useFile(ROUTINES);
  const log = useTable(LOG);
  const settled = useTable(SETTLED.path);
  const there = useThere();
  const moment = clock();
  const minute = Math.floor(moment / 60_000);
  return useMemo(() => {
    if (text === undefined || !log || !settled || !there) return null;
    const list = parseRoutines(text ?? "");
    return { routines: list ?? [], broken: list === null, log, settled, there, moment, troubles: troublesOf(list ?? [], log, there, settled, undefined, moment) };
  }, [text, log, settled, there, minute]); // eslint-disable-line react-hooks/exhaustive-deps
};
// What waits for the person of this browser, for the number of the sidebar.
export const useRoutineCount = (): { n: number; late: boolean } | null => {
  const { me } = useBrain();
  const all = useRoutines();
  if (!all) return null;
  const mine = forPerson(all.troubles, me);
  return { n: mine.length, late: mine.some((t) => isBad(t.group)) };
};
