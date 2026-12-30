import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp, Columns3, List, ListFilter, Pencil, Plus, Settings2, SquareKanban, Star, X } from "lucide-react";
import { DealCard, DealEditor, MoveTag, StageTag, StageTakes, stepTone } from "../components/crm/Deals";
import { dayText } from "../components/base/DateText";
import { AskOne } from "../components/first/Guide";
import { Peek } from "../components/frame/Peek";
import { ALL, PipeSwitch, usePipe } from "../components/crm/PipeSwitch";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico, Owner, PageHead, relDate } from "../components/base/ui";
import { SaveView } from "../components/tables/Views";
import { memberName, type Pipeline as Pipe, settingsHref, type Stage, team } from "../lib/brain/config";
import { type Crm, type Row, useCrm } from "../lib/crm/crm";
import { daysSince } from "../lib/text/dates";
import { firstStage, isLost, isOpenDeal, isQuiet, lostStages, money, nextStage, openStages, pipelineId, pipelineName, pipelines, RISKS, severalPipelines, stageIndex, stageName, stageOf, total, wonStages } from "../lib/crm/deals";
import { chanceOf } from "../lib/crm/funnel";
import { companyName, dealById } from "../lib/tables/lookup";
import { useLocal } from "../lib/screen/local";
import { setParams, useParam } from "../lib/screen/urlState";
import { useNarrow } from "../lib/screen/useNarrow";
import { go, useRoute } from "../store";
import { Funnel } from "./Funnel";
import { OnTheMove } from "./OnTheMove";
import { PersonFilter } from "./PersonFilter";
import { lastContacts } from "./salesLogic";
import "./sales.css";

// True while there is more to the right than what fits, so that the edge can fade.
const useMoreRight = (deps: unknown[]) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = () => void (el.dataset.more = el.scrollWidth - el.clientWidth - el.scrollLeft > 4 ? "1" : "");
    look();
    el.addEventListener("scroll", look, { passive: true });
    const size = new ResizeObserver(look);
    size.observe(el);
    return () => {
      el.removeEventListener("scroll", look);
      size.disconnect();
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
};

// The deals by stage, as a board or a list, the funnel they make, and the companies by what is next with each one. The
// filters live in the address, so a saved view is a link.

const TABS = [
  { id: "deals", t: "Deals", d: "Every deal by stage. Drag a card to move it, and the app asks for what the new stage needs.", phone: "Every deal by stage. Open one to see it or to move it." },
  { id: "funnel", t: "Funnel", d: "How many got to each stage, how long they have been open, where they get stuck and what the open ones could bring." },
  { id: "companies", t: "Companies on the move", d: "Companies by what is next with them, worked out from their meetings, follow-ups and deals." },
] as const;

const UNKNOWN = "?"; // Deals whose stage does not exist any more. They get a column, or nobody would see them.
type Column = { id: string; name: string; hint: string; deals: Row[]; stage?: Stage };
type Group = { pipe: Pipe | null; columns: Column[]; ends: Column[] };
type Editing = { deal?: Row; to?: string };

// The line under a stage, and with a click what it takes to be there, in every column at once.
const Hint: React.FC<{ c: Column; open: boolean; set: (on: boolean) => void }> = ({ c, open, set }) => {
  if (!c.stage) return <div className="col-hint">{c.hint}.</div>;
  const more = !!c.stage.proof || c.stage.needs.length > 0;
  if (!more) return <div className="col-hint" title={c.hint}><span className="col-line">{c.hint}</span></div>;
  return (
    <div className="col-hint">
      <button className="col-about" aria-expanded={open} title={open ? "Hide what each stage takes" : "What it takes to be here"} onClick={() => set(!open)}><span>{c.hint || "What it takes"}</span><Ico i={open ? ChevronUp : ChevronDown} size={12} /></button>
      {open && <StageTakes s={c.stage} bare />}
    </div>
  );
};
const PipeName: React.FC<{ g: Group }> = ({ g }) => (
  <div className="pipe-name"><h2>{g.pipe?.name}</h2>{g.pipe?.about && <span className="muted small">{g.pipe.about}</span>}</div>
);

