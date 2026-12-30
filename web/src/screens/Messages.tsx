import React, { useMemo, useState } from "react";
import { Inbox, PenLine, Send } from "lucide-react";
import { CommentOn } from "../components/docs/CommentOn";
import { openCapture, openMessage } from "../components/base/events";
import { Remind, usualReminder } from "../components/crm/Remind";
import { Skeleton } from "../components/base/Skeleton";
import { copyChecked, DraftProblems, useDraftActions } from "../components/crm/ToSend";
import { useKeptDraft } from "../components/base/useKeptDraft";
import { useRun } from "../components/base/useRun";
import { Translated, TranslatedRow } from "../components/docs/Translation";
import { Blank, Ico, Owner, PageHead, relDate } from "../components/base/ui";
import { memberName, settingsHref } from "../lib/brain/config";
import { type Crm, useCrm } from "../lib/crm/crm";
import { shortDate, today } from "../lib/text/dates";
import { blocks } from "../lib/gtm/guard";
import { type Check, useGuard } from "../lib/gtm/guardRules";
import { channelName, directionName, isDraft, messageOf, opAgain, opEditDraft, opNotAgain, toCell, translationOf } from "../lib/crm/interactions";
import { opNewFollowUp, opUndoNewFollowUp } from "../lib/crm/followUps";
import { companyName, ofCompany, personById } from "../lib/tables/lookup";
import { ANSWER_DAYS, type Draft, draftsOf, draftTo, type Incoming, incoming, isNoNeed, noNeedRow, openIn, type State, unanswered } from "../lib/gtm/messages";
import { FOLLOW_UPS, opPutBack, opRemove } from "../lib/tables/tables";
import { useParam } from "../lib/screen/urlState";
import { companyHref, useBrain } from "../store";
import { useDoNotWrite } from "./work/useQueue";
import "./rhythm.css";

// Messages: the ones that are written and wait for somebody to approve them, and what came in lately. The app never sends.
// Somebody copies the text, sends it from their own account and says that it went out.

const Approve: React.FC<{ d: Draft; check: Check; crm: Crm }> = ({ d, check, crm }) => {
  const run = useRun();
  const { busy, sent, discard } = useDraftActions();
  const [{ text }, setKept, kept] = useKeptDraft(`edit ${d.row.interaction_id}`, { text: d.text });
  const setText = (t: string) => setKept({ text: t });
  const [remind, setRemind] = useState<string | null>(usualReminder());
  const [saving, setSaving] = useState(false);
  const i = d.row;
  const edited = toCell(text) !== toCell(d.text);
  const problems = useMemo(() => check(text, i.channel, draftTo(i)), [text, i, check]);
  const stopped = !!useDoNotWrite()(d.person?.email);
  const blocked = blocks(problems) || stopped;
  const to = openIn(i.channel, text, d.person);
  const working = saving || busy === i.interaction_id;

  const save = async () => {
    setSaving(true);
    const after = { ...i, summary: toCell(text), ...(i.translation ? { translation: "" } : {}) };
    const ok = await run(opEditDraft(i, text), "Message saved", opEditDraft(after, d.text, i.translation));
    setSaving(false);
    if (ok) kept.clear();
    return ok;
  };
  const wentOut = async () => {
    if (edited && !(await save())) return;
    await sent({ ...i, summary: edited ? toCell(text) : i.summary }, remind);
  };
  return (
    <section className="card ms-approve">
      <div className="ts-head">
        <b>{d.person?.name ?? "Nobody in particular"}</b>{d.company && <> · <a href={companyHref(d.company.company_id)}>{d.company.name}</a></>}
        <span className="muted small"> · {channelName(i.channel)} · written on {shortDate(i.date)}{i.by && ` by ${memberName(i.by)}`}{d.days > 0 && ` · waiting for ${d.days} ${d.days === 1 ? "day" : "days"}`}</span>
      </div>
      <textarea value={text} rows={Math.min(16, Math.max(4, Math.ceil(text.length / 95) + text.split("\n").length))} onChange={(e) => setText(e.target.value)} aria-label={`Message to ${d.person?.name ?? d.company?.name ?? "somebody"}`} />
      <Translated text={text} saved={translationOf(i)} stale={edited} ours />
      {kept.recovered && edited && <div className="small muted">You changed it and did not save. Your changes are still here.</div>}
      <DraftProblems d={{ ...d, problems }} />
      {problems.length === 0 && !stopped && <div className="small muted ms-passes">It passes the rules for messages.</div>}
      <div className="actions">
        <button className={blocked ? "" : "primary"} disabled={stopped} onClick={() => void copyChecked(text, i.channel, problems)}>Copy</button>
        {to && !blocked && <a className="btn" href={to.href} target="_blank" rel="noreferrer">{to.t}</a>}
        {edited && <button disabled={working || !text.trim()} onClick={() => void save()}>Save the changes</button>}
        {edited && <button className="link" onClick={() => { setText(d.text); }}>Undo my changes</button>}
        <button disabled={working || !text.trim()} title="Marks it as sent, closes what asked for it, and the deal waits for them" onClick={() => void wentOut()}>{working ? "Saving…" : "It went out"}</button>
        <button disabled={working} onClick={() => void discard(i)} title="It is not going to be sent. It leaves this list, and stays in the history of the table">Won't go</button>
      </div>
      <Remind value={remind} onChange={setRemind} />
      <CommentOn where={i.interaction_id} about="this message" compact comments={crm.comments} />
    </section>
  );
};

