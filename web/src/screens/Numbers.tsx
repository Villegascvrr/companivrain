import React, { useMemo, useState } from "react";
import { ChartColumn, Check as CheckIcon, CircleHelp, Hourglass, TrendingDown, TrendingUp, X } from "lucide-react";
import { Bars, Columns, Legend, Lines, type Series, WithTable } from "../components/base/Charts";
import { PipeSwitch, usePipe } from "../components/crm/PipeSwitch";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico, Owner, PageHead } from "../components/base/ui";
import { type Check, checksOf } from "../lib/tables/checks";
import { config, member, memberName, settingsHref, team } from "../lib/brain/config";
import { type Crm, useCrm } from "../lib/crm/crm";
import type { Row } from "../lib/tables/csv";
import { readable, shortDate, today } from "../lib/text/dates";
import { money, pipelineId, severalPipelines, stageName, total, wonFirst } from "../lib/crm/deals";
import { kindName, KINDS } from "../lib/crm/followUps";
import { funnelOf } from "../lib/crm/funnel";
import { channelName } from "../lib/crm/interactions";
import { GOALS_PATH } from "../lib/docs/learnings";
import { companyById, companyName } from "../lib/tables/lookup";
import { marketOf } from "../lib/gtm/market";
import { ageing, answerCurves, contactedOf, type Contacted, CURVE_DAYS, ENOUGH, lossReasons, MATURE_DAYS, neededForDouble, ourResponseTimes, percent, type Rate, rate, round, splitBy } from "../lib/gtm/metrics";
import { isUnknown } from "../lib/tables/parse";
import { panelOf, type Period, PERIODS } from "../lib/gtm/panel";
import { pendingOf, SLOTS } from "../lib/crm/pending";
import { usualDays } from "../lib/crm/stageHistory";
import { STAGE_HISTORY } from "../lib/tables/tables";
import { setParams, useParam } from "../lib/screen/urlState";
import { useFile, useTable } from "../lib/screen/useFile";
import { companyHref, fileHref } from "../store";
import { resultsOf } from "./work/campaigns";
import { useCampaigns } from "./work/useCampaigns";
import { goalOf } from "./rhythm";
import "./rhythm.css";

// How it goes, from the tables of the CRM. The first part looks at a period and a person. The rest looks at everything since
// the first contact. Nothing is written here.

const SERIES: Series[] = [
  { name: "Sent", color: "var(--series-1)" },
  { name: "Received", color: "var(--series-2)" },
  { name: "Talked or met", color: "var(--series-3)" },
];
// From light to dark, for what has an order: stages and months.
const RAMP = ["#a9cbd2", "#8fbac3", "#74a8b3", "#5996a3", "#418392", "#2e7282", "#1f6472", "#124853"];
const rampOf = (i: number, n: number) => RAMP[n < 2 ? 3 : Math.round((i * (RAMP.length - 1)) / (n - 1))];
const monthName = (m: string) => readable(`${m}-01`, { month: "short", year: "numeric" });
const days = (n: number | null) => (n === null ? "" : `${round(n, 1)} ${n === 1 ? "day" : "days"}`);
const deals = (n: number) => `${n} ${n === 1 ? "deal" : "deals"}`;
const LONG = 12;
const FEW = 5; // One or two deals that stop are not a pattern.

// ---------- Pieces ----------
const RateText: React.FC<{ r: Rate }> = ({ r }) =>
  r.p === null ? <span className="rate weak">no data</span> : (
    <span className={`rate ${r.enough ? "" : "weak"}`} title={`${r.k} of ${r.n}. The real rate is between ${percent(r.low)} and ${percent(r.high)}, 95 times out of 100`}>
      {percent(r.p)} <span className="rate-i">{r.k} of {r.n}, {Math.round(100 * r.low!)} to {Math.round(100 * r.high!)}</span>{!r.enough && <span className="rate-f"> · too few to tell</span>}
    </span>
  );

