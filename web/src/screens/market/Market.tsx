import React, { useEffect, useRef, useState } from "react";
import { ChevronRight, Compass } from "lucide-react";
import { AskOne } from "../../components/first/Guide";
import { openMessage } from "../../components/base/events";
import { RowForm } from "../../components/tables/RowForm";
import { Skeleton } from "../../components/base/Skeleton";
import { Blank, Ico, PageHead } from "../../components/base/ui";
import { shortDate, today } from "../../lib/text/dates";
import { total } from "../../lib/crm/deals";
import { amount, EFFORT, isPending, MARKET, type Next, readMarket, type World } from "../../lib/gtm/market";
import { fitPlan } from "../../lib/gtm/marketWrites";
import { PEOPLE } from "../../lib/tables/tables";
import { useParam } from "../../lib/screen/urlState";
import { TablesNav } from "../CrmTable";
import { Missing } from "./Missing";
import { Answer, askedBy, CompanyLink, Happened, readable, sentence, TierTag, useMarket, useSave } from "./parts";
import { Places } from "./Places";
import { Profile } from "./Profile";
import { Segments } from "./Segments";

// Who we sell to, the segments, what is missing and where to look: playbooks/market.json and crm/facts.csv, with what
// lib/gtm/market.ts works out of them. scripts/market.py says the same in the terminal.

const SHOWN = 8;

const Tiers: React.FC<{ world: World }> = ({ world }) => {
  const buyers = world.companies.filter(world.buyer);
  const [open, setOpen] = useState("");
  const of = (t: string) => buyers.filter((c) => world.tier(c) === t);
  return (
    <>
      <div className="stats mk-tiers">
        {world.market.tiers.map((t) => {
          const n = of(t.id).length;
          return (
            <button key={t.id} className={open === t.id ? "on" : ""} aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? "" : t.id)}>
              <span><TierTag tier={t.id} world={world} /> {EFFORT[t.effort]}</span><b>{n}</b><small>{t.does}</small>
            </button>
          );
        })}
      </div>
      {open && (
        <ul className="mk-list">
          {of(open).map((c) => <li key={c.company_id}><CompanyLink c={c} /> <span className="small muted">{world.because(c)}</span></li>)}
          {!of(open).length && <li className="muted">Nobody today.</li>}
        </ul>
      )}
    </>
  );
};

const NextRow: React.FC<{ x: Next; n: number; world: World }> = ({ x, n, world }) => {
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState(false);
  const pending = world.judge(x.company).find(isPending);
  const criterion = pending && world.criteria.get(pending.id);
  return (
    <li className="mk-next">
      <span className="mk-n">{n}</span>
      <div>
        <div><CompanyLink c={x.company} /> <TierTag tier={world.tier(x.company)} world={world} /></div>
        <div className="mk-ask">{x.ask}</div>
        <div className="small muted">{sentence(readable(x.about))}{x.why.length > 0 && <>. Why first: {readable(x.why.join(", "))}</>}</div>
        {open && criterion && <Answer world={world} who={x.company} def={askedBy(world.market, criterion)} onClose={() => setOpen(false)} />}
      </div>
      {!open && <span className="mk-acts">{criterion && <button onClick={() => setOpen(true)}>I know it</button>}{!criterion && <button onClick={() => setPerson(true)}>Add the person</button>}<button className="link small" onClick={() => openMessage({ company_id: x.company.company_id })}>Message</button></span>}
      {person && <RowForm table={PEOPLE} all={world.tables.people} noun="person" preset={{ company_id: x.company.company_id }} onClose={() => setPerson(false)} />}
    </li>
  );
};

