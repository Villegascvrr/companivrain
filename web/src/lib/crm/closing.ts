import { config } from "../brain/config";
import type { Row } from "../tables/csv";
import { addDays, dayOf, isDate, today } from "../text/dates";
import { isLost, isOpenDeal, lostStages, opDeal, inPipeline, stageOf, wonStages } from "./deals";
import { clean, isOpen, opFollowUps, opNewFollowUp, opUndoFollowUps, opUndoNewFollowUp } from "./followUps";
import type { Op } from "../github/saver";

// What happens when a deal is won or lost, and when it is opened again. crm/deals.csv keeps the day in `closed`, the stage
// where it was lost in `lost_from`, and the kind of reason in `lost_kind`, next to the reason in words. scripts/crm.py move
// writes the same.

// The list is chosen in Settings, Lists. It goes in `lost_kind`.
export const lostReasons = (): string[] => config().lost_reasons;
// The reason in words. When nobody has more to say, the kind is the reason.
export const whyLost = (kind: string, words: string) => words.trim() || (kind && kind !== "Other" ? kind : "");

// The stages where a deal ends, by how it ends. There can be several of each.
export const endStages = (how: "won" | "lost", pipeline?: string) => (how === "won" ? wonStages(pipeline) : lostStages(pipeline));

// The cells that follow from a move, for opDeal. What is said in the change itself wins, as an undo does.
export const closingOf = (row: Row, was: Row, changes: Row): Row => {
  if (row.stage === was.stage) return {};
  const say = (col: string, v: string) => ({ [col]: changes[col] ?? v });
  const to = inPipeline(row.stage, was);
  const place = to.pipeline ? say("pipeline", to.pipeline) : {};
  if (isOpenDeal(row)) return { closed: "", lost_from: "", lost_kind: "", ...place };
  const from = isOpenDeal(was) ? was.stage : was.lost_from ?? "";
  // Where it was lost is a stage of the pipeline where it was lost.
  const lostFrom = isLost(row) && (!stageOf(from) || stageOf(from)!.pipeline === stageOf(row.stage)!.pipeline) ? from : "";
  return { ...say("closed", isOpenDeal(was) ? today() : was.closed ?? ""), ...say("lost_from", lostFrom), ...(isLost(row) ? {} : { lost_kind: "" }), ...place };
};
// A closed deal has nothing next, except what the stage needs.
const nothingNext = (stage: string): Row => Object.fromEntries(["their_move", "next_step", "next_date"].filter((c) => !stageOf(stage)?.needs.includes(c)).map((c) => [c, ""]));
export const closes = (d: Row, changes: Row) => !!changes.stage && changes.stage !== d.stage && !!stageOf(changes.stage)?.closed && isOpenDeal(d);
export const withClosing = (d: Row, changes: Row): Row => (closes(d, changes) ? { ...changes, ...nothingNext(changes.stage) } : changes);

// What a stage asks for as soon as a deal comes in (Settings, Pipeline). In an open stage it is the next step of the deal, if
// nobody has said one or the one it had is of today or before. scripts/crm.py does the same.
export const withThen = (d: Row): Row => {
  const s = stageOf(d.stage);
  return s?.then && !s.closed && (!d.next_step?.trim() || !isDate(d.next_date) || d.next_date <= today()) ? { ...d, next_step: s.then.what.trim(), next_date: addDays(today(), s.then.days) } : d;
};
// A closed deal has nothing next, so there it is a task of its owner.
const taskOf = (d: Row): Row[] => {
  const then = stageOf(d.stage)?.then;
  return then ? [clean({ due: addDays(today(), then.days), owner: d.owner, company_id: d.company_id, what: then.what, kind: then.kind || "admin", status: "open", source: d.deal_id })] : [];
};

const backTo = (d: Row, changes: Row): Row => Object.fromEntries([...Object.keys(changes), ...(isOpenDeal(d) ? [] : ["closed", "lost_from", "lost_kind", "lost_reason"])].map((k) => [k, d[k] ?? ""]));
// Any change of a deal with its undo. When it closes, the follow-ups in `also` are dropped with it.
export const dealChange = (d: Row, changes: Row, also: Row[] = []): { ops: Op[]; undo: Op[] } => {
  const all = withClosing(d, changes);
  const rows = also.map((before) => ({ before, changes: { status: "dropped" } }));
  const after = { ...d, ...all, ...(isOpenDeal({ ...d, ...all }) ? { closed: "", lost_from: "", lost_kind: "", ...(isOpenDeal(d) ? {} : { lost_reason: "" }) } : {}) };
  const tasks = closes(d, changes) ? taskOf({ ...d, ...all }) : [];
  return {
    ops: [opDeal(d, all), ...(rows.length ? [opFollowUps(rows, "drop what was open with the deal")] : []), ...tasks.map(opNewFollowUp)],
    undo: [opDeal(after, { ...backTo(d, all), ...(all.stage && inPipeline(all.stage, d).pipeline ? { pipeline: d.pipeline ?? "" } : {}) }), ...(rows.length ? [opUndoFollowUps(rows)] : []), ...tasks.map(opUndoNewFollowUp)],
  };
};
// What is still open with a company when a deal of it closes, to decide about it at the same time.
export const leftOpen = (followUps: Row[], company: string) => followUps.filter((f) => f.company_id === company && isOpen(f)).sort((a, b) => a.due.localeCompare(b.due));

// The day a deal closed: the one that is written, or the last move that the history of the file knows.
export const closedOn = (d: Row, moves: { kind: string; date: string }[] = []): string => {
  if (d.closed || isOpenDeal(d)) return d.closed ?? "";
  const last = [...moves].reverse().find((e) => e.kind === "stage")?.date;
  return last ? dayOf(last) : "";
};
