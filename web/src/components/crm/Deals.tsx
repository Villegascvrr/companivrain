import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Eye, TriangleAlert, UserPlus } from "lucide-react";
import { dealChange, whyLost, withThen } from "../../lib/crm/closing";
import { member, memberName, type Stage, team } from "../../lib/brain/config";
import { type Crm, type Row, useCrm } from "../../lib/crm/crm";
import { addDays, daysSince, isDate, today } from "../../lib/text/dates";
import { fieldName, fieldWord, firstStage, isLost, isOpenDeal, isQuiet, isWon, missing, money, MOVES, needsText, newDeal, opDeal, opNewDeal, pipelineId, pipelines, stageName, stageOf, stageText, stageTone, where, wrongWithDeal } from "../../lib/crm/deals";
import { colsOf, ownFields } from "../../lib/brain/fields";
import { channelName, directionName, inOrder, isDraft } from "../../lib/crm/interactions";
import { companyName, ofCompany } from "../../lib/tables/lookup";
import { addWho, late } from "../../lib/crm/newcomers";
import { DEALS, opRemoveNew } from "../../lib/tables/tables";
import { readMoney, twoWays } from "../../lib/tables/parse";
import { companyHref, useBrain } from "../../store";
import { CompanyPicker } from "./CompanyPicker";
import { dayText } from "../base/DateText";
import { Drawer, DrawerHead } from "../base/Drawer";
import { openCapture } from "../base/events";
import { DatePop } from "./FollowUps";
import { LostKind } from "./LoseDeal";
import { OwnInput } from "../tables/OwnFields";
import { dateTone, Ico, Owner, relDate } from "../base/ui";
import { WhoDecides } from "./WhoDecides";
import { KeptNotice, useKeptDraft } from "../base/useKeptDraft";
import { useRun } from "../base/useRun";

// The pieces of a deal: its form, its card, its history. A stage is changed by dragging the card or from its form, and what
// the new stage needs (Settings, Pipeline) is asked for then.

// It names the pipeline too when it is not the first one. `bare` is for a page that shows one pipeline and has said which.
export const StageTag: React.FC<{ stage: string; bare?: boolean }> = ({ stage, bare }) => <span className={`tag stage-tag ${stageTone(stage)}`}>{bare ? stageName(stage) : stageText(stage)}</span>;
// What it takes to be in a stage: what the other side did, and the data. The same as crm.py says when it refuses a move.
export const StageTakes: React.FC<{ s: Stage; bare?: boolean }> = ({ s, bare }) => (
  <div className="stage-takes">
    {!bare && s.about && <div>{s.about}.</div>}
    {s.proof && <div><span className="muted">What they did to get here.</span> {s.proof}.</div>}
    {s.needs.length > 0 && <div><span className="muted">It needs</span> {needsText(s)}.</div>}
  </div>
);
// Every stage, by pipeline when there are several. What was won in one stays in it.
export const StageOptions: React.FC<{ deal?: Row }> = ({ deal }) => {
  const all = pipelines().filter((p) => !deal || !isWon(deal) || p.id === pipelineId(deal));
  const of = (list: Stage[]) => list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>);
  return all.length > 1 ? <>{all.map((p) => <optgroup key={p.id} label={p.name}>{of(p.stages)}</optgroup>)}</> : <>{of(all[0]?.stages ?? [])}</>;
};
export const MoveTag: React.FC<{ d: Row }> = ({ d }) => (d.their_move === "them" ? <span className="tag grey">Waiting for them</span> : <span className="tag our-turn">Our move</span>);
// A deal with no day for its next step is as bad as a late one.
export const stepTone = (d: Row) => (isDate(d.next_date) ? dateTone(d.next_date) : "late");

// ---------- The form ----------
const HINTS: Record<string, string> = {
  name: "What they would buy, in a few words",
  next_step: "What happens next, so that anybody can do it",
  lost_reason: "In their words, if they gave one",
};
const LONG = ["next_step", "lost_reason"];
// What is always on the form, two by two where it fits. A closed deal has no next step to think about.
const OPEN_FORM = [["next_step"], ["next_date"], ["owner"], ["value_eur", "decision_maker"], ["name"]];
const CLOSED_FORM = [["lost_reason"], ["value_eur", "decision_maker"], ["name"], ["owner"]];

