import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { answers, dealAfter, directionFor, directionsOf, kindFor, proposalFor } from "../src/lib/crm/capture";
import type { Crm } from "../src/lib/crm/crm";
import { today } from "../src/lib/text/dates";
import { opNewFollowUp } from "../src/lib/crm/followUps";
import { newInteraction, opNewInteraction } from "../src/lib/crm/interactions";
import { proposedStage } from "../src/lib/crm/deals";
import { dealById } from "../src/lib/tables/lookup";
import { addWho, late } from "../src/lib/crm/newcomers";
import type { Op } from "../src/lib/github/saver";
import { FOLLOW_UPS, INTERACTIONS } from "../src/lib/tables/tables";
import { crmOf, onExample, pythonSays, text, useExample, withCopy } from "./brain";

let crm: Crm;
before(async () => {
  useExample();
  crm = await crmOf();
});

// Applies a change of several files to the files of a folder, as the saver does.
const apply = (dir: string, ops: Op[]) => {
  for (const o of ops) writeFileSync(join(dir, o.path), o.apply(text(o.path, dir)));
};
const call = (name: string, person: string) => {
  const who = addWho({ company_id: "", person_id: "", company: { name, source: "Call, 2027-03-16" }, person: person ? { name: person, role: "Owner" } : undefined });
  return {
    ...who,
    ops: [
      ...who.ops,
      late(INTERACTIONS.path, "call", () => opNewInteraction(newInteraction({ ...who.ids, channel: "call", direction: "both", summary: "Wants two, and asks for a price" }, "manolo"))),
      late(FOLLOW_UPS.path, "next", () => opNewFollowUp({ due: today(), owner: "manolo", company_id: who.ids.company_id, what: "Send a quote", kind: "deal", status: "open", source: "call" })),
    ],
  };
};

onExample("a call with a company and a person that are new goes in whole, and the scripts agree", () =>
  withCopy((dir) => {
    const c = call("Trattoria Roma", "Gina Rossi");
    apply(dir, c.ops);
    const after = text("crm/people.csv", dir).trim().split("\n").at(-1)!;
    assert.match(after, new RegExp(`Gina Rossi,,${c.ids.company_id},Owner`));
    assert.match(text("crm/interactions.csv", dir).trim().split("\n").at(-1)!, new RegExp(`,${c.ids.company_id},${c.ids.person_id},call,both,`));
    assert.match(text("crm/follow-ups.csv", dir), new RegExp(`,${c.ids.company_id},Send a quote,`));
    assert.doesNotMatch(pythonSays(["scripts/validate.py"], dir), /companies|people|interactions|follow-ups/);
    assert.match(pythonSays(["scripts/crm.py", "show", "Trattoria Roma"], dir), /Gina Rossi/);
    // Saved again on top of what somebody else has left, it takes the ids of that moment.
    const { ids, ops } = call("Osteria Blu", "");
    apply(dir, ops.slice(0, 1));
    const first = ids.company_id;
    apply(dir, ops.slice(0, 1));
    assert.equal(ids.company_id, first, "the company that is already there is used, and not added twice");
    apply(dir, c.undo);
    assert.doesNotMatch(text("crm/companies.csv", dir), /Trattoria Roma/);
    assert.doesNotMatch(text("crm/people.csv", dir), /Gina Rossi/);
  }));

test("what each way of talking proposes", () => {
  assert.equal(directionFor("call"), "both");
  assert.equal(directionFor("visit"), "both");
  assert.equal(directionFor("email"), "", "who wrote is not guessed");
  assert.deepEqual(directionsOf("meeting"), []);
  assert.equal(proposalFor("call", "both", "2027-03-16").what, "", "after talking, only the person knows");
  assert.deepEqual(proposalFor("email", "out", "2027-03-16"), { what: "Remind them once if there is no answer", due: "2027-03-19", waiting: true });
  assert.equal(proposalFor("call", "out", "2027-03-19").due, "2027-03-22", "a call that nobody answered is for the next working day");
  assert.equal(kindFor("Send a quote", "call"), "deal");
  assert.equal(kindFor("Send them what we agreed", "call"), "email");
  assert.equal(kindFor("Ring them again", "email"), "call");
});

onExample("an answer or a call closes what was waiting for it", () => {
  const f = (id: string) => crm.followUps.find((x) => x.followup_id === id)!;
  assert.ok(answers(f("F0015"), "call", "both", "2027-03-16"), "the call that was for today");
  assert.ok(!answers(f("F0015"), "call", "out", "2027-03-16"), "nobody answered, so it is still to do");
  assert.ok(!answers(f("F0015"), "email", "out", "2027-03-16"));
  assert.ok(!answers(f("F0032"), "call", "both", "2027-03-16"), "it is for later");
  const waiting = { status: "waiting", due: "2027-03-17", what: "Their answer", kind: "email" };
  assert.ok(answers(waiting, "whatsapp", "in", "2027-03-16"));
  assert.ok(!answers(waiting, "whatsapp", "out", "2027-03-16"));
});

onExample("a deal is left with the step that was written, and never with a reminder after talking", () => {
  const d = dealById(crm, "D0001")!;
  assert.deepEqual(dealAfter("both", null, "2027-03-16"), { their_move: "us" });
  assert.deepEqual(dealAfter("both", { what: "Send the invoice", due: "2027-03-17", waiting: false }, "2027-03-16"), { their_move: "us", next_step: "Send the invoice", next_date: "2027-03-17" });
  assert.equal(dealAfter("out", null, "2027-03-16").their_move, "them");
  const lead = { ...d, stage: "contacted", next_step: "", next_date: "" };
  const after = dealAfter("both", { what: "Visit them", due: "2027-03-20", waiting: false }, "2027-03-16");
  assert.equal(after.stage, undefined, "the stage changes only when somebody says so");
  assert.equal(proposedStage(lead, "both"), undefined, "the next stage asks for a next step");
  assert.equal(proposedStage({ ...lead, ...after }, "both")?.id, "discovery");
});
