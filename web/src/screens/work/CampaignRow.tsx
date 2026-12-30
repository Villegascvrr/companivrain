import React, { useEffect, useMemo, useState } from "react";
import { Ban, Check, ChevronLeft, ChevronRight, Copy, Mail, MessageSquareReply, Pencil, Send, TriangleAlert, Undo2, X } from "lucide-react";
import { toastError } from "../../components/base/Toast";
import { Ico, Owner } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import { mailHref } from "../../lib/text/address";
import { memberName } from "../../lib/brain/config";
import { copyText } from "../../lib/screen/copy";
import type { Row } from "../../lib/tables/csv";
import { parseRows } from "../../lib/tables/csv";
import { isDate, shortDate, today as todayIs } from "../../lib/text/dates";
import type { Source } from "../../lib/github/source";
import { setParams } from "../../lib/screen/urlState";
import { companyHref, useBrain } from "../../store";
import { altered, askOf, type Campaign, check, CHECKS, type CheckId, coming, companyIdOf, fingerprint, finished, front, isBlocked, lastSent, messageAt, opensAt, opRow, type Problem, render, sentBack, stepOf, type Today, undoRow, wentOut, whyStopped, type World } from "./campaigns";
import { capital, Field, Kept, Pick, plural, readableDays, Says, useDraft, Words } from "./CampaignBits";
import { answerPlan, bouncePlan, corrected, editable, goingBack, OUTCOMES, type Plan, sentPlan } from "./campaignWrites";
import { outcomeName, StateTag } from "./CampaignParts";
import { timeOfWall } from "./clock";
import { Refs } from "./Refs";

// One row of the queue: who they are, what they get, what stops it, and everything that can be done with it.

export const MARK = { ok: Check, warn: TriangleAlert, no: X };
export const levelOf = (p: Problem[]) => (isBlocked(p) ? "no" : p.length ? "warn" : "ok");

// Where each check is corrected: a field of the row, or another place of the campaign.
const FIX: Partial<Record<CheckId, string>> = { address: "email", reason: "reason", place: "segment", words: "text", text: "text" };
// What is wrong with the words can be in the row or in the message that all of them share.
const whereIs = (p: Problem, r: Row): string => {
  const hole = p.text.match(/^\{(\w+)\}/)?.[1];
  const found = p.text.match(/found "(.+?)"/)?.[1];
  if (hole && editable(r).includes(hole)) return hole;
  return found && r.reason.toLowerCase().includes(found.toLowerCase()) ? "reason" : "text";
};

