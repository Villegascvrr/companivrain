import assert from "node:assert/strict";
import { before } from "node:test";
import type { Crm, Row } from "../src/lib/crm/crm";
import { inPipeline, isBought, isFirstStage, isWon, lostStages, missing, newDeal, nextStage, opDeal, opNewDeal, openStages, pipelineId, pipelines, stages, stageText, wonStages } from "../src/lib/crm/deals";
import { Conflict } from "../src/lib/github/saver";
import { checksOf } from "../src/lib/tables/checks";
import { DEALS } from "../src/lib/tables/tables";
import { crmOf, onExample, text, useExample } from "./brain";

let crm: Crm;
let table: string;
const inStage = (s: string) => crm.deals.find((d) => d.stage === s)!;
const refuses = (f: () => unknown, why: RegExp) => assert.throws(f, (e: Error) => e instanceof Conflict && why.test(e.message));
before(async () => {
  useExample();
  crm = await crmOf();
  table = text(DEALS.path);
});

onExample("the stages come from brain.json", () => {
  assert.equal(wonStages()[0]?.id, "won");
  assert.equal(lostStages()[0]?.id, "lost");
  assert.equal(nextStage("contacted")?.id, "discovery");
  assert.equal(nextStage("negotiation")?.id, "won");
  assert.equal(nextStage("won"), undefined);
});

onExample("each pipeline has its own way, and a deal says in which one it is", () => {
  assert.deepEqual(pipelines().map((p) => p.id), ["new_business", "expansion", "partners"]);
  for (const d of crm.deals) assert.equal(pipelineId(d), d.pipeline, d.deal_id);
  assert.equal(nextStage("terms")?.id, "onboarding");
  assert.equal(nextStage("onboarding")?.id, "active");
  assert.ok(isFirstStage("identified") && isFirstStage("contacted") && !isFirstStage("terms"));
  assert.equal(openStages().length, 7);
  assert.equal(stageText("expansion_proposal"), "Expansion, Proposal");
  assert.equal(stageText("proposal"), "Proposal");
  // A partner who is active buys nothing.
  assert.ok(isWon({ stage: "active" }) && !isBought({ stage: "active" }) && isBought({ stage: "renewed" }));
});

onExample("a deal crosses to another pipeline with its column, and what was won stays where it was won", () => {
  const coop = inStage("terms");
  const out = opDeal(coop, { stage: "discovery" }).apply(table);
  const row = out.split("\n").find((l) => l.startsWith(coop.deal_id))!;
  assert.ok(row.endsWith(",new_business") && row.includes(",discovery,"));
  assert.deepEqual(inPipeline("discovery", inStage("proposal")), {});
  refuses(() => opDeal(inStage("won"), { stage: "review", next_step: "Talk", next_date: "2027-04-01" }).apply(table), /won in New business, and that stays/);
  refuses(() => opDeal(coop, { stage: "discovery", pipeline: "partners" }).apply(table), /is a stage of New business/);
  assert.equal(newDeal({ company_id: "C0001", name: "X", owner: "manolo", stage: "identified" }).pipeline, "partners");
});

onExample("no deal of the example lacks what its stage needs", () => {
  for (const d of crm.deals) assert.deepEqual(missing(d), [], d.deal_id);
});

onExample("a deal does not move without what the new stage needs", () => {
  const d: Row = { ...inStage("discovery"), value_eur: "", decision_maker: "" };
  const cleared = opDeal(inStage("discovery"), { value_eur: "", decision_maker: "" }).apply(table);
  refuses(() => opDeal(d, { stage: "proposal" }).apply(cleared), /value/i);
  refuses(() => opDeal(d, { stage: "proposal", value_eur: "4000" }).apply(cleared), /who decides/i);
  assert.match(opDeal(d, { stage: "proposal", value_eur: "4000", decision_maker: "Maeve Tierney", next_date: "2027-03-20" }).apply(cleared), new RegExp(`${d.deal_id},.*,proposal,4000,`));
  refuses(() => opDeal(d, { stage: "lost" }).apply(cleared), /why it was lost/i);
  refuses(() => opDeal(d, { stage: "nowhere" }).apply(cleared), /not a stage any more/);
});

onExample("a cell that the stage needs cannot be emptied, and the rest can be edited", () => {
  const d = inStage("proposal");
  refuses(() => opDeal(d, { next_date: "" }).apply(table), /next step/i);
  refuses(() => opDeal(d, { value_eur: "a lot" }).apply(table), /number/);
  refuses(() => opDeal(d, { owner: "nobody" }).apply(table), /owner/);
  assert.notEqual(opDeal(d, { next_step: "Ring them" }).apply(table), table);
});

onExample("a gap that was already there does not stop another change", () => {
  const d = inStage("proposal");
  const holed = table.replace(new RegExp(`(${d.deal_id},[^\\n]*,proposal,)${d.value_eur}`), "$1");
  assert.notEqual(holed, table);
  assert.doesNotThrow(() => opDeal({ ...d, value_eur: "" }, { next_step: "Ask how many" }).apply(holed));
});

onExample("coming back from lost takes the reason away", () => {
  const d = inStage("lost");
  const back = opDeal(d, { stage: "contacted" }).apply(table);
  assert.ok(!back.includes(`contacted,${d.value_eur},${d.owner},${d.their_move},${d.next_step},${d.next_date},${d.decision_maker},${d.lost_reason}`) || !d.lost_reason);
});

onExample("a new deal starts in the first stage, with our move", () => {
  const row = newDeal({ company_id: "C0001", name: "Ten  chairs\nmore", owner: "manolo" });
  assert.equal(row.stage, stages()[0].id);
  assert.equal(row.their_move, "us");
  assert.equal(row.opened, "2027-03-16");
  assert.ok(opNewDeal(row).apply(table).startsWith(table));
  assert.ok(crm.deals.some(isWon));
  assert.ok(checksOf(crm, "2027-03-16").length > 0);
});
