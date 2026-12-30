import type { Row } from "../tables/csv";
import { daysBetween, isDate } from "../text/dates";
import { closedOn } from "./closing";
import { isLost, isOpenDeal, isWon, pathOf, pipelineId, pipelines, placeOf, stageOf, total } from "./deals";
import { median } from "../gtm/metrics";

// Where the deals are, how many got to each stage and how many go on, and what the open ones could bring. Always of one
// pipeline: a partner and a sale are not added up, and a renewal is easier to win than a stranger.

// The chance of winning from each stage is a number that this company chose in Settings. Without it there is none, and nothing
// here makes one up.
export const chanceOf = (stage: string): number | null => {
  const s = stageOf(stage);
  if (s?.result) return s.result === "won" ? 1 : 0;
  return s?.chance === undefined ? null : s.chance / 100;
};

export type FunnelRow = { id: string; name: string; needs: string[]; now: Row[]; value: number; reached: number; pass: number | null; medianDays: number | null; chance: number | null };
export const funnelOf = (all: Row[], day: string, pipeline = pipelines()[0]?.id ?? "") => {
  const deals = all.filter((d) => pipelineId(d) === pipeline);
  const steps = pathOf(pipeline);
  const reachedBy = deals.map(placeOf);
  const rows: FunnelRow[] = steps.map((s, i) => {
    const now = deals.filter((d) => (s.result === "won" ? isWon(d) : d.stage === s.id));
    const reached = reachedBy.filter((r) => r >= i).length;
    const next = reachedBy.filter((r) => r >= i + 1).length;
    return {
      id: s.id, name: s.name, needs: s.needs, now, value: total(now), reached, chance: chanceOf(s.id),
      pass: reached && i < steps.length - 1 ? Math.round((100 * next) / reached) : null,
      medianDays: median(now.filter((d) => isDate(d.opened)).map((d) => daysBetween(d.opened, closedOn(d) || day))),
    };
  });
  const open = deals.filter(isOpenDeal);
  const chances = open.map((d) => chanceOf(d.stage));
  const known = open.length > 0 && chances.every((c) => c !== null);
  return {
    rows,
    open,
    won: deals.filter(isWon),
    lost: deals.filter(isLost),
    openValue: total(open),
    // With the chances of this company, and null when a stage with deals has none.
    expected: known ? chances.reduce<number>((s, c) => s + c!, 0) : null,
    expectedValue: known ? open.reduce((s, d, i) => s + chances[i]! * (Number(d.value_eur) || 0), 0) : null,
  };
};