// Every check, with the ones that stop it first and the ones it passes at the end.
export const Checks: React.FC<{ problems: Problem[]; world: World; has: (p: string) => boolean; fix?: (field: string, p: Problem) => void; only?: CheckId[] }> = ({ problems, world, has, fix, only }) => {
  const list = (only ?? (Object.keys(CHECKS) as CheckId[])).map((id) => ({ id, found: problems.filter((p) => p.check === id) }));
  const rank = { no: 0, warn: 1, ok: 2 };
  list.sort((a, b) => rank[levelOf(a.found)] - rank[levelOf(b.found)]);
  return (
    <ul className="cp-checks">
      {list.map(({ id, found }) => {
        const level = levelOf(found);
        return (
          <li key={id} className={level}>
            <Ico i={MARK[level]} size={14} title={{ no: "Fails", warn: "Check it", ok: "Passes" }[level]} />
            <div>
              {CHECKS[id]}{found.length > 0 && fix && FIX[id] && <> <button className="link small" onClick={() => fix(FIX[id]!, found[0])}>Correct it</button></>}
              {found.map((p) => <div key={p.text} className={`cp-why ${p.level}`}><Refs text={readableDays(capital(p.text))} crm={world.crm} has={has} /></div>)}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

// ---------- The text that had the yes ----------

// The app keeps the fingerprint of what was approved and not the words. The words are in the history of the two files.
const approvedText = async (source: Source, c: Campaign, r: Row): Promise<string | null> => {
  const path = `${c.folder}/messages/${r.variant}-${coming(r)}.md`;
  const [rows, texts] = await Promise.all([source.commits(15, c.queue), source.commits(15, path)]);
  const old = async (list: { sha: string }[], p: string) => (await Promise.all(list.map((x) => source.textAt(x.sha, p).catch(() => null)))).filter((t): t is string => t !== null);
  const queues = [r, ...(await old(rows, c.queue)).flatMap((t) => parseRows(t).filter((x) => x.queue_id === r.queue_id))];
  const messages = [c.messages, ...(await old(texts, path)).map((t) => new Map([[`${r.variant}-${coming(r)}`, front(t)]]))];
  for (const m of messages)
    for (const q of queues) {
      const x = { ...c, messages: m };
      const row = { ...q, step: r.step, status: r.status };
      if (fingerprint(x, row) === r.text_hash) {
        const { subject, body } = render(x, row);
        return `${subject}\n\n${body}`;
      }
    }
  return null;
};
const Changed: React.FC<{ c: Campaign; r: Row }> = ({ c, r }) => {
  const { source } = useBrain();
  const [was, setWas] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setWas(null);
    if (source) approvedText(source, c, r).then((t) => alive && setWas(t)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [source, c, r]);
  const { subject, body } = render(c, r);
  return (
    <div className="notice review">
      <b>It says something else than what {memberName(r.approved_by) || "somebody"} approved.</b> A word changed afterwards, in its message or in its row, so it waits until somebody reads it and says yes again.
      {was !== null && <Words before={was} after={`${subject}\n\n${body}`} />}
    </div>
  );
};

const When: React.FC<{ c: Campaign; r: Row; today: Today }> = ({ c, r, today }) => {
  const going = [...today.now, ...today.later].find((g) => g.row === r);
  const held = today.held.find((h) => h.row === r);
  const says = (t: React.ReactNode, cls = "") => <div className={`notice ${cls}`}>{t}</div>;
  if (altered(c, r)) return <Changed c={c} r={r} />;
  if (sentBack(c, r)) return says(<><b>Sent back.</b> "{r.notes.split(", sent back by ").at(-1)!.replace(/^\w+\. /, "").replace(/\.$/, "")}". It waits until its text changes. Correct it here, or your agent does with the skill campaign.</>, "review");
  if (r.status !== "approved") return null;
  if (today.why) return says(today.why, "review");
  if (held) return says(`Held back. ${held.why.join(". ")}.`, "bad");
  if (going) return says(going.hour.when === "now" ? <><b>It can go now.</b> It is {timeOfWall(going.hour.theirs)} for them. Its turn: {going.because}.</> : <><b>It can go today from {opensAt(going.hour)}.</b> Then it is {c.hours[0]} for them. Its turn: {going.because}.</>);
  const waits = today.rest.find((g) => g.row === r);
  if (waits) return says(`Not today, ${waits.notToday}. It keeps its turn: ${waits.because}.`);
  return says(`Planned for ${shortDate(r.next_date)}.`);
};

// ---------- Sending it by hand, and saying so ----------

export const mailTo = (r: Row, subject: string, body: string) => mailHref(r.email, { subject, body });
export const SendIt: React.FC<{ c: Campaign; r: Row; went: (r: Row, date: string) => void }> = ({ c, r, went }) => {
  const { me } = useBrain();
  const [opened, setOpened] = useState(false);
  const [date, setDate] = useState(todayIs());
  const { subject, body } = render(c, r);
  const mail = c.channel === "email" && !!r.email;
  return (
    <div className="cp-send">
      <div className="cp-actions">
        {mail && <a className={`btn ${opened ? "" : "primary"}`} href={mailTo(r, subject, body)} onClick={() => setOpened(true)}><Ico i={Mail} size={14} /> Open in my mail</a>}
        {r.email && <button onClick={() => void copyText(r.email, "Address copied")}><Ico i={Copy} size={14} /> Address</button>}
        {subject && <button onClick={() => void copyText(subject, "Subject copied")}><Ico i={Copy} size={14} /> Subject</button>}
        <button onClick={() => { setOpened(true); void copyText(body, "Text copied"); }}><Ico i={Copy} size={14} /> Text</button>
      </div>
      <div className="cp-actions">
        <button className={opened || !mail ? "primary" : ""} onClick={() => went(r, date)} disabled={!isDate(date) || date > todayIs()}><Ico i={Send} size={14} /> It went out <kbd>E</kbd></button>
        <label className="small muted cp-on">on <input type="date" value={date} max={todayIs()} onChange={(e) => setDate(e.target.value)} aria-label="The day it went out" /></label>
      </div>
      <p className="muted small">{me === c.sender ? "You send it from your own mailbox." : `It is signed by ${memberName(c.sender)}, so it goes from their mailbox.`} The app sends nothing. It keeps the text as it went out.</p>
    </div>
  );
};

// ---------- What came back ----------

type FormProps = { c: Campaign; r: Row; world: World; done: () => void };
const planned = (make: () => Plan): { plan?: Plan; error?: string } => {
  try {
    return { plan: make() };
  } catch (e) {
    return { error: (e as Error).message };
  }
};
const HINTS: Record<string, string> = {
  interested: "They want to see it, to talk, or they ask a question that only somebody interested asks", "not-now": "Not a no. There is a moment to come back", no: "They do not want it, or they ask us not to write",
  "wrong-person": "Somebody else decides, or they have left", "auto-reply": "A machine wrote it, on holiday or received. Nobody has read it",
};
const Answered: React.FC<FormProps> = ({ c, r, world, done }) => {
  const run = useRun();
  const { flush } = useBrain();
  const draft = useDraft(`answer-${r.queue_id}`, { outcome: "", said: "", date: todayIs(), again: "" });
  const v = draft.value;
  const later = v.outcome === "not-now" || v.outcome === "auto-reply";
  const { plan, error } = planned(() => answerPlan(c, r, world, { ...v, said: v.said.trim() || "\u2026", again: later ? v.again : "" }));
  const save = async () => {
    await flush().catch(() => undefined);
    const { plan: now, error: wrong } = planned(() => answerPlan(c, r, world, { ...v, again: later ? v.again : "" }));
    if (!now) return toastError(new Error(wrong));
    if (await run(now.ops, `Noted. ${r.company}, ${outcomeName(v.outcome).toLowerCase()}`, now.undo, true)) {
      draft.drop();
      done();
      // It leaves the list of the ones that wait, and what comes next is in the row.
      if (v.outcome !== "auto-reply") setParams({ show: "answered", row: r.queue_id });
    }
  };
  return (
    <form className="cp-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <b>What {r.name || r.company} answered</b>
      <Pick label="What kind of answer" of={OUTCOMES.map((o) => [o, outcomeName(o)])} value={v.outcome} onPick={(outcome) => draft.put({ outcome })} />
      {v.outcome && <span className="muted small">{HINTS[v.outcome]}.</span>}
      <Field t="What they said, in one sentence"><textarea rows={2} value={v.said} onChange={(e) => draft.put({ said: e.target.value })} placeholder="With their own words if you can" /></Field>
      <div className="field-row">
        <Field t="When"><input type="date" value={v.date} max={todayIs()} onChange={(e) => draft.put({ date: e.target.value })} /></Field>
        {later && <Field t="Come back on" hint={v.outcome === "not-now" ? "Empty is in three months" : "Empty is the usual wait"}><input type="date" value={v.again} min={todayIs()} onChange={(e) => draft.put({ again: e.target.value })} /></Field>}
      </div>
      {v.outcome && plan && <Says says={plan.says} />}
      {v.outcome && error && <div className="error">{error}</div>}
      <div className="cp-actions"><button className="primary" disabled={!v.outcome || !v.said.trim() || !isDate(v.date) || !!error}>Save the answer</button><button type="button" onClick={done}>Close</button><Kept of={draft} /></div>
    </form>
  );
};
const Bounced: React.FC<FormProps> = ({ c, r, world, done }) => {
  const run = useRun();
  const [why, setWhy] = useState("The address does not exist");
  const plan = bouncePlan(c, r, world, why);
  return (
    <form className="cp-form" onSubmit={(e) => { e.preventDefault(); void run(plan.ops, `${r.company} bounced`, plan.undo).then((ok) => { if (ok) { done(); setParams({ show: "all", row: r.queue_id }); } }); }}>
      <b>It came back from {r.email}</b>
      <Field t="What the mail server says"><input value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
      <Says says={plan.says} />
      <div className="cp-actions"><button className="primary" disabled={!why.trim()}>Save the bounce</button><button type="button" onClick={done}>Close</button></div>
    </form>
  );
};

// ---------- Changing it ----------

const Back: React.FC<FormProps> = ({ c, r, done }) => {
  const { me } = useBrain();
  const run = useRun();
  const draft = useDraft(`back-${r.queue_id}`, { note: "" });
  const note = draft.value.note.trim();
  const had = r.status === "approved";
  const save = async () => {
    try {
      const changes = goingBack(c, r, me, note);
      if (!(await run(opRow(c, r, changes, `${r.company} back`), note ? `${r.company} sent back with your note` : `${r.company} has no yes any more`, undoRow(c, r, changes, `undo. ${r.company} back`)))) return;
      draft.drop();
      done();
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <form className="cp-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field t="What is wrong with it" hint={had ? "Leave it empty to take back the yes and nothing else" : "Whoever corrects it reads this in the row. It comes back to you when the text changes"}><textarea autoFocus rows={2} value={draft.value.note} onChange={(e) => draft.put({ note: e.target.value })} placeholder="The second sentence sounds like a brochure" /></Field>
      <div className="cp-actions"><button className="primary" disabled={!had && !note}>{note ? "Send it back" : "Take back the yes"}</button><button type="button" onClick={done}>Close</button></div>
    </form>
  );
};
const LABELS: Record<string, string> = { company: "Company", email: "Address", name: "Name", greeting: "How we greet them", language: "Language", segment: "Segment", variant: "Text", reason: "Why them, now", evidence: "Evidence", next_date: "Planned day" };
type Edited = Record<string, string>;
const Edit: React.FC<{ c: Campaign; r: Row; draft: { value: Edited; changed: boolean; put: (v: Edited) => void; drop: () => void }; focus: string; done: () => void }> = ({ c, r, draft, focus, done }) => {
  const run = useRun();
  const v = draft.value;
  const changes = corrected(c, r, v);
  const loses = r.status === "approved" && !altered(c, r) && ("email" in changes || fingerprint(c, { ...r, ...changes, status: "approved", step: r.step }) !== r.text_hash);
  const texts = [...new Set([...c.messages.keys()].map((m) => m.replace(/-\d+$/, "")))];
  const save = async () => {
    if (await run(opRow(c, r, changes, `correct ${r.company}`), `${r.company} corrected`, undoRow(c, r, changes, `undo. Correct ${r.company}`))) {
      draft.drop();
      done();
    }
  };
  const input = (k: string) => {
    const on = { value: v[k] ?? "", autoFocus: focus === k, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => draft.put({ [k]: e.target.value }) };
    if (k === "reason" || k === "evidence") return <textarea rows={2} {...on} />;
    if (k === "segment" || k === "variant") {
      const of = k === "segment" ? [...c.places.keys()] : texts;
      return <select {...on}>{!of.includes(v[k]) && <option value={v[k]}>{v[k] || "Choose one"}</option>}{of.map((o) => <option key={o}>{o}</option>)}</select>;
    }
    return <input type={k === "next_date" ? "date" : k === "email" ? "email" : "text"} {...on} />;
  };
  return (
    <form className="cp-form cp-edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="cp-edit-grid">{editable(r).map((k) => <div key={k} className={k === "reason" || k === "evidence" ? "cp-all-row" : ""}><Field t={LABELS[k]} hint={k === "reason" ? "It goes in the message as it is, in their language and with a capital" : k === "evidence" ? "A link, a file or an id" : undefined}>{input(k)}</Field></div>)}</div>
      {r.sent_at && <p className="muted small">They have a message already, so the company and the address stay as they are.</p>}
      {loses && <div className="notice review">It had a yes for another text. With this it needs a new one.</div>}
      <div className="cp-actions"><button className="primary" disabled={!Object.keys(changes).length}>Save</button><button type="button" onClick={done}>Close</button><Kept of={draft} /></div>
    </form>
  );
};

// ---------- The row ----------

export type Act = { approve: (r: Row) => void; leave: (r: Row) => void; move: (n: number) => void; went: (r: Row, date: string) => void };
type Mode = "" | "answer" | "bounce" | "back" | "edit";
const toRow = (r: Row): Edited => Object.fromEntries(editable(r).map((k) => [k, r[k] ?? ""]));

export const Detail: React.FC<{ c: Campaign; r: Row; world: World; today: Today; act: Act; at: string }> = ({ c, r, world, today, act, at }) => {
  const { me, blobOf } = useBrain();
  const has = (p: string) => !!blobOf(p);
  const [mode, setMode] = useState<Mode>("");
  const [focus, setFocus] = useState("");
  const draft = useDraft<Edited>(`row-${r.queue_id}`, toRow(r));
  // While it is corrected, the message and the checks are the ones it would have.
  const shown = mode === "edit" ? { ...r, ...draft.value } : r;
  const problems = useMemo(() => check(mode === "edit" ? { ...c, rows: c.rows.map((x) => (x === r ? shown : x)) } : c, shown, world), [c, r, world, mode, JSON.stringify(shown)]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = askOf(c, r);
  const back = sentBack(c, r);
  const live = ask !== null || back || r.status === "approved";
  const went = wentOut(c, r);
  const first = live ? coming(r) : stepOf(r);
  const [step, setStep] = useState(first);
  useEffect(() => setStep(first), [r.queue_id, first]);
  useEffect(() => setMode(""), [r.queue_id]);
  const steps = [1, 2, 3, 4].filter((n) => messageAt(c, r.variant, n) || went.some((w) => w.step === n));
  const past = went.find((w) => w.step === step);
  const { subject, body } = past ?? render(c, shown, step);
  const company = companyIdOf(world, r);
  const blocked = isBlocked(problems);
  const ready = r.status === "approved" && !altered(c, r) && !blocked && c.phase === "running" && !whyStopped(c);
  const fix = (field: string, p?: Problem) => {
    const at = field === "text" && p ? whereIs(p, r) : field;
    if (at === "text") return setParams({ open: `text:${r.variant}-${coming(r)}`, with: r.queue_id });
    setFocus(at);
    setMode("edit");
  };
  const done = () => setMode("");
  const checks = live && <div><div className="sub">Checks</div><Checks problems={problems} world={world} has={has} fix={mode === "edit" ? undefined : fix} /></div>;
  const file = `${r.variant}-${step}`;
  return (
    <div className="cp-detail">
      <div className="cp-who">
        <div className="cp-who-t">
          <b>{company ? <a href={companyHref(company)}>{r.company}</a> : r.company}</b> <StateTag c={c} r={r} />
          <div className="muted small">{[r.name || "Nobody in particular", r.email || "no address", r.language].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="queue-nav"><span className="muted small">{at}</span><button onClick={() => act.move(-1)} aria-label="Previous (K)" title="Previous (K)"><Ico i={ChevronLeft} /></button><button onClick={() => act.move(1)} aria-label="Next (J)" title="Next (J)"><Ico i={ChevronRight} /></button></div>
      </div>
      {!mode && (
        <div className="cp-actions cp-bar">
          {ask && <button className="primary" disabled={blocked} onClick={() => act.approve(r)} title={blocked ? "Correct what stops it first" : `It says that ${memberName(me)} approves this exact text. It does not send it`}><Ico i={Check} size={14} /> Approve <kbd>A</kbd></button>}
          {(ask || back) && <button onClick={() => act.leave(r)}>Skip <kbd>S</kbd></button>}
          {r.status !== "approved" && r.sent_at && r.status !== "bounced" && <button className={!ask && r.status === "sent" ? "primary" : ""} onClick={() => setMode("answer")}><Ico i={MessageSquareReply} size={14} /> {r.status === "replied" ? "They wrote again" : "They answered"}</button>}
          {r.status === "sent" && <button onClick={() => setMode("bounce")}><Ico i={Ban} size={14} /> It bounced</button>}
          {live && <button onClick={() => setMode("back")}><Ico i={Undo2} size={14} /> {r.status === "approved" ? "Take back the yes" : back ? "Change the note" : "Send back"}</button>}
          {live && <button onClick={() => fix("")}><Ico i={Pencil} size={14} /> Edit</button>}
          {ask && blocked && <span className="late small">It cannot be approved yet.</span>}
        </div>
      )}
      {mode === "answer" && <Answered c={c} r={r} world={world} done={done} />}
      {mode === "bounce" && <Bounced c={c} r={r} world={world} done={done} />}
      {mode === "back" && <Back c={c} r={r} world={world} done={done} />}
      {mode === "edit" && <Edit c={c} r={r} draft={draft} focus={focus} done={done} />}
      {!mode && <When c={c} r={r} today={today} />}
      {!mode && ready && <SendIt key={r.queue_id} c={c} r={r} went={act.went} />}
      {!mode && r.status === "replied" && (
        <div className="notice merged">
          <b>{outcomeName(r.outcome)}.</b> {r.outcome === "interested" ? "Answer today. When you know the next step, open a deal." : "What they said is in the page of the company."}
          {company && <div className="cp-actions notice-actions">
            {r.email && c.channel === "email" && r.outcome !== "no" && <a className="btn" href={mailHref(r.email, { subject: `Re: ${went.at(-1)?.subject ?? ""}` })}><Ico i={Mail} size={14} /> Write the answer</a>}
            {r.outcome === "interested" && <a className="btn" href={`#/app/pipeline?new=1&company=${company}${c.meta.pipeline ? `&pipeline=${c.meta.pipeline}` : ""}`}>Open a deal</a>}
            <a className="btn" href={companyHref(company)}>See the company</a>
          </div>}
        </div>
      )}
      {blocked && checks}
      <div className="cp-msg-h">
        {steps.length > 1 ? (
          <div className="seg small nocap" role="group" aria-label="Which message">
            {steps.map((n) => <button key={n} className={n === step ? "on" : ""} aria-pressed={n === step} onClick={() => setStep(n)}>Message {n}</button>)}
          </div>
        ) : <span className="muted small">Message {step}</span>}
        <span className="cp-msg-a">
          {!past && messageAt(c, r.variant, step) && <button className="link small" onClick={() => setParams({ open: `text:${file}`, with: r.queue_id })}><Ico i={Pencil} size={14} /> Edit the text</button>}
          {body && <button className="link small" onClick={() => void copyText(`${subject}\n\n${body}`, "Message copied")}><Ico i={Copy} size={14} /> Copy</button>}
        </span>
      </div>
      {past && <div className={`small ${past.changed ? "late" : "muted"}`}>{past.kept ? `As it went out on ${shortDate(past.date)}, word for word.` : past.changed ? "The text changed after this went out. This is not what they got." : `It went out${past.date ? ` on ${shortDate(past.date)}` : ""}. The exact words were not kept, and this is the text as it is today.`}</div>}
      {body ? <div className="queue-msg cp-msg">{subject && <div className="cp-subject">{subject}</div>}{body}</div> : <div className="notice bad">There is no text in <code>messages/{file}.md</code>. <button className="link small" onClick={() => setParams({ open: `text:${file}`, with: r.queue_id })}>Write it</button></div>}
      <dl className="mini cp-dl">
        <dt>Why them</dt><dd>{shown.reason || <span className="late">Nobody has written it</span>}</dd>
        <dt>Evidence</dt><dd>{shown.evidence ? <Refs text={shown.evidence} crm={world.crm} has={has} /> : <span className="late">None</span>}</dd>
        {r.notes && <><dt>Notes</dt><dd><Refs text={r.notes} crm={world.crm} has={has} /></dd></>}
        {r.approved_by && <><dt>Approved by</dt><dd><Owner who={r.approved_by} withName /></dd></>}
        {went.length > 0 && <><dt>Sent</dt><dd>{went.map((w) => <div key={w.step}>Message {w.step}{w.date && `, ${shortDate(w.date)}`}</div>)}{r.status === "sent" && r.next_date && <div className="muted">{finished(c).includes(r) || !messageAt(c, r.variant, lastSent(r) + 1) ? "We let them go" : "The next one"} on {shortDate(r.next_date)}</div>}</dd></>}
        {r.outcome && <><dt>What came back</dt><dd>{outcomeName(r.outcome)}</dd></>}
      </dl>
      {!blocked && checks}
    </div>
  );
};

// ---------- The messages of today, one by one ----------

export const Desk: React.FC<{ c: Campaign; today: Today; world: World; onClose: () => void }> = ({ c, today, onClose }) => {
  const run = useRun();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [gone, setGone] = useState(0);
  const all = [...today.now, ...today.later];
  const left = all.filter((g) => !skipped.includes(g.row.queue_id));
  const g = left[0];
  const went = async (r: Row, date: string) => {
    try {
      const plan = sentPlan(c, r, date);
      if (await run(plan.ops, `${r.company} noted as sent`, plan.undo)) setGone((n) => n + 1);
    } catch (e) {
      toastError(e);
    }
  };
  const key = React.useRef<(e: KeyboardEvent) => void>(() => undefined);
  key.current = (e) => {
    if (!g || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || document.querySelector(".dlg-back")) return;
    if (e.key.toLowerCase() === "e") void went(g.row, todayIs());
    else if (e.key.toLowerCase() === "j") setSkipped((s) => [...s, g.row.queue_id]);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => key.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  if (!g)
    return (
      <div className="cp-detail">
        <div className="notice merged"><b>{gone ? `${plural(gone, "message", "messages")} noted.` : "Nothing else for now."}</b> {skipped.length > 0 ? `${plural(skipped.length, "one waits", "wait")} for later.` : "That was all for today."}</div>
        <div className="cp-actions">{skipped.length > 0 && <button onClick={() => setSkipped([])}>Go through the ones that wait</button>}<button className="primary" onClick={onClose}>Close</button></div>
      </div>
    );
  const { subject, body } = render(c, g.row);
  return (
    <div className="cp-detail">
      {today.answers.length > 0 && <div className="notice review"><b>Answer these first.</b> {today.answers.map((x) => x.row.company).join(", ")}. They wrote to us, and nobody has answered. <a href="#/app/messages?t=in">See what they said</a></div>}
      <div className="cp-who">
        <div className="cp-who-t"><b>{g.row.company}</b><div className="muted small">{[g.row.name, g.row.email, `message ${coming(g.row)}`].filter(Boolean).join(" · ")}</div></div>
        <span className="muted small">{plural(left.length, "one left", "left")}{today.pace > 0 && left.length > 1 && `, about ${today.pace} minutes apart`}</span>
      </div>
      <div className="small"><b>Here because</b> {g.because}.</div>
      <div className="muted small">{g.hour.when === "now" ? <>It is <b>{timeOfWall(g.hour.theirs)}</b> for them, a good hour.</> : <>Better from <b>{opensAt(g.hour)}</b> of here, when it is {c.hours[0]} for them. Now it is {timeOfWall(g.hour.theirs)} there.</>}</div>
      <div className="queue-msg cp-msg">{subject && <div className="cp-subject">{subject}</div>}{body}</div>
      <SendIt key={g.row.queue_id} c={c} r={g.row} went={(r, d) => void went(r, d)} />
      <div><button className="link small" onClick={() => setSkipped([...skipped, g.row.queue_id])}>Not now, the next one <kbd>J</kbd></button></div>
    </div>
  );
};
