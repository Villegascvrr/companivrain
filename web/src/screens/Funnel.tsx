import React from "react";
import { Filter } from "lucide-react";
import { PipeSwitch, usePipe } from "../components/crm/PipeSwitch";
import { Blank } from "../components/base/ui";
import type { Crm, Row } from "../lib/crm/crm";
import { config, settingsHref } from "../lib/brain/config";
import { today } from "../lib/text/dates";
import { money, pipelineId, stepLate } from "../lib/crm/deals";
import { funnelOf } from "../lib/crm/funnel";
import { companyById, companyName } from "../lib/tables/lookup";
import { sourceOf } from "./salesLogic";

// The funnel of the pipeline. Every deal counts, whoever owns it.

const Names: React.FC<{ crm: Crm; deals: Row[] }> = ({ crm, deals }) => (
  <>
    {deals.slice(0, 12).map((d, i) => <React.Fragment key={d.deal_id}>{i > 0 && ", "}<a href={`#/app/pipeline?d=${d.deal_id}`}>{companyName(crm, d.company_id)}</a></React.Fragment>)}
    {deals.length > 12 && ` and ${deals.length - 12} more`}
  </>
);

export const Funnel: React.FC<{ crm: Crm }> = ({ crm }) => {
  const [pipe, setPipe] = usePipe();
  if (!crm.deals.length) return <Blank i={Filter} title="No deals yet">With the first deals, here you see how many get to each stage and where they get stuck.</Blank>;
  const f = funnelOf(crm.deals, today(), pipe);
  const most = Math.max(1, ...f.rows.map((r) => r.reached));
  const late = (r: { now: Row[] }) => r.now.filter(stepLate).length;
  // Where most steps are late. With a tie there is no bottleneck to point at.
  const worst = Math.max(...f.rows.map(late));
  const tied = f.rows.filter((r) => late(r) === worst);
  const stuck = worst > 0 && tied.length === 1 ? tied[0] : null;
  const sources = new Map<string, number>();
  for (const d of crm.deals.filter((x) => pipelineId(x) === pipe)) {
    const s = sourceOf(companyById(crm, d.company_id)) || "Not written";
    sources.set(s, (sources.get(s) ?? 0) + 1);
  }
  const bySource = [...sources].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // Only the reasons that come up more than once say something.
  const same = new Map<string, number>();
  for (const d of f.lost) if (d.lost_reason) same.set(d.lost_reason, (same.get(d.lost_reason) ?? 0) + 1);
  const reasons = [...same.values()].some((n) => n > 1) ? [...same].sort((a, b) => b[1] - a[1]) : [];
  return (
    <div className="funnel-view">
      <PipeSwitch value={pipe} set={setPipe} />
      <div className="fun-kpis">
        {f.expectedValue !== null && <div className="fun-kpi"><b>{money(Math.round(f.expectedValue))}</b><span>expected from the open deals</span></div>}
        <div className="fun-kpi"><b>{f.open.length}</b><span>open, worth {money(f.openValue)}</span></div>
        <div className="fun-kpi"><b>{f.won.length}</b><span>won</span></div>
        <div className="fun-kpi"><b>{f.lost.length}</b><span>lost</span></div>
      </div>
      <p className="muted small">
        {f.expectedValue !== null
          ? <>Expected is the value of each open deal by your chance of winning it from its stage. You wrote them in <a href={settingsHref("pipeline")}>Settings</a> ({f.rows.filter((r) => r.chance !== null && r.chance < 1).map((r) => `${r.name.toLowerCase()} ${Math.round(r.chance! * 100)}%`).join(", ")}).</>
          : <>No forecast here, because there is no chance written for each stage. When you know how often you win from each one, <a href={settingsHref("pipeline")}>write it in Settings</a>.</>}
      </p>
      <section className="card">
        <h2>How many got to each stage</h2>
        <div className="muted small">A deal counts in its stage and in all the ones before. A lost one counts up to the stage where it was lost, and only in the first if nobody wrote it.</div>
        <div className="fun-bars" role="table" aria-label="Deals that got to each stage">
          {f.rows.map((r) => (
            <div key={r.id} className="fun-row" role="row" title={`${r.name}: ${r.reached} got here, ${r.now.length} are here now${r.pass !== null ? `, ${r.pass}% go on` : ""}`}>
              <span role="cell">{r.name}</span>
              <span className="fun-track" role="cell"><span className="fun-bar" style={{ width: `${(100 * r.reached) / most}%` }} /></span>
              <span className="fun-n" role="cell"><b>{r.reached}</b></span>
              <span className="fun-pass muted small" role="cell">{r.pass !== null ? `${r.pass}% go on` : ""}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>Where they are now</h2>
        <div className="table-scroll">
          <table className="grid fun-table">
            <thead><tr><th>Stage</th><th className="num">Now</th><th className="num">Value</th><th className="num">Days since opened (median)</th><th className="num">Step late</th><th>Which</th></tr></thead>
            <tbody>
              {f.rows.filter((r) => r.now.length).map((r) => (
                <tr key={r.id} className={stuck?.id === r.id ? "bottleneck" : ""}>
                  <td>{r.name}</td>
                  <td className="num">{r.now.length}</td>
                  <td className="num">{r.value ? money(r.value) : ""}</td>
                  <td className="num">{r.medianDays === null ? "" : Math.round(r.medianDays)}</td>
                  <td className={`num ${late(r) ? "late" : ""}`}>{late(r) || ""}</td>
                  <td className="small"><Names crm={crm} deals={r.now} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {stuck && <div className="muted small">The bottleneck is the stage with most late steps.</div>}
      </section>
      <div className="fun-two">
        <section className="card">
          <h2>Where they came from</h2>
          <table className="grid fun-table">
            <thead><tr><th>Source of the company</th><th className="num">Deals</th></tr></thead>
            <tbody>{bySource.slice(0, 12).map(([s, n]) => <tr key={s}><td>{s}</td><td className="num">{n}</td></tr>)}</tbody>
          </table>
          {bySource.length > 12 && <div className="muted small">and {bySource.length - 12} more</div>}
        </section>
        <section className="card">
          <h2>Why they were lost</h2>
          {!f.lost.length && <div className="muted">None so far.</div>}
          {reasons.length > 0 && (
            <table className="grid fun-table">
              <thead><tr><th>Reason</th><th className="num">Deals</th></tr></thead>
              <tbody>{reasons.map(([r, n]) => <tr key={r}><td>{r}</td><td className="num">{n}</td></tr>)}</tbody>
            </table>
          )}
          {f.lost.length > 2 && !reasons.length && <div className="muted small">{config().lost_reasons?.length ? "No reason has come up twice yet." : <>Every one says it in other words. <a href={settingsHref("lists", "lost_reasons")}>Choose the usual reasons</a> and here you see which one weighs more.</>}</div>}
          {f.lost.slice(0, 30).map((d) => <div key={d.deal_id} className="small fun-lost"><a href={`#/app/pipeline?d=${d.deal_id}`}>{companyName(crm, d.company_id)}</a> · {d.lost_reason || "no reason written"}</div>)}
          {f.lost.length > 30 && <div className="muted small">and {f.lost.length - 30} more</div>}
        </section>
      </div>
    </div>
  );
};
