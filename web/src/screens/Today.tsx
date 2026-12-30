import React, { useEffect, useMemo, useState } from "react";
import { ChevronRight, Inbox as InboxIcon } from "lucide-react";
import { Avatar } from "../components/base/Avatar";
import { DealsToday } from "../components/crm/Deals";
import { openCapture } from "../components/base/events";
import { Check, DateChip, FollowUpForm } from "../components/crm/FollowUps";
import { Inbox } from "../components/frame/Inbox";
import { Skeleton } from "../components/base/Skeleton";
import { StartHere } from "../components/first/StartHere";
import { ToSend } from "../components/crm/ToSend";
import { Blank, Ico, PageHead, RelDate } from "../components/base/ui";
import { commitWhen } from "../components/docs/Versions";
import { YourComments } from "../components/docs/YourComments";
import { memberName, team } from "../lib/brain/config";
import { type Crm, type Row, useCrm } from "../lib/crm/crm";
import { addDays, mondayOf, now, readable, today } from "../lib/text/dates";
import { wonFirst } from "../lib/crm/deals";
import { firstSentence } from "../lib/docs/docs";
import { channelName, directionName, isDraft } from "../lib/crm/interactions";
import { companyById, companyName, personById } from "../lib/tables/lookup";
import { nameOf, readLocal, writeLocal } from "../lib/screen/local";
import type { Meeting } from "../lib/meetings/meetings";
import { jobsOf, type Pending, pendingOf } from "../lib/crm/pending";
import { authorOf, type Commit, messageOf } from "../lib/github/source";
import { companyHref, fileHref, useBrain } from "../store";
import { HappenedToday } from "./market/FitCard";
import { RoutinesToday } from "./work/RoutinesToday";

// ---------- The last visit ----------
// It is fixed once for each tab, so coming back to Today from another screen does not clear it. The example always starts
// from the beginning, so it has none.
const LAST = "last-visit";
const BEFORE = "visit-before";
const lastVisit = (): string | null => {
  try {
    const fixed = sessionStorage.getItem(nameOf(BEFORE));
    if (fixed !== null) return fixed || null;
    const before = readLocal<string | null>(LAST, null);
    sessionStorage.setItem(nameOf(BEFORE), before ?? "");
    writeLocal(LAST, new Date().toISOString());
    return before;
  } catch {
    return null;
  }
};
const greeting = () => {
  const h = now().getHours();
  return h < 12 ? "Good morning" : h < 19 ? "Good afternoon" : "Good evening";
};

// ---------- This week ----------
const Pulse: React.FC<{ crm: Crm }> = ({ crm }) => {
  const day = today();
  const since = mondayOf(day);
  const week = crm.interactions.filter((i) => i.date >= since && i.date <= day);
  const count = (direction: string, who?: string) => week.filter((i) => i.direction === direction && (!who || i.by === who)).length;
  const each = (direction: string) => team().map((p) => `${memberName(p.id)} ${count(direction, p.id)}`).join(" · ");
  const companies = new Set(week.filter((i) => !isDraft(i)).map((i) => i.company_id)).size;
  const meetings = crm.meetings.filter((m) => m.noted && m.date >= since && m.date <= day).length;
  const won = wonFirst(crm.deals).length;
  return (
    <div className="pulse">
      <span className="pulse-t" title={`Since ${readable(since, { weekday: "long", day: "numeric", month: "long" })}, from the record of contacts`}>This week</span>
      <span title={each("out")}><b>{count("out")}</b> sent</span>
      <span title={each("in")}><b>{count("in")}</b> {count("in") === 1 ? "answer" : "answers"}</span>
      <span><b>{companies}</b> {companies === 1 ? "company" : "companies"} in contact</span>
      <span><b>{meetings}</b> {meetings === 1 ? "meeting" : "meetings"} with notes</span>
      <span><b>{won}</b> {won === 1 ? "deal" : "deals"} won in all</span>
    </div>
  );
};