const First: React.FC<{ world: World; go: (tab: string) => void }> = ({ world, go }) => {
  const save = useSave();
  const [all, setAll] = useState(false);
  const [next, off, hanging, clash] = [world.next(), world.off(), world.hanging(), world.doubts().filter((x) => x.fact.against.length)];
  const change = off.filter((c) => !world.bought(c));
  return (
    <>
      <Tiers world={world} />
      {(hanging.length > 0 || clash.length > 0 || off.length > 0) && (
        <div className="list mk-facts">
          {hanging.length > 0 && <button className="line" onClick={() => go("missing")}><b>{hanging.length}</b><span className="line-txt">{hanging.length === 1 ? "deal depends" : "deals depend"} on only one person there, or on nobody we have talked to. {amount(total(hanging))} in all</span><Ico i={ChevronRight} size={14} /></button>}
          {clash.length > 0 && <button className="line" onClick={() => go("missing")}><b>{clash.length}</b><span className="line-txt">{clash.length === 1 ? "fact has two sources that say different things" : "facts have two sources that say different things"}. Somebody has to say which is true</span><Ico i={ChevronRight} size={14} /></button>}
          {off.length > 0 && <button className="line" onClick={() => document.getElementById("mk-off")?.scrollIntoView({ behavior: "smooth" })}><b>{off.length}</b><span className="line-txt">{off.length === 1 ? "company looks" : "companies look"} like another tier, from what we know of them now</span><Ico i={ChevronRight} size={14} /></button>}
        </div>
      )}
      {world.happened().length > 0 && <section className="sec"><div className="sec-h"><h2>A reason to write</h2></div><Happened rows={world.happened()} day={today()} /></section>}
      <section className="sec">
        <div className="sec-h"><h2>Who to ask next, and what <span className="sec-n">{next.length}</span></h2></div>
        {!next.length && <p className="muted">Nobody. The companies that matter have all their answers.</p>}
        <ol className="list mk-queue">{(all ? next : next.slice(0, SHOWN)).map((x, i) => <NextRow key={x.company.company_id} x={x} n={i + 1} world={world} />)}</ol>
        {next.length > SHOWN && <button className="link small" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${next.length}`}</button>}
      </section>
      {off.length > 0 && <section className="sec" id="mk-off">
        <div className="sec-h"><h2>Companies that look like another tier <span className="sec-n">{off.length}</span></h2>{change.length > 1 && <div className="sec-x"><button onClick={() => void save(fitPlan(world), `${change.length} companies have their new tier`)}>Change all {change.length}</button></div>}</div>
        <ul className="mk-list">
          {off.map((c) => (
            <li key={c.company_id} className="mk-off">
              <div><CompanyLink c={c} /> <span className="mk-move"><TierTag tier={c.fit} world={world} /> <Ico i={ChevronRight} size={14} /> <TierTag tier={world.tier(c)} world={world} /></span><div className="small muted">{world.because(c)}{world.bought(c) && ". It buys already, so ask when you see them"}</div></div>
              {!world.bought(c) && <button onClick={() => void save(fitPlan(world, [c]), `${c.name} is ${world.tier(c)}`)}>Change it to {world.tier(c)}</button>}
            </li>
          ))}
        </ul>
      </section>}
    </>
  );
};

const TABS = [["first", "What to do first"], ["profile", "Profile"], ["segments", "Segments"], ["missing", "What is missing"], ["places", "Where to look"]] as const;
export const MarketScreen: React.FC = () => {
  const at = useMarket();
  const [tab, setTab] = useParam("tab", "first");
  const world = at?.world;
  // On a phone the tabs do not fit, so the one that is open is brought into sight.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = tabs.current?.querySelector<HTMLElement>(".on");
    if (on && tabs.current) tabs.current.scrollLeft = on.offsetLeft - tabs.current.offsetLeft - 24;
  }, [tab]);
  const broken = at && readMarket(at.crm.market) === null;
  const buyers = world?.best().buyers ?? 0;
  const last = world?.market.history.at(-1);
  const empty = world && !world.market.criteria.length;
  const shown = empty && tab === "first" ? "empty" : TABS.some(([k]) => k === tab) ? tab : "first";
  return (
    <div className="page wide market-page">
      <PageHead title="Who we sell to" context={world && (last ? <><b>{buyers}</b> companies could buy from us. The profile of a good customer was last changed on {shortDate(last.date)}.</> : "What a good customer is, how the market is divided, and what we still have to find out.")} />
      <TablesNav at="market" />
      <div className="seg nocaps mk-tabs" role="tablist" ref={tabs}>{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}</button>)}</div>
      {!at || !world ? <Skeleton title={false} lines={10} /> : broken ? <Blank title={`${MARKET} cannot be read`} action={<a className="btn" href={`#/app/raw/${MARKET}`}>Open it</a>}>There is a comma, a quote or a bracket out of place. Until it is corrected, nothing can be worked out.</Blank> : (
        <div role="tabpanel">
          {shown === "empty" && (
            <Blank i={Compass} title="Who is a good customer for you?" action={<><button className="primary" onClick={() => setTab("profile")}>Write the first condition</button><AskOne page="market" /></>}>
              Think of three customers that you would like to have ten times. What is true of all three, and of nobody who said no? If nobody has bought yet, write what you believe. Each answer proves it or not.
            </Blank>
          )}
          {shown === "first" && <First world={world} go={setTab} />}
          {shown === "profile" && <Profile world={world} crm={at.crm} />}
          {shown === "segments" && <Segments world={world} crm={at.crm} />}
          {shown === "missing" && <Missing world={world} />}
          {shown === "places" && <Places world={world} />}
        </div>
      )}
    </div>
  );
};