export const DealEditor: React.FC<{ deal?: Row; company?: string; to?: string; pipeline?: string; onClose: () => void }> = ({ deal, company, to, pipeline, onClose }) => {
  const crm = useCrm();
  const { me } = useBrain();
  const run = useRun();
  // The deal as it was, or how a new one starts. The stage where it was dropped is not something that somebody typed.
  const [start] = useState<Row>(() => (deal ? { ...deal } : newDeal({ company_id: company ?? "", owner: me, stage: to ?? (firstStage(pipeline) || firstStage()), next_date: addDays(today(), 3) })));
  const [v, setV, kept] = useKeptDraft<Row>(`deal ${deal?.deal_id ?? company ?? "new"}${to ? ` to ${to}` : ""}`, to && to !== start.stage ? withThen({ ...start, stage: to }) : start);
  const [newCompany, setNewCompany] = useState("");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doubt, setDoubt] = useState("");
  const form = useRef<HTMLDivElement>(null);
  // After a move, the first thing that is missing. Without gaps, the next step, which is the one of the stage before.
  useEffect(() => {
    if (!deal || !to) return;
    const at = form.current?.querySelector<HTMLElement>(".field.missing :is(input, textarea, select, button)") ?? form.current?.querySelector<HTMLElement>("textarea");
    at?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!crm) return null;

  const set = (k: string, x: string) => setV((was) => ({ ...was, [k]: x }));
  // A stage can say what comes next. What the last one said goes with it, and what a person wrote stays.
  const setStage = (id: string) => setV((was) => {
    const said = was.next_step !== start.next_step && was.next_step === stageOf(was.stage)?.then?.what.trim();
    const own = { ...was, ...(said && { next_step: start.next_step ?? "", next_date: start.next_date ?? "" }), stage: id };
    return id === start.stage ? own : withThen(own);
  });
  const stage = stageOf(v.stage);
  const needs = stage?.needs ?? [];
  const moved = !!deal && v.stage !== deal.stage;
  const people = v.company_id ? ofCompany(crm.people, v.company_id) : [];
  const own = ownFields(DEALS);
  const cols = colsOf(DEALS);
  // With only the kind, the kind is the reason, as in the button Lost.
  const why = stage?.result === "lost" ? whyLost(v.lost_kind ?? "", v.lost_reason ?? "") : v.lost_reason ?? "";
  const done = () => {
    kept.clear();
    onClose();
  };

  const gaps = missing({ ...v, lost_reason: why });
  const field = (k: string) => {
    const mine = own.find((f) => f.id === k);
    if (mine) return <OwnInput key={k} f={mine} value={v[k] ?? ""} needed={needs.includes(k)} missing={gaps.includes(k)} onChange={(x) => set(k, x)} />;
    const label = <span>{fieldName(k)}{needs.includes(k) || k === "name" ? " *" : ""}</span>;
    const cls = `field ${needs.includes(k) && gaps.includes(k) ? "missing" : ""}`;
    if (k === "decision_maker")
      return (
        <label className={cls} key={k}>
          {label}
          <WhoDecides value={v[k] ?? ""} people={people} onChange={(name) => set(k, name)} />
          {!people.length && <a className="small" href="#/app/people">Add the person in People</a>}
        </label>
      );
    if (k === "owner") {
      const gone = v.owner && !team().some((p) => p.id === v.owner);
      return (
        <div className={cls} key={k} role="group" aria-label={fieldName(k)}>
          {label}
          <div className="quick-dates">
            {gone && <button type="button" className="on" aria-pressed>{memberName(v.owner)}{member(v.owner)?.left ? ", who has left" : ""}</button>}
            {team().map((p) => <button key={p.id} type="button" className={v.owner === p.id ? "on" : ""} aria-pressed={v.owner === p.id} onClick={() => set("owner", p.id)}>{p.name}</button>)}
          </div>
        </div>
      );
    }
    if (k === "next_date")
      return (
        <div className={cls} key={k} role="group" aria-label={fieldName(k)}>
          {label}
          <div className="quick-dates">
            {([["Tomorrow", 1], ["In 2 days", 2], ["In a week", 7]] as const).map(([t, n]) => (
              <button key={t} type="button" className={v.next_date === addDays(today(), n) ? "on" : ""} onClick={() => set("next_date", addDays(today(), n))}>{t}</button>
            ))}
            <input type="date" value={v.next_date ?? ""} onChange={(e) => set("next_date", e.target.value)} aria-label={fieldName(k)} />
          </div>
          {isDate(v.next_date) && v.next_date < today() && <span className="small late">That day has passed.</span>}
        </div>
      );
    if (k === "lost_reason")
      return (
        <div className={cls} key={k} role="group" aria-label={fieldName(k)}>
          {label}
          <LostKind value={v.lost_kind ?? ""} onChange={(kind) => set("lost_kind", kind)} />
          <textarea rows={2} value={v[k] ?? ""} aria-label={fieldName(k)} placeholder={HINTS[k]} onChange={(e) => set(k, e.target.value)} />
        </div>
      );
    return (
      <label className={cls} key={k}>
        {label}
        {LONG.includes(k)
          ? <textarea rows={2} value={v[k] ?? ""} placeholder={HINTS[k]} onChange={(e) => set(k, e.target.value)} />
          : <input value={v[k] ?? ""} placeholder={HINTS[k]} inputMode={k === "value_eur" ? "decimal" : undefined} onChange={(e) => set(k, e.target.value)} />}
      </label>
    );
  };

  const submit = async () => {
    if (!v.company_id && !newCompany) return setError("Choose the company.");
    // The value as it was typed, read once. An old one that nobody has touched stays as it is.
    const typed = v.value_eur?.trim() ?? "";
    const value = typed && typed !== deal?.value_eur ? readMoney(typed, "The value") : null;
    if (value && !value.ok) return setError(value.why);
    const now: Row = { ...v, value_eur: value?.value ?? typed, lost_reason: why };
    const wrong = wrongWithDeal(now, deal);
    if (wrong) return setError(wrong);
    const either = value && twoWays(typed);
    if (either && either !== doubt) {
      setDoubt(either);
      return setError(`${either} If it is right, save again.`);
    }
    setBusy(true);
    setError(null);
    const name = v.company_id ? companyName(crm, v.company_id) : newCompany;
    if (!deal) {
      const { ops, undo, ids } = addWho({ company_id: v.company_id, person_id: "", company: { name: newCompany, source: `A new deal, ${today()}` } });
      // A deal that is noted when it is already over has no next step, so the day that was proposed goes.
      const { lost_kind, ...row } = stage?.closed ? { ...now, next_date: v.next_date === start.next_date ? "" : v.next_date, their_move: "", closed: today() } : now;
      const fresh = () => newDeal({ ...row, ...(lost_kind && { lost_kind }), company_id: ids.company_id });
      const label = `new deal with ${name}`;
      if (await run([...ops, late(DEALS.path, label, () => opNewDeal(fresh()))], `Deal with ${name} created`, [late(DEALS.path, `take back the ${label}`, () => opRemoveNew(DEALS, fresh(), "")), ...undo], true)) return done();
      return setBusy(false);
    }
    const changes = Object.fromEntries(cols.filter((c) => (deal[c] ?? "") !== (now[c] ?? "")).map((c) => [c, now[c] ?? ""]));
    if (!Object.keys(changes).length) return done();
    const c = dealChange(deal, changes);
    if (await run(c.ops, moved ? `${name} is now in ${stageText(v.stage)}` : "Changes saved", c.undo, true)) done();
    else setBusy(false);
  };

  // What is always there, then what the stage or the company asks for. The rest is behind "More data".
  const rows = (stage?.closed ? CLOSED_FORM : OPEN_FORM).filter(([k]) => k !== "lost_reason" || stage?.result === "lost" || needs.includes(k));
  const shown = new Set([...rows.flat(), "their_move"]);
  const asked = [...needs.filter((k) => !shown.has(k)), ...own.filter((f) => !needs.includes(f.id) && (f.ask || v[f.id])).map((f) => f.id)];
  const rest = [...(stage?.closed ? ["next_step", "next_date"] : []), ...own.map((f) => f.id)].filter((k) => !asked.includes(k) && !shown.has(k));
  const recent = deal ? ofCompany(crm.interactions, deal.company_id).filter((i) => !isDraft(i)).sort((a, b) => inOrder(b, a)).slice(0, 3) : [];
  return (
    <Drawer onClose={onClose} className="deal-editor" label="Deal">
      <DrawerHead onClose={onClose}>{deal ? <>{companyName(crm, deal.company_id)} <span className="muted deal-id">{deal.deal_id}</span></> : "New deal"}</DrawerHead>
      <div ref={form} className="deal-form">
        <KeptNotice kept={kept} />
        {!deal && (
          <div className="field">
            <span>Company *</span>
            <CompanyPicker autoFocus value={v.company_id} onChange={(id) => setV((was) => ({ ...was, company_id: id, decision_maker: "" }))} fresh={newCompany} onFresh={setNewCompany} />
            <span className="muted small">Open a deal when you go after one company with one thing to sell it.</span>
          </div>
        )}
        <div className="field-row">
          <label className="field">
            <span>Stage</span>
            <select value={v.stage} onChange={(e) => setStage(e.target.value)}>
              {!stage && <option value={v.stage}>{stageName(v.stage)}, not a stage any more</option>}
              <StageOptions deal={deal} />
            </select>
          </label>
          {!stage?.closed && (
            <div className="field" role="group" aria-label={fieldName("their_move")}>
              <span>{fieldName("their_move")}</span>
              <div className="quick-dates">{MOVES.map((m) => <button key={m.id} type="button" className={v.their_move === m.id ? "on" : ""} aria-pressed={v.their_move === m.id} onClick={() => set("their_move", m.id)}>{m.t}</button>)}</div>
            </div>
          )}
        </div>
        {stage && (needs.length > 0 || moved || stage.about || stage.proof) && (
          <div className="small deal-needs">
            <b>{pipelineId(deal ?? { stage: stage.id }) === stage.pipeline ? stage.name : where(stage.id)}</b>
            <StageTakes s={stage} />
            {moved && <div className="muted">It comes from {pipelineId(deal!) === stage.pipeline ? stageName(deal!.stage) : where(deal!.stage)}.{stage.proof && !stage.closed && " Leave it there if they have not done that yet."}{!stage.closed && (stage.then && v.next_step === stage.then.what.trim() ? " The next step is the one this stage asks for." : " Is the next step still right?")}</div>}
          </div>
        )}
        {rows.map((ks) => (ks.length > 1 ? <div className="field-row" key={ks[0]}>{ks.map(field)}</div> : field(ks[0])))}
        {asked.map(field)}
        {rest.length > 0 && <button type="button" className="link small" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Less data" : "More data"}</button>}
        {more && rest.map(field)}
      </div>
      {deal && (
        <div className="deal-recent">
          {recent.map((i) => <div key={i.interaction_id} className="small"><span className="muted">{dayText(i.date)} · {channelName(i.channel)}, {directionName(i.direction)}</span> {i.summary}</div>)}
          {!recent.length && <div className="muted small">No contact with them on record.</div>}
          <a className="small" href={companyHref(v.company_id)}>Open the company</a>
        </div>
      )}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="drawer-foot">
        <button onClick={done}>Cancel</button>
        <button className="primary" disabled={busy} onClick={() => void submit()}>{busy ? "Saving…" : deal ? "Save" : "Create"}</button>
      </div>
    </Drawer>
  );
};

// ---------- The card ----------
// `last` is the last contact with the company, which the board works out once for all of them. `onKey` gets the keys that
// move a deal: [ and ] to the stage before or after, W to win it and L to lose it.
export const DealCard: React.FC<{ d: Row; crm: Crm; onOpen: () => void; onNext?: () => void; next?: string; onKey?: (key: "[" | "]" | "w" | "l") => void; onDrag?: (on: boolean) => void; last?: Row; onPeek?: () => void; peekOn?: boolean }> = ({ d, crm, onOpen, onNext, next, onKey, onDrag, last, onPeek, peekOn }) => {
  const open = isOpenDeal(d);
  const quiet = isQuiet(d, last?.date);
  const gaps = missing(d);
  const tone = stepTone(d);
  const days = daysSince(last?.date ?? d.opened);
  return (
    <div
      className={`kcard deal ${quiet ? "stalled" : ""} ${peekOn ? "peek-on" : ""}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/deal", d.deal_id);
        e.dataTransfer.effectAllowed = "move";
        onDrag?.(true);
      }}
      onDragEnd={() => onDrag?.(false)}
      onClick={onOpen}
      onKeyDown={(e) => {
        const key = e.key.toLowerCase();
        if (!onKey || e.ctrlKey || e.metaKey || e.altKey || !["[", "]", "w", "l"].includes(key)) return;
        e.preventDefault();
        e.stopPropagation();
        onKey(key as "[");
      }}
      title={[d.name, last ? `Last contact ${dayText(last.date)} · ${channelName(last.channel)} · ${directionName(last.direction)}` : "No contact on record"].join("\n")}
    >
      <div className="k-top">
        <button className="k-name" aria-label={`${companyName(crm, d.company_id)}, ${d.name}`} aria-keyshortcuts="[ ] W L" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{companyName(crm, d.company_id)}</button>
      </div>
      <div className="k-deal"><span>{d.name}</span>{days !== null && quiet && <span className="k-days late" title={`Quiet: ${days} days since ${last ? "the last contact" : "it was opened"}`}>{days} days</span>}{d.value_eur && <span className="k-value">{money(d.value_eur)}</span>}</div>
      {open && <div className={`k-next ${tone}`}>{d.next_step || "No next step"}</div>}
      {isLost(d) && <div className="k-next">{d.lost_reason || "No reason written"}</div>}
      <div className="k-foot">
        <Owner who={d.owner} />
        {open && <span className={`k-move ${d.their_move === "them" ? "them" : "us"}`} title={d.their_move === "them" ? "We wait for them" : "Our move"}><span className={`rel-date ${tone}`}>{relDate(d.next_date)}</span><span className="k-who">{d.their_move === "them" ? "waiting" : "our move"}</span></span>}
        {gaps.length > 0 && <span className="k-missing" title={`Missing: ${gaps.map(fieldWord).join(", ")}`}><Ico i={TriangleAlert} size={14} /></span>}
        {onNext && <button className="advance" title={next ? `Move to ${next}` : "To the next stage"} aria-label={next ? `Move to ${next}` : "To the next stage"} onClick={(e) => { e.stopPropagation(); onNext(); }}><Ico i={ArrowRight} size={14} /></button>}
      </div>
      {open && (
        <div className="k-actions" onClick={(e) => e.stopPropagation()}>
          <button className="small" onClick={() => openCapture({ company_id: d.company_id })} title="Note a contact with this company" aria-label="Note a contact"><Ico i={UserPlus} size={14} /></button>
          {onPeek && <button className="small" onClick={onPeek} title="A quick look at the company, without leaving the board" aria-label="Quick look"><Ico i={Eye} size={14} /></button>}
        </div>
      )}
    </div>
  );
};

// ---------- On Today: the next steps of your deals ----------
export const DealsToday: React.FC<{ crm: Crm; person: string }> = ({ crm, person }) => {
  const run = useRun();
  const [all, setAll] = useState(false);
  const mine = useMemo(() => crm.deals.filter((d) => isOpenDeal(d) && d.owner === person).sort((a, b) => (a.next_date || "0").localeCompare(b.next_date || "0") || Number(a.their_move === "them") - Number(b.their_move === "them")), [crm, person]);
  // At the top only what is late or comes in two days. The rest is one click away.
  const limit = addDays(today(), 2);
  const soon = mine.filter((d) => !d.next_date || d.next_date <= limit);
  return (
    <section className="card">
      <h2>Your deals <span className="count">{mine.length}</span> <a className="card-x" href="#/app/pipeline">Pipeline</a></h2>
      {!mine.length && <div className="muted">None open. Open one when you go after a company.</div>}
      {(all ? mine : soon).map((d) => (
        <div key={d.deal_id} className={`line deal-today ${stepTone(d)}`}>
          <a className="line-txt" href={`#/app/pipeline?d=${d.deal_id}`}><b>{companyName(crm, d.company_id)}</b> {d.next_step || "No next step"}</a>
          <span className="line-kind">{stageText(d.stage)}</span>
          <DatePop date={d.next_date} cls={stepTone(d)} onPick={(day) => void run(opDeal(d, { next_date: day }), `${companyName(crm, d.company_id)}: next step moved to ${dayText(day)}`, opDeal({ ...d, next_date: day }, { next_date: d.next_date }))} />
        </div>
      ))}
      {!all && mine.length > soon.length && <button className="link small" onClick={() => setAll(true)}>{soon.length ? `${mine.length - soon.length} more, for later` : `Nothing for these two days. See all ${mine.length}`}</button>}
    </section>
  );
};
