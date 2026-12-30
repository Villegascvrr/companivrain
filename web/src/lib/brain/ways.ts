import { config, member, memberName, team } from "./config";
import type { Row } from "../tables/csv";
import { isDate, today } from "../text/dates";
import { opNewDecision } from "../docs/decide";
import { FOLLOW_UPS, oneLine, opAdd, opBatch, opEdit, opRemoveNew, WAYS } from "../tables/tables";
import { clean } from "../crm/followUps";
import { parseDecisions } from "../docs/learnings";
import { tokens } from "../crm/names";
import { Conflict, type Op } from "../github/saver";

// How things are done here: one row of playbooks/ways.csv for each thing that somebody changed. scripts/ways.py finds where the old way
// is written and brings each one out when it is needed. Here they are read, answered and changed. What both work out, such as
// who has the last word, is compared in tests/ways.test.ts.

export const HOW_WE_WORK = "context/how-we-work.md";
export const NOT_YET = "not yet"; // changed here, and nobody has looked for the other places
export const split = (v: string | undefined) => (v ?? "").split(";").map((x) => x.trim()).filter(Boolean);
const SMALL = new Set("the and for with this that from have has was are our you your what when who how a an of to in on at is it be we do not only also goes does into anything".split(" "));

const stem = (w: string) => {
  const s = w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w;
  return s.length > 4 && /[ey]$/.test(s) ? s.slice(0, -1) : s;
};
const isWord = (asked: string, word: string) => {
  const s = stem(asked);
  return word === asked || word === `${asked}s` || (s.length > 3 && word.startsWith(s) && word.length - s.length < 4);
};

// ---------- Who it is for ----------
export const isOne = (f: string) => /^[CP]\d+$/.test(f);
export const isCustomer = (w: Row) => split(w.for).some(isOne);
export const teams = () => [...new Set(config().people.flatMap((p) => split(p.team)))];
export const scopeName = (w: Row, nameOf: (id: string) => string) => {
  const all = split(w.for).filter((f) => f !== "all");
  return all.length ? all.map((f) => (isOne(f) ? nameOf(f) : member(f) ? memberName(f) : f)).join(" and ") : "";
};
// The people that a way is for, of the ones who work here.
export const reaches = (w: Row) => {
  const to = split(w.for).filter((f) => !isOne(f));
  return team().filter((p) => !to.length || to.includes("all") || to.includes(p.id) || split(p.team).some((t) => to.some((f) => tokens(f).join(" ") === tokens(t).join(" "))));
};

// ---------- Who decides ----------
export type Subject = { what: string; who: string[]; all: boolean; limit: string };
// The table "Who decides what" of context/how-we-work.md.
export const subjectsOf = (text: string): Subject[] => {
  const out: Subject[] = [];
  let inside = false;
  for (const l of text.split("\n")) {
    const cells = l.trim().startsWith("|") ? l.trim().replace(/^\|+|\|+$/g, "").split("|").map((c) => c.trim()) : [];
    if (cells.length < 2) inside = false;
    else if (cells[0].toLowerCase() === "what" && cells[1].toLowerCase() === "who") inside = true;
    else if (inside && !/^:?-+:?$/.test(cells[0])) {
      const words = tokens(cells[1]);
      const who = team().filter((p) => words.includes(tokens(p.id).join("")) || words.includes(tokens(p.name)[0])).map((p) => p.id);
      if (who.length) out.push({ what: cells[0], who, all: ["and", "both", "together", "all"].some((x) => words.includes(x)), limit: cells[2] ?? "" });
    }
  }
  return out;
};
export const decides = (w: Row, subjects: Subject[]): Subject | undefined => {
  const page = (w.page ?? "").split("/").at(-1)!.split(".")[0];
  const near = tokens(`${w.when} ${page}`);
  const far = tokens(w.rule);
  return subjects.find((s) => {
    const words = tokens(s.what).filter((t) => t.length > 3 && !SMALL.has(t));
    return words.some((t) => near.some((x) => isWord(t, x))) || words.filter((t) => far.some((x) => isWord(t, x))).length > 1;
  });
};
// Whose yes is still missing. When nobody else has to say it and it waits, it is for whoever said it to confirm.
export const waitsFor = (w: Row, rows: Row[], subjects: Subject[]): string[] => {
  const missing = missingYes(w, rows, subjects);
  return missing.length || w.status !== "waiting" || w.decided_by ? missing : [w.by];
};
const missingYes = (w: Row, rows: Row[], subjects: Subject[]): string[] => {
  const given = [w.by, ...split(w.decided_by)];
  const s = decides(w, subjects);
  if (s) return s.all ? s.who.filter((p) => !given.includes(p)) : s.who.some((p) => given.includes(p)) ? [] : s.who;
  const old = split(w.replaces);
  const against = new Set([...rows.filter((r) => old.includes(r.way_id)).map((r) => r.by), ...[...(w.replaces ?? "").matchAll(/@(\w+)/g)].map((m) => m[1])]);
  return [...against].filter((p) => !given.includes(p) && team().some((x) => x.id === p)).sort();
};

