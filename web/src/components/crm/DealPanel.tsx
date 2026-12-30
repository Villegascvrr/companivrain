import React, { useState } from "react";
import { Check as Check2, Ellipsis, Pencil, Plus, Trash2, X } from "lucide-react";
import { closedOn, closes, dealChange, endStages } from "../../lib/crm/closing";
import { memberName } from "../../lib/brain/config";
import type { Crm, Row } from "../../lib/crm/crm";
import { isDate, shortDate, today } from "../../lib/text/dates";
import { isLost, isOpenDeal, isWon, money, needsText, nextStage, openStages, pathOf, pipelineId, pipelineName, pipelines, placeOf, stageIndex, stageName, stageOf, stages } from "../../lib/crm/deals";
import { firstSentence } from "../../lib/docs/docs";
import { isOpen } from "../../lib/crm/followUps";
import type { DealEvent } from "../../lib/github/history";
import { ofCompany } from "../../lib/tables/lookup";
import { removeOf } from "../../lib/tables/merge";
import { toRemind } from "../../lib/crm/pending";
import { DEALS } from "../../lib/tables/tables";
import { CommentOn } from "../docs/CommentOn";
import { dayText } from "../base/DateText";
import { DealEditor, MoveTag, StageTag, stepTone } from "./Deals";
import { ask } from "../base/Dialog";
import { openCapture } from "../base/events";
import { Check, DatePop } from "./FollowUps";
import { type Entry, MenuButton } from "../base/Menu";
import { LoseDeal, WinDeal } from "./LoseDeal";
import { ownData } from "../tables/OwnFields";
import { Ico } from "../base/ui";
import { useRun } from "../base/useRun";

// The deals of a company on its page: every open one with where it is and what comes next, and the closed ones with how they
// ended.

// A follow-up that says the same as the next step of the deal is that step, and it is shown once.
export const isStep = (d: Row, f: Row) => {
  const [a, b] = [f.what, d.next_step].map((x) => firstSentence(x ?? "", 400).trim().replace(/[.]$/, "").toLowerCase());
  if (!a || !b) return false;
  // "Call Maeve about the quote" and "Call Maeve about the quote, after eleven" on the same day are one thing to do.
  return a === b || (f.due === d.next_date && (a.startsWith(b) || b.startsWith(a)));
};

const when = (iso: string) => shortDate(iso.slice(0, 10));

const Path: React.FC<{ d: Row; events: DealEvent[] }> = ({ d, events }) => {
  // The last time it came into each stage.
  const entered = new Map(events.filter((e) => e.kind !== "move" && e.to).map((e) => [e.to, e.date]));
  const path = pathOf(pipelineId(d));
  const at = placeOf(d);
  return (
    <ol className="stepper" aria-label="Stages" style={{ "--steps": path.length } as React.CSSProperties}>
      {path.map((s, i) => (
        <li key={s.id} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined} title={entered.has(s.id) ? `Since ${when(entered.get(s.id)!)}` : [s.about, s.proof, s.needs.length > 0 && `Needs ${needsText(s)}`].filter(Boolean).join(". ") || undefined}>
          <span className="dot" /><span className="lbl">{s.name}</span>
          {entered.has(s.id) && <span className="step-date">{when(entered.get(s.id)!)}</span>}
        </li>
      ))}
    </ol>
  );
};

