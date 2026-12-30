import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { CommentOn } from "../components/docs/CommentOn";
import { DateText, dayText } from "../components/base/DateText";
import { useFollowUpActions } from "../components/crm/FollowUps";
import { LoseDeal } from "../components/crm/LoseDeal";
import { Remind, usualReminder } from "../components/crm/Remind";
import { MoveTag, StageTag } from "../components/crm/Deals";
import { PageHelp } from "../components/first/Guide";
import { openCapture } from "../components/base/events";
import { MdLine } from "../components/docs/MdLine";
import { isBusy, PANELS_OPEN } from "../components/frame/Shortcuts";
import { Skeleton } from "../components/base/Skeleton";
import { copyChecked, DraftProblems } from "../components/crm/ToSend";
import { dateTone, Ico, Owner } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { memberName } from "../lib/brain/config";
import { type Row, useCrm } from "../lib/crm/crm";
import { addDays, nextMonday, today } from "../lib/text/dates";
import { dealChange, endStages } from "../lib/crm/closing";
import { isOpenDeal } from "../lib/crm/deals";
import { KINDS, kindOf, opFollowUp, opUndoFollowUps } from "../lib/crm/followUps";
import { NOT_YET, useGuard } from "../lib/gtm/guardRules";
import { channelName, directionName, isDraft } from "../lib/crm/interactions";
import { companyById, ofCompany, personById } from "../lib/tables/lookup";
import { type Draft, draftsOf, openIn } from "../lib/gtm/messages";
import { addWorkingDays } from "../lib/text/naturalDate";
import { stepText, toRemind } from "../lib/crm/pending";
import { happened } from "../lib/crm/relation";
import type { Op } from "../lib/github/saver";
import { FOLLOW_UPS } from "../lib/tables/tables";
import { companyHref, go, useBrain, useRoute } from "../store";
import { type Change, discardOf, isQueue, liveRow, QUEUES, type QueueItem, queueOf, sendingOf, settledAs, tally } from "./salesLogic";
import { useDoNotWrite } from "./work/useQueue";
import "./sales.css";

// What is late, for today, for tomorrow or to send, one after another without going back to the list. The list is fixed when
// it starts, so nothing moves under the finger: what is settled is marked and the next one comes. With what is late come
// the deals whose step has passed, next to the follow-ups of the same company, and the message that is written for them.

const CHANNEL_OF: Record<string, string> = { call: "call", email: "email", meeting: "meeting" };

// The days to choose from when something is postponed.
const Postpone: React.FC<{ day: string; onPick: (d: string) => void; onClose: () => void }> = ({ day, onPick, onClose }) => (
  <div className="queue-postpone quick-dates" onKeyDown={(e) => e.key === "Escape" && onClose()}>
    {([["Tomorrow", addDays(day, 1)], ["In 3 working days", addWorkingDays(day, 3)], ["On Monday", nextMonday(day)], ["In a week", addDays(day, 7)], ["In two weeks", addDays(day, 14)]] as const).map(([t, d]) => <button key={t} onClick={() => onPick(d)}>{t}</button>)}
    <DateText autoFocus onDate={onPick} />
  </div>
);
const OpenIn: React.FC<{ d: Draft }> = ({ d }) => {
  const stopped = useDoNotWrite()(d.person?.email);
  const to = openIn(d.row.channel, d.text, d.person);
  return to && !stopped && !d.blocked && <a className="btn" href={to.href} target="_blank" rel="noreferrer">{to.t}</a>;
};

