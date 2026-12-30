import React, { useState } from "react";
import { Section } from "../../components/base/ui";
import { useLocal } from "../../lib/screen/local";
import { config } from "../../lib/brain/config";
import type { Row } from "../../lib/tables/csv";
import { total } from "../../lib/crm/deals";
import { shortDate, today } from "../../lib/text/dates";
import { amount, definitions, type Doubt, type Fact, GUESS, LIMITS, SURE, WAYS, type World } from "../../lib/gtm/market";
import { acceptPlan, factPlan, settlePlan } from "../../lib/gtm/marketWrites";
import { fileHref, useBrain } from "../../store";
import { Answer, CompanyLink, lower, Proof, TierTag, useSave } from "./parts";

// What we do not know, what we know twice and what is only a guess. A person decides here, and nothing is thrown away.

const Settle: React.FC<{ x: Doubt; world: World; row: Row }> = ({ x, world, row }) => {
  const { me } = useBrain();
  const save = useSave();
  const [why, setWhy] = useState("");
  const all: Fact[] = [x.fact, ...x.fact.against.map((r) => world.facts.one(r))];
  return (
    <li>
      <b>{x.name}</b>, {lower(x.def.name)}
      <div className="mk-sides">{all.map((f) => <div key={f.id || "cell"}><b className="mk-value">{f.value}</b><span className="small muted">{f.source}, {SURE[f.sure]?.[1] ?? f.sure}{f.date && `, ${shortDate(f.date)}`}</span><button disabled={!why.trim()} title={why.trim() ? undefined : "Say first how you know"} onClick={() => void save(settlePlan(world, row, x.def.id, f, me, why.trim()), `${x.name}: ${f.value}`)}>This one is true</button></div>)}</div>
      <input className="mk-why" value={why} aria-label="How you know" placeholder="How you know which one is true" onChange={(e) => setWhy(e.target.value)} />
    </li>
  );
};

