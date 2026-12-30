import { parseRows, type Row } from "../../lib/tables/csv";
import { asTable, idOf, serializeRow, splitRecords } from "../../lib/tables/csvRows";
import { today } from "../../lib/text/dates";
import { Conflict, type Op } from "../../lib/github/saver";
import { COMPANIES, FOLLOW_UPS, INTERACTIONS, opAdd, opBatch, opRemoveNew, PEOPLE, type RowChange, type Table, undoChanges } from "../../lib/tables/tables";
import {
  after, altered, ANSWERS, type Campaign, companyIdOf, DO_NOT_CONTACT, fingerprint, hasNext, inNumbers, lastSent, later, leaving, moreNotes, opRow, render, resultsOf, secondDue, sentBack, silence, stepOf, stoppedBy, tableOf, undoRow,
  whyStopped, type World,
} from "./campaigns";
import { sha256 } from "./sha256";

// What each action of a campaign writes, file by file, exactly as scripts/campaign.py does it. tests/campaigns.test.ts does
// the same thing with both and compares every file. A plan also says in words what it is going to write, so that a person can
// read it before.

export const SENT = "sent_id,queue_id,step,date,by,address,subject,text";
export const NEVER = "address,date,reason,source,until";
export type Plan = { ops: Op[]; undo: Op[]; says: { where: string; text: string }[] };

// ---------- Tables whose rows do not start with an id like C0001 ----------

