import React, { useMemo, useState } from "react";
import { copyText } from "../../lib/screen/copy";
import { type Crm, type Row, useCrm } from "../../lib/crm/crm";
import { shortDate, today } from "../../lib/text/dates";
import { isOpenDeal } from "../../lib/crm/deals";
import { firstSentence } from "../../lib/docs/docs";
import { blocks, NOT_CHECKED, type Problem, splitSubject } from "../../lib/gtm/guard";
import { NOT_YET, useGuard } from "../../lib/gtm/guardRules";
import { channelName } from "../../lib/crm/interactions";
import { companyName, ofCompany } from "../../lib/tables/lookup";
import { type Draft, draftsOf, openIn } from "../../lib/gtm/messages";
import { memberName } from "../../lib/brain/config";
import { pendingOf } from "../../lib/crm/pending";
import { askedFor, type Change, discardOf, sendingOf } from "../../lib/gtm/sending";
import { companyHref, useBrain } from "../../store";
import { DoNotWrite } from "../../screens/work/DoNotWrite";
import { useDoNotWrite } from "../../screens/work/useQueue";
import { CommentOn } from "../docs/CommentOn";
import { ask } from "../base/Dialog";
import { Check, DateChip } from "./FollowUps";
import { Remind, usualReminder } from "./Remind";
import { TranslatedRow } from "../docs/Translation";
import { useRun } from "../base/useRun";

// Messages that are written and have not gone out. The app never sends anything: somebody copies the text, sends it, and
// says so here.

export const useDraftActions = () => {
  const run = useRun();
  const crm = useCrm();
  const { me } = useBrain();
  const [busy, setBusy] = useState<string | null>(null);
  const work = async (i: Row, c: Change | null) => {
    if (!c) return false;
    setBusy(i.interaction_id);
    const ok = await run(c.ops, c.says, c.undo, true);
    setBusy(null);
    return ok;
  };
  return {
    busy,
    // The same as in the queue: what asked for it is done, and the deal waits for them until the reminder.
    sent: (i: Row, remind: string | null = usualReminder()) => work(i, crm && sendingOf(crm, i, me, remind, askedFor(crm, i, today()))),
    discard: (i: Row) => work(i, discardOf(i)),
  };
};

// What playbooks/guard.json says about a message.
export const ProblemList: React.FC<{ problems: Problem[] }> = ({ problems }) =>
  problems.length > 0 ? (
    <ul className="ts-problems">
      {problems.map((p) => <li key={p.id + p.level} className={p.level === "block" ? "late" : "muted"}>{p.id === NOT_CHECKED ? <b>Not checked: {p.found}.</b> : <><b>{p.level === "block" ? "Fix before sending" : "Check"}</b> "{p.found}".</>} {p.why}{p.do && <span className="ts-do"> {p.do}</span>}</li>)}
    </ul>
  ) : null;
// Who asked us not to write is said above the list, with the way to see who else did.
export const shown = (problems: Problem[], person?: Row) => problems.filter((p) => !(person?.email && p.id === "do-not-contact" && p.level === "block"));
// What breaks a rule that stops it can still be copied, but not without noticing.
export const copyChecked = async (text: string, channel: string, problems: Problem[]) => {
  const blocked = blocks(problems);
  // An email has two boxes, so the subject is said apart.
  const { subject, body } = channel === "email" ? splitSubject(text) : { subject: "", body: text };
  const unchecked = problems.some((p) => p.id === NOT_CHECKED);
  if (!blocked || (await ask(unchecked ? "This message has not been checked, because the rules could not be read. Copy it as it is?" : "This message breaks a rule that has to be fixed before sending. Copy it as it is?", "Copy anyway"))) await copyText(body, [unchecked ? "Copied, and not checked" : blocked ? "Copied, with a rule still broken" : problems.length ? "Copied" : "Copied. It passes the rules", subject && `The subject is "${subject}"`].filter(Boolean).join(". "));
};
export const DraftProblems: React.FC<{ d: Draft }> = ({ d }) => (
  <>
    {d.person && <DoNotWrite people={[{ name: d.person.name, email: d.person.email }]} />}
    <ProblemList problems={shown(d.problems, d.person)} />
  </>
);

