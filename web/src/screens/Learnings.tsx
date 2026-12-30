import React, { useMemo, useState } from "react";
import { GraduationCap, Lightbulb, Target, TriangleAlert } from "lucide-react";
import { askText } from "../components/base/Dialog";
import { AskOne } from "../components/first/Guide";
import { Markdown } from "../components/docs/Markdown";
import { MdLine } from "../components/docs/MdLine";
import { Skeleton } from "../components/base/Skeleton";
import { useRun } from "../components/base/useRun";
import { Blank, Ico, Owner, PageHead } from "../components/base/ui";
import { member, memberName } from "../lib/brain/config";
import { type Crm, useCrm } from "../lib/crm/crm";
import type { Row } from "../lib/tables/csv";
import { shortDate, today } from "../lib/text/dates";
import { plainText } from "../lib/docs/docs";
import { opUndoNewFollowUp } from "../lib/crm/followUps";
import { CHANGES_PATH, changesIn, type Decision, DECISIONS_PATH, GOALS_PATH, type Lesson, LESSONS_PATH, notAnswered, opAnswerChange, opsOfAnswer, opUnanswer, parseDecisions, parseLessons, type Proposal, proposalsOf, taskOf } from "../lib/docs/learnings";
import { companyById } from "../lib/tables/lookup";
import { ENOUGH, percent } from "../lib/gtm/metrics";
import { DECISIONS, oneLine, opRemoveNew } from "../lib/tables/tables";
import { useFile, useTable } from "../lib/screen/useFile";
import { companyHref, fileHref, go, useBrain } from "../store";
import { type Finding, findingsOf } from "./rhythm";
import "./rhythm.css";

// What the company knows by now: what does not add up and what to do about it, what the numbers say, the lessons that cost
// something, and the decisions with their reason. Lessons and decisions are read from their documents.

// ---------- What the numbers say ----------
const GROUPS: { id: Finding["kind"]; t: string }[] = [
  { id: "works", t: "What works" },
  { id: "fails", t: "What does not" },
  { id: "bottleneck", t: "Where it gets stuck" },
  { id: "who", t: "Who we are selling to" },
  { id: "data", t: "What we do not know" },
];

const Findings: React.FC<{ rows: Finding[] }> = ({ rows }) => (
  <>
    {GROUPS.map((g) => {
      const own = rows.filter((r) => r.kind === g.id);
      return own.length > 0 && (
        <section key={g.id} className={`lrn-group lrn-${g.id}`}>
          <h2>{g.t} <span className="count">{own.length}</span></h2>
          <div className="lrn-frame">{own.map((f) => (
            <div key={f.id} className="lrn-card">
              <div className="lrn-card-top">
                <b>{f.title}</b>
                <span className="lrn-figure">{f.figure}</span>
                {f.rate && <span className={`lrn-conf ${f.rate.enough ? "high" : ""}`} title={`The real rate is between ${percent(f.rate.low)} and ${percent(f.rate.high)}. Below ${ENOUGH} companies it is too few to tell`}>{f.rate.enough ? "enough cases" : "too few to tell"}</span>}
                <a className="small" href={f.href}>See it</a>
              </div>
              {f.detail && <div className="muted small">{f.detail}</div>}
            </div>
          ))}</div>
        </section>
      );
    })}
  </>
);