// One text for each row, without its line break. A line break inside quotes does not end a row.
const recordsIn = (text: string) => {
  const out: string[] = [];
  let open = false;
  for (const line of text.replace(/\n$/, "").split("\n")) {
    if (open) out[out.length - 1] += `\n${line}`;
    else out.push(line);
    if ((line.match(/"/g)?.length ?? 0) % 2) open = !open;
  }
  return out;
};
const rowOf = (header: string, record: string): Row => parseRows(`${header}\n${record}`)[0] ?? {};
// Changes the row that starts with a key, adds it at the end, or takes it out with null. The others keep their exact bytes.
const change = (path: string, columns: string, find: string, label: string, to: (was: Row | null) => Row | null | undefined): Op => ({
  path,
  label,
  apply: (now) => {
    let [header, ...records] = recordsIn(asTable(now || `${columns}\n`));
    const key = header.split(",")[0];
    if (key !== columns.split(",")[0]) throw new Conflict(`The first column of ${path} is not ${columns.split(",")[0]}, so nothing can be written in it. Your agent can put it right.`);
    const at = records.findIndex((r) => (rowOf(header, r)[key] ?? "").toLowerCase() === find.toLowerCase());
    const was = at < 0 ? null : rowOf(header, records[at]);
    const row = to(was);
    if (row === undefined) return now || `${columns}\n`;
    if (row?.until && !header.split(",").includes("until")) {
      const all = parseRows([header, ...records].join("\n"));
      header += ",until";
      records = all.map((r) => serializeRow(header.split(","), r));
    }
    if (!row) records.splice(at, at < 0 ? 0 : 1);
    else if (at < 0) records.push(serializeRow(header.split(","), row));
    else records[at] = serializeRow(header.split(","), row);
    return `${[header, ...records].join("\n")}\n`;
  },
});

// ---------- Who we do not write to ----------

const opNever = (address: string, label: string, to: (was: Row | null) => Row | null | undefined) => change(DO_NOT_CONTACT, NEVER, address, label, to);
// Puts back the row as it was, or takes it out if there was none, as long as nobody has touched it since.
const backTo = (address: string, was: Row | null, now: Row): Op =>
  opNever(address, `undo ${address}`, (is) => {
    if (!is || Object.keys(now).some((k) => (is[k] ?? "") !== (now[k] ?? ""))) throw new Conflict("It cannot be undone, the row has changed since.");
    return was;
  });
export const isAddress = (v: string) => /^([^@\s]+@)?[^@\s]+\.[^@\s]+$/.test(v);
export const cleanAddress = (v: string) => v.trim().toLowerCase().replace(/^@+/, "");

export const neverPlan = (address: string, why: string, source: string, until: string, never: Map<string, Row>): Plan => {
  const was = never.get(address) ?? null;
  const row: Row = { address: was?.address ?? address, date: today(), reason: why, source, until };
  return {
    ops: [
      opNever(address, `do not write to ${address}`, (is) => {
        if (is && !is.until) throw new Conflict(`${address} is there since ${is.date}. ${is.reason}`);
        return { ...is, ...row };
      }),
    ],
    undo: [backTo(address, was, row)],
    says: [{ where: DO_NOT_CONTACT, text: `Nobody writes to ${address} ${until ? `until ${until}` : "again"}` }],
  };
};
// Nothing is deleted. The row says until when it was true, and why it stopped.
export const allowPlan = (was: Row, why: string, by: string): Plan => {
  const row = { ...was, until: today(), reason: `${was.reason.replace(/\.+$/, "")}. Taken off on ${today()} by ${by}. ${why}` };
  return {
    ops: [
      opNever(was.address, `${was.address} is off the list`, (is) => {
        if (!is || is.reason !== was.reason) throw new Conflict("Somebody has changed that row. Look at it again.");
        return row;
      }),
    ],
    undo: [backTo(was.address, was, row)],
    says: [],
  };
};

// ---------- It went out ----------

const byMail = (row: Row) => ({ sent_id: `${row.queue_id}-${stepOf(row)}`, queue_id: row.queue_id, step: String(stepOf(row)) });
const loose = (t: Table, label: string, row: () => Row): Op => ({ path: t.path, label, apply: (text) => opAdd(t, row(), label).apply(text) });
const looseUndo = (t: Table, label: string, row: () => Row): Op => ({ path: t.path, label, apply: (text) => opRemoveNew(t, row(), label).apply(text) });

export const sentPlan = (c: Campaign, row: Row, date: string): Plan => {
  if (row.status !== "approved") throw new Conflict(`Nobody approved ${row.queue_id}, it is ${row.status}.`);
  if (altered(c, row)) throw new Conflict(`The text of ${row.queue_id} is not the one that was approved. It needs a new yes.`);
  if (date > today()) throw new Conflict("That day has not come yet.");
  const { subject, body } = render(c, row);
  const more = hasNext(c, row);
  const next = after(c, row, more ? c.wait : silence(), date);
  const label = `message ${stepOf(row)} to ${row.company} went out`;
  const kept: Row = { ...byMail(row), date, by: c.sender, address: row.email, subject, text: body };
  const changes = { status: "sent", sent_at: date, next_date: next };
  const log: Row = { date, company_id: row.company_id, person_id: row.person_id, channel: c.channel, direction: "out", summary: `Message ${stepOf(row)} of ${c.id}, ${row.queue_id}.`, by: c.sender };
  const path = `${c.folder}/sent.csv`;
  const known = !!row.company_id;
  return {
    ops: [opRow(c, row, changes, label), change(path, SENT, kept.sent_id, label, () => kept), ...(known ? [opAdd(INTERACTIONS, log, label)] : [])],
    undo: [undoRow(c, row, changes, `undo. ${label}`), change(path, SENT, kept.sent_id, `undo. ${label}`, () => null), ...(known ? [opRemoveNew(INTERACTIONS, log, `undo. ${label}`)] : [])],
    says: [
      { where: "queue.csv", text: more ? `The second message is for ${next}, if they say nothing` : `It was the last one. We let them go on ${next}` },
      { where: "sent.csv", text: "The text, word for word as it went out" },
      ...(known ? [{ where: "crm/interactions.csv", text: "One more contact with them" }] : []),
    ],
  };
};

// ---------- What came back ----------

export type Answer = { outcome: string; said: string; date: string; again?: string };
export const OUTCOMES = [...ANSWERS, "auto-reply"];
const ASKED = ["Answer ", "Write to ", "Find who decides at "]; // how the follow-ups that come from an answer begin
// The follow-ups that an earlier answer of the same row left. The new answer takes their place.
export const leftOpen = (row: Row, followUps: Row[]) => {
  const logs = new Set(row.notes.match(/\bI\d{4,}\b/g) ?? []);
  return followUps.filter((f) => (f.status === "open" || f.status === "waiting") && logs.has(f.source) && ASKED.some((a) => f.what.startsWith(a)));
};
// Every message that this person got from us, of any campaign, the oldest first.
export const history = (c: Campaign, row: Row, world: World): { date: string; text: string; by: string }[] => {
  const email = row.email.toLowerCase();
  const found = world.gone.filter(([id, s]) => (id === c.id && s.queue_id === row.queue_id) || (email && s.address.toLowerCase() === email));
  const out = found.map(([id, s]) => ({ date: s.date, text: `Message ${s.step} of ${id}, ${s.queue_id}.`, by: s.by }));
  if (row.sent_at && !found.some(([, s]) => s.queue_id === row.queue_id)) out.push({ date: row.sent_at, text: `Message ${lastSent(row)} of ${c.id}, ${row.queue_id}.`, by: c.sender });
  return out.sort((a, b) => a.date.localeCompare(b.date));
};

const written = (record: string | undefined) => idOf(record ?? "");
// One word for the last id that a table gave.
const adding = (t: Table, label: string, rows: () => Row[], got: (id: string) => void): Op => ({
  path: t.path,
  label,
  apply: (text) => {
    const out = rows().reduce<string | null>((now, r) => opAdd(t, r, label).apply(now), text) ?? "";
    got(written(splitRecords(out).records.at(-1)));
    return out;
  },
});

export const answerPlan = (c: Campaign, row: Row, world: World, a: Answer): Plan => {
  if (!row.sent_at) throw new Conflict(`We never wrote to ${row.company}, so this is not an answer to it.`);
  const said = a.said.trim().replace(/\s*\n\s*/g, " / ");
  // What they answered that day, if it is here already.
  const noted = row.notes.match(new RegExp(`${a.date}, (I\\d{4,})\\b`))?.[1];
  if ((noted && row.outcome === a.outcome) || (a.outcome === "auto-reply" && row.notes.includes(`${a.date}, automatic reply. ${said}`)))
    throw new Conflict(`The answer of ${row.company} on ${a.date} is here already${noted ? ` (${noted})` : ""}. If they wrote again, note it as a contact in the page of the company.`);
  if (a.outcome === "auto-reply") {
    // A machine answered. Nobody has read anything, so the row goes on.
    const back = a.again || after(c, row, c.wait);
    const label = `automatic reply of ${row.company}`;
    const changes = { outcome: "auto-reply", next_date: back, notes: moreNotes(row, `${a.date}, automatic reply. ${said}`) };
    return { ops: [opRow(c, row, changes, label)], undo: [undoRow(c, row, changes, `undo. ${label}`)], says: [{ where: "queue.csv", text: `Nobody has read it, so the row goes on. Next look on ${back}` }] };
  }
  const label = `${row.company} answered, ${a.outcome}`;
  const undoing = `undo. ${label}`;
  const says: Plan["says"] = [];
  const ops: Op[] = [];
  const undo: Op[] = [];
  let cid = companyIdOf(world, row);
  let pid = row.person_id || (row.email && world.crm.people.find((p) => p.email.toLowerCase() === row.email.toLowerCase())?.person_id) || "";
  // The same words with another kind of answer: the kind was wrong, and they did not speak twice.
  const repeated = !!noted && world.crm.interactions.some((i) => i.interaction_id === noted && i.summary === said);
  let log = repeated ? noted! : "";

  if (!cid) {
    const company: Row = { name: row.company, type: c.meta.type ?? "", country: c.places.get(row.segment)?.[0] ?? "", source: `${c.folder}, ${row.queue_id}`, notes: `${row.evidence.replace(/\.+$/, "")}. Fit not judged yet` };
    ops.push(adding(COMPANIES, label, () => [company], (id) => (cid = id)));
    undo.unshift(looseUndo(COMPANIES, undoing, () => company));
    says.push({ where: "crm/companies.csv", text: `${row.company} enters the CRM. Its fit is for somebody to judge` });
  }
  if (!pid && row.name) {
    const person = (): Row => ({ name: row.name, company_id: cid, email: row.email, prefers: `${c.channel}, in ${row.language}` });
    ops.push(adding(PEOPLE, label, () => [person()], (id) => (pid = id)));
    undo.unshift(looseUndo(PEOPLE, undoing, person));
    says.push({ where: "crm/people.csv", text: `${row.name} enters with ${row.company}` });
  }
  const knownContacts = new Set(world.crm.interactions.filter((i) => i.company_id === cid).map((i) => `${i.date} ${i.summary}`));
  const before = row.company_id ? [] : history(c, row, world).filter((h) => !cid || !knownContacts.has(`${h.date} ${h.text}`));
  const contacts = (): Row[] => [
    ...before.map((h) => ({ date: h.date, company_id: cid, person_id: pid, channel: c.channel, direction: "out", summary: h.text, by: h.by })),
    { date: a.date, company_id: cid, person_id: pid, channel: c.channel, direction: "in", summary: said, by: c.sender },
  ];
  if (repeated) says.push({ where: "queue.csv", text: `The contact stays as it is (${noted}). Only the kind of answer changes` });
  else {
    ops.push(adding(INTERACTIONS, label, contacts, (id) => (log = id)));
    undo.unshift({ path: INTERACTIONS.path, label: undoing, apply: (text) => contacts().reverse().reduce<string | null>((now, r) => opRemoveNew(INTERACTIONS, r, undoing).apply(now), text) ?? "" });
    says.push({ where: "crm/interactions.csv", text: before.length ? `What they said, and the ${before.length === 1 ? "message" : `${before.length} messages`} they had from us` : "What they said" });
  }

  const changes = (): Row => ({
    ...(row.status === "approved" ? { step: String(lastSent(row)) } : {}),
    company_id: cid, person_id: pid, status: "replied", outcome: a.outcome, next_date: "", notes: repeated ? row.notes : moreNotes(row, `${a.date}, ${log}`),
  });
  ops.push({ path: c.queue, label, apply: (text) => opRow(c, row, changes(), label).apply(text) });
  undo.push({ path: c.queue, label: undoing, apply: (text) => undoRow(c, row, changes(), undoing).apply(text) });
  says.push({ where: "queue.csv", text: "No more messages of this campaign for them" });

  const old = leftOpen(row, world.crm.followUps);
  const drop: RowChange[] = old.map((f) => ({ before: f, changes: { status: "dropped" } }));
  if (a.outcome === "no") {
    const email = row.email.toLowerCase();
    const was = world.never.get(email) ?? null;
    if (email && (!was || was.until)) {
      const never = (): Row => ({ address: was?.address ?? email, date: a.date, reason: `Said no. ${said}`, source: log, until: "" });
      ops.push(opNever(email, label, (is) => (is && !is.until ? undefined : { ...is, ...never() })));
      undo.push({ path: DO_NOT_CONTACT, label: undoing, apply: (text) => backTo(email, was, never()).apply(text) });
      says.push({ where: DO_NOT_CONTACT, text: `Nobody writes to ${email} again` });
    }
  } else {
    const [what, due] = {
      interested: [`Answer ${row.name} of ${row.company}, who is interested. ${said}`, today()],
      "not-now": [`Write to ${row.name} of ${row.company} again. They said: ${said}`, a.again || after(c, row, later())],
      "wrong-person": [`Find who decides at ${row.company}. ${said}`, after(c, row, 1)],
    }[a.outcome]!;
    const todo = (): Row => ({ due, owner: c.sender, company_id: cid, what, kind: c.channel, status: "open", source: log });
    ops.push(loose(FOLLOW_UPS, label, todo));
    undo.unshift(looseUndo(FOLLOW_UPS, undoing, todo));
    says.push({ where: "crm/follow-ups.csv", text: `${due === today() ? "For today" : `For ${due}`}: ${what}` });
  }
  if (drop.length) {
    ops.push(opBatch(FOLLOW_UPS, drop, label));
    undo.push(opBatch(FOLLOW_UPS, undoChanges(drop), undoing));
    says.push({ where: "crm/follow-ups.csv", text: `Dropped, because it was for the answer before this one: ${old.map((f) => f.what).join(" · ")}` });
  }
  if (a.outcome !== "no" && stoppedBy(world.never, row.email).some((s) => s.level === "block")) says.push({ where: DO_NOT_CONTACT, text: "They are still on this list. If the answer changes that, take them off by hand" });
  return { ops, undo, says };
};

export const bouncePlan = (c: Campaign, row: Row, world: World, why: string): Plan => {
  const label = `${row.company} bounced`;
  const changes = { status: "bounced", next_date: "", step: String(lastSent(row)), notes: moreNotes(row, why.replace(/\s+/g, " ").trim()) };
  const email = row.email.toLowerCase();
  const was = world.never.get(email) ?? null;
  const never: Row = { address: was?.address ?? email, date: today(), reason: "The address does not exist", source: `${c.folder}, ${row.queue_id}`, until: "" };
  const listed = !email || (!!was && !was.until);
  const count = whyStopped({ ...c, rows: c.rows.map((r) => (r === row ? { ...r, ...changes } : r)) });
  return {
    ops: [opRow(c, row, changes, label), ...(listed ? [] : [opNever(email, label, (is) => (is && !is.until ? undefined : { ...is, ...never }))])],
    undo: [undoRow(c, row, changes, `undo. ${label}`), ...(listed ? [] : [backTo(email, was, never)])],
    says: [
      { where: "queue.csv", text: "It counts as bounced, and not as somebody who said nothing" },
      ...(listed ? [] : [{ where: DO_NOT_CONTACT, text: `Nobody writes to ${email} again` }]),
      ...(count ? [{ where: "The campaign", text: `It stops by its own rule. ${count}` }] : []),
    ],
  };
};

// ---------- Taking back a yes, and sending a text back ----------

export const takenBack = (c: Campaign, row: Row): Row => {
  if (!row.sent_at) return { status: "proposed", approved_by: "", text_hash: "" };
  const step = stepOf(row) - 1;
  const went = c.gone.find((s) => s.sent_id === `${row.queue_id}-${step}`);
  return { status: "sent", step: String(step), text_hash: went ? sha256(`${went.subject}\n\n${went.text}`).slice(0, 12) : "" };
};
export const goingBack = (c: Campaign, row: Row, by: string, note: string): Row => {
  if (row.status !== "proposed" && row.status !== "approved" && !secondDue(c).includes(row)) throw new Conflict(`${row.queue_id} is ${row.status}, and nothing of it waits.`);
  const why = note.replace(/\s+/g, " ").trim();
  if (row.status !== "approved" && !why) throw new Conflict("Say what is wrong with it.");
  return { ...(row.status === "approved" ? takenBack(c, row) : {}), ...(why ? { text_hash: fingerprint(c, row), notes: moreNotes(row, `${today()}, sent back by ${by}. ${why}`) } : {}) };
};

// ---------- Correcting a row ----------

const ALWAYS = ["name", "greeting", "language", "segment", "variant", "reason", "evidence", "next_date"];
// After a message has gone, its company and its address are history.
export const editable = (row: Row): string[] => (!["proposed", "approved", "sent"].includes(row.status) ? [] : row.sent_at ? ALWAYS : ["company", "email", ...ALWAYS]);
// The cells that change. Another address is another person, so the yes does not go with it.
export const corrected = (c: Campaign, row: Row, values: Row): Row => {
  const out: Row = {};
  for (const [k, v] of Object.entries(values)) {
    const clean = v.split(/\s+/).filter(Boolean).join(" ");
    const now = k === "email" ? clean.toLowerCase() : clean;
    if (now !== row[k]) out[k] = now;
  }
  if (Object.keys(out).length && row.status === "approved" && "email" in out) return { ...out, ...takenBack(c, row) };
  if (Object.keys(out).length && sentBack(c, row)) out.text_hash = "";
  return out;
};

// ---------- The page of the campaign ----------

// Changes some lines of the header. The rest of the text keeps its bytes.
export const header = (text: string, values: Record<string, string>) => {
  const lines = text.split("\n");
  let end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end < 0) throw new Conflict("The page of the campaign has no header.");
  for (const [key, value] of Object.entries(values)) {
    const at = lines.findIndex((l, i) => i > 0 && i < end && l.split(":")[0].trim() === key);
    const line = `${key}: ${value}`.trimEnd();
    if (at < 0) lines.splice(end++, 0, line);
    else lines[at] = line;
  }
  return lines.join("\n");
};
const headerOf = (text: string) => {
  const lines = text.split("\n");
  return Object.fromEntries(lines.slice(1, lines.indexOf("---", 1)).filter((l) => l.includes(":")).map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim().replace(/^"+|"+$/g, "")]));
};
// Only the lines that change. A line that somebody else has changed since is not overwritten.
export const opHeader = (c: Campaign, values: Record<string, string>, label: string): Op => ({
  path: `${c.folder}/README.md`,
  label,
  apply: (text) => {
    if (text === null) throw new Conflict("The page of the campaign is no longer there.");
    const now = headerOf(text);
    const clash = Object.keys(values).find((k) => (now[k] ?? "") !== (c.meta[k] ?? "") && (now[k] ?? "") !== values[k]);
    if (clash) throw new Conflict(`Somebody else has changed ${clash.replace(/_/g, " ")}. Open the settings again.`);
    return header(text, { ...values, updated: today() });
  },
});
export const undoHeader = (c: Campaign, values: Record<string, string>, label: string): Op =>
  opHeader({ ...c, meta: { ...c.meta, ...values } }, Object.fromEntries(Object.keys(values).map((k) => [k, c.meta[k] ?? ""])), label);