// ---------- What you have to do ----------
// What is late and what is for today in one list, the oldest first. The kinds are above it, each one a click away.
const FEW = 8;
const TodoToday: React.FC<{ p: Pending; nobody: Pending; crm: Crm }> = ({ p, nobody, crm }) => {
  const [open, setOpen] = useState<Row | null>(null);
  const due = p.byKind.flatMap((g) => [...g.bySlot.overdue, ...g.bySlot.today].map((x) => ({ ...x, kind: g.t }))).sort((a, b) => a.row.due.localeCompare(b.row.due));
  return (
    <section className="sec todo-today">
      <div className="sec-h">
        <h2>What you have to do <span className="sec-n">{p.n.total}</span></h2>
        <div className="sec-x"><a href="#/app/todo">See everything</a></div>
      </div>
      {p.byKind.length === 0 && <Blank compact i={InboxIcon} title="Nothing to do">When you note something with a day and an owner, it comes up here.</Blank>}
      {p.byKind.length > 0 && (
        <div className="list">
          {due.slice(0, FEW).map(({ row: f, slot, kind }) => (
            <div key={f.followup_id} className="line" onClick={() => setOpen(f)} title={firstSentence(f.what, 400)}>
              <Check f={f} />
              <span className="line-txt">{f.company_id && <b>{companyName(crm, f.company_id)}</b>} {firstSentence(f.what, 140)}</span>
              <span className="line-kind">{kind}</span>
              <DateChip f={f} cls={slot === "overdue" ? "late" : "today"} />
            </div>
          ))}
          {!due.length && <div className="list-none muted">Nothing late and nothing for today.</div>}
          <div className="list-foot">
            {due.length > FEW && <a href="#/app/queue?of=today">{due.length - FEW} more for today</a>}
            {p.byKind.map((g) => <a key={g.kind} href={`#/app/todo?kind=${g.kind}`}>{g.t} <span className="count">{g.items.length}</span></a>)}
            {nobody.n.total > 0 && <a href="#/app/todo?of=nobody">With no owner <span className="count">{nobody.n.total}</span></a>}
            {p.n.old > 0 && <a href="#/app/todo" title="Late for more than 14 days. Go through them once and decide">Very late <span className="count">{p.n.old}</span></a>}
          </div>
        </div>
      )}
      {open && <FollowUpForm row={open} onClose={() => setOpen(null)} />}
    </section>
  );
};

// ---------- Meetings ----------
const MeetingCard: React.FC<{ m: Meeting }> = ({ m }) => (
  <div className="meeting-card">
    <div className="time">{m.time ?? "no time"}</div>
    <div className="meeting-body">
      <div className="meeting-t">{m.title}</div>
      <div className="muted small">{m.noted ? "With notes" : m.goal ? firstSentence(m.goal, 110) : "Prepared"}</div>
    </div>
    <a className="btn" href={fileHref(m.path)}>Open</a>
  </div>
);

// ---------- Latest contacts ----------
// A conversation is many rows on one day, so they go together by person and day and do not fill the list.
type Contact = { row: Row; n: number };
const latestOf = (crm: Crm, max = 6): Contact[] => {
  const seen = new Map<string, Contact>();
  for (const i of crm.interactions.filter((x) => !isDraft(x)).sort((a, b) => (b.date + b.interaction_id).localeCompare(a.date + a.interaction_id))) {
    const key = `${i.date}|${i.person_id || i.company_id}`;
    const was = seen.get(key);
    if (was) was.n++;
    else if (seen.size < max) seen.set(key, { row: i, n: 1 });
  }
  return [...seen.values()];
};
const ContactLine: React.FC<{ crm: Crm; c: Contact }> = ({ crm, c: { row: i, n } }) => {
  const company = companyById(crm, i.company_id);
  const person = personById(crm, i.person_id);
  return (
    <div className="contact">
      <Avatar name={person?.name ?? company?.name ?? "?"} size={30} />
      <div className="contact-body">
        <div>{person && <b>{person.name}</b>}{person && company && " · "}{company && <a href={companyHref(company.company_id)}>{company.name}</a>}</div>
        <div className="muted small">{readable(i.date, { weekday: "short", day: "numeric", month: "short" })} · {channelName(i.channel)} · {n > 1 ? `${n} messages, the last one ${directionName(i.direction)}` : directionName(i.direction)}</div>
      </div>
    </div>
  );
};