const Change: React.FC<{ now: number; before: number; period: number }> = ({ now, before, period }) => {
  const d = now - before;
  if (!before && !now) return <span className="muted small">nothing in the {period} days before either</span>;
  return (
    <span className={`small ${d > 0 ? "g-up" : d < 0 ? "g-down" : "muted"}`}>
      {d !== 0 && <Ico i={d > 0 ? TrendingUp : TrendingDown} size={14} />}{d > 0 ? `+${d}` : d < 0 ? d : "the same as"} <span className="muted">{d !== 0 && "against "}the {period} days before ({before})</span>
    </span>
  );
};
const Table: React.FC<{ head: [string, boolean?][]; children: React.ReactNode }> = ({ head, children }) => (
  <div className="table-scroll">
    <table className="grid fun-table">
      <thead><tr>{head.map(([t, num]) => <th key={t} className={num ? "num" : undefined}>{t}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
const Part: React.FC<{ id: string; title: string; children: React.ReactNode; sub: React.ReactNode }> = ({ id, title, children, sub }) => (
  <>
    <h2 className="numbers-sec" id={id}>{title}</h2>
    <div className="muted small">{sub}</div>
    {children}
  </>
);
const PARTS: [string, string][] = [["activity", "Activity"], ["answers", "Who answers"], ["pipeline", "Pipeline"], ["us", "Our side"], ["quality", "Quality of the data"]];
const jump = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" });
};

// ---------- The goal, as goals.md says it ----------
// How far it is comes from the sentence, or from the deals that were won if Settings says so.
const GoalTile: React.FC<{ won: number }> = ({ won }) => {
  const counts = config().goal_counts === "won";
  const text = useFile(GOALS_PATH);
  const goal = text ? goalOf(text, counts ? won : undefined) : null;
  if (text === undefined) return <div className="panel-goal" />;
  return (
    <a className="panel-goal" href={goal ? fileHref(GOALS_PATH) : settingsHref("goal")}>
      <span className="g-tile-l">The goal</span>
      {goal?.target ? (
        <>
          <span className="panel-hero">{goal.now} <span>of {goal.target.toLocaleString("en-GB")}</span></span>
          <span className="g-meter" aria-hidden><span style={{ width: `${Math.min(100, (100 * goal.now!) / goal.target)}%` }} /></span>
        </>
      ) : <span className="panel-hero">{won} <span>won</span></span>}
      {goal?.target && !counts && <span className="small muted">as {GOALS_PATH} says</span>}
      {goal?.target && !counts && won !== goal.now && <span className="small late">The CRM has {won} won deals. If the goal counts them, say so in Settings, Goal</span>}
      <span className="small">{goal ? goal.text : "No goal yet. Write it in Settings, Goal, and it shows here."}</span>
    </a>
  );
};

// ---------- A period and a person ----------
const Activity: React.FC<{ crm: Crm; day: string; period: Period; owner: string | null }> = ({ crm, day, period, owner }) => {
  const x = useMemo(() => panelOf(crm, day, period, owner), [crm, day, period, owner]);
  const k = x.kpi;
  const [pipe] = usePipe();
  const daily = period <= 30;
  const of = `${owner ? `&owner=${owner}` : ""}${severalPipelines() ? "&pipeline=all" : ""}`;
  const columns = x.buckets.map((b) => ({
    label: b.from,
    short: daily ? readable(b.from, period === 7 ? { weekday: "short", day: "numeric" } : { day: "numeric" }) : readable(b.from),
    title: daily ? readable(b.from, { weekday: "short", day: "numeric", month: "short" }) : `${readable(b.from)} to ${readable(b.to)}`,
    values: [b.sent, b.received, b.talked],
  }));
  const open = x.stages.filter((s) => !s.closed && s.pipeline === pipe);
  const closed = x.stages.filter((s) => s.closed && s.deals.length && s.pipeline === pipe);
  const health = [
    { cls: "critical", i: X, t: "Step late", rows: x.health.late, href: `?risk=late${of}` },
    { cls: "serious", i: Hourglass, t: "Quiet", rows: x.health.quiet, href: `?risk=quiet${of}` },
    { cls: "warn", i: CircleHelp, t: "No next step", rows: x.health.noStep, href: `?risk=no-step${of}` },
  ].map((h) => ({ ...h, n: h.rows.length })).concat([{ cls: "good", i: CheckIcon, t: "Up to date", rows: [], n: x.health.fine, href: of.replace("&", "?") }]);
  const share = (rows: [string, number][], param: string) => rows.map(([key, value]) => ({ key, label: key, value, detail: value === 1 ? "company" : "companies", href: key === "Others" || key === "No data" ? undefined : `#/app/companies?${param}=${encodeURIComponent(key)}` }));
  return (
    <>
      <div className="panel-kpis">
        <GoalTile won={wonFirst(crm.deals).length} />
        <a className="g-tile" href={`#/app/pipeline?move=us${of}`}>
          <span className="g-tile-l">Open deals</span>
          <span className="g-tile-v">{k.open}</span>
          <span className="small muted">{severalPipelines() ? k.openBy.filter((p) => p.n).map((p) => `${p.n} ${p.name}`).join(", ") : money(k.openValue)} · {k.ourMove} waiting for us</span>
        </a>
        <div className="g-tile">
          <span className="g-tile-l">Won</span>
          <span className="g-tile-v">{k.wonNow.length}</span>
          <span className="small muted">{total(k.wonNow) > 0 && `${money(total(k.wonNow))} · `}{k.lostNow} lost · {k.wonBefore} won in the {period} days before</span>
        </div>
        <div className="g-tile"><span className="g-tile-l">Sent</span><span className="g-tile-v">{k.sent}</span><Change now={k.sent} before={k.sentBefore} period={period} /></div>
        <div className="g-tile"><span className="g-tile-l">Received</span><span className="g-tile-v">{k.received}</span><Change now={k.received} before={k.receivedBefore} period={period} /></div>
        <div className="g-tile" title="Of the companies we wrote to in the period, the ones that said something after it, by any channel">
          <span className="g-tile-l">Answered in these {period} days</span>
          <span className="g-tile-v">{k.answers.p === null ? "none yet" : percent(k.answers.p)}</span>
          <span className="small muted">{k.answers.k} of the {k.answers.n} companies we wrote to{k.answersBefore.p !== null && `, ${percent(k.answersBefore.p)} before`}</span>
        </div>
        <div className="g-tile"><span className="g-tile-l">Talked or met</span><span className="g-tile-v">{k.talked}</span><Change now={k.talked} before={k.talkedBefore} period={period} /></div>
      </div>
      <WithTable
        title={`Activity by ${daily ? "day" : "week"}`}
        sub="Every contact in the CRM. Point at a column to see its numbers."
        table={{ head: [daily ? "Day" : "Week", "Sent", "Received", "Talked or met"], rows: columns.map((c) => [c.title, ...c.values]) }}
      >
        <Legend series={SERIES} />
        <Columns data={columns} series={SERIES} />
      </WithTable>
      <div className="panel-grid">
        <WithTable
          title="Answers by channel"
          sub={`Of the companies we wrote to by each channel in these ${period} days, how many said something afterwards.`}
          table={{ head: ["Channel", "Messages", "Companies", "Answered", "Rate"], rows: x.channels.map((c) => [channelName(c.channel), c.sent, c.answers.n, c.answers.k, percent(c.answers.p)]) }}
        >
          {x.channels.length === 0 ? <div className="muted small">Nothing went out in this period.</div>
            : <Bars max={100} rows={x.channels.map((c) => ({ key: c.channel, label: channelName(c.channel), value: 100 * (c.answers.p ?? 0), text: `${percent(c.answers.p)} · ${c.answers.k}/${c.answers.n}`, detail: `companies, ${c.sent} messages` }))} />}
        </WithTable>
        <WithTable
          title="Health of the open deals"
          sub="The same counts as over the Pipeline. A deal can be in more than one."
          table={{ head: ["State", "Deals"], rows: health.map((h) => [h.t, h.n]) }}
        >
          <div className="panel-healths">
            {health.map((h) => (
              <a key={h.t} className={`panel-health ${h.cls}`} href={`#/app/pipeline${h.href}`} title={h.rows.map((d) => companyName(crm, d.company_id)).join(", ") || undefined}>
                <span className="panel-ico" aria-hidden><Ico i={h.i} size={12} /></span>
                <span className="panel-health-n">{h.n}</span>
                <span className="small">{h.t}</span>
              </a>
            ))}
          </div>
        </WithTable>
        <WithTable
          title="Deals by stage"
          sub={<>Where each open deal is today{closed.length > 0 && <>. Closed: {closed.map((s) => `${s.deals.length} ${s.name.toLowerCase()}`).join(", ")}</>}. How they pass from one to the next, in <a href="#/app/pipeline?v=funnel">the funnel</a>.</>}
          table={{ head: ["Stage", "Deals"], rows: x.stages.filter((s) => s.pipeline === pipe).map((s) => [s.name, s.deals.length]) }}
        >
          <PipeSwitch value={pipe} />
          <Bars rows={open.map((s, i) => ({ key: s.id, label: s.name, value: s.deals.length, color: rampOf(i, open.length), detail: s.deals.length === 1 ? "deal" : "deals", href: `#/app/pipeline?pipeline=${pipe}${owner ? `&owner=${owner}` : ""}` }))} />
        </WithTable>
        <WithTable
          title="Who carries what"
          sub={`The open deals of each one, and their contacts in these ${period} days.`}
          table={{ head: ["Person", "Open", "Our move", "Their move", "Step late", "Sent", "Received"], rows: x.people.map((p) => [memberName(p.person), p.open, p.ourMove, p.waiting, p.late, p.sent, p.received]) }}
        >
          <div className="panel-table-scroll">
            <table className="grid panel-owners">
              <thead><tr><th>Person</th><th>Open</th><th>Our move</th><th>Their move</th><th>Late</th><th>Sent</th><th>Received</th></tr></thead>
              <tbody>
                {x.people.map((p) => (
                  <tr key={p.person}>
                    <td><a href={`#/app/pipeline?owner=${p.person}${severalPipelines() ? "&pipeline=all" : ""}`}><Owner who={p.person} withName /></a></td>
                    <td>{p.open}</td><td>{p.ourMove}</td><td>{p.waiting}</td><td className={p.late ? "late" : ""}>{p.late}</td><td>{p.sent}</td><td>{p.received}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </WithTable>
        <WithTable title="Companies by fit" sub={<>{x.map.total} companies in the CRM. We have spoken or written to <b>{x.map.touched}</b> of them.</>} table={{ head: ["Fit", "Companies"], rows: x.map.fit }}>
          <div className="g-meter big" title={`${x.map.touched} of ${x.map.total} with some contact`}><span style={{ width: `${x.map.total ? (100 * x.map.touched) / x.map.total : 0}%` }} /></div>
          <div className="muted small g-sub">Companies with some contact on record</div>
          <Bars rows={share(x.map.fit, "fit")} />
        </WithTable>
        <WithTable title="Companies by country" sub="The six countries with more companies, and the rest together." table={{ head: ["Country", "Companies"], rows: x.map.countries }}>
          <Bars rows={share(x.map.countries, "country")} />
        </WithTable>
      </div>
    </>
  );
};

// ---------- Who answers ----------
const FromCampaigns: React.FC = () => {
  const list = useCampaigns()?.campaigns.map((c) => ({ c, r: resultsOf(c) })).filter(({ r }) => r.arrived > 0);
  if (!list?.length) return null;
  return (
    <section className="card g-card">
      <h2>First messages of campaigns</h2>
      <Table head={[["Campaign"], ["Arrived", true], ["Answered"], ["Interested", true]]}>
        {list.map(({ c, r }) => <tr key={c.id}><td><a href={`#/app/campaign/${c.id}?tab=results`}>{c.title}</a></td><td className="num">{r.arrived}</td><td><RateText r={rate(r.answered, r.arrived)} /></td><td className="num">{r.all.interested}</td></tr>)}
      </Table>
      <p className="muted small">People who did not know us. They are not in the other tables, because only the ones who answer enter the CRM.</p>
    </section>
  );
};
const SPLITS: { id: string; t: string; key: (crm: Crm, c: Contacted) => string }[] = [
  { id: "channel", t: "Channel", key: (_, c) => channelName(c.channel) },
  ...["country", "type", "fit", "source"].map((col) => ({ id: col, t: col[0].toUpperCase() + col.slice(1), key: (crm: Crm, c: Contacted) => companyById(crm, c.company_id)?.[col] ?? "" })),
  // The segment is the one of the main division. A company that nobody can place goes with no name.
  { id: "segment", t: "Segment", key: (crm, c) => { const w = marketOf(crm, today()); const row = w.rowOf.get(c.company_id); return row ? w.segmentsOf(row).map((s) => w.segment.get(s)!).filter((s) => s.by === w.market.divisions.find((d) => d.main)?.id).map((s) => s.name).join(" and ") : ""; } },
];
const Answers: React.FC<{ crm: Crm; day: string }> = ({ crm, day }) => {
  const [by, setBy] = useParam("by", "channel");
  const split = SPLITS.find((s) => s.id === by) ?? SPLITS[0];
  const [all, setAll] = useState(false);
  const contacted = useMemo(() => contactedOf(crm, day), [crm, day]);
  const old = contacted.filter((c) => c.mature);
  const rows = splitBy(old, (c) => split.key(crm, c));
  const together = rate(old.filter((c) => c.answered || c.talked).length, old.length);
  const curves = useMemo(() => answerCurves(contacted, day), [contacted, day]);
  const needed = neededForDouble(together.p);
  const drawn = curves.filter((c) => c.points.length > 0);
  const lines = drawn.map((c, i) => ({ name: monthName(c.month), color: rampOf(i, drawn.length), dashed: c.n < ENOUGH, points: c.points.map((p) => ({ x: p.day, y: 100 * p.p!, detail: `${p.k} of ${p.n}` })) }));
  return (
    <Part id="answers" title="Who answers" sub={<>It counts companies and not messages, from the first contact. Only the ones first contacted {MATURE_DAYS} days ago or more, {old.length} of {contacted.length}, because the rest can still answer. Everybody together: <RateText r={together} />. The companies of a campaign that never answered are not contacts, so they are not here. Their rate is in <a href="#/app/campaigns">Campaigns</a>.</>}>
      <div className="numbers-grid channel">
        <section className="card g-card">
          <div className="g-card-h">
            <h2>By {split.t.toLowerCase()}</h2>
            <span className="seg small">{SPLITS.map((s) => <button key={s.id} className={s === split ? "on" : ""} aria-pressed={s === split} onClick={() => setBy(s.id)}>{s.t}</button>)}</span>
          </div>
          <Table head={[[split.t], ["Companies", true], ["Answered or talked"], ["Talked", true], ["Won", true]]}>
            {(all ? rows : rows.slice(0, LONG)).map((r) => <tr key={r.key}><td>{r.key}</td><td className="num">{r.n}</td><td><RateText r={r.answered} /></td><td className="num">{r.talked}</td><td className="num">{r.won}</td></tr>)}
          </Table>
          {rows.length > LONG && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${rows.length}`}</button>}
          <p className="muted small">The range is where the real rate can be, 95 times out of 100. Below {ENOUGH} companies it is too few to tell.{needed && ` To see whether something doubles today's rate, each group needs ${needed}.`}</p>
        </section>
        <WithTable
          title="How long they take to answer"
          sub="Companies that had written back by each day, one line for each month of first contact. A dashed line has too few companies."
          table={{ head: ["Month", "Companies", ...CURVE_DAYS.map((d) => `Day ${d}`)], rows: curves.map((c) => [monthName(c.month), c.n, ...CURVE_DAYS.map((d) => percent(c.points.find((p) => p.day === d)?.p ?? null))]) }}
        >
          <Legend series={lines} />
          {lines.length > 0 ? <Lines series={lines} xs={CURVE_DAYS} fmtX={(x) => `${x} d`} fmtY={(y) => `${Math.round(y)}%`} maxY={100} /> : <div className="muted small">No month is old enough yet.</div>}
        </WithTable>
        <FromCampaigns />
      </div>
    </Part>
  );
};

// ---------- Pipeline ----------
const Pipeline: React.FC<{ crm: Crm; day: string }> = ({ crm, day }) => {
  const [pipe] = usePipe();
  const f = useMemo(() => funnelOf(crm.deals, day, pipe), [crm.deals, day, pipe]);
  const ages = useMemo(() => ageing(crm, day).filter((a) => pipelineId(a.deal) === pipe), [crm, day, pipe]);
  const reasons = lossReasons(f.lost);
  const chances = f.rows.some((r) => r.chance !== null && r.chance < 1);
  const usual = usualDays(useTable(STAGE_HISTORY.path) ?? [], crm.deals, FEW);
  const [all, setAll] = useState(false);
  // Where the smallest part goes on. With few deals in a stage there is nothing to say.
  const passes = f.rows.filter((r) => r.pass !== null && r.reached >= FEW).map((r) => r.pass!);
  const worst = f.rows.find((r) => r.reached >= FEW && r.pass === Math.min(...passes));
  return (
    <Part id="pipeline" title="Pipeline" sub={<>{severalPipelines() ? "One pipeline at a time, because each one goes its own way" : "The deals in the CRM"}, {f.open.length} open, {f.won.length} won and {f.lost.length} lost. A lost deal counts up to the stage where it was lost.</>}>
      <PipeSwitch value={pipe} />
      <div className="fun-kpis">
        <div className="fun-kpi"><b>{f.open.length}</b><span>open, worth {money(f.openValue)}</span></div>
        {f.expectedValue !== null && <div className="fun-kpi" title="The value of each open deal times the chance that you wrote for its stage"><b>{money(Math.round(f.expectedValue))}</b><span>expected, by the chances you wrote</span></div>}
        <div className="fun-kpi"><b>{f.won.length}</b><span>won, worth {money(f.won.reduce((s, d) => s + (Number(d.value_eur) || 0), 0))}</span></div>
        <div className="fun-kpi"><b>{f.won.length + f.lost.length ? percent(f.won.length / (f.won.length + f.lost.length)) : "none"}</b><span>of the {f.won.length + f.lost.length} closed ones were won</span></div>
      </div>
      <div className="numbers-grid two">
        <section className="card g-card">
          <div className="g-card-h"><h2>From one stage to the next</h2></div>
          <div className="muted small g-sub">How many deals got to each stage, and how many of those went on.{chances ? <> The chance is the one you wrote in <a href={settingsHref("pipeline")}>Settings</a>.</> : ""}{usual.size > 0 && <> The days in a stage are a median, and only where {FEW} deals or more have left it.</>}</div>
          <Table head={[["Stage"], ["Now", true], ["Value", true], ["Got here", true], ["Went on", true], ["Median age", true], ...(usual.size ? [["Days in it", true] as [string, boolean]] : []), ...(chances ? [["Chance", true] as [string, boolean]] : [])]}>
            {f.rows.map((r) => <tr key={r.id} className={r === worst && worst.pass! < 100 ? "bottleneck" : ""}><td>{r.name}</td><td className="num">{r.now.length}</td><td className="num">{r.value ? money(r.value) : ""}</td><td className="num">{r.reached}</td><td className="num">{r.pass === null ? "" : `${r.pass}%`}</td><td className="num">{days(r.medianDays)}</td>{usual.size > 0 && <td className="num" title={usual.has(r.id) ? `The median of the ${usual.get(r.id)!.deals} deals that have left it` : undefined}>{usual.has(r.id) ? days(Math.round(usual.get(r.id)!.days)) : ""}</td>}{chances && <td className="num">{r.chance === null ? "" : `${Math.round(100 * r.chance)}%`}</td>}</tr>)}
          </Table>
        </section>
        <section className="card g-card">
          <div className="g-card-h"><h2>Why we lost</h2></div>
          <div className="muted small g-sub">By the reason that was chosen, with the words of each one.</div>
          {reasons.length === 0 ? <div className="muted small">No lost deals.</div> : (
            <Table head={[["Reason"], ["Deals", true], ["Which"]]}>
              {reasons.map((r) => <tr key={r.reason}><td>{r.reason}</td><td className="num">{r.deals.length}</td><td>{r.deals.map((d, i) => <React.Fragment key={d.deal_id}>{i > 0 && ", "}<a href={companyHref(d.company_id)}>{companyName(crm, d.company_id)}</a>{d.lost_kind && d.lost_reason && <span className="muted small">. {d.lost_reason}</span>}</React.Fragment>)}</td></tr>)}
            </Table>
          )}
        </section>
      </div>
      <section className="card g-card">
        <div className="g-card-h"><h2>How old the open deals are</h2></div>
        <div className="muted small g-sub">In red, the ones twice as old as the median of their stage, or with more than {MATURE_DAYS} days in silence. {deals(ages.filter((a) => a.slow).length)} of {ages.length}.</div>
        <Table head={[["Company"], ["Stage"], ["Owner"], ["Age", true], ["Median of the stage", true], ["In silence", true], ["Value", true]]}>
          {(all ? ages : ages.slice(0, LONG)).map(({ deal: d, age, silent, median, slow }) => (
            <tr key={d.deal_id}><td><a href={companyHref(d.company_id)}>{companyName(crm, d.company_id)}</a></td><td>{stageName(d.stage)}</td><td><Owner who={d.owner} withName /></td><td className={`num ${slow ? "late" : ""}`}>{days(age)}</td><td className="num">{days(median)}</td><td className={`num ${(silent ?? 0) > MATURE_DAYS ? "late" : ""}`}>{silent === null ? "never spoken" : days(silent)}</td><td className="num">{money(d.value_eur)}</td></tr>
          ))}
        </Table>
        {ages.length > LONG && <button className="link small numbers-detail" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${ages.length}`}</button>}
      </section>
    </Part>
  );
};

// ---------- Our side ----------
const OurSide: React.FC<{ crm: Crm; day: string }> = ({ crm, day }) => {
  const speed = useMemo(() => ourResponseTimes(crm), [crm]);
  const ids = team().map((p) => p.id);
  const pending = [...ids, "nobody"].map((who) => ({ who, p: pendingOf(crm.followUps, who, day, ids) })).filter((x) => x.who !== "nobody" || x.p.n.total + x.p.n.old > 0);
  const kinds = KINDS.filter((k) => pending.some((x) => x.p.byKind.some((g) => g.kind === k.id)));
  const slots = SLOTS.filter((s) => s.id !== "none" || pending.some((x) => x.p.items.some((i) => i.slot === "none")));
  return (
    <Part id="us" title="Our side" sub="How fast we answer, and what each one has open.">
      <div className="numbers-grid two">
        <section className="card g-card">
          <div className="g-card-h"><h2>How long we take to answer</h2></div>
          <div className="muted small g-sub">Days from the first message of their turn to our next contact, by the owner of the deal.</div>
          <Table head={[["Person"], ["Answers", true], ["Median", true], ["Three of four in", true], ["Same day", true], ["Waiting now", true]]}>
            {speed.people.map((p) => <tr key={p.person}><td><Owner who={p.person} withName /></td><td className="num">{p.n}</td><td className="num">{days(p.median)}</td><td className="num">{days(p.p75)}</td><td className="num">{p.sameDay}</td><td className={`num ${p.waiting ? "late" : ""}`}>{p.waiting}</td></tr>)}
            <tr className="total"><td>Everybody</td><td className="num">{speed.total.n}</td><td className="num">{days(speed.total.median)}</td><td className="num">{days(speed.total.p75)}</td><td className="num">{speed.people.reduce((s, p) => s + p.sameDay, 0)}</td><td className="num">{speed.total.waiting}</td></tr>
          </Table>
          {speed.total.waiting > 0 && <a className="small" href="#/app/messages?t=in">See who is waiting for an answer</a>}
        </section>
        <section className="card g-card">
          <div className="g-card-h"><h2>Follow-ups by person</h2></div>
          <div className="muted small g-sub">What is open today, by when it is due and by kind. What has been overdue for more than two weeks is apart.</div>
          <Table head={[["Person"], ...slots.map((s) => [s.t, true] as [string, boolean]), ["Too old", true], ...kinds.map((k) => [kindName(k.id), true] as [string, boolean])]}>
            {pending.map(({ who, p }) => (
              <tr key={who}>
                <td><a href={`#/app/todo?of=${who}`}><Owner who={who === "nobody" ? "" : who} withName /></a></td>
                {slots.map((s) => { const n = p.items.filter((i) => i.slot === s.id).length; return <td key={s.id} className={`num ${n ? s.cls : ""}`}>{n}</td>; })}
                <td className="num">{p.n.old}</td>
                {kinds.map((k) => <td key={k.id} className="num">{p.byKind.find((g) => g.kind === k.id)?.items.length ?? 0}</td>)}
              </tr>
            ))}
          </Table>
        </section>
      </div>
    </Part>
  );
};

// ---------- Quality ----------
const CHECK_NAME: Record<string, string> = {
  draft: "Messages written and not sent", quiet: "Open deals with nobody talking", late: "Next steps whose day has passed", "no date": "Deals without a next step", move: "They spoke last and the deal says it is their move",
  missing: "Deals without what their stage needs", "no contact": "Deals with no contact on record", repeated: "Rows that look repeated", stage: "Deals in a stage that is not there any more", owner: "Open deals of somebody who has left",
  fact: "Facts where two sources disagree", fit: "Deals whose tier the evidence does not back",
};
const FILLED: { t: string; of: (crm: Crm) => Row[]; col: string }[] = [
  { t: "Companies with a fit", of: (c) => c.companies, col: "fit" },
  { t: "Companies with a source", of: (c) => c.companies, col: "source" },
  { t: "People with an email", of: (c) => c.people, col: "email" },
  { t: "People with a role", of: (c) => c.people, col: "role" },
  { t: "Deals with a value", of: (c) => c.deals, col: "value_eur" },
  { t: "Deals with who decides", of: (c) => c.deals, col: "decision_maker" },
];
const Quality: React.FC<{ crm: Crm; day: string }> = ({ crm, day }) => {
  const kinds = useMemo(() => {
    const m = new Map<string, Check[]>();
    for (const c of checksOf(crm, day)) m.set(c.kind, [...(m.get(c.kind) ?? []), c]);
    return [...m].sort((a, b) => b[1].length - a[1].length);
  }, [crm, day]);
  return (
    <Part id="quality" title="Quality of the data" sub="These numbers are as good as what is written. This is what is missing or does not add up.">
      <div className="numbers-grid two">
        <section className="card g-card">
          <div className="g-card-h"><h2>What does not add up</h2><a className="small" href="#/app/learnings">Decide what to do</a></div>
          {kinds.length === 0 ? <div className="muted small">Everything adds up.</div> : (
            <Table head={[["Check"], ["Rows", true], ["Which"]]}>
              {kinds.map(([kind, cs]) => <tr key={kind}><td>{CHECK_NAME[kind] ?? kind}</td><td className="num">{cs.length}</td><td className="small">{cs.slice(0, 4).map((c, i) => <React.Fragment key={c.id}>{i > 0 && ", "}<a href={companyHref(c.company_id)} title={c.text}>{companyName(crm, c.company_id)}</a></React.Fragment>)}{cs.length > 4 && ` and ${cs.length - 4} more`}</td></tr>)}
            </Table>
          )}
        </section>
        <section className="card g-card">
          <div className="g-card-h"><h2>How complete it is</h2></div>
          <Bars max={100} rows={FILLED.map((f) => {
            const rows = f.of(crm);
            const n = rows.filter((r) => !isUnknown(r[f.col])).length;
            return { key: f.t, label: f.t, value: rows.length ? (100 * n) / rows.length : 0, text: `${n} of ${rows.length}`, detail: "filled in" };
          })} />
        </section>
      </div>
    </Part>
  );
};

export const Numbers: React.FC = () => {
  const crm = useCrm();
  const day = today();
  const [p, setP] = useParam("days", "30");
  const [who, setWho] = useParam("owner");
  if (!crm) return <div className="page wide"><Skeleton lines={10} /></div>;
  const period = PERIODS.find((x) => String(x) === p) ?? 30;
  const owner = member(who) ? who : null;
  const first = crm.interactions.map((i) => i.date).sort()[0];
  if (!crm.interactions.length && !crm.deals.length) {
    return (
      <div className="page wide">
        <PageHead title="Numbers" context="How it goes, from what is written in the CRM." />
        <Blank i={ChartColumn} title="There is nothing to count yet" action={<><a className="btn primary" href="#/app/create?t=company">Add a company</a><a className="btn" href="#/app/pipeline">Open a deal</a></>}>
          Note the calls and messages with your customers and open a deal with each one. The numbers come from there.
        </Blank>
      </div>
    );
  }
  return (
    <div className="page wide panel metrics numbers">
      <PageHead title="Numbers" context={`How it goes, from what is written in the CRM${first ? ` since ${shortDate(first)}` : ""}.`} />
      <nav className="outline-sec" aria-label="Sections">{PARTS.map(([id, t]) => <a key={id} href={`#${id}`} onClick={jump(id)}>{t}</a>)}</nav>
      <div className="panel-filters" id="activity">
        <div className="seg" role="group" aria-label="Period">{PERIODS.map((x) => <button key={x} className={x === period ? "on" : ""} aria-pressed={x === period} onClick={() => setP(String(x))}>{x} days</button>)}</div>
        <div className="seg" role="group" aria-label="Owner">
          <button className={owner ? "" : "on"} aria-pressed={!owner} onClick={() => setParams({ owner: null })}>Everybody</button>
          {team().map((x) => <button key={x.id} className={owner === x.id ? "on" : ""} aria-pressed={owner === x.id} onClick={() => setWho(x.id)}>{memberName(x.id)}</button>)}
        </div>
        <span className="muted small">These two only change this first part.</span>
      </div>
      <Activity crm={crm} day={day} period={period} owner={owner} />
      <Answers crm={crm} day={day} />
      <Pipeline crm={crm} day={day} />
      <OurSide crm={crm} day={day} />
      <Quality crm={crm} day={day} />
    </div>
  );
};
