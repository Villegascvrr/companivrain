import { closingOf } from "./closing";
import { config, fieldsOf, member, type Pipeline, type Stage } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, daysSince, isDate, today } from "../text/dates";
import { wrongValue } from "../brain/fields";
import type { Op } from "../github/saver";
import { DEALS, human, oneLine, opAdd, opEdit } from "../tables/tables";

// crm/deals.csv. The stages, and what a deal needs to be in each one, are chosen in Settings and kept in brain.json. A move
// without that data is refused, here as in scripts/crm.py.

export const pipelines = () => config().pipelines;
export const severalPipelines = () => pipelines().length > 1;
// The ones of every pipeline, one after another. The others are of one pipeline: the one that is said, or the first.
export const stages = () => config().stages;
const main = () => pipelines()[0]?.id ?? "";
export const stagesIn = (p = main()) => pipelines().find((x) => x.id === p)?.stages ?? [];
export const openStages = (p?: string) => stagesIn(p).filter((s) => !s.closed);
export const wonStages = (p?: string) => stagesIn(p).filter((s) => s.result === "won");
export const lostStages = (p?: string) => stagesIn(p).filter((s) => s.result === "lost");
export const stageOf = (id: string): Stage | undefined => stages().find((s) => s.id === id);
// The stage that is there now for one that was removed.
export const standsFor = (id: string) => {
  for (let i = 0; i < 20 && id && !stageOf(id); i++) id = config().retired?.stages?.find((s) => s.id === id)?.moved_to ?? "";
  return stageOf(id);
};
// The pipeline of a deal. Its stage says it. A stage that nobody knows leaves it to the column, and an empty one is the first.
export const pipelineOf = (d: Row): Pipeline | undefined => {
  const by = stageOf(d.stage)?.pipeline ?? d.pipeline;
  return pipelines().find((p) => p.id === by) ?? pipelines()[0];
};
export const pipelineId = (d: Row) => pipelineOf(d)?.id ?? "";
export const pipelineName = (id: string) => pipelines().find((p) => p.id === id)?.name ?? id;
// What the column "pipeline" has to say when a deal goes to a stage. Nothing with one pipeline, or when it says it already.
export const inPipeline = (stage: string, d?: Row): Row => {
  const to = stageOf(stage)?.pipeline ?? "";
  return !severalPipelines() || !to || (d && to === (d.pipeline || main())) ? {} : { pipeline: to };
};
// The name of a stage, with its pipeline in front when there are several.
export const where = (id: string) => (severalPipelines() && stageOf(id) ? `${pipelineName(stageOf(id)!.pipeline ?? "")}, ${stageName(id)}` : stageName(id));
// In a sentence, or on a page with deals of every pipeline: the first pipeline is understood, and the others are named.
export const stageText = (id: string) => (stageOf(id) && stageOf(id)!.pipeline !== main() ? where(id) : stageName(id));
// A stage that was removed keeps its name in the history.
export const stageName = (id: string) => stageOf(id)?.name ?? config().retired?.stages?.find((s) => s.id === id)?.name ?? (id || "No stage");
export const stageIndex = (id: string) => stages().findIndex((s) => s.id === id);
// Where a deal starts. Nobody has spoken to them yet, so it does not need a contact or a next step.
export const firstStage = (p?: string) => openStages(p)[0]?.id ?? "";
export const isFirstStage = (id: string) => !!id && pipelines().some((p) => firstStage(p.id) === id);
export const isOpenDeal = (d: Row) => !stageOf(d.stage)?.closed;
export const isWon = (d: Row) => stageOf(d.stage)?.result === "won";
// A partner who brings customers and an investor are won too, and they buy nothing.
export const isBought = (d: Row) => isWon(d) && pipelineOf(d)?.customers !== false;
// A customer writes about boxes and invoices every week, so an answer of theirs does not say that a renewal has started.
export const buysAlready = (deals: Row[], company_id: string) => deals.some((x) => x.company_id === company_id && isBought(x));
// The ones that count for the goal: a renewal is not one more customer, and a partner is not one.
export const wonFirst = (all: Row[]) => all.filter((d) => isWon(d) && pipelineId(d) === main());
export const isLost = (d: Row) => stageOf(d.stage)?.result === "lost";
// The deals that can bring a new customer: the ones of the first pipeline that ends in somebody who pays (sales in scripts/common.py).
export const salesPipeline = () => pipelines().find((p) => p.customers !== false)?.id;
export const salesOf = (deals: Row[]) => deals.filter((d) => pipelineOf(d)?.id === salesPipeline());
// Of those, the open ones past the first stage.
export const goingOf = (deals: Row[]) => salesOf(deals).filter((d) => isOpenDeal(d) && !isFirstStage(d.stage));
// Who has said or done something, in some rows of the log. What we sent does not count (talked_to in scripts/common.py).
export const talkedTo = (log: Row[]) => new Set(log.filter((i) => (i.direction === "in" || i.direction === "both") && i.person_id).map((i) => i.person_id));
// How far it got: the place of its stage among the open ones, or one more when it was won. A lost deal got to the stage where
// it was lost, or to the one that took its place. If the table does not say which, it counts only in the first.
export const placeOf = (d: Row) => {
  const open = openStages(pipelineId(d));
  if (isWon(d)) return open.length;
  const s = standsFor(isLost(d) ? d.lost_from ?? "" : d.stage);
  return Math.max(0, open.findIndex((x) => x === s));
};
// The path of a deal: the open stages, and one end where it is won, however many ways of winning there are.
export const pathOf = (p?: string): Stage[] => {
  const won = wonStages(p);
  return [...openStages(p), ...(won.length ? [{ ...won[0], name: won.map((s) => s.name).join(" or ") }] : [])];
};
export const nextStage = (id: string): Stage | undefined => {
  const p = stageOf(id)?.pipeline;
  const open = openStages(p);
  const i = open.findIndex((s) => s.id === id);
  return i < 0 ? undefined : open[i + 1] ?? wonStages(p)[0];
};
// After somebody answers a deal that was only an idea, the next stage is probably true. It is proposed, and a person says so.
export const proposedStage = (d: Row, direction: string): Stage | undefined => {
  const next = isFirstStage(d.stage) && (direction === "in" || direction === "both") ? nextStage(d.stage) : undefined;
  return next && !next.closed && !missing(d, next.id).length ? next : undefined;
};
// The colour of a stage: grey at the start, blue in the middle, warm near the end, and its own once it is closed.
export const stageTone = (id: string): "" | "mid" | "hot" | "won" | "lost" => {
  const s = stageOf(id);
  if (!s) return "";
  if (s.result) return s.result;
  const open = openStages(s.pipeline);
  const at = open.indexOf(s) / Math.max(1, open.length - 1);
  return at < 0.4 ? "" : at < 0.75 ? "mid" : "hot";
};
export const MOVES = [
  { id: "us", t: "Our move" },
  { id: "them", t: "Their move" },
] as const;
export const ourMove = (d: Row) => isOpenDeal(d) && d.their_move === "us";