export const Queue: React.FC = () => {
  const { me } = useBrain();
  const { params } = useRoute();
  const asked = params.get("of");
  const of = isQueue(asked) ? asked : "overdue";
  const crm = useCrm();
  const run = useRun();
  const check = useGuard();
  const day = today();
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [pos, setPos] = useState(0);
  const [panel, setPanel] = useState<"postpone" | "lost" | null>(null);
  const [remind, setRemind] = useState<string | null>(usualReminder());
  const [busy, setBusy] = useState(false);

  // The list is made once, when the tables arrive, and again if somebody else takes over.
  const forWhom = useRef(me);
  useEffect(() => {
    if (!crm || (items && forWhom.current === me)) return;
    forWhom.current = me;
    setItems(queueOf(crm, of, me, day));
    setPos(0);
  }, [crm, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = items?.length ?? 0;
  const item = items?.[pos];
  const over = items !== null && pos >= total;
  const settled = useMemo(() => (crm && items ? items.map((i) => settledAs(crm, i)) : []), [crm, items]);
  const state = settled[pos] ?? null;
  const row = item && crm ? liveRow(crm, item) ?? item.row : undefined;
  const company = row?.company_id && crm ? companyById(crm, row.company_id) : undefined;
  const drafts = useMemo(() => (crm ? new Map(draftsOf(crm, day, check ?? NOT_YET).map((d) => [d.row.interaction_id, d])) : null), [crm, day, check]);
  const context = useMemo(() => {
    if (!crm || !company || !item) return null;
    const contacts = ofCompany(crm.interactions, company.company_id).filter(happened).sort((a, b) => (b.date + b.interaction_id).localeCompare(a.date + a.interaction_id)).slice(0, 3);
    return { contacts, deal: item.kind === "deal" ? undefined : ofCompany(crm.deals, company.company_id).find(isOpenDeal) };
  }, [crm, company, item]);
  // The messages written for this company, to send them from the card of its follow-up or its deal.
  const written = crm && company && item && item.kind !== "draft" ? ofCompany(crm.interactions, company.company_id).filter(isDraft).flatMap((i) => drafts?.get(i.interaction_id) ?? []) : [];

  const show = (to: number) => {
    setPanel(null);
    setRemind(usualReminder());
    setPos(Math.max(0, Math.min(to, total)));
  };
  // As soon as the one on the screen is settled, the next one that still waits comes.
  const was = useRef<{ key: string; settled: boolean } | null>(null);
  useEffect(() => {
    const before = was.current;
    was.current = item ? { key: item.key, settled: !!state } : null;
    if (!item || !state || before?.key !== item.key || before.settled) return;
    const next = settled.findIndex((s, i) => i > pos && !s);
    const t = setTimeout(() => show(next < 0 ? total : next), 350);
    return () => clearTimeout(t);
  }, [item, state]); // eslint-disable-line react-hooks/exhaustive-deps

  const work = async (ops: Op | Op[], done: string, undo: Op | Op[]) => {
    if (busy) return;
    setBusy(true);
    if (await run(ops, done, undo, true)) setPanel(null);
    setBusy(false);
  };
  const apply = (c: Change) => work(c.ops, c.says, c.undo);
  const changeTodo = (f: Row, changes: Row, done: string) => work(opFollowUp(f, changes), done, opUndoFollowUps([{ before: f, changes }]));
  const changeDeal = (d: Row, changes: Row, done: string, also: Row[] = []) => {
    const c = dealChange(d, changes, also);
    return work(c.ops, done, c.undo);
  };
  const actions = useFollowUpActions();
  const markDone = async (f: Row) => {
    if (busy) return;
    setBusy(true);
    await actions.done(f);
    setBusy(false);
  };
  const postpone = (to: string) => row && void (item?.kind === "deal" ? changeDeal(row, { next_date: to }, `Next step moved to ${dayText(to)}`) : changeTodo(row, { due: to }, `Moved to ${dayText(to)}`));
  // The follow-ups of this company that are still waiting in this queue.
  const openHere = (id: string) => (crm && items && id ? items.filter((i, n) => i.kind === "todo" && !settled[n] && i.row.company_id === id).map((i) => liveRow(crm, i) ?? i.row) : []);
  const sent = (m: Row) => crm && void apply(sendingOf(crm, m, me, remind, item?.kind === "draft" ? [] : openHere(m.company_id)));
  const discard = (m: Row) => void apply(discardOf(m));
  const copy = (d: Draft) => void copyChecked(d.text, d.row.channel, d.problems);
  // The form of a contact marks the follow-up as done when it is saved, and this page notices.
  const note = () => {
    if (!row || !company || !item) return;
    const closes = item.kind === "todo" ? [row.followup_id] : openHere(company.company_id).map((f) => f.followup_id);
    openCapture({ company_id: company.company_id, channel: item.kind === "todo" ? CHANNEL_OF[kindOf(row)] : undefined, direction: item.kind === "todo" && row.status === "waiting" ? "in" : "out", completes: closes });
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // After G comes the letter of a place to go to, and not one of these.
      if (isBusy(e, `${PANELS_OPEN}, .shortcut-group`)) return;
      const key = e.key.toLowerCase();
      const draft = item?.kind === "draft" ? drafts?.get(item.key) : undefined;
      if (key === "escape") panel ? setPanel(null) : go("#/app");
      else if ((key === "arrowright" || key === "j") && !over) show(pos + 1);
      else if (key === "arrowleft" || key === "k") show(pos - 1);
      else if (!item || !row || state) return;
      else if (item.kind === "todo" && (key === "d" || key === "h")) void markDone(row);
      else if (item.kind !== "draft" && key === "p") setPanel("postpone");
      else if (item.kind !== "draft" && key === "r") note();
      else if (draft && key === "y") sent(row);
      else if (draft && key === "c") copy(draft);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  if (!items || !crm) return <div className="page queue"><Skeleton lines={6} /></div>;

  const summary = tally(settled);
  const left = settled.findIndex((s) => !s);
  const toggle = (p: "postpone" | "lost") => setPanel(panel === p ? null : p);
  const link = company && <a href={companyHref(company.company_id)}><b>{company.name}</b></a>;

  return (
    <div className="page queue">
      <div className="queue-head">
        <div>
          <div className="eyebrow">{QUEUES[of]}{of === "send" ? "" : `, follow-ups and deals of ${memberName(me)}`}</div>
          <h1 className="doc-title">{total === 0 ? "Nothing here" : over ? "That was the last one" : `${pos + 1} of ${total}`} <PageHelp /></h1>
        </div>
        <div className="queue-nav">
          <button disabled={pos === 0} onClick={() => show(pos - 1)} title="Previous (←)" aria-label="Previous"><Ico i={ArrowLeft} /></button>
          <button disabled={over} onClick={() => show(pos + 1)} title="Next, without touching it (→)" aria-label="Next"><Ico i={ArrowRight} /></button>
          <button onClick={() => go("#/app")} title="Leave (Esc)">Leave</button>
        </div>
      </div>
      <div className="queue-bar"><span style={{ width: `${total ? (Math.min(pos, total) / total) * 100 : 100}%` }} /></div>
      {summary && !over && <div className="muted small queue-summary">{summary}</div>}

      {total === 0 && (
        <div className="queue-card empty-bar">
          <h2>{{ overdue: "Nothing is late", today: "Nothing for today", tomorrow: "Nothing for tomorrow", send: "Nothing to send" }[of]}</h2>
          <p className="muted">{of === "send" ? "A message that is written and has not gone out waits here." : "What has a day and your name on it comes up here."}</p>
          <a className="btn" href="#/app">Back to Today</a>
        </div>
      )}
      {over && total > 0 && (
        <div className="queue-card empty-bar">
          <h2>You have been through {total === 1 ? "it" : `all ${total}`}</h2>
          <p className="muted">{summary || "Nothing changed. All of them were skipped."}</p>
          <div className="actions">
            <a className="btn primary" href="#/app">Back to Today</a>
            <button onClick={() => show(Math.max(0, left))}>{left >= 0 && summary ? "Go through the ones left" : "Go through them again"}</button>
          </div>
        </div>
      )}

      {item && row && (
        <div className={`queue-card ${state ? "done" : ""}`}>
          {state && <div className="queue-ok"><Ico i={Check} size={14} /> {state}</div>}

          {item.kind === "todo" && (
            <>
              <div className="queue-meta">
                <span className={`date-chip ${dateTone(row.due)}`}>{dayText(row.due)}</span>
                <Owner who={row.owner} withName />
                {row.status === "waiting" && <span className="tag grey">waiting for them</span>}
                <span className="muted">{KINDS.find((x) => x.id === kindOf(row))?.t}</span>
              </div>
              <div className="queue-what"><MdLine text={row.what} from={FOLLOW_UPS.path} /></div>
              {(link || row.source) && <div className="queue-who">{link}{row.source && <span className="muted small">{link && " · "}from {row.source}</span>}</div>}
              {!state && (
                <div className="queue-actions">
                  <button className="primary" disabled={busy} onClick={() => void markDone(row)}>Done <kbd>D</kbd></button>
                  <button disabled={busy} aria-expanded={panel === "postpone"} onClick={() => toggle("postpone")}>Postpone <kbd>P</kbd></button>
                  <button disabled={busy || !company} title={company ? "Note the contact, and this is done with it" : "It has no company. Add one in To do"} onClick={note}>Note what happened and finish <kbd>R</kbd></button>
                  <button className="link small" disabled={busy} onClick={() => void changeTodo(row, { status: "dropped" }, "Dropped")}>Drop</button>
                </div>
              )}
            </>
          )}

          {item.kind === "deal" && (
            <>
              <div className="queue-meta">
                <span className={`date-chip ${dateTone(row.next_date)}`}>{dayText(row.next_date)}</span>
                <span className="tag">Deal {row.deal_id}</span>
                <StageTag stage={row.stage} />
                <MoveTag d={row} />
              </div>
              <div className="queue-what">{state ? row.next_step || "Nothing next" : stepText(row, day) || "No next step"}</div>
              <div className="queue-who">{link ?? <b>{row.company_id}</b>}{row.name && <span className="muted"> · {row.name}</span>}</div>
              {!state && (
                <>
                  {!written.length && /\b(written|draft)/i.test(row.next_step) && <div className="queue-warn small">The step says that a message is written, and it is not in the CRM. Write it, send it, and note it here.</div>}
                  <div className="queue-actions">
                    <button className={written.length ? "" : "primary"} disabled={busy} onClick={note} title="Note the contact, and the deal waits for them">{toRemind(row, day) ? "Note a contact" : "I did it"} <kbd>R</kbd></button>
                    <button disabled={busy} aria-expanded={panel === "postpone"} onClick={() => toggle("postpone")}>Postpone <kbd>P</kbd></button>
                    {endStages("lost").length > 0 && <button className="link small" disabled={busy} aria-expanded={panel === "lost"} onClick={() => toggle("lost")}>Lost</button>}
                  </div>
                </>
              )}
              {!state && panel === "lost" && (
                <LoseDeal d={row} followUps={crm.followUps} busy={busy} onClose={() => setPanel(null)} onLose={(changes, also) => void changeDeal(row, changes, "The deal is lost", also)} />
              )}
            </>
          )}

          {!state && panel === "postpone" && <Postpone day={day} onPick={postpone} onClose={() => setPanel(null)} />}
          {!state && written.length > 0 && (
            <div className="queue-drafts">
              {written.slice(0, 2).map((d) => (
                <div key={d.row.interaction_id} className="queue-draft">
                  <div className="muted small">Written for {d.person?.name ?? "them"} by {channelName(d.row.channel)} on {dayText(d.row.date)}</div>
                  <div className="queue-msg">{d.text}</div>
                  <DraftProblems d={d} />
                  <div className="queue-actions">
                    <button onClick={() => copy(d)}>Copy</button>
                    <OpenIn d={d} />
                    <button className="primary" disabled={busy} onClick={() => sent(d.row)} title="Marks it as sent, closes what asked for it and leaves the deal waiting for them">It went out</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {item.kind === "draft" && (() => {
            const d = drafts?.get(item.key);
            const person = personById(crm, row.person_id);
            return (
              <>
                <div className="queue-meta">
                  <span className="tag">{channelName(row.channel)}</span>
                  <span className="muted">{state ? "" : `written on ${dayText(row.date)}`}{!state && row.by ? ` by ${memberName(row.by)}` : ""}</span>
                </div>
                <div className="queue-who"><b>{person?.name ?? "Nobody in particular"}</b>{link && <> · {link}</>}</div>
                {d && (
                  <>
                    <div className="queue-msg">{d.text}</div>
                    <DraftProblems d={d} />
                    <div className="queue-actions">
                      <button onClick={() => copy(d)}>Copy <kbd>C</kbd></button>
                      <OpenIn d={d} />
                      <button className="primary" disabled={busy} onClick={() => sent(row)}>{busy ? "Saving…" : <>It went out <kbd>Y</kbd></>}</button>
                      <button disabled={busy} onClick={() => discard(row)} title="It is not going to be sent. It leaves this list, and stays in the history of the table">Won't go</button>
                    </div>
                    <Remind value={remind} onChange={setRemind} />
                  </>
                )}
              </>
            );
          })()}

          {!state && <CommentOn key={item.key} comments={crm.comments} where={item.key} about={{ draft: "this message", deal: "this deal", todo: "this follow-up" }[item.kind]} />}
          {context && (context.deal || context.contacts.length > 0) && (
            <div className="queue-context">
              {context.deal && <div><span className="muted small">Deal · </span><StageTag stage={context.deal.stage} /> <span className="small">{context.deal.next_date && `${dayText(context.deal.next_date)}: `}{context.deal.next_step || "no next step"}</span></div>}
              {context.contacts.map((i) => <div key={i.interaction_id} className="small"><span className="muted">{dayText(i.date)} · {channelName(i.channel)} · {directionName(i.direction)}:</span> {i.summary.slice(0, 160)}{i.summary.length > 160 ? "…" : ""}</div>)}
            </div>
          )}
        </div>
      )}
      {total > 0 && <div className="muted small queue-keys">
        {of === "send" ? <><kbd>Y</kbd> it went out · <kbd>C</kbd> copy · </> : <><kbd>D</kbd> done · <kbd>P</kbd> postpone · <kbd>R</kbd> note a contact · </>}
        <kbd>←</kbd> <kbd>→</kbd> move · <kbd>Esc</kbd> leave
      </div>}
    </div>
  );
};