export const DraftCard: React.FC<{ d: Draft; comments: Row[] }> = ({ d, comments }) => {
  const { busy, sent, discard } = useDraftActions();
  const [remind, setRemind] = useState<string | null>(usualReminder());
  const i = d.row;
  const stopped = useDoNotWrite()(d.person?.email);
  const to = stopped ? null : openIn(i.channel, d.text, d.person);
  const working = busy === i.interaction_id;
  return (
    <div className="ts-row">
      <div className="ts-head">
        <b>{d.person?.name ?? "Nobody in particular"}</b>{d.company && <> · <a href={companyHref(d.company.company_id)}>{d.company.name}</a></>} <span className="muted small">· written on {shortDate(i.date)}{i.by ? ` by ${memberName(i.by)}` : ""}</span>
      </div>
      <div className="ts-msg"><div className="clamp">{d.text}</div></div>
      <TranslatedRow i={i} />
      <DraftProblems d={d} />
      <div className="actions">
        <button disabled={!!stopped} onClick={() => void copyChecked(d.text, i.channel, d.problems)}>Copy</button>
        {to && !d.blocked && <a className="btn" href={to.href} target="_blank" rel="noreferrer">{to.t}</a>}
        <button className="primary" disabled={working} onClick={() => void sent(i, remind)}>{working ? "Saving…" : "It went out"}</button>
        <button disabled={working} onClick={() => void discard(i)} title="It is not going to be sent. It leaves this list, and stays in the history of the table">Won't go</button>
      </div>
      <Remind value={remind} onChange={setRemind} />
      <CommentOn where={i.interaction_id} about="this message" compact comments={comments} />
    </div>
  );
};

const ASKS_TO_SEND = /^(send|write|answer|reply|resend|remind|email)\b/i;

export const ToSend: React.FC<{ crm: Crm; person: string }> = ({ crm, person }) => {
  const check = useGuard();
  const day = today();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const { mine, nobody, asks, channels } = useMemo(() => {
    const drafts = draftsOf(crm, day, check ?? NOT_YET);
    const mine = drafts.filter((d) => d.owner === person);
    // By channel, the longest list first, because they go out in one go: all the emails, then the rest.
    const byChannel = new Map<string, Draft[]>();
    for (const d of mine) byChannel.set(d.row.channel, [...(byChannel.get(d.row.channel) ?? []), d]);
    return {
      mine,
      nobody: drafts.filter((d) => !d.owner).length,
      channels: [...byChannel].sort((a, b) => b[1].length - a[1].length),
      // What is already in "Your deals" is not repeated here.
      asks: pendingOf(crm.followUps, person, day).items.map((x) => x.row).filter((f) => f.status === "open" && ASKS_TO_SEND.test(f.what) && f.due <= day && !ofCompany(crm.deals, f.company_id).some(isOpenDeal)),
    };
  }, [crm, person, day, check]);
  if (!mine.length && !asks.length) return null;
  const toggle = (c: string) => {
    const next = new Set(open);
    if (!next.delete(c)) next.add(c);
    setOpen(next);
  };
  return (
    <section className="card to-send">
      <h2>To send <span className="count">{mine.length + asks.length}</span></h2>
      <div className="muted small">Your messages, written or promised, that have not gone out. What does not go out does not count.{nobody > 0 && <> There {nobody === 1 ? "is 1 more" : `are ${nobody} more`} that belong to nobody. <a href="#/app/queue?of=send">See them in the queue</a>.</>}</div>
      {channels.map(([channel, list]) => (
        <div key={channel} className="ts-channel">
          <div className="sub ts-channel-t">{channelName(channel)} <span className="count">{list.length}</span></div>
          {(open.has(channel) ? list : list.slice(0, 3)).map((d) => <DraftCard key={d.row.interaction_id} d={d} comments={crm.comments} />)}
          {list.length > 3 && <button className="link small" onClick={() => toggle(channel)}>{open.has(channel) ? "show less" : `see all ${list.length} by ${channelName(channel)}`}</button>}
        </div>
      ))}
      {asks.length > 0 && <div className="sub">Follow-ups that ask to send something</div>}
      {(all ? asks : asks.slice(0, 6)).map((f) => {
        const cls = f.due < day ? "late" : "today";
        return (
          <div key={f.followup_id} className={`line ${cls}`}>
            <Check f={f} />
            <DateChip f={f} cls={cls} />
            <span className="line-txt">{f.company_id && <><b>{companyName(crm, f.company_id)}</b> · </>}{firstSentence(f.what, 140)}</span>
          </div>
        );
      })}
      {asks.length > 6 && <button className="link small" onClick={() => setAll(!all)}>{all ? "show less" : `see all ${asks.length}`}</button>}
    </section>
  );
};