const History: React.FC<{ events: DealEvent[] }> = ({ events }) => {
  const [shown, setShown] = useState(false);
  if (events.length < 2) return null;
  return (
    <>
      <button className="link small" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "Hide the history" : `History (${events.length} changes)`}</button>
      {shown && (
        <ol className="deal-hist">
          {[...events].reverse().map((e) => (
            <li key={`${e.commit}-${e.kind}`}>
              <span className="h-date">{when(e.date)}</span>
              <span className="h-txt">{e.kind === "opened" ? (e.to ? <>Opened in <b>{stageName(e.to)}</b></> : "Opened") : e.kind === "stage" ? <><span className="muted">{stageName(e.from ?? "")}</span> to <b>{stageName(e.to)}</b></> : e.to === "them" ? "Now it is their move" : "Now it is our move"}</span>
              <span className="muted small">{memberName(e.who)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
};

const OpenDeal: React.FC<{ crm: Crm; d: Row; events: DealEvent[] }> = ({ crm, d, events }) => {
  const run = useRun();
  const [editor, setEditor] = useState<{ to?: string } | null>(null);
  const [end, setEnd] = useState<"won" | "lost" | null>(null);
  const [busy, setBusy] = useState(false);
  const next = nextStage(d.stage);
  const day = today();
  const change = async (changes: Row, done: string, also: Row[] = []) => {
    const c = dealChange(d, changes, also);
    setBusy(true);
    const ok = await run(c.ops, done, c.undo, true);
    setBusy(false);
    if (ok) setEnd(null);
  };
  const remove = async () => {
    if (!(await ask(`Remove the deal "${d.name}"? This is for one noted by mistake. If it was lost, say so, and it counts in Numbers.`, "Remove"))) return;
    const c = removeOf(crm, DEALS, d);
    await run(c.ops, "The deal is removed", c.undo, true);
  };
  const step = crm.followUps.find((f) => isOpen(f) && f.company_id === d.company_id && isStep(d, f));
  const own = ownData(DEALS, d);
  const wins = !!next && closes(d, { stage: next.id });
  return (
    <section className="deal-hero" aria-label={d.name}>
      <div className="deal-hero-top">
        <div className="deal-hero-name">
          <div className="deal-hero-t">{d.name}</div>
          <div className="muted small">{[d.value_eur && money(d.value_eur), pipelineId(d) !== pipelines()[0]?.id && pipelineName(pipelineId(d)), memberName(d.owner), d.decision_maker && `${d.decision_maker} decides`, d.opened && `opened ${shortDate(d.opened)}`, d.deal_id].filter(Boolean).join(", ")}</div>
        </div>
        <div className="actions">
          {next && <button onClick={() => (wins ? setEnd("won") : setEditor({ to: next.id }))}>{wins ? "It is won" : `Move to ${next.name}`}</button>}
          <MenuButton label="More for this deal" className="page-more" side="right" items={() => ([
            { t: "Edit the deal", i: Pencil, run: () => setEditor({}) },
            !wins && endStages("won", pipelineId(d)).length > 0 && { t: "It is won", i: Check2, run: () => setEnd("won") },
            endStages("lost", pipelineId(d)).length > 0 && { t: "It is lost", i: X, run: () => setEnd("lost") },
            "-",
            { t: "Remove it, it was a mistake", i: Trash2, bad: true, run: () => void remove() },
          ] as (Entry | false)[]).filter((e): e is Entry => !!e)}><Ico i={Ellipsis} /></MenuButton>
        </div>
      </div>
      <Path d={d} events={events} />
      <div className={`deal-hero-next ${stepTone(d)}`}>
        {step && <Check f={step} />}<MoveTag d={d} />
        <DatePop date={d.next_date} cls={stepTone(d)} onPick={(x) => void change({ next_date: x }, `Next step moved to ${dayText(x)}`)} />
        <span className="deal-hero-step">{toRemind(d, day) ? "Remind them. " : ""}{d.next_step || <span className="late">No next step</span>}</span>
        {isDate(d.next_date) && d.next_date <= day && <button className="small" onClick={() => openCapture({ company_id: d.company_id, direction: "out" })} title="Note what you did, and say what comes next">Done, what is next?</button>}
      </div>
      {own.length > 0 && <div className="small deal-own">{own.map(([t, x]) => <span key={t}><span className="muted">{t}</span> {x}</span>)}</div>}
      {end === "lost" && <LoseDeal d={d} followUps={crm.followUps} busy={busy} onClose={() => setEnd(null)} onLose={(c, also) => void change(c, "The deal is lost", also)} />}
      {end === "won" && <WinDeal d={d} followUps={crm.followUps} busy={busy} onClose={() => setEnd(null)} onWin={(c, also) => void change(c, `Won${c.value_eur ? `, ${money(c.value_eur)}` : ""}`, also)} />}
      <div className="deal-hero-foot">
        <History events={events} />
        <CommentOn where={d.deal_id} about="this deal" compact comments={crm.comments} />
      </div>
      {editor && <DealEditor deal={d} to={editor.to} onClose={() => setEditor(null)} />}
    </section>
  );
};

// The stage where a deal goes when it is opened again: where it was lost, or the last one before the end.
const backTo = (d: Row) => {
  const way = openStages(pipelineId(d));
  return stageOf(d.lost_from ?? "") && !stageOf(d.lost_from)!.closed ? d.lost_from : way[isWon(d) ? way.length - 1 : Math.min(1, way.length - 1)]?.id ?? stages()[0].id;
};

const ClosedDeal: React.FC<{ d: Row; events: DealEvent[] }> = ({ d, events }) => {
  const [open, setOpen] = useState(false);
  const day = closedOn(d, events);
  return (
    <div className="deal-closed">
      <StageTag stage={d.stage} />
      <div className="deal-closed-t">
        <b>{d.name}</b>{d.value_eur && <> · {money(d.value_eur)}</>}
        <div className="muted small">
          {[day ? `closed ${shortDate(day)}` : "nobody wrote the day it closed", d.opened && `opened ${shortDate(d.opened)}`, memberName(d.owner), isLost(d) && d.lost_from && `lost in ${stageName(d.lost_from)}`].filter(Boolean).join(" · ")}
          {isLost(d) && (d.lost_kind || d.lost_reason) && <div>{[d.lost_kind !== d.lost_reason && d.lost_kind, d.lost_reason].filter(Boolean).join(". ")}</div>}
        </div>
      </div>
      <button className="small" onClick={() => setOpen(true)} title="It goes back to the pipeline, and it needs a next step">Reopen</button>
      {open && <DealEditor deal={d} to={backTo(d)} onClose={() => setOpen(false)} />}
    </div>
  );
};

export const DealPanels: React.FC<{ crm: Crm; company: string; events: Record<string, DealEvent[]> | null }> = ({ crm, company, events }) => {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const deals = ofCompany(crm.deals, company);
  const of = (d: Row) => events?.[d.deal_id] ?? [];
  const open = deals.filter(isOpenDeal).sort((a, b) => stageIndex(b.stage) - stageIndex(a.stage));
  const closed = deals.filter((d) => !isOpenDeal(d)).sort((a, b) => (closedOn(b, of(b)) || b.opened).localeCompare(closedOn(a, of(a)) || a.opened));
  return (
    <>
      {open.map((d) => <OpenDeal key={d.deal_id} crm={crm} d={d} events={of(d)} />)}
      <div className="deals-line">
        <button className="link small" onClick={() => setAdding(true)}><Ico i={Plus} size={14} /> {deals.length ? "Another deal" : "Open a deal"}</button>
        {!deals.length && <span className="muted small">There is none yet. Open one when you go after this company with one thing to sell it.</span>}
      </div>
      {closed.length > 0 && (
        <section className="deals-closed" aria-label="Closed deals">
          {(all ? closed : closed.slice(0, 1)).map((d) => <ClosedDeal key={d.deal_id} d={d} events={of(d)} />)}
          {closed.length > 1 && <button className="link small" onClick={() => setAll(!all)}>{all ? "Only the last one" : `and ${closed.length - 1} more closed`}</button>}
        </section>
      )}
      {adding && <DealEditor company={company} onClose={() => setAdding(false)} />}
    </>
  );
};
