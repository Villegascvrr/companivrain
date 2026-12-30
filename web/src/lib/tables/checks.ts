import { config, fieldsOf } from "../brain/config";
import type { Row } from "./csv";
import { daysBetween } from "../text/dates";
import { isFirstStage, pipelineId, pipelineName, quietDays, severalPipelines, stageName } from "../crm/deals";
import { once } from "./lookup";
import { marketOf, type Tables } from "../gtm/market";
import { tokens } from "../crm/names";
import { inOrder } from "../crm/interactions";

// What is valid one by one and wrong together: the same as scripts/crm.py check. tests/checks.test.ts compares both.

export type Check = { id: string; company_id: string; kind: string; text: string };

export const DRAFT_DAYS = 2;
// Today, Numbers and Learnings ask for the same ones, so they are worked out once for each version of the CRM and day.
export const checksOf = (crm: Tables & { market: string }, day: string): readonly Check[] => once(crm, `checks:${day}`, () => workOut(crm, day));
const workOut = (crm: Tables & { market: string }, day: string): Check[] => {
  const out: Check[] = [];
  const { stages, people } = config();
  const left = new Map(people.filter((p) => p.left).map((p) => [p.id, p.name]));
  const own = new Map(fieldsOf("deals").map((f) => [f.id, f.name]));
  const closed = new Set(stages.filter((s) => s.closed).map((s) => s.id));
  const names = new Map(crm.companies.map((c) => [c.company_id, c.name]));
  const ago = (d: string) => daysBetween(d, day);
  const add = (kind: string, id: string, company_id: string, text: string) => out.push({ id, company_id, kind, text: `${names.get(company_id) ?? "No company"}: ${text}` });

  const last = new Map<string, Row>();
  for (const i of [...crm.interactions].sort(inOrder)) {
    if (i.direction !== "draft") last.set(i.company_id, i);
    else if (ago(i.date) > DRAFT_DAYS && !i.expired) add("draft", i.interaction_id, i.company_id, `a message has been written for ${ago(i.date)} days and nobody said it went out`);
  }
  const open = new Map<string, number>();
  const place = (d: Row) => `${d.company_id} ${pipelineId(d)}`; // a renewal and a new sale to the same company are two deals
  for (const d of crm.deals) if (!closed.has(d.stage)) open.set(place(d), (open.get(place(d)) ?? 0) + 1);
  const heard = new Set(crm.interactions.filter((i) => i.direction === "in" || i.direction === "both").map((i) => i.company_id));
  for (const d of crm.deals) {
    const name = stageName(d.stage);
    const gaps = (stages.find((s) => s.id === d.stage)?.needs ?? []).filter((n) => !d[n]);
    const seen = last.get(d.company_id);
    const say = (kind: string, text: string) => add(kind, d.deal_id, d.company_id, text);
    if (!stages.some((s) => s.id === d.stage)) say("stage", `in '${name}', which is not a stage any more`);
    if (gaps.length) say("missing", `in '${name}' without ${gaps.map((g) => own.get(g) ?? g.replace(/_/g, " ")).join(", ")}`);
    if (closed.has(d.stage)) continue;
    if (left.has(d.owner)) say("owner", `it belongs to ${left.get(d.owner)}, who has left`);
    const proof = stages.find((s) => s.id === d.stage)?.proof;
    if (!seen && !isFirstStage(d.stage)) say("no contact", `in '${name}' and there is no contact with them on record`);
    else if (!heard.has(d.company_id) && proof) say("no proof", `in '${name}' and nothing from them is on record. That stage is for: ${proof}`);
    else if (seen && ago(seen.date) > quietDays(d.stage)) say("quiet", `${ago(seen.date)} days without a word`);
    else if (seen && seen.direction === "in" && d.their_move === "them") say("move", `they spoke last on ${seen.date} and the deal says it is their move`);
    if (d.next_date && ago(d.next_date) > 0) say("late", `the next step was for ${d.next_date}`);
    if (!d.next_date && !isFirstStage(d.stage)) say("no date", "nobody knows when the next step is");
    if ((open.get(place(d)) ?? 0) > 1) say("repeated", `has more than one open deal${severalPipelines() ? ` in ${pipelineName(pipelineId(d))}` : ""}`);
  }
  const alike = new Map<string, Row[]>();
  for (const c of crm.companies) {
    const key = `${tokens(c.name).join("")}|${c.country}`;
    alike.set(key, [...(alike.get(key) ?? []), c]);
  }
  for (const [first, ...rest] of alike.values()) if (rest.length) add("repeated", first.company_id, first.company_id, `looks the same as ${rest.map((c) => c.company_id).join(", ")}`);
  out.push(...marketOf(crm, day).check());
  return out;
};
