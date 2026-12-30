import React from "react";
import type { Row } from "../../lib/tables/csv";
import { relDate } from "../../components/base/ui";
import { today } from "../../lib/text/dates";
import { ANSWERS, askOf, type Campaign, finished, type Results, sentBack } from "./campaigns";

// The pieces that the list of campaigns and the page of each one share.

const PHASES: Record<string, string> = { running: "ok", draft: "amber", paused: "amber", finished: "grey" };
export const PhaseTag: React.FC<{ phase: string }> = ({ phase }) => <span className={`tag ${PHASES[phase] ?? "amber"}`}>{phase[0].toUpperCase() + phase.slice(1)}</span>;

const OUTCOMES: Record<string, [string, string]> = {
  interested: ["Interested", "ok"], "not-now": ["Not now", "info"], no: ["Said no", "bad"], "wrong-person": ["Wrong person", "grey"], "auto-reply": ["Automatic reply", "grey"], "no-answer": ["No answer", "grey"],
};
export const outcomeName = (o: string) => OUTCOMES[o]?.[0] ?? o;

export const StateTag: React.FC<{ c: Campaign; r: Row }> = ({ c, r }) => {
  const ask = askOf(c, r);
  if (ask === "again") return <span className="tag bad">Changed since approved</span>;
  if (ask === "second") return <span className="tag amber">Second message due</span>;
  if (ask === "first") return <span className="tag amber">To approve</span>;
  if (sentBack(c, r)) return <span className="tag grey">Sent back</span>;
  if (r.status === "approved") return <span className="tag info">Approved</span>;
  if (r.status === "replied") return <span className={`tag ${OUTCOMES[r.outcome]?.[1] ?? "grey"}`}>{outcomeName(r.outcome) || "Answered"}</span>;
  if (r.status === "sent") return <span className="tag">{finished(c).includes(r) ? "At the end" : "Sent"}</span>;
  const names: Record<string, string> = { stopped: "No answer", bounced: "Bounced", skipped: "Skipped" };
  return <span className={`tag ${r.status === "bounced" ? "bad" : "grey"}`}>{names[r.status] ?? r.status}</span>;
};
// The date that matters now in a row.
export const whenText = (r: Row) =>
  r.status === "proposed" || r.status === "approved" ? (r.next_date ? relDate(r.next_date) : "") : r.status === "sent" ? (r.next_date ? r.next_date > today() ? `next ${relDate(r.next_date)}` : relDate(r.next_date) : "") : r.sent_at ? relDate(r.sent_at) : "";

// The same in one row of numbers, for the list of campaigns.
export const FunnelLine: React.FC<{ r: Results }> = ({ r }) => {
  const said = ANSWERS.map((o) => [o, r.outcomes.find(([x]) => x === o)?.[1] ?? 0] as const).filter(([, n]) => n > 0);
  return (
    <div className="stats cp-nums">
      {([["In the queue", r.queued], ["Approved so far", r.approved], ["Written to", r.wrote], ["Arrived", r.arrived], ["Answered", r.answered]] as const).map(([t, n]) => (
        <div key={t}><span>{t}</span><b>{n}</b>{t === "Answered" && said.length > 0 && <small>{said.map(([o, k]) => `${k} ${OUTCOMES[o][0].toLowerCase()}`).join(", ")}</small>}</div>
      ))}
    </div>
  );
};

// From the list to an answer. Each bar is a part of the whole queue.
export const Funnel: React.FC<{ r: Results }> = ({ r }) => {
  const steps: [string, number, string][] = [
    ["In the queue", r.queued, ""],
    ["Approved so far", r.approved, "Somebody has said yes to at least one text"],
    ["Written to", r.wrote, r.bounced ? `${r.bounced} bounced` : ""],
    ["Arrived", r.arrived, ""],
    ["Answered", r.answered, ""],
  ];
  return (
    <div className="cp-funnel">
      {steps.map(([t, n, title]) => (
        <div key={t} className="cp-step" title={title}>
          <span>{t}</span>
          <span className="fun-track">{n > 0 && <span className="fun-bar" style={{ width: `${(100 * n) / Math.max(1, r.queued)}%` }} />}</span>
          <b className="num">{n}</b>
        </div>
      ))}
      <div className="cp-outcomes">
        {ANSWERS.map((o) => [o, r.outcomes.find(([x]) => x === o)?.[1] ?? 0] as const).filter(([, n]) => n > 0).map(([o, n]) => <span key={o} className={`tag ${OUTCOMES[o][1]}`}>{OUTCOMES[o][0]} <b className="num">{n}</b></span>)}
      </div>
    </div>
  );
};