export const Today: React.FC = () => {
  const { me, source, sha, session } = useBrain();
  const crm = useCrm();
  const day = today();
  const [commits, setCommits] = useState<Commit[] | null>(null);
  const [since] = useState(() => (session?.kind === "example" ? null : lastVisit()));
  // Without a visit before this one, the last seven days.
  const from = since ?? addDays(day, -7);
  useEffect(() => {
    let alive = true;
    source?.commits(50).then((c) => alive && setCommits(c), () => alive && setCommits([]));
    return () => {
      alive = false;
    };
  }, [source, sha]);

  const data = useMemo(() => {
    if (!crm) return null;
    const mine = pendingOf(crm.followUps, me, day);
    const jobs = jobsOf(crm, me, day);
    return {
      mine,
      nobody: pendingOf(crm.followUps, "nobody", day, team().map((p) => p.id)),
      lateDeals: jobs.deals.late,
      today: jobs.today,
      tomorrow: jobs.tomorrow,
      meetings: crm.meetings.filter((m) => m.date === day).sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99")),
      next: crm.meetings.filter((m) => m.date > day).sort((a, b) => a.date.localeCompare(b.date)),
      latest: latestOf(crm),
    };
  }, [crm, me, day]);
  // A merge repeats the change that it brings.
  const news = (commits ?? []).filter((c) => !/^Merge /.test(c.message) && c.date > from);
  const late = data ? data.mine.n.overdue + data.lateDeals : 0;
  // A brain that has just been made has nothing to count, and a row of zeros only frightens.
  const empty = !!crm && !crm.companies.length && !crm.interactions.length && !crm.followUps.length && !crm.meetings.length;

  return (
    <div className="page wide today-page">
      <PageHead
        before={<span className="eyebrow">{readable(day, { weekday: "long", day: "numeric", month: "long" })}</span>}
        title={`${greeting()}, ${memberName(me)}`}
        context={empty ? "This page fills with your day as you note things. Begin with the list below." : "What is late, what is for today and who waits for an answer."}
      />
      {crm && <StartHere crm={crm} />}
      {data && !empty && (
        <div className="stats">
          {/* Each number opens the queue of that group: one after another, without going back to the list. */}
          <a href="#/app/queue?of=overdue" title="Go through what is late, one by one"><span>Overdue</span><b className={late ? "late" : ""}>{late}</b><small>{late ? <>{data.mine.n.overdue} to do · {data.lateDeals} {data.lateDeals === 1 ? "deal" : "deals"} <Ico i={ChevronRight} size={14} /></> : "nothing late"}</small></a>
          <a href="#/app/queue?of=today" title="Go through what is for today, one by one"><span>For today</span><b className={data.today ? "today" : ""}>{data.today}</b><small>{data.today ? <>one by one <Ico i={ChevronRight} size={14} /></> : "nothing for today"}</small></a>
          <a href="#/app/queue?of=tomorrow" title="Go through what is for tomorrow, one by one"><span>Tomorrow</span><b>{data.tomorrow}</b><small>{data.tomorrow ? <>get ahead <Ico i={ChevronRight} size={14} /></> : "nothing yet"}</small></a>
          <div><span>Meetings today</span><b>{data.meetings.length}</b><small>{data.next.length ? `${data.next.length} coming` : "none with a day"}</small></div>
          <div><span>New changes</span><b>{news.length}</b><small>{since ? "since your last visit" : "in the last seven days"}</small></div>
        </div>
      )}
      {crm && !empty && <Pulse crm={crm} />}
      <RoutinesToday me={me} />
      {crm && data && !empty && <TodoToday p={data.mine} nobody={data.nobody} crm={crm} />}
      <HappenedToday person={me} />
      {!crm || !data ? <Skeleton title={false} lines={10} /> : (
        <div className="today-grid">
          <div className="col">
            <DealsToday crm={crm} person={me} />
            <Inbox crm={crm} person={me} />
            <ToSend crm={crm} person={me} />
          </div>
          <div className="col">
            <section className="card">
              <h2>Meetings today <span className="count">{data.meetings.length}</span></h2>
              {!data.meetings.length && <div className="muted small">None today.{!data.next.length && <> To set one, <a href="#/app/create?t=prepare">prepare it</a>.</>}</div>}
              {data.meetings.map((m) => <MeetingCard key={m.path} m={m} />)}
              {data.next.length > 0 && <div className="sub">Coming</div>}
              {data.next.slice(0, 4).map((m) => <a key={m.path} className="row-link" href={fileHref(m.path)}><RelDate d={m.date} /> <span className="row-link-t">{m.title}</span></a>)}
            </section>
            <YourComments crm={crm} />
            <section className="card">
              <h2>Latest contacts</h2>
              {data.latest.slice(0, 5).map((c) => <ContactLine key={c.row.interaction_id} crm={crm} c={c} />)}
              {!data.latest.length && <div className="muted small">None yet. When you talk to somebody, <button type="button" className="link" onClick={() => openCapture()}>note it</button>.</div>}
            </section>
            <section className="card">
              <h2>What has changed {since ? "since your last visit" : "this week"}</h2>
              {!commits && <Skeleton title={false} lines={4} />}
              {commits && !news.length && <div className="muted small">Nothing new.</div>}
              {news.slice(0, 5).map((c) => (
                <div key={c.sha} className="commit">
                  <div className="commit-t">{messageOf(c)}</div>
                  <div className="muted small"><b>{memberName(authorOf(c))}</b> · {commitWhen(c.date)}</div>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
