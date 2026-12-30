import React from "react";
import { memberName } from "../../lib/brain/config";
import { stateOf } from "../../lib/meetings/meetings";
import type { Company360 } from "../../lib/crm/crm";
import { today } from "../../lib/text/dates";
import { isBought } from "../../lib/crm/deals";
import { firstSentence } from "../../lib/docs/docs";
import { channelName } from "../../lib/crm/interactions";
import { LEVELS, nextOf, type Relation, relationOf } from "../../lib/crm/relation";
import { dayText } from "../base/DateText";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const by = (channel: string) => (channel ? `, ${channelName(channel)}` : "");

export const relationTitle = (x: Relation) =>
  [
    x.customer ? "They have bought." : `${x.label}. ${LEVELS[x.level].d}.`,
    x.last ? `Last contact ${dayText(x.last)}${by(x.lastChannel)}${x.lastBy ? `, ${memberName(x.lastBy)}` : ""}.` : "",
    x.carries ? `${memberName(x.carries)} carries it.` : "",
    x.next ? `${x.next.late ? "Late since" : "Next"} ${dayText(x.next.date)}.` : "",
  ].filter(Boolean).join(" ");

// Besides the interactions, it counts the meetings with notes, and looks for the next date in every commitment.
export const relationOfCompany = (f: Company360): Relation => {
  const day = today();
  const met = new Set(f.interactions.filter((i) => i.direction === "both").map((i) => i.date));
  const contacts = [...f.interactions, ...f.meetings.filter((m) => m.noted && m.date < day && !met.has(m.date)).map((m) => ({ date: m.date, direction: "both", channel: "meeting", by: "" }))];
  const next = nextOf(f.deals, f.followUps, day, f.meetings.filter((m) => stateOf(m, day) === "coming").map((m) => ({ date: m.date, what: m.title, kind: "meeting" as const })));
  return relationOf(contacts, day, next, f.deals.some(isBought));
};

export const RelationTag: React.FC<{ x: Relation; long?: boolean }> = ({ x, long }) => <span className={`tag rel ${x.customer ? "rel-customer" : `rel-${x.level}`}`} title={relationTitle(x)}>{x.label}{long && !x.customer && x.level > 1 && " relation"}</span>;

// One line under the name of a company: how close, the last contact and what comes next, in red when its day has passed.
export const RelationLine: React.FC<{ f: Company360; next?: boolean }> = ({ f, next = true }) => {
  const x = relationOfCompany(f);
  return (
    <div className="rel-line">
      <RelationTag x={x} />
      {x.last ? <span>Last contact <b>{dayText(x.last)}</b>{by(x.lastChannel)}{x.lastBy ? ` (${memberName(x.lastBy)})` : ""}</span> : <span className="muted">No contact on record</span>}
      {next && x.next && (x.next.late ? <span className="rel-late">Late · {dayText(x.next.date)} · {firstSentence(x.next.what, 90)}</span> : <span>Next <b>{dayText(x.next.date)}</b></span>)}
      {x.last && <span className="muted" title={`Since ${dayText(x.first)}`}>{x.sent} sent · {plural(x.answers, "answer", "answers")} · {plural(x.met, "time together", "times together")}</span>}
    </div>
  );
};