export const FIELDS: Record<string, string> = {
  name: "What it is about",
  stage: "Stage",
  value_eur: "Value",
  owner: "Owner",
  their_move: "Whose move",
  next_step: "Next step",
  next_date: "Date of the next step",
  decision_maker: "Who decides",
  lost_reason: "Why it was lost",
  opened: "Opened",
  closed: "Closed",
  lost_from: "Lost in",
  lost_kind: "Kind of reason",
  pipeline: "Pipeline",
};
export const fieldName = (col: string) => FIELDS[col] ?? fieldsOf("deals").find((f) => f.id === col)?.name ?? human(col);
// In the middle of a sentence. A field of the company is written as they wrote it.
export const fieldWord = (col: string) => (FIELDS[col] ? FIELDS[col].toLowerCase() : fieldName(col));
export const needsText = (s: { needs: string[] }) => s.needs.map(fieldWord).join(", ");

export const missing = (d: Row, stage = d.stage): string[] => (stageOf(stage)?.needs ?? []).filter((c) => !d[c]?.trim());
// A gap that was already there does not stop an edit. Moving to a stage, or emptying a cell that it needs, does.
export const wrongWithDeal = (d: Row, was?: Row): string | null => {
  if (!stageOf(d.stage)) return `${stageName(d.stage)} is not a stage any more. Choose another one.`;
  const now = pipelineOf(d)!;
  if (was && isWon(was) && pipelineId(was) !== now.id) return `It was won in ${pipelineOf(was)!.name}, and that stays. Open another deal in ${now.name}.`;
  if (severalPipelines() && d.pipeline && d.pipeline !== now.id) return `${stageName(d.stage)} is a stage of ${now.name}. Choose one of ${pipelineName(d.pipeline)}.`;
  if (!d.name?.trim()) return "Say what the deal is about.";
  const owner = member(d.owner);
  if (!owner) return "It needs an owner.";
  if (owner.left && d.owner !== was?.owner) return `${owner.name} has left. Choose somebody else.`;
  if (d.value_eur && !/^\d{1,15}(\.\d{1,2})?$/.test(d.value_eur)) return "The value has to be a number, of 15 digits at most.";
  if (d.next_date && !isDate(d.next_date)) return "The date of the next step is not a day.";
  const wrong = fieldsOf("deals").filter((f) => !was || (was[f.id] ?? "") !== (d[f.id] ?? "")).map((f) => wrongValue(f, d[f.id])).find(Boolean);
  if (wrong) return wrong;
  const gaps = missing(d).filter((c) => !was || was.stage !== d.stage || was[c]?.trim());
  return gaps.length ? `A deal in ${stageName(d.stage)} needs: ${gaps.map(fieldWord).join(", ")}.` : null;
};

