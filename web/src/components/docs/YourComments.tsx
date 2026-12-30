import React, { useState } from "react";
import { MessageSquareText } from "lucide-react";
import type { Crm, Row } from "../../lib/crm/crm";
import { addDays, today } from "../../lib/text/dates";
import { companyById, dealById, personById } from "../../lib/tables/lookup";
import { companyHref, fileHref, useBrain } from "../../store";
import { CommentForm, CommentLine } from "./CommentOn";
import { Ico } from "../base/ui";

// Where a comment leads: the company of its row, or its file.
export const commentLink = (crm: Crm, where: string, titleFor: (p: string) => string): { t: string; href: string } | null => {
  if (/\.(md|csv)$/.test(where)) return { t: titleFor(where), href: fileHref(where) };
  const id = where.startsWith("C") ? where
    : where.startsWith("D") ? dealById(crm, where)?.company_id
    : where.startsWith("P") ? personById(crm, where)?.company_id
    : where.startsWith("I") ? crm.interactions.find((i) => i.interaction_id === where)?.company_id
    : where.startsWith("F") ? crm.followUps.find((f) => f.followup_id === where)?.company_id
    : undefined;
  const c = id ? companyById(crm, id) : undefined;
  return c ? { t: c.name, href: companyHref(c.company_id) } : null;
};

// On Today: what you have asked to correct, and whether it is done. Also a place for what belongs to no row.
export const YourComments: React.FC<{ crm: Crm }> = ({ crm }) => {
  const { me, titleFor } = useBrain();
  const [open, setOpen] = useState(false);
  const since = addDays(today(), -7);
  const mine = crm.comments.filter((c) => c.by === me && (c.status === "open" || (c.answered_on || c.date) >= since)).sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.comment_id.localeCompare(a.comment_id));
  const waiting = mine.filter((c) => c.status === "open").length;
  const about = (c: Row) => {
    const to = commentLink(crm, c.where, titleFor);
    return to ? <a href={to.href}>{to.t}</a> : c.where;
  };
  return (
    <section className="card your-comments">
      <h2>Your corrections {waiting > 0 && <span className="count">{waiting}</span>}</h2>
      {mine.length === 0 && <div className="muted small">If something is wrong or out of date, press "Correct or clarify" where you see it, in the company, the message or the deal. The agent corrects it in the brain and closes it.</div>}
      {mine.map((c) => <CommentLine key={c.comment_id} c={c} about={about(c)} />)}
      {open ? (
        <CommentForm where="general" onClose={() => setOpen(false)} placeholder={`Something with no page of its own. "The emails of Monday are already out", "the goal is another one".`} />
      ) : (
        <button className="link small" onClick={() => setOpen(true)}><Ico i={MessageSquareText} size={14} /> Correct or clarify something else</button>
      )}
    </section>
  );
};