// Written and never sent, so nobody is asked about them any more (scripts/expire.py).
const NeverWent: React.FC<{ crm: Crm }> = ({ crm }) => {
  const run = useRun();
  const old = useMemo(() => crm.interactions.filter((i) => isDraft(i) && i.expired).sort((a, b) => b.date.localeCompare(a.date)), [crm]);
  if (!old.length) return null;
  const inShort = (text: string) => (text.length > 200 ? `${text.slice(0, 200)}…` : text).replace(/\n+/g, " · ");
  return (
    <details className="small" style={{ marginTop: 20 }}>
      <summary className="muted">{old.length === 1 ? "One more was written and nobody sent it" : `${old.length} more were written and nobody sent them`}</summary>
      {old.map((i) => (
        <div key={i.interaction_id} className="comment">
          <span className="muted">{shortDate(i.date)} · {channelName(i.channel)} · {personById(crm, i.person_id)?.name ?? companyName(crm, i.company_id)}</span> {inShort(messageOf(i))}
          <div><button className="link small" onClick={() => void run(opAgain(i), "It waits to go out again", opNotAgain(i))}>It can still go</button></div>
        </div>
      ))}
    </details>
  );
};

const ToApprove: React.FC<{ crm: Crm; check: Check }> = ({ crm, check }) => {
  const { me } = useBrain();
  const drafts = useMemo(() => draftsOf(crm, today()), [crm]);
  if (!drafts.length) {
    return (
      <>
        <Blank i={Send} title="Nothing is waiting to go out" action={<button className="primary" onClick={() => openMessage()}><Ico i={PenLine} /> Write a message</button>}>
          Write one, or ask the agent for it. It waits here until somebody reads it, sends it and says so.
        </Blank>
        <NeverWent crm={crm} />
      </>
    );
  }
  const groups = [
    { t: "Yours", rows: drafts.filter((d) => d.owner === me) },
    { t: "Without an owner", rows: drafts.filter((d) => !d.owner) },
    { t: "Of the others", rows: drafts.filter((d) => d.owner && d.owner !== me) },
  ].filter((g) => g.rows.length);
  return (
    <>
      <p className="muted small">Read it, change it if you want, and send it from your own account. Every message is checked with the rules in <a href={settingsHref("messages")}>Settings</a> while you write, and with what we know of whoever gets it.</p>
      {groups.map((g) => (
        <section key={g.t} className="fu-group">
          <h3>{g.t} <span className="count">{g.rows.length}</span></h3>
          <div className="ms-approvals">{g.rows.map((d) => <Approve key={`${d.row.interaction_id} ${d.text}`} d={d} check={check} crm={crm} />)}</div>
        </section>
      ))}
      <NeverWent crm={crm} />
    </>
  );
};

const STATE: Record<State, [string, string]> = { waiting: ["not answered", "amber"], written: ["answer written, not sent", "grey"], answered: ["answered", "ok"], "no-need": ["no answer needed", "grey"] };

