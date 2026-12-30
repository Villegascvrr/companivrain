import { config } from "../brain/config";
import { parseRows, type Row } from "../tables/csv";
import { daysBetween, isDate, today } from "../text/dates";
import { isFirstStage } from "./deals";
import { median } from "../gtm/metrics";
import type { Op } from "../github/saver";
import { DEALS, opAdd, STAGE_HISTORY } from "../tables/tables";

// crm/stage-history.csv: each time that a deal changed stage, whoever moved it. The saver adds the rows by itself, in the same
// save as the move. scripts/stage_history.py does the same with what is moved from Claude Code.

// The rows that follow from a change of crm/deals.csv. A deal that is new did not come from another stage, and one whose stage
// goes away in Settings did not move.
export const movesIn = (before: string | null, after: string, by: string): Op[] => {
  const was = new Map(parseRows(before ?? "").map((d) => [d.deal_id, d.stage]));
  return parseRows(after).flatMap((d) => {
    const from = was.get(d.deal_id);
    if (!from || from === d.stage || !d.stage) return [];
    return [opAdd(STAGE_HISTORY, { date: today(), deal_id: d.deal_id, from, to: d.stage, by }, `${d.deal_id} changed stage`)];
  });
};
export const follow = (by: string) => (before: Map<string, string | null>, after: Map<string, string>): Op[] =>
  after.has(DEALS.path) && !after.has("brain.json") ? movesIn(before.get(DEALS.path) ?? null, after.get(DEALS.path)!, by) : [];

export type Stay = { deal: string; stage: string; days: number };
// How long each deal was in each stage that it has left. A stage where it still is has no end yet, so it does not count. A move
// that was taken back the same day was a slip.
export const staysOf = (moves: Row[], deals: Row[]): Stay[] => {
  const opened = new Map(deals.map((d) => [d.deal_id, d.opened]));
  const of = new Map<string, Row[]>();
  for (const m of [...moves].sort((a, b) => a.date.localeCompare(b.date) || a.move_id.localeCompare(b.move_id))) {
    if (!isDate(m.date) || !opened.has(m.deal_id)) continue;
    const all = of.get(m.deal_id) ?? of.set(m.deal_id, []).get(m.deal_id)!;
    const last = all.at(-1);
    if (last && last.date === m.date && last.from === m.to && last.to === m.from) all.pop();
    else all.push(m);
  }
  return [...of].flatMap(([deal, all]) =>
    all.flatMap((m, i) => {
      const before = all[i - 1];
      // Before the first move that is written, the first stage of its pipeline, where a deal is opened. If somebody moved it without a row, nobody knows.
      const since = i ? (before.to === m.from ? before.date : "") : isFirstStage(m.from) ? opened.get(deal)! : "";
      const stage = config().stages.find((s) => s.id === m.from);
      return isDate(since) && since <= m.date && stage && !stage.closed ? [{ deal, stage: m.from, days: daysBetween(since, m.date) }] : [];
    }));
};
// The usual days in each stage, only where enough deals have left it. With two or three it would say nothing.
export const usualDays = (moves: Row[], deals: Row[], enough: number): Map<string, { days: number; deals: number }> => {
  const stays = staysOf(moves, deals);
  return new Map([...new Set(stays.map((s) => s.stage))].flatMap((id) => {
    const here = stays.filter((s) => s.stage === id);
    const n = new Set(here.map((s) => s.deal)).size;
    return n >= enough ? [[id, { days: median(here.map((s) => s.days))!, deals: n }]] : [];
  }));
};