// ---------- The end ----------

// Adds a paragraph at the end of a section of a page. The section is made if it is not there.
export const under = (text: string, title: string, said: string) => {
  const m = text.match(new RegExp(`^## ${title}[^\\n]*\\n`, "m"));
  if (!m) return `${text.replace(/\n+$/, "")}\n\n## ${title}\n\n${said}\n`;
  const start = m.index! + m[0].length;
  const next = text.slice(start).search(/^## /m);
  const end = next < 0 ? text.length : start + next;
  const rest = text.slice(end);
  let was = text.slice(start, end).replace(/^\n+|\n+$/g, "");
  if (was.startsWith("Unknown")) was = "";
  if (was) was += was.startsWith("- ") && said.startsWith("- ") ? "\n" : "\n\n";
  return `${text.slice(0, start)}\n${was}${said}\n${rest ? `\n${rest}` : ""}`;
};
export const LESSONS = "context/lessons.md";
export const WRITING = "playbooks/outreach.md";
const TAUGHT = "What our campaigns taught us";
export type Ending = { learned: string; title: string; rule: string; writing: string };

// Rows that are still in the middle when a campaign ends. One that had a message has not answered, and the others never had their turn.
export const closing = (c: Campaign): RowChange[] =>
  c.rows.filter((r) => ["proposed", "approved", "sent"].includes(r.status)).map((r) => ({ before: r, changes: leaving(r, r.sent_at ? "No answer when we closed it" : "The campaign closed before its turn") }));

export const closePlan = (c: Campaign, e: Ending): Plan => {
  if (c.phase !== "running" && c.phase !== "paused") throw new Conflict(`It is ${c.phase}, so there is nothing to close.`);
  if (!!e.title.trim() !== !!e.rule.trim()) throw new Conflict("A lesson needs its name and its rule.");
  const rows = closing(c);
  const after = { ...c, rows: c.rows.map((r) => ({ ...r, ...rows.find((x) => x.before === r)?.changes })) };
  const label = `close "${c.title}"`;
  const link = `[${c.title}](../${c.folder}/README.md)`;
  const doc = (path: string, to: (text: string) => string): Op => ({
    path,
    label,
    apply: (text) => {
      if (text === null) throw new Conflict(`There is no ${path}.`);
      return to(text);
    },
  });
  const ops: Op[] = [
    doc(`${c.folder}/README.md`, (text) => header(under(under(text, "What happened", `Closed on ${today()}. ${inNumbers(resultsOf(after)).replace("\n", " ")}`), "What we learned", e.learned.trim()), { phase: "finished", updated: today() })),
  ];
  if (rows.length) ops.push(opBatch(tableOf(c), rows, label));
  if (e.rule.trim())
    ops.push(doc(LESSONS, (text) => {
      const n = Math.max(0, ...[...text.matchAll(/^## (\d+)\./gm)].map((m) => Number(m[1]))) + 1;
      const month = new Date(`${today()}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
      return header(`${text.replace(/\n+$/, "")}\n\n## ${n}. ${e.title.trim().replace(/\.+$/, "")}\n\n${month}, ${link}. ${e.learned.split(/\s+/).filter(Boolean).join(" ")}\n**${e.rule.trim()}**\n`, { updated: today() });
    }));
  if (e.writing.trim()) ops.push(doc(WRITING, (text) => header(under(text, TAUGHT, `- ${e.writing.trim()} (${link})`), { updated: today() })));
  const waiting = rows.filter((r) => r.before.sent_at).length;
  return {
    ops,
    undo: [],
    says: [
      { where: "README.md", text: "What happened, with today's numbers, and what you write here" },
      ...(rows.length ? [{ where: "queue.csv", text: [waiting && `${waiting} without an answer stop`, rows.length - waiting && `${rows.length - waiting} that never went out are skipped`].filter(Boolean).join(", and ") }] : []),
      ...(e.rule.trim() ? [{ where: LESSONS, text: "One more lesson, with its rule" }] : []),
      ...(e.writing.trim() ? [{ where: WRITING, text: `One more line in "${TAUGHT}"` }] : []),
    ],
  };
};
// A change that touches whole documents is undone with the text there was, unless somebody has written in them since.
export const undoWith = (ops: Op[], before: Record<string, string>): Op[] => {
  const after = new Map<string, string>();
  for (const o of ops) after.set(o.path, o.apply(after.get(o.path) ?? before[o.path] ?? null));
  return [...after].map(([path, text]) => ({
    path,
    label: `undo ${ops[0].label}`,
    apply: (now) => {
      if (now !== text) throw new Conflict("Somebody has changed it since, so it cannot be undone from here. Look in Changes.");
      return before[path];
    },
  }));
};