const CameIn: React.FC<{ crm: Crm }> = ({ crm }) => {
  const { me } = useBrain();
  const run = useRun();
  const [show, setShow] = useParam("show", "waiting");
  const [whose, setWhose] = useParam("of", "all");
  const [at, setAt] = useParam("m");
  const day = today();
  const all = useMemo(() => incoming(crm, day).filter((x) => whose !== "mine" || x.owner === me || !x.owner), [crm, day, whose, me]);
  const waiting = all.filter((x) => x.state === "waiting");
  const rows = show === "all" ? all : waiting;
  const open = all.find((x) => x.row.interaction_id === at) ?? rows[0];
  const thread = open ? ofCompany(crm.interactions, open.row.company_id).filter((i) => !isDraft(i)).sort((a, b) => b.date.localeCompare(a.date) || b.interaction_id.localeCompare(a.interaction_id)).slice(0, 12) : [];
  const noNeed = (x: Incoming) => {
    const row = noNeedRow(x.row, me, x.person?.name ?? x.company?.name);
    void run(opNewFollowUp(row), "No answer needed. It leaves the list", opUndoNewFollowUp(row), true);
  };
  const needsIt = (x: Incoming) => {
    const f = crm.followUps.find((r) => isNoNeed(r) && r.source === x.row.interaction_id);
    if (f) void run(opRemove(FOLLOW_UPS, f.followup_id, "it does need an answer"), "Back in the list", opPutBack(FOLLOW_UPS, f, "no answer needed"), true);
  };
  return (
    <>
      <div className="toolbar">
        <span className="seg small nocap" role="group" aria-label="Whose">
          <button className={whose !== "mine" ? "on" : ""} aria-pressed={whose !== "mine"} onClick={() => setWhose("all")}>Everybody's</button>
          <button className={whose === "mine" ? "on" : ""} aria-pressed={whose === "mine"} onClick={() => setWhose("mine")}>Mine</button>
        </span>
        <span className="seg small nocap" role="group" aria-label="Which ones">
          <button className={show !== "all" ? "on" : ""} aria-pressed={show !== "all"} onClick={() => setShow("waiting")}>Not answered <span className="count">{waiting.length}</span></button>
          <button className={show === "all" ? "on" : ""} aria-pressed={show === "all"} onClick={() => setShow("all")}>All <span className="count">{all.length}</span></button>
        </span>
        <span className="muted small">What they wrote or said on their own in the last {ANSWER_DAYS} days.</span>
      </div>
      {!open ? (
        <Blank i={Inbox} title={all.length ? "Everything is answered" : "Nothing came in lately"}>{all.length ? "Every message of these days has something of ours after it, or needs no answer." : "When somebody writes or rings, note it with C and it shows up here until it is answered. Or give Claude Code a screenshot, and it does both."}</Blank>
      ) : (
        <div className="ms-cols">
          <div className="ms-list">
            {rows.map((x) => (
              <button key={x.row.interaction_id} className={`ms-item ${x === open ? "on" : ""} ${x.state === "waiting" ? "unread" : ""}`} aria-pressed={x === open} onClick={() => setAt(x.row.interaction_id)}>
                <div><b>{x.person?.name ?? x.company?.name ?? "Somebody"}</b> <span className="muted small">· {relDate(x.row.date)}{x.owner && ` · ${memberName(x.owner)}`}</span></div>
                <div className="muted small">{x.person && x.company ? `${x.company.name} · ` : ""}{channelName(x.row.channel)}</div>
                <div className="ms-snip small">{x.row.summary}</div>
              </button>
            ))}
            {rows.length === 0 && <div className="muted small empty">Everything is answered.</div>}
          </div>
          <div className="ms-detail">
            <div className="ms-thread-head">
              <b>{open.person?.name ?? open.company?.name ?? "Somebody"}</b>{open.company && <> · <a href={companyHref(open.company.company_id)}>{open.company.name}</a></>} <span className={`tag ${STATE[open.state][1]}`}>{STATE[open.state][0]}</span>
              <div className="ms-actions">
                {open.state === "written"
                  ? <a className="btn primary" href="#/app/messages">Read the answer that is written</a>
                  : <button className={open.state === "waiting" ? "primary" : ""} onClick={() => openMessage({ answers: open.row.interaction_id, company_id: open.row.company_id, person_id: open.row.person_id, channel: open.row.channel })}><Ico i={PenLine} /> Write the answer</button>}
                <button onClick={() => openCapture({ company_id: open.row.company_id, person_id: open.row.person_id, channel: open.row.channel, direction: "out" })} title="You answered already, by phone or from your own account">Note our answer</button>
                {open.state === "waiting" && <button onClick={() => noNeed(open)}>No answer needed</button>}
                {open.state === "no-need" && <button onClick={() => needsIt(open)}>It does need one</button>}
              </div>
            </div>
            {thread.map((i) => (
              <div key={i.interaction_id} className={`ms-msg ${i.direction === "out" ? "from-us" : ""}`}>
                <div className="small muted">{shortDate(i.date)} · {channelName(i.channel)}, {directionName(i.direction)} {i.by && <Owner who={i.by} withName />}</div>
                <div className="ms-msg-txt">{messageOf(i)}</div>
                <TranslatedRow i={i} />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export const Messages: React.FC = () => {
  const crm = useCrm();
  const check = useGuard();
  const [tab, setTab] = useParam("t", "send");
  const counts = useMemo(() => crm && { send: draftsOf(crm, today()).length, waiting: unanswered(crm, today()).length }, [crm]);
  if (!crm || !check || !counts) return <div className="page wide"><Skeleton /></div>;
  return (
    <div className="page wide">
      <PageHead title="Messages" context={counts.send + counts.waiting ? <><b>{counts.send}</b> written and not sent, <b>{counts.waiting}</b> that came in and nobody has answered. Of the whole team.</> : "What your team has written and not sent, and what came in."} actions={<button className="primary" onClick={() => openMessage()}><Ico i={PenLine} /> Write a message</button>} />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab !== "in"} className={tab !== "in" ? "on" : ""} onClick={() => setTab("send")}>To send <span className="count">{counts.send}</span></button>
        <button role="tab" aria-selected={tab === "in"} className={tab === "in" ? "on" : ""} onClick={() => setTab("in")}>Came in lately <span className="count">{counts.waiting}</span></button>
      </div>
      {tab === "in" ? <CameIn crm={crm} /> : <ToApprove crm={crm} check={check} />}
    </div>
  );
};