// ---------- Reading ----------
export const oldWay = (w: Row, rows: Row[]) => split(w.replaces).map((r) => (rows.find((x) => x.way_id === r)?.rule ?? r.replace(/\s*@\w+/g, "")).trim().replace(/\.$/, "")).filter(Boolean).join("; ");
export type Met = { who: string; first: string; last: string };
export const metBy = (w: Row, seen: Row[]): Met[] => seen.filter((s) => s.way_id === w.way_id).map((s) => ({ who: s.who, first: s.first, last: s.last }));
export const holds = (w: Row) => w.status === "live";

// ---------- Changing ----------
export type NewWay = { rule: string; why: string; for: string; when: string; page: string };
export const wrongWay = (v: NewWay, exists: (path: string) => boolean): string | null => {
  if (!v.rule.trim()) return "Say what is done from now on, in one sentence.";
  if (isOne(v.for) || v.for === "all" || member(v.for) || teams().includes(v.for)) {
    if (!isOne(v.for) && !split(v.when).length) return "Say when it is needed. Without those words nobody would ever see it.";
    return v.page && !exists(v.page.split("#")[0]) ? `${v.page} does not exist. Choose a page of the list, or leave it empty.` : null;
  }
  return "Say who it is for.";
};
const cellsOf = (v: NewWay) => ({ rule: oneLine(v.rule), why: oneLine(v.why), for: v.for || "all", when: isOne(v.for) ? "" : split(v.when).join("; "), page: v.page.trim() });
export type Change = { ops: Op[]; undo: Op[]; status: "live" | "waiting"; wait: string[] };

// It holds from now on: what it replaces stops, and decisions.md says why. A way for one customer or for one person is not a
// decision of the company.
const hold = (w: Row, rows: Row[], me: string, decisions: string | null): { ops: Op[]; undo: Op[] } => {
  const old = rows.filter((r) => split(w.replaces).includes(r.way_id) && r.status === "live").map((r) => ({ before: r, changes: { status: "replaced" } }));
  const ops: Op[] = old.length ? [opBatch(WAYS, old, `${old[0].before.way_id} does not hold any more`)] : [];
  const undo: Op[] = old.length ? [opBatch(WAYS, old.map(({ before }) => ({ before: { ...before, status: "replaced" }, changes: { status: "live" } })), `${old[0].before.way_id} holds again`)] : [];
  if (decisions !== null && !isCustomer(w) && w.for !== w.by) {
    const was = oldWay(w, rows);
    const same = (a: string, b: string) => tokens(a).join(" ") === tokens(b).join(" ");
    const heading = parseDecisions(decisions).find((d) => split(was).some((r) => same(d.title, r)));
    const at = heading && decisions.split("\n").find((l) => l.startsWith(`## ${heading.date}`) && l.includes(heading.title));
    const why = [w.why && `${w.why.replace(/\.$/, "")}.`, was && !at && `Before: ${was}.`, w.page && `Written in ${w.page}.`].filter(Boolean).join(" ") || "Nobody wrote the reason";
    const d = opNewDecision({ date: w.date, title: w.rule, who: [...new Set([w.by, ...split(w.decided_by)])].join(", "), why, replaces: at ? at.slice(3).trim() : "" }, me);
    ops.push(d.add);
    undo.push(d.undo);
  }
  return { ops, undo };
};