// ---------- Proposals ----------
// The company is next to the title, and the days are said as everywhere else.
const inPlain = (why: string) => {
  const t = why.replace(/^[^:]+:\s+/, "").replace(/\d{4}-\d{2}-\d{2}/g, (d) => shortDate(d));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const names = (who: string) => who.split(/,\s*/).map((w) => (member(w) ? memberName(w) : w)).join(", ");

const ProposalRow: React.FC<{ p: Proposal; crm: Crm }> = ({ p, crm }) => {
  const { me } = useBrain();
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const change = p.about === CHANGES_PATH;
  const company = companyById(crm, p.company_id);
  const answer = async (decision: "approved" | "rejected") => {
    const note = decision === "rejected" ? await askText(change ? `Why not? "${p.title}". The agent reads your reason before it proposes anything like it` : `Why not? "${p.title}" for ${p.why.split(":")[0]}. It can be left empty`, "Reject") : "";
    if (note === null) return;
    setBusy(true);
    const row = { date: today(), action: p.id, decision, by: me, note: oneLine(note) };
    const undo = [
      opRemoveNew(DECISIONS, row, `take back the answer to ${p.id}`),
      ...(decision === "approved" ? [opUndoNewFollowUp(taskOf(p, me))] : []),
    ];
    await run(opsOfAnswer(p, decision, me, note), decision === "approved" ? `Approved. ${memberName(p.owner || me)} has it for tomorrow` : "Rejected. It will not come back", undo, true);
    setBusy(false);
  };
  return (
    <div className={`lrn-alert ${/^(late|draft|move)-/.test(p.id) ? "high" : ""}`}>
      <span className="lrn-alert-i"><Ico i={change ? Lightbulb : TriangleAlert} /></span>
      <div className="lrn-alert-t">
        <div className="lrn-alert-top"><b>{p.title}</b> {company && <a className="small" href={companyHref(p.company_id)}>{company.name}</a>} {p.owner && <Owner who={p.owner} withName />}</div>
        <div className="lrn-alert-d small">{inPlain(p.why)} <span className="muted">({change ? <a href={fileHref(CHANGES_PATH)}>{p.about}</a> : p.about})</span></div>
      </div>
      <div className="actions">
        <button disabled={busy} onClick={() => void answer("approved")}>Approve</button>
        <button disabled={busy} onClick={() => void answer("rejected")}>Reject</button>
      </div>
    </div>
  );
};

const ToDecide: React.FC<{ rows: Proposal[]; crm: Crm }> = ({ rows, crm }) => {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <section className="lrn-alerts" id="decide">
      <h2>To decide <span className="count">{rows.length}</span></h2>
      {rows.length === 0 ? <div className="muted small">Everything adds up in the tables, or it has an answer.</div> : <p className="muted small">What does not add up in the tables, and what to do about each one. Approving leaves the task for tomorrow with its owner. Rejecting takes it off this list, and the agent does not ask again until there is something new.</p>}
      {shown.length > 0 && <div className="lrn-frame">{shown.map((p) => <ProposalRow key={p.id} p={p} crm={crm} />)}</div>}
      {rows.length > 8 && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${rows.length}`}</button>}
    </section>
  );
};

// A change in how we work: what would change, why, and where. The yes does not change it. The agent does, when it finds it.
// Those with figures behind come from playbooks/changes.md, and the others are rows of crm/proposals.csv.
const Changes: React.FC<{ rows: Row[]; counted: Proposal[]; crm: Crm }> = ({ rows, counted, crm }) => {
  const { me, files } = useBrain();
  const run = useRun();
  const [busy, setBusy] = useState<string | null>(null);
  if (!rows.length && !counted.length) return null;
  const answer = async (r: Row, decision: "approved" | "rejected") => {
    const note = decision === "rejected" ? await askText(`Why not? "${r.title}". The agent reads your reason before it proposes anything like it`, "Reject") : "";
    if (note === null) return;
    setBusy(r.proposal_id);
    await run(opAnswerChange(r, decision, me, note), decision === "approved" ? "Approved. The agent makes the change the next time that it tidies up" : "Rejected. The agent will not propose it again without something new", opUnanswer(r, me, decision, note), true);
    setBusy(null);
  };
  return (
    <section className="lrn-alerts" id="changes">
      <h2>The agent proposes a change <span className="count">{rows.length + counted.length}</span></h2>
      <p className="muted small">In how you work. Nothing changes until somebody says yes, and a no is remembered with its reason.</p>
      <div className="lrn-frame">{rows.map((r) => (
        <div key={r.proposal_id} className="lrn-alert">
          <span className="lrn-alert-i"><Ico i={Lightbulb} /></span>
          <div className="lrn-alert-t">
            <div className="lrn-alert-top"><b>{r.title}</b> {r.file && (files.some((f) => f.path === r.file) ? <a className="small" href={fileHref(r.file)}>{r.file}</a> : <span className="muted small">{r.file}</span>)}</div>
            <div className="lrn-alert-d small">{r.why} <span className="muted">({shortDate(r.date)})</span></div>
          </div>
          <div className="actions">
            <button disabled={busy === r.proposal_id} onClick={() => void answer(r, "approved")}>Approve</button>
            <button disabled={busy === r.proposal_id} onClick={() => void answer(r, "rejected")}>Reject</button>
          </div>
        </div>
      ))}{counted.map((p) => <ProposalRow key={p.id} p={p} crm={crm} />)}</div>
    </section>
  );
};

const Closed: React.FC<{ rows: Row[]; crm: Crm }> = ({ rows, crm }) => {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const about = (action: string) => {
    const id = action.match(/[A-Z]\d{4,}$/)?.[0] ?? "";
    const company = companyById(crm, id) ?? companyById(crm, [...crm.deals, ...crm.interactions].find((r) => r.deal_id === id || r.interaction_id === id)?.company_id ?? "");
    return `${action.replace(/-?[A-Z]\d{4,}$/, "").replace(/-/g, " ")}${company ? `, ${company.name}` : ""}`;
  };
  return (
    <section className="card">
      <h2>Answered <span className="count">{rows.length}</span></h2>
      {(all ? rows : rows.slice(0, 6)).map((r) => (
        <div key={r.proposal_id} className="lrn-act greyed">
          <div className="lrn-act-t"><b className="lrn-about">{r.title || about(r.action)}</b>{r.note && <div className="small">"{r.note}"</div>}</div>
          <span className="tag grey">{r.decision === "done" ? "approved and done" : r.decision} by {memberName(r.by)} · {shortDate(r.answered || r.date)}</span>
        </div>
      ))}
      {rows.length > 6 && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${rows.length}`}</button>}
    </section>
  );
};

