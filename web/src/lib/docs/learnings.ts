import { type Check, checksOf } from "../tables/checks";
import type { Crm } from "../crm/crm";
import type { Row } from "../tables/csv";
import { addDays, today } from "../text/dates";
import { fromHeading, plainText, splitFront } from "./docs";
import { opAdd, DECISIONS, oneLine, opEdit } from "../tables/tables";
import type { Op } from "../github/saver";
import { opNewFollowUp } from "../crm/followUps";

// What the company has learned (context/lessons.md), what it has decided (decisions.md), what does not add up in the
// tables, and what to do about it. Everything is read from the brain. A proposal is approved or rejected by a person, and
// the answer is a row in crm/proposals.csv, where the agent also leaves the changes that it proposes (scripts/proposals.py).

export const LESSONS_PATH = "context/lessons.md";
export const DECISIONS_PATH = "decisions.md";
export const GOALS_PATH = "goals.md";
export const CHANGES_PATH = "playbooks/changes.md"; // changes in how we sell that the skill what-works proposes

type Section = { heading: string; body: string };
const sections = (text: string): Section[] =>
  splitFront(text).body.split(/^##\s+/m).slice(1).map((s) => {
    const [heading, ...rest] = s.split("\n");
    return { heading: heading.trim(), body: rest.join("\n").trim() };
  });

export type Lesson = { n: string; title: string; story: string; rule: string };
export const parseLessons = (text: string): Lesson[] =>
  sections(text).flatMap(({ heading, body }) => {
    const m = heading.match(/^(\d+)\.\s*(.+)$/);
    if (!m) return [];
    // The rule is the last thing in bold.
    const bold = [...body.matchAll(/\*\*([\s\S]+?)\*\*/g)].pop();
    return [{ n: m[1], title: m[2], rule: bold?.[1].replace(/\s+/g, " ") ?? "", story: (bold ? body.slice(0, bold.index) : body).trim() }];
  });

export type Decision = { date: string; title: string; who: string; body: string; reversed: boolean };
export const parseDecisions = (text: string): Decision[] =>
  sections(text).flatMap(({ heading, body }) => {
    const m = heading.match(/^(\d{4}-\d{2}-\d{2})[.:]?\s*(.+)$/);
    if (!m) return [];
    const who = body.match(/\*\*Who:\*\*\s*([^\n]*?)(?=\s*\*\*|\n|$)/)?.[1] ?? "";
    return [{ date: m[1], title: fromHeading(m[2]), who: plainText(who).replace(/\.$/, ""), body, reversed: /\*\*(reversed|replaced)/i.test(body) }];
  });

