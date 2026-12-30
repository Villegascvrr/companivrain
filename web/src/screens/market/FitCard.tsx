import React, { useState } from "react";
import { today } from "../../lib/text/dates";
import { isPending } from "../../lib/gtm/market";
import { fitPlan, tagPlan } from "../../lib/gtm/marketWrites";
import { Answer, askedBy, Happened, Proof, State, TierTag, useMarket, useSave } from "./parts";

// Do they fit who we sell to, in the page of a company: each condition with its proof, and the answer to the ones that nobody has asked.
export const FitCard: React.FC<{ id: string }> = ({ id }) => {
  const at = useMarket();
  const save = useSave();
  const [open, setOpen] = useState("");
  const world = at?.world;
  const c = world?.rowOf.get(id);
  if (!world || !c || !world.market.criteria.length || !world.buyer(c)) return null;
  const tier = world.tier(c);
  const other = world.differs(c);
  const here = world.segmentsOf(c);
  const { have, want } = world.missing(c);
  const need = world.needed(c).map((r) => r.name.toLowerCase());
  return (
    <section className="side-card">
      <h3>Do they fit</h3>
      <div className="small"><TierTag tier={tier} world={world} /> {world.because(c)}</div>
      {other && <div className={other.change ? "its-missing small" : "small muted"}>{other.text}{other.change && <> <button className="link small" onClick={() => void save(fitPlan(world, [c]), `${c.name} is ${tier}`)}>Change it to {tier}</button></>}</div>}
      {world.judge(c).filter((x) => x.kind !== "adds" || x.state === "yes" || open === x.id).map((x) => (
        <div key={x.id} className="mk-card-row">
          <State x={x} />
          <div>
            {x.name}
            {x.proof.slice(0, 2).map((f) => <Proof key={f.id || f.value} f={f} />)}
            {open === x.id ? <Answer world={world} who={c} def={askedBy(world.market, world.criteria.get(x.id)!)} ask={x.ask} onClose={() => setOpen("")} /> : isPending(x) && x.kind === "must" && <button className="link small" onClick={() => setOpen(x.id)}>{x.ask ? `Ask: ${x.ask}` : "Answer it"}</button>}
          </div>
        </div>
      ))}
      {(have < want || need.length > 0) && !world.over(c) && <div className="small muted">We know {have} {have === 1 ? "person" : "people"}{have < want && ` and want ${want}`}{need.length > 0 && `. We still need somebody who ${need.join(" or ")}`}</div>}
      <div className="mk-card-tags">
        {here.map((s) => <span key={s} className="tag grey">{world.segment.get(s)?.name}{world.tags(c).includes(s) && <button className="link mk-x" title="It is in by hand. Leave it to the rule" aria-label={`Leave ${world.segment.get(s)?.name} to the rule`} onClick={() => void save(tagPlan(world, c, s, "auto"), "The rule decides")}>×</button>}</span>)}
        {world.market.segments.length > here.length && <select aria-label="Put it in a segment by hand" value="" onChange={(e) => e.target.value && void save(tagPlan(world, c, e.target.value, "in"), `${c.name} is in ${world.segment.get(e.target.value)?.name}`)}><option value="">Put it in a segment…</option>{world.market.segments.filter((s) => !here.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      </div>
      <a className="small" href="#/app/market?tab=profile">What we ask of everybody</a>
    </section>
  );
};

// In Today: what happened to somebody and has not had an answer, late or within a week.
export const HappenedToday: React.FC<{ person: string }> = ({ person }) => {
  const at = useMarket();
  if (!at) return null;
  const rows = at.world.happened().filter((x) => !x.did && (!x.signal.who || x.signal.who === person));
  if (!rows.length) return null;
  return (
    <section className="sec">
      <div className="sec-h"><h2>A reason to write <span className="sec-n">{rows.length}</span></h2><div className="sec-x"><span className="muted">Something changed at these companies. Write while it is fresh.</span></div></div>
      <Happened rows={rows.slice(0, 5)} day={today()} />
    </section>
  );
};