// ---------- Documents ----------
const LessonCard: React.FC<{ l: Lesson }> = ({ l }) => (
  <details className="lrn-card">
    <summary><span className="lrn-n">{l.n}</span><span className="lrn-sum"><b>{plainText(l.rule) || l.title}</b>{l.rule && <span className="muted small">{l.title}</span>}</span></summary>
    {l.story && <Markdown text={l.story} from={LESSONS_PATH} />}
  </details>
);
const DecisionCard: React.FC<{ d: Decision }> = ({ d }) => (
  <details className="lrn-card">
    <summary>
      <span className="lrn-when muted small">{shortDate(d.date)}</span>
      <span className="lrn-sum"><b className={d.reversed ? "muted" : ""}>{d.title}</b>{d.who && <span className="muted small">{names(d.who)}</span>}</span>
      {d.reversed && <span className="tag grey">replaced</span>}
    </summary>
    <MdLine text={d.body} from={DECISIONS_PATH} />
  </details>
);

export const Learnings: React.FC = () => {
  const crm = useCrm();
  const day = today();
  const lessonsText = useFile(LESSONS_PATH);
  const decisionsText = useFile(DECISIONS_PATH);
  const changes = useFile(CHANGES_PATH);
  const answered = useTable(DECISIONS.path);
  const [allDecisions, setAllDecisions] = useState(false);
  const found = useMemo(() => crm && { proposals: proposalsOf(crm, day, changes), findings: findingsOf(crm, day) }, [crm, day, changes]);
  if (!crm || !found || !answered || lessonsText === undefined || decisionsText === undefined) return <div className="page wide"><Skeleton /></div>;
  const open = notAnswered(found.proposals, answered, crm);
  const lessons = parseLessons(lessonsText ?? "");
  const decisions = parseDecisions(decisionsText ?? "");
  return (
    <div className="page wide learnings">
      <PageHead
        title="Learnings"
        context={<>What does not add up, what the numbers say, and what we have learned and decided. The rates, with their range, in <a href="#/app/numbers">Numbers</a>.</>}
        more={[{ t: "The goal and this week's bets", i: Target, run: () => go(fileHref(GOALS_PATH)) }]}
      />
      <Changes rows={changesIn(answered).filter((r) => r.decision === "proposed")} counted={open.filter((p) => p.about === CHANGES_PATH)} crm={crm} />
      <ToDecide rows={open.filter((p) => p.about !== CHANGES_PATH)} crm={crm} />
      <Findings rows={found.findings} />
      <section className="lrn-group" id="lessons">
        <h2>Lessons <span className="count">{lessons.length}</span> <a className="small lrn-doc" href={fileHref(LESSONS_PATH)}>Open the document</a></h2>
        {lessons.length === 0 ? (
          <Blank compact i={GraduationCap} title="No lessons yet" action={<AskOne page="learnings" />}>When something goes wrong, tell the agent what happened and what it cost. The rule goes in bold in {LESSONS_PATH}, and every session reads it.</Blank>
        ) : (
          <><p className="muted small">The rule of each one. Open it to see what happened and what it cost.</p><div className="lrn-frame">{lessons.map((l) => <LessonCard key={l.n} l={l} />)}</div></>
        )}
      </section>
      <section className="lrn-group" id="decisions">
        <h2>Decisions <span className="count">{decisions.length}</span> <span className="lrn-doc"><a className="small" href={fileHref(DECISIONS_PATH)}>Open the document</a> <a className="small" href="#/app/create?t=decision">New decision</a></span></h2>
        {decisions.length === 0 ? <Blank compact title="No decisions yet">Write them in {DECISIONS_PATH} with the date, who decided and why.</Blank>
          : <div className="lrn-frame">{(allDecisions ? decisions : decisions.slice(0, 8)).map((d) => <DecisionCard key={`${d.date} ${d.title}`} d={d} />)}</div>}
        {decisions.length > 8 && <button className="link small" onClick={() => setAllDecisions(!allDecisions)}>{allDecisions ? "Show less" : `See all ${decisions.length}`}</button>}
      </section>
      <Closed rows={answered.filter((r) => r.decision !== "proposed").reverse()} crm={crm} />
    </div>
  );
};