export type Proposal = { id: string; kind: string; title: string; why: string; company_id: string; about: string; task: string; owner: string };
const TASK: Record<string, (c: Check) => Pick<Proposal, "title" | "task">> = {
  quiet: () => ({ title: "Write once more, or close it", task: "No news for too long. Write once more or close the deal" }),
  late: () => ({ title: "Do the step or give it a new day", task: "The next step is late. Do it or give it a new day" }),
  draft: () => ({ title: "Send the message or discard it", task: "A message has been waiting too long. Send it or discard it" }),
  move: () => ({ title: "Answer them", task: "They spoke last. Answer them" }),
  "no date": () => ({ title: "Give it a next step with a day", task: "The deal has no next step. Decide it" }),
  missing: () => ({ title: "Find out what is missing", task: "The deal has gaps for its stage. Find them out" }),
  "no contact": () => ({ title: "Note the contact, or move it back", task: "The deal has moved with no contact on record. Note it" }),
  stage: () => ({ title: "Put it in one of the stages", task: "Its stage is not there any more. Put the deal in another one" }),
  owner: () => ({ title: "Give it to somebody else", task: "Its owner has left. Decide who takes the deal" }),
  repeated: () => ({ title: "Keep one of them", task: "It is there twice. Decide which one stays" }),
  fact: () => ({ title: "Say which one is true", task: "Two sources disagree. Ask, and say which one is true" }),
  fit: () => ({ title: "Look at its tier again", task: "The tier in the table and the evidence do not agree. Decide which one stays" }),
};
// A check that nobody has given words to yet is still shown.
const ANY: (typeof TASK)[string] = (c) => ({ title: "Look at it", task: c.text });
// The rows under "## Proposed": id, the change, what we saw, evidence, where it would go.
export const changesOf = (text: string): Proposal[] =>
  (sections(text).find((s) => /^proposed/i.test(s.heading))?.body.split("\n") ?? []).filter((l) => l.startsWith("|")).slice(2).flatMap((l) => {
    const [id, title, saw, , where] = l.replace(/^\||\|\s*$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/`/g, ""));
    return id && title ? [{ id: `change-${id}`, title, why: `This change: ${saw}`, company_id: "", about: CHANGES_PATH, task: `Write the change "${title}" where it belongs${where ? `, in ${where}` : ""}, with the skill correct`, owner: "", kind: "admin" }] : [];
  });
export const proposalsOf = (crm: Crm, day: string, changes?: string | null): Proposal[] =>
  [...changesOf(changes ?? ""), ...checksOf(crm, day).map((c) => {
    const deal = crm.deals.find((d) => d.deal_id === c.id) ?? crm.deals.find((d) => d.company_id === c.company_id);
    return { kind: c.kind, id: `${c.kind.replace(/\s/g, "-")}-${c.id}`, why: c.text, about: c.id, company_id: c.company_id, owner: deal?.owner ?? "", ...(TASK[c.kind] ?? ANY)(c) };
  })];

// The last answer to each proposal. It stands until something new happens: a contact with that company after it, or a next
// step with a later day. scripts/proposals.py does the same, and tests/checks.test.ts compares both.
const RENEWS = ["quiet", "move", "late", "no date", "missing", "no contact", "fact", "fit"];
export const answersTo = (rows: Row[]) => new Map(rows.filter((r) => r.action !== CHANGE).map((r) => [r.action, r]));
export const notAnswered = (proposals: Proposal[], rows: Row[], crm: Crm): Proposal[] => {
  const answers = answersTo(rows);
  const last = new Map<string, string>();
  for (const i of crm.interactions) if (i.direction !== "draft" && i.date > (last.get(i.company_id) ?? "")) last.set(i.company_id, i.date);
  return proposals.filter((p) => {
    const answer = answers.get(p.id);
    if (!answer) return true;
    const next = crm.deals.find((d) => d.deal_id === p.about)?.next_date ?? "";
    return (RENEWS.includes(p.kind) && (last.get(p.company_id) ?? "") > answer.date) || (p.kind === "late" && next > answer.date);
  });
};

// The changes in how we work that the agent proposes, and the answer to one. It makes the change when it finds the yes.
const CHANGE = "change";
export const changesIn = (rows: Row[]) => rows.filter((r) => r.action === CHANGE);
export const opAnswerChange = (row: Row, decision: "approved" | "rejected", by: string, note = ""): Op =>
  opEdit(DECISIONS, row, { decision, by, note: oneLine(note), answered: today() }, `${decision === "approved" ? "approve" : "reject"} ${row.proposal_id}: ${row.title}`);
export const opUnanswer = (row: Row, by: string, decision: "approved" | "rejected", note = ""): Op =>
  opEdit(DECISIONS, { ...row, decision, by, note: oneLine(note), answered: today() }, { decision: row.decision, by: row.by, note: row.note, answered: row.answered ?? "" }, `take back the answer to ${row.proposal_id}`);
// Approving leaves the task with an owner and a day. Rejecting only leaves the answer.
export const taskOf = (p: Proposal, by: string) => ({ due: addDays(today(), 1), owner: p.owner || by, company_id: p.company_id, what: p.task, kind: p.kind ?? "deal", status: "open", source: p.about });
export const opsOfAnswer = (p: Proposal, decision: "approved" | "rejected", by: string, note = ""): Op[] => [
  opAdd(DECISIONS, { date: today(), action: p.id, decision, by, note: oneLine(note) }, `${decision === "approved" ? "approve" : "reject"} ${p.id}`),
  ...(decision === "approved" ? [opNewFollowUp(taskOf(p, by))] : []),
];