// `was` is the way that it takes the place of. With the same sentence and the same people, only its row is corrected.
export const changeWay = (v: NewWay, was: Row | null, rows: Row[], me: string, subjects: Subject[], decisions: string | null, nextRef: string): Change => {
  const cells = cellsOf(v);
  if (was && cells.rule === was.rule && cells.for === (was.for || "all")) {
    const before = Object.fromEntries(Object.keys(cells).map((k) => [k, was[k] ?? ""]));
    return { ops: [opEdit(WAYS, was, cells, `edit ${was.way_id}`)], undo: [opEdit(WAYS, { ...was, ...cells }, before, `undo edit ${was.way_id}`)], status: "live", wait: [] };
  }
  const row: Row = { date: today(), by: me, words: cells.rule, replaces: was?.way_id ?? "", old: "", changed: was ? NOT_YET : "", decided_by: "", status: "live", ...cells };
  const wait = waitsFor(row, rows, subjects);
  row.status = wait.length ? "waiting" : "live";
  if (wait.length) row.changed = "";
  const add = opAdd(WAYS, row, `"${row.rule.slice(0, 50)}"`, (now) => {
    if (now.some((r) => r.way_id === nextRef)) throw new Conflict("Somebody has just added another one. Save it again.");
    if (now.some((r) => (r.status === "live" || r.status === "waiting") && r.rule === row.rule && (r.for || "all") === row.for)) throw new Conflict("That is already how it is done, or it is waiting for an answer.");
  });
  const undoAdd = opRemoveNew(WAYS, row, `take back "${row.rule.slice(0, 50)}"`);
  if (wait.length) {
    const asks = wait.map((owner) => clean({ due: today(), owner, company_id: "", what: `${member(me)?.name ?? me} wants this from now on: "${row.rule.replace(/\.$/, "")}".${was ? ` Today it is "${was.rule.replace(/\.$/, "")}".` : ""} Yes or no? (${nextRef})`, kind: "admin", status: "open", source: `from ${me}` }));
    return { ops: [add, ...asks.map((a) => opAdd(FOLLOW_UPS, a, `ask ${memberName(a.owner)}`))], undo: [undoAdd, ...asks.map((a) => opRemoveNew(FOLLOW_UPS, a, `take back the question to ${memberName(a.owner)}`))], status: "waiting", wait };
  }
  const h = hold({ ...row, way_id: nextRef }, rows, me, decisions);
  return { ops: [add, ...h.ops], undo: [undoAdd, ...h.undo], status: "live", wait: [] };
};

// The answer of whoever decides.
export const settleWay = (w: Row, yes: boolean, why: string, me: string, rows: Row[], followUps: Row[], subjects: Subject[], decisions: string | null): Change => {
  const next: Row = { ...w, decided_by: [...split(w.decided_by), me].join("; ") };
  if (yes) {
    next.status = waitsFor(next, rows, subjects).length ? "waiting" : "live";
    if (next.status === "live") Object.assign(next, { date: today(), changed: w.changed || (w.replaces ? NOT_YET : "") });
  } else Object.assign(next, { status: "dropped", why: oneLine(`${w.why} No, ${member(me)?.name ?? me}: ${why.trim() || "no reason given"}`) });
  const cells = Object.fromEntries(["decided_by", "status", "date", "changed", "why"].filter((k) => next[k] !== (w[k] ?? "")).map((k) => [k, next[k]]));
  const back = Object.fromEntries(Object.keys(cells).map((k) => [k, w[k] ?? ""]));
  const asked = followUps.filter((f) => f.status === "open" && f.what.includes(`(${w.way_id})`) && (!yes || f.owner === me)).map((f) => ({ before: f, changes: { status: "done" } }));
  const h = yes && next.status === "live" ? hold(next, rows, me, decisions) : { ops: [], undo: [] };
  return {
    ops: [opEdit(WAYS, w, cells, `${yes ? "yes" : "no"} to ${w.way_id}`), ...(asked.length ? [opBatch(FOLLOW_UPS, asked, "answered")] : []), ...h.ops],
    undo: [opEdit(WAYS, next, back, `take back the answer to ${w.way_id}`), ...(asked.length ? [opBatch(FOLLOW_UPS, asked.map(({ before }) => ({ before: { ...before, status: "done" }, changes: { status: "open" } })), "ask again")] : []), ...h.undo],
    status: next.status === "live" ? "live" : "waiting",
    wait: next.status === "waiting" ? waitsFor(next, rows, subjects) : [],
  };
};

export const dropWay = (w: Row, why: string, me: string): Change => {
  const cells = { status: "dropped", why: oneLine(`${w.why} Dropped by ${member(me)?.name ?? me} on ${today()}: ${why.trim() || "no reason given"}`) };
  return { ops: [opEdit(WAYS, w, cells, `${w.way_id} does not hold any more`)], undo: [opEdit(WAYS, { ...w, ...cells }, { status: w.status, why: w.why }, `${w.way_id} holds again`)], status: "live", wait: [] };
};

// What to paste to the agent, that finds the places where the old way is written.
export const restOfWay = (w: Row, rows: Row[]) =>
  `${memberName(split(w.decided_by).at(-1) ?? w.by)} changed how something is done, in the app (${w.way_id}). From now on: "${w.rule}".${oldWay(w, rows) ? ` Before: "${oldWay(w, rows)}".` : ""} Use the skill correct, from step 3: find every place where the old way is still written, change them, and tell me what already went out with it.`;
export const newestFirst = (rows: Row[]) => [...rows].sort((a, b) => (isDate(b.date) ? b.date : "").localeCompare(a.date) || b.way_id.localeCompare(a.way_id));