export const Missing: React.FC<{ world: World }> = ({ world }) => {
  const { me } = useBrain();
  const save = useSave();
  const [v, put] = useLocal("market-missing", { tier: "", segment: "" });
  const [open, setOpen] = useState("");
  const [n, setN] = useState(12);
  const defs = definitions(world.market);
  const plan = world.plan({ ...v, n: 2000 });
  const doubts = world.doubts();
  const [clash, old] = [doubts.filter((x) => x.fact.against.length), doubts.filter((x) => !x.fact.against.length)];
  const person = new Map(world.tables.people.map((p) => [p.person_id, p]));
  const rowOf = (id: string) => person.get(id) ?? world.rowOf.get(id)!;
  const guesses = [...world.facts.of.values()].flat().filter((r) => GUESS.includes(r.sure) && defs.get(r.field) && rowOf(r.person_id || r.company_id)).filter((r) => world.facts.now(r.person_id || r.company_id, r.field)?.id === r.fact_id);
  // One line for each company, and in it what is missing.
  const byCompany = new Map<string, typeof plan>();
  for (const x of plan) byCompany.set(x.company.company_id, [...(byCompany.get(x.company.company_id) ?? []), x]);
  const groups = [...byCompany.values()];
  const onOne = (c: Row) => world.hanging().filter((d) => d.company_id === c.company_id);
  const thin = world.companies.filter((c) => onOne(c).length > 0 || (world.buyer(c) && !world.barred(c) && !world.over(c) && (!world.bought(c) && world.tier(c) !== world.levels.at(-1) && world.needed(c).length > 0)));
  return (
    <>
      {clash.length > 0 && <Section title="Two sources say different things" n={clash.length}>
        <ul className="mk-list">{clash.map((x) => <Settle key={x.who + x.def.id} x={x} world={world} row={rowOf(x.who)} />)}</ul>
      </Section>}
      {guesses.length > 0 && <Section title="Guesses" n={guesses.length}>
        <p className="muted small set-lead">A campaign does not use a guess until somebody says that it may.</p>
        <ul className="mk-list">
          {guesses.map((r) => (
            <li key={r.fact_id} className="mk-off">
              <div><b>{rowOf(r.person_id || r.company_id).name}</b>, {lower(defs.get(r.field)!.name)}: <Proof f={world.facts.one(r)} /></div>
              <button onClick={() => void save(acceptPlan(rowOf(r.person_id || r.company_id), world.facts.one(r), r.field, me), "It can be used, and it still says that it is a guess")}>It may be used</button>
            </li>
          ))}
        </ul>
      </Section>}
      <Section title="Companies where we know too few people" n={thin.length}>
        {!thin.length && <p className="muted small">None. A company comes here when it matters and we know too few people in it.</p>}
        <ul className="mk-list">
          {thin.slice(0, 15).map((c) => {
            const { have, want } = world.missing(c);
            const need = (world.buyer(c) ? world.needed(c) : []).map((r) => r.name.toLowerCase());
            const risk = onOne(c);
            return <li key={c.company_id}><CompanyLink c={c} /> <TierTag tier={world.tier(c)} world={world} /> {risk.length > 0 && <span className="tag bad">{amount(total(risk))} depends on one person</span>} <span className="small muted">We know {have} {have === 1 ? "person" : "people"}, and {world.talked(c) || "nobody"} {world.talked(c) > 1 ? "have" : "has"} talked to us{have < want && `. In a company of that size we want ${want}`}{need.length > 0 && `. We still need somebody who ${need.join(" or ")}`}</span></li>;
          })}
          {thin.length > 15 && <li className="muted small">And {thin.length - 15} more.</li>}
        </ul>
      </Section>
      <Section title="What to find out, and where to look first" n={plan.length} extra={<span className="mk-acts">
        <select aria-label="Tier" value={v.tier} onChange={(e) => put({ ...v, tier: e.target.value })}><option value="">Any tier</option>{world.levels.slice(0, -1).map((t) => <option key={t}>{t}</option>)}</select>
        <select aria-label="Segment" value={v.segment} onChange={(e) => put({ ...v, segment: e.target.value })}><option value="">Any segment</option>{world.market.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </span>}>
        <p className="muted small set-lead">For the companies that matter most, only what somebody will use. Free places come first, and nothing is paid without a budget.</p>
        {!plan.length && <p className="muted small">{world.companies.length ? "Nothing that matters is missing." : "There are no companies yet. When there are, this says what to find out about each one."}</p>}
        <ul className="mk-list">
          {groups.slice(0, n).map((xs) => <li key={xs[0].company.company_id}>
            <CompanyLink c={xs[0].company} /> <TierTag tier={world.tier(xs[0].company)} world={world} />
            {xs.map((x) => {
            const who = x.person ?? x.company;
            const key = `${who.person_id || who.company_id} ${x.fact.id}`;
            return (
              <div key={key} className="mk-gap">
                <div className="mk-off">
                  <div>{x.fact.name}{x.person && ` of ${x.person.name}`} <span className="small muted">{x.now ? (x.now.stale ? `too old, ${x.now.value}` : `only a guess, ${x.now.value}`) : "missing"}. {x.way ? `Look first in ${WAYS[x.way]}` : "We have looked in every place"}</span></div>
                  {open !== key && <button onClick={() => setOpen(key)}>Write it</button>}
                </div>
                {open === key && <Answer world={world} who={who} def={defs.get(x.fact.id)!} onClose={() => setOpen("")} />}
              </div>
            );
            })}
          </li>)}
        </ul>
        {groups.length > n && <button className="link small" onClick={() => setN(n + 40)}>See more, {groups.length - n} companies left</button>}
      </Section>
      {old.length > 0 && <Section title="Too old to trust" n={old.length}><ul className="mk-list">{old.slice(0, 20).map((x) => <li key={x.who + x.def.id} className="mk-off"><div><b>{x.name}</b>, {lower(x.def.name)}: <Proof f={x.fact} /></div><button onClick={() => void save(factPlan(world, rowOf(x.who), x.def.id, { value: x.fact.value, sure: "told", source: `asked again by ${me}, ${today()}`, by: me }), "Still true, with the date of today")}>Still true, I asked</button></li>)}</ul></Section>}
      <Section title="What each fact is for" n={world.market.facts.length}>
        <div className="table-scroll"><table className="grid fun-table mk-learn">
          <thead><tr><th>Fact</th><th>Tiers</th><th>What it is for</th><th>In this order</th><th>Good for</th></tr></thead>
          <tbody>{world.market.facts.map((f) => <tr key={f.id}><td>{f.name}{f.stop && <span className="tag amber" title="A campaign stops without it">needed to write</span>}</td><td>{(f.for ?? []).join(", ")}</td><td className="mk-wrap">{f.why}</td><td className="mk-wrap">{(f.from ?? []).map((w) => WAYS[w] ?? w).join(", ")}</td><td>{f.days ? `${f.days} days` : "always"}</td></tr>)}</tbody>
        </table></div>
        <p className="small muted">Your own fields are in <a href="#/app/settings/fields">Settings</a>. Paid places are off until they have a budget each month in <a href={fileHref(LIMITS)}>{LIMITS}</a>{config().example ? "" : " and their key"}.</p>
      </Section>
    </>
  );
};
