import assert from "node:assert/strict";
import { test } from "node:test";
import { pageHref } from "../src/lib/text/address";
import { parseConfig, setConfig } from "../src/lib/brain/config";
import type { Crm } from "../src/lib/crm/crm";
import { parseRows } from "../src/lib/tables/csv";
import { opHeld, readMeeting, stateOf } from "../src/lib/meetings/meetings";
import { suggestionsOf } from "../src/lib/crm/suggestions";
import { text } from "./brain";

const DAY = "2027-03-16";
type Pipe = { id: string; name: string; stages: { id: string; name: string; needs?: string[] }[] };
const SETS = (JSON.parse(text("scripts/data/stages.json")) as { pipelines: Pipe[] }[]).flatMap((s) => s.pipelines);
const deals = "deal_id,company_id,name,stage,value_eur,owner,their_move,next_step,next_date,decision_maker,lost_reason,opened\n";
const world = (stages: unknown[], log: string, over: Record<string, string> = {}, meetings: [string, string][] = []): { crm: Crm; deals: string } => {
  setConfig(parseConfig(JSON.stringify({ company: "Acme", today: DAY, people: [{ id: "ana", name: "Ana" }], stages })));
  const d: Record<string, string> = { deal_id: "D0001", company_id: "C0001", name: "Chairs", stage: (stages[0] as { id: string }).id, value_eur: "900", owner: "ana", their_move: "us", next_step: "Ring", next_date: "2027-03-20", decision_maker: "Lee", lost_reason: "", opened: "2027-03-01", ...over };
  const table = `${deals}${deals.trim().split(",").map((c) => d[c]).join(",")}\n`;
  const crm = {
    companies: [{ company_id: "C0001", name: "Lee Grill", aliases: "" }], people: [{ person_id: "P0001", name: "Lee", aliases: "", company_id: "C0001" }], followUps: [], comments: [],
    interactions: parseRows(`interaction_id,date,company_id,person_id,channel,direction,summary,by\n${log}`), deals: parseRows(table), meetings: meetings.map(([p, t]) => readMeeting(p, t)),
  } as unknown as Crm;
  return { crm, deals: table };
};
const past = (w: { crm: Crm }) => suggestionsOf(w.crm, "ana", DAY).find((s) => s.key.startsWith("mismatch:first:"));

test("a deal in the first stage with an answer moves to the next one with one click, with any stages", () => {
  assert.ok(SETS.length > 2);
  for (const set of SETS) {
    const w = world(set.stages, "I0001,2027-03-10,C0001,P0001,email,in,Yes. Call me,ana\n");
    const s = past(w)!;
    assert.ok(s, set.id);
    assert.match(s.title, new RegExp(`still in ${set.stages[0].name}`));
    assert.equal(s.fixes![0].t, `Move to ${set.stages[1].name}`);
    const after = s.fixes![0].ops[0].apply(w.deals)!;
    assert.equal(parseRows(after)[0].stage, set.stages[1].id);
    assert.equal(s.fixes![0].undo![0].apply(after), w.deals, "and it can be undone");
  }
});

test("a customer writes every week, and that does not start a renewal", () => {
  const w = world(SETS.find((p) => p.id === "expansion")!.stages, "I0001,2027-03-10,C0001,P0001,email,in,The box came,ana\n");
  assert.ok(past(w), "somebody who has bought nothing here yet");
  w.crm.deals.push({ ...w.crm.deals[0], deal_id: "D0002", stage: "renewed" });
  assert.equal(past({ crm: { ...w.crm } }), undefined);
});

test("a meeting with them counts, and what does not prove anything does not", () => {
  const { stages } = SETS[0];
  const record = "# With Lee Grill\n\nC0001, Lee.\n\n## What was said\n\n";
  assert.match(past(world(stages, "", {}, [["meetings/2027-03-11-lee-grill.md", `${record}They want six.\n`]]))!.title, /you have already met/);
  assert.equal(past(world(stages, "", {}, [["meetings/2027-03-11-lee-grill.md", `${record}It did not take place (ana, 2027-03-12).\n`]])), undefined);
  assert.equal(past(world(stages, "", {}, [["meetings/2027-03-11-monday.md", `# Monday\n\nC0001 and C0002.\n\n## What was said\n\nA round of all.\n`]])), undefined, "a meeting that names many is not one with them");
  assert.equal(past(world(stages, "I0001,2027-03-10,C0001,P0001,email,out,Hello,ana\n")), undefined, "we wrote and they did not answer");
  assert.equal(past(world(stages, "I0001,2027-03-01,C0001,P0001,event,both,We met at the fair,ana\n")), undefined, "what opened the deal is not an answer to it");
});

test("if the next stage needs something, it says what and does not offer a click that would be refused", () => {
  const stages = [{ id: "a", name: "New" }, { id: "b", name: "Talking", needs: ["decision_maker"] }, { id: "w", name: "Won", result: "won" }];
  const s = past(world(stages, "I0001,2027-03-10,C0001,P0001,email,in,Yes,ana\n", { decision_maker: "" }))!;
  assert.equal(s.fixes, undefined);
  assert.match(s.why, /To move it to Talking it needs who decides/);
  assert.equal(past(world([stages[0], stages[2]], "I0001,2027-03-10,C0001,P0001,email,in,Yes,ana\n")), undefined, "winning it is never a suggestion");
});

test("a meeting that needs no notes stops asking for them", () => {
  setConfig(parseConfig(JSON.stringify({ company: "Acme", today: DAY, people: [{ id: "ana", name: "Ana" }], stages: SETS[0].stages })));
  const path = "meetings/2027-03-11-lee-grill.md";
  const before = "---\ntitle: A coffee\nupdated: 2027-03-10\nsource: test\nstatus: live\n---\n\n# A coffee\n\n## Goal\n\nMeet\n\n## What was said\n";
  assert.equal(stateOf(readMeeting(path, before), DAY), "no-notes");
  const after = readMeeting(path, opHeld(path, "ana").apply(before)!);
  assert.equal(stateOf(after, DAY), "held");
  assert.equal(after.off, false);
});

test("a page in a field opens, and any other text stays a text", () => {
  assert.equal(pageHref("https://www.linkedin.com/in/example"), "https://www.linkedin.com/in/example");
  assert.equal(pageHref("linkedin.com/in/example"), "https://linkedin.com/in/example");
  for (const v of ["javascript:alert(1)//a.b/", "Red", "3.5", "a and b", "https://", "data:text/html,x"]) assert.equal(pageHref(v), undefined, v);
});