// The columns of one pipeline. Those that do not fit are to the right, inside the board.
const Stages: React.FC<{ g: Group; low: boolean; head: (c: Column) => React.ReactNode; card: (d: Row, dragging: (on: boolean) => void) => React.ReactNode; drop: (to: string, id: string) => void; help: boolean; setHelp: (on: boolean) => void }> = ({ g, low, head, card, drop, help, setHelp }) => {
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const [over, setOver] = useState<string | null>(null);
  // While a card is being dragged, the stages that are out of sight.
  const [away, setAway] = useState<string[] | null>(null);
  const board = useMoreRight([g.columns.length, unfolded]);
  const zone = (id: string) =>
    id === UNKNOWN ? {} : {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes("text/deal")) return;
        e.preventDefault();
        setOver(id);
      },
      // Going over a card inside the column is not leaving it.
      onDragLeave: (e: React.DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver((o) => (o === id ? null : o)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setOver(null);
        setAway(null);
        drop(id, e.dataTransfer.getData("text/deal"));
      },
    };
  // The page cannot change while the drag is starting, or the browser drops the card.
  const dragging = (on: boolean) => {
    if (!on) return setAway(null);
    setTimeout(() => {
      const box = board.current?.getBoundingClientRect();
      if (!box) return;
      const hidden = [...board.current!.querySelectorAll<HTMLElement>("[data-stage]")].filter((c) => {
        const at = c.getBoundingClientRect();
        return at.right - 60 < box.left || at.left + 60 > box.right;
      });
      setAway([...new Set([...g.ends.map((c) => c.id), ...hidden.map((c) => c.dataset.stage!)])].sort((a, b) => stageIndex(a) - stageIndex(b)));
    });
  };
  const folded = g.ends.filter((c) => !unfolded.includes(c.id));
  return (
    <>
      <div className="board-wrap">
      <div className={`board deal-board ${low ? "low" : ""}`} ref={board}>
        {[...g.columns, ...g.ends.filter((c) => unfolded.includes(c.id))].map((c) => {
          const result = c.stage?.result;
          const cls = `column ${result ? `${result}-col` : ""} ${over === c.id ? "drop" : ""}`;
          const value = total(c.deals);
          const chance = chanceOf(c.id);
          return (
            <div key={c.id} className={cls} data-stage={c.id} {...zone(c.id)}>
              {head(c)}
              <Hint c={c} open={help} set={setHelp} />
              {!result && c.id !== UNKNOWN && chance !== null && value > 0 && (
                <div className="col-totals">
                  <span title={`The value of the column by the chance that you wrote in Settings, ${Math.round(chance * 100)}%`}>{money(Math.round(value * chance))} expected</span>
                </div>
              )}
              {result && <button className="link small" onClick={() => setUnfolded(unfolded.filter((x) => x !== c.id))}>Fold it</button>}
              {c.deals.map((d) => card(d, dragging))}
              {!c.deals.length && <div className="col-empty">Drag one here</div>}
            </div>
          );
        })}
        {folded.length > 0 && (
          <div className="ends">
            {folded.map((c) => (
              <button key={c.id} className={`end ${c.stage?.result}-col ${over === c.id ? "drop" : ""}`} data-stage={c.id} onClick={() => setUnfolded([...unfolded, c.id])} title={`${c.name}, ${c.deals.length}. Click to see them, or drop a card here`} {...zone(c.id)}>
                <span className="col-name">{c.name}</span><span className="count">{c.deals.length}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="board-next" title="More stages to the right" aria-label="More stages to the right" onClick={() => board.current?.scrollBy({ left: 440, behavior: "smooth" })}><Ico i={ChevronRight} /></button>
      </div>
      {away && (
        <div className="drop-strip" role="group" aria-label="Drop the card here">
          {away.map((id) => <div key={id} className={`drop-end ${stageOf(id)?.result ?? ""} ${over === id ? "drop" : ""}`} {...zone(id)}>{stageName(id)}</div>)}
        </div>
      )}
    </>
  );
};

const Board: React.FC<{ crm: Crm; tabs: React.ReactNode; context: string }> = ({ crm, tabs, context }) => {
  const { params } = useRoute();
  const narrow = useNarrow();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [saving, setSaving] = useState(false);
  const [help, setHelp] = useLocal("stage-help", false);
  const [owner, setOwner] = useParam("owner", "all");
  const [move, setMove] = useParam("move", "all");
  const [risk, setRisk] = useParam("risk", "all");
  const [view, setView] = useParam("view", "board");
  // One pipeline at a time, or all of them one below another. A deal that is opened from another page says which one.
  const asked = params.get("d");
  const askedDeal = asked ? dealById(crm, asked) : undefined;
  const [pipe, setPipe] = usePipe(true, askedDeal && pipelineId(askedDeal));
  const shown = pipelines().filter((p) => pipe === ALL || p.id === pipe);
  const inPipe = (d: Row) => pipe === ALL || pipelineId(d) === pipe;
  const last = lastContacts(crm);
  const lastDate = (d: Row) => last.get(d.company_id)?.date;

  const inRisk = (d: Row, id: string) => !!RISKS.find((r) => r.id === id)?.f(d, lastDate(d));
  // The numbers of the risks do not change when one of them is chosen.
  const base = useMemo(() => crm.deals.filter((d) => inPipe(d) && (owner === "all" || d.owner === owner) && (move === "all" || (isOpenDeal(d) && (d.their_move === "them" ? "them" : "us") === move))), [crm, owner, move, pipe]); // eslint-disable-line react-hooks/exhaustive-deps
  const deals = risk === "all" ? base : base.filter((d) => inRisk(d, risk));
  const open = deals.filter(isOpenDeal);
  const inStage = (s: Stage) => deals.filter((d) => d.stage === s.id).sort((a, b) => (s.closed ? b.opened.localeCompare(a.opened) : (a.next_date || "9").localeCompare(b.next_date || "9")));
  const asColumn = (s: Stage): Column => ({ id: s.id, name: s.name, hint: s.about ?? "", deals: inStage(s), stage: s });
  const strays = deals.filter((d) => !stageOf(d.stage));
  const groups: Group[] = shown.map((p, i) => {
    const own = strays.filter((d) => pipelineId(d) === p.id);
    return {
      pipe: p,
      columns: [...(own.length || (i === 0 && crm.deals.some((d) => inPipe(d) && !stageOf(d.stage))) ? [{ id: UNKNOWN, name: "No stage", hint: "Their stage does not exist any more. Move them to one that does", deals: own }] : []), ...openStages(p.id).map(asColumn)],
      ends: [...wonStages(p.id), ...lostStages(p.id)].map(asColumn),
    };
  });
  const closed = groups.flatMap((g) => g.ends.flatMap((c) => c.deals));
  const visible = groups.flatMap((g) => g.columns.flatMap((c) => c.deals));
  const list = useMoreRight([view, narrow, showClosed]);

  // ---------- Moving ----------
  const drop = (to: string, id: string) => {
    const deal = dealById(crm, id);
    if (deal && deal.stage !== to) setEditing({ deal, to });
  };
  const byKey = (d: Row) => (key: "[" | "]" | "w" | "l") => {
    const mine = pipelineId(d);
    const way = openStages(mine);
    const to = key === "w" ? wonStages(mine)[0] : key === "l" ? lostStages(mine)[0] : key === "]" ? nextStage(d.stage) : isOpenDeal(d) ? way[way.findIndex((s) => s.id === d.stage) - 1] : way.at(-1);
    if (to && to.id !== d.stage) setEditing({ deal: d, to: to.id });
  };

  // ---------- A quick look at a company ----------
  const peekId = params.get("peek");
  const peekAt = peekId ? visible.findIndex((d) => d.company_id === peekId) : -1;
  // A company can have several cards in a row, and the arrows go to the next company.
  const beside = (step: 1 | -1) => {
    for (let i = peekAt + step; peekAt >= 0 && visible[i]; i += step) if (visible[i].company_id !== peekId) return () => setParams({ peek: visible[i].company_id });
    return null;
  };

  const card = (d: Row, dragging?: (on: boolean) => void) => {
    const next = nextStage(d.stage);
    return <DealCard key={d.deal_id} d={d} crm={crm} last={last.get(d.company_id)} onOpen={() => setEditing({ deal: d })} onNext={next && (() => setEditing({ deal: d, to: next.id }))} next={next?.name} onKey={byKey(d)} onDrag={dragging} onPeek={() => setParams({ peek: d.company_id })} peekOn={peekId === d.company_id} />;
  };
  const flip = (now: string, v: string, set: (v: string) => void) => () => set(now === v ? "all" : v);
  const riskName = RISKS.find((r) => r.id === risk)?.t;
  const people: [string, string][] = [["all", "Everybody"], ...team().map((p): [string, string] => [p.id, memberName(p.id)])];
  const on = [owner, move, risk].filter((x) => x !== "all").length;
  const chip = (key: string, n: number, t: string, isOn: boolean, set: () => void, title?: string, late?: boolean) =>
    n > 0 || isOn ? <button key={key} className={`stat ${late ? "late" : ""} ${isOn ? "on" : ""}`} aria-pressed={isOn} title={title} onClick={set}><b>{n}</b> {t}{isOn && <Ico i={X} size={12} />}</button> : null;
  // The counts are the filters: one line says how the pipeline is and takes to each part of it.
  const counts = (
    <>
      <span className="stat"><b>{open.length}</b> open{pipe !== ALL && total(open) > 0 && <> · {money(total(open))}</>}</span>
      {chip("us", open.filter((d) => d.their_move !== "them").length, "our move", move === "us", flip(move, "us", setMove))}
      {chip("them", open.filter((d) => d.their_move === "them").length, "waiting", move === "them", flip(move, "them", setMove))}
      {RISKS.map((r) => chip(r.id, base.filter((d) => r.f(d, lastDate(d))).length, r.t.toLowerCase(), risk === r.id, flip(risk, r.id, setRisk), r.d, true))}
    </>
  );
  const suggestion = [pipe === ALL ? "All pipelines" : severalPipelines() ? pipelineName(pipe) : "Pipeline", move === "them" ? "Waiting" : move === "us" ? "Our move" : "", owner === "all" ? "" : memberName(owner), riskName ?? ""].filter(Boolean).join(" · ");
  const top = (
    <PageHead
      title="Pipeline"
      context={context}
      more={[
        narrow ? null : view === "list" ? { t: "See it as a board", i: Columns3, run: () => setView("board") } : { t: "See it as a list", i: List, run: () => setView("list") },
        { t: "Save this view in the sidebar", i: Star, run: () => setSaving(true) },
        { t: "Change the stages", i: Settings2, run: () => go(settingsHref("pipeline")) },
      ]}
      actions={<><SaveView suggestion={suggestion} held={{ open: saving, set: setSaving }} /><button className="primary" onClick={() => setEditing({})} aria-label="New deal"><Ico i={Plus} /> Deal</button></>}
    />
  );
  const nothing = !visible.length && !closed.length;
  const head = (c: Column) => (
    <div className="col-head">
      <span className="col-name" title={c.name}>{c.name}</span>
      <span className="count">{c.deals.length}</span>
      {total(c.deals) > 0 && <span className="col-value">{money(total(c.deals))}</span>}
      {c.stage && <a className="col-edit" href={settingsHref("pipeline", c.id)} title={`Change the stage ${c.name}`} aria-label={`Change the stage ${c.name}`}><Ico i={Pencil} size={12} /></a>}
    </div>
  );

  // What the address asks to open: ?d=D0001 a deal, ?new=1 a new one, in the pipeline that is on the screen.
  const editor = editing ? <DealEditor deal={editing.deal} to={editing.to} pipeline={pipe} onClose={() => setEditing(null)} />
    : askedDeal ? <DealEditor key={asked} deal={askedDeal} onClose={() => setParams({ d: null })} />
    : params.has("new") ? <DealEditor pipeline={pipe} company={params.get("company") ?? undefined} onClose={() => setParams({ new: null, company: null })} /> : null;

  if (!crm.deals.length)
    return (
      <>
        {top}
        <Blank i={SquareKanban} title="No deals yet" action={<><button className="primary" onClick={() => setEditing({})}><Ico i={Plus} /> Deal</button><AskOne page="pipeline" n={1} /></>}>
          Open one when you go after one company with one thing to sell it. {firstStage() ? <>It starts in {stageName(firstStage())} and moves through your stages. <a href={settingsHref("pipeline")}>Change the stages</a> first if they are not the ones you use.</> : <><a href={settingsHref("pipeline")}>Choose the stages</a> it goes through first.</>}
        </Blank>
        {editor}
      </>
    );
  return (
    <>
      {top}
      {narrow ? (
        <>
          {tabs}
          {showFilters && (
            <div className="deal-filters open">
              <PipeSwitch value={pipe} set={setPipe} all />
              <PersonFilter options={people} value={owner} onChange={setOwner} list />
              <div className="deal-stats">{counts}</div>
            </div>
          )}
        </>
      ) : (
        <div className="deal-bar">
          {tabs}
          <PipeSwitch value={pipe} set={setPipe} all />
          <div className="deal-stats">{counts}</div>
          <PersonFilter options={people} value={owner} onChange={setOwner} list />
        </div>
      )}
      {narrow ? (
        <div className="deal-list">
          <nav className="stage-bar" aria-label="Stages">
            <button className={showFilters || on ? "on" : ""} aria-expanded={showFilters} aria-label={on ? `Filters, ${on} on` : "Filters"} onClick={() => setShowFilters(!showFilters)}><Ico i={ListFilter} />{on > 0 && <span className="count">{on}</span>}</button>
            {groups.flatMap((g) => [...g.columns, ...g.ends]).filter((c) => c.deals.length).map((c) => (
              <button key={c.id} onClick={() => document.getElementById(`stage-${c.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}>{c.name} <span className="count">{c.deals.length}</span></button>
            ))}
          </nav>
          {groups.map((g) => (
            <React.Fragment key={g.pipe?.id}>
              {pipe === ALL && <PipeName g={g} />}
              {[...g.columns, ...g.ends].filter((c) => c.deals.length).map((c) => (
                <section key={c.id} id={`stage-${c.id}`} className="deal-group">
                  {head(c)}
                  <Hint c={c} open={help} set={setHelp} />
                  {c.deals.map((d) => card(d))}
                </section>
              ))}
            </React.Fragment>
          ))}
          {nothing && <div className="muted pad">No deal with these filters.</div>}
        </div>
      ) : view === "list" ? (
        <div className="table-wrap tall deal-table" ref={list}>
          <table className="grid">
            <thead><tr><th>Company</th><th>Stage</th><th>Next step</th><th>When</th><th>Whose move</th><th>Owner</th><th className="num">Value</th><th className="num td-extra" title="Days since the last contact">Days</th></tr></thead>
            <tbody>
              {[...visible, ...(showClosed ? closed : [])].map((d) => {
                const isOpen = isOpenDeal(d);
                const quiet = isQuiet(d, lastDate(d));
                return (
                  <tr key={d.deal_id} className={peekId === d.company_id ? "peek-on" : ""} onClick={() => setEditing({ deal: d })}>
                    <td className="td-name"><button className="k-name" onClick={(e) => { e.stopPropagation(); setEditing({ deal: d }); }}>{companyName(crm, d.company_id)}</button><div className="k-deal">{d.name}</div></td>
                    <td><StageTag stage={d.stage} bare={pipe !== ALL} /></td>
                    <td className="td-step" title={isOpen ? d.next_step : d.lost_reason}><div>{isOpen ? d.next_step || <span className="muted">no next step</span> : isLost(d) ? d.lost_reason || <span className="muted">no reason written</span> : ""}</div></td>
                    <td>{isOpen && <span className={`rel-date ${stepTone(d)}`} title={dayText(d.next_date)}>{relDate(d.next_date)}</span>}</td>
                    <td>{isOpen && <MoveTag d={d} />}</td>
                    <td><Owner who={d.owner} withName /></td>
                    <td className="num">{money(d.value_eur)}</td>
                    <td className={`num td-extra ${quiet ? "late" : ""}`}>{isOpen ? daysSince(lastDate(d) ?? d.opened) ?? "" : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length && !(showClosed && closed.length) && <div className="muted pad">No open deal with these filters.</div>}
          {closed.length > 0 && <button className="link small pad" onClick={() => setShowClosed(!showClosed)}>{showClosed ? "Hide the closed ones" : `See the ${closed.length} closed`}</button>}
        </div>
      ) : (
        groups.map((g) => (
          <React.Fragment key={g.pipe?.id}>
            {pipe === ALL && <PipeName g={g} />}
            <Stages g={g} low={pipe === ALL} head={head} card={card} drop={drop} help={help} setHelp={setHelp} />
          </React.Fragment>
        ))
      )}
      {editor}
      {peekId && <Peek key={peekId} id={peekId} pos={peekAt} total={visible.length} label="Pipeline" onPrevious={beside(-1)} onNext={beside(1)} onClose={() => setParams({ peek: null })} />}
    </>
  );
};

export const Pipeline: React.FC = () => {
  const crm = useCrm();
  const narrow = useNarrow();
  const [v, setV] = useParam("v", "deals");
  const tab = TABS.find((t) => t.id === v) ?? TABS[0];
  if (!crm) return <Skeleton page lines={10} />;
  const context = narrow && "phone" in tab ? tab.phone : tab.d;
  const tabs = (
    <div className="seg nocap pipe-tabs" role="group" aria-label="What to see">
      {TABS.map((t) => <button key={t.id} className={tab.id === t.id ? "on" : ""} aria-pressed={tab.id === t.id} onClick={() => setV(t.id)}>{t.t}</button>)}
    </div>
  );
  return (
    <div className={`page full ${tab.id === "deals" ? "pipe-page" : ""}`}>
      {tab.id === "deals" ? <Board crm={crm} tabs={tabs} context={context} /> : (
        <>
          <PageHead title="Pipeline" context={context} />
          <div className="deal-bar">{tabs}</div>
          {tab.id === "funnel" ? <Funnel crm={crm} /> : <OnTheMove crm={crm} />}
        </>
      )}
    </div>
  );
};