const clean = (d: Row): Row => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, oneLine(v ?? "")]));
export const newDeal = (d: Row): Row => clean({ their_move: "us", opened: today(), stage: firstStage(), ...inPipeline(d.stage ?? firstStage()), ...d });
export const opNewDeal = (row: Row): Op => opAdd(DEALS, row, `new deal with ${row.company_id}`);
export const opDeal = (d: Row, changes: Row): Op => {
  const next = clean(changes);
  const moved = next.stage !== undefined && next.stage !== d.stage;
  // Going back from lost takes the reason with it.
  if (moved && isLost(d) && stageOf(next.stage)?.result !== "lost" && next.lost_reason === undefined) next.lost_reason = "";
  return opEdit(DEALS, d, next, moved ? `${d.deal_id} to ${stageOf(d.stage)?.pipeline === stageOf(next.stage)?.pipeline ? stageName(next.stage) : where(next.stage)}` : `edit ${d.deal_id}`, wrongWithDeal, (row, was) => closingOf(row, was, next));
};
// A message went out, so now it is their move, with a day to look at it again.
export const dealAfterSending = (channel: string, remind: string | null): Row => ({
  their_move: "them",
  next_step: remind ? `Write again if there is no answer (${channel || "message"})` : "See if they answer",
  next_date: remind ?? addDays(today(), 7),
});

const formats = new Map<string, Intl.NumberFormat>();
export const money = (v: string | number, currency = config().currency) => {
  const n = typeof v === "number" ? v : Number(v || NaN);
  if (Number.isNaN(n)) return "";
  const digits = Number.isInteger(n) ? 0 : 2;
  try {
    let f = formats.get(currency + digits);
    if (!f) formats.set(currency + digits, (f = new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: 2 })));
    return f.format(n);
  } catch {
    return `${n.toLocaleString("en-GB")} ${currency}`;
  }
};
export const total = (deals: Row[]) => deals.reduce((s, d) => s + (Number(d.value_eur) || 0), 0);

// What puts a deal at risk. `last` is the day of the last contact with the company.
export const noStep = (d: Row) => isOpenDeal(d) && (!d.next_step?.trim() || !isDate(d.next_date));
export const stepLate = (d: Row) => isOpenDeal(d) && isDate(d.next_date) && d.next_date < today();
export const quietDays = (stage: string) => stageOf(stage)?.quiet_days || config().quiet_days;
export const isQuiet = (d: Row, last: string | undefined) => isOpenDeal(d) && (daysSince(last ?? d.opened) ?? 0) > quietDays(d.stage);
export const RISKS = [
  { id: "quiet", t: "Quiet", d: "More days without a word than the ones in Settings, Pipeline", f: isQuiet },
  { id: "no-step", t: "No next step", d: "Without a next step, or without its date", f: noStep },
  { id: "late", t: "Late", d: "The day of the next step has passed", f: stepLate },
] as const;
