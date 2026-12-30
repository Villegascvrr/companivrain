import React, { useState } from "react";
import { Section } from "../../components/base/ui";
import { DEFAULTS, type Field as OwnField, type Pipeline, settingsHref, type Stage } from "../../lib/brain/config";
import { fieldName, money, total } from "../../lib/crm/deals";
import { kindsFor } from "../../lib/crm/followUps";
import {
  addPipes, addStage, cannotGo, emptyPipe, fieldListOf, guessStage, lastOfItsKind, movedItem, nearStage, pipeOf, pipesOf, plural, put, putPipes, putStages, READY, removePipe, removeStage, resultOf, retiredOf, setAsStages, setPipe, setStage,
  slug, stagesOf, withSet,
} from "../../lib/brain/settings";
import { AddOne, type Editing, Field, Pills, Question, Rows, SaveBar, Tick, useOpen } from "./parts";

const NEEDS = ["next_step", "next_date", "value_eur", "decision_maker", "lost_reason"];
const ENDS: [string, string][] = [["open", "Open"], ["won", "Won"], ["lost", "Lost"]];
const number = (v: string) => (v.trim() === "" ? undefined : Number(v));

export const PipelinePart: React.FC<{ d: Editing; item: string }> = ({ d, item }) => {
  const { value, base, set, x } = d;
  const [open, setOpen] = useOpen(item);
  const [removing, setRemoving] = useState<{ id: string; to: string } | null>(null);
  const [sets, setSets] = useState(false);
  const pipes = pipesOf(value.config);
  // The pipeline whose stages are below: the one that was chosen, or the one of the stage that the address names.
  const [chosen, choose] = useState(() => (pipeOf(value.config, item) ?? pipes.find((p) => p.id === item) ?? pipes[0])?.id ?? "");
  const pipe = pipes.find((p) => p.id === chosen) ?? pipes[0];
  const all = pipe?.stages ?? [];
  const was = pipesOf(base.config).find((p) => p.id === pipe?.id)?.stages ?? [];
  const everywhere = stagesOf(value.config);
  const before = (id: string) => was.some((s) => s.id === id);
  const stage = (id: string) => all.find((s) => s.id === id)!;
  const own = fieldListOf(value.config, "deals").filter((f) => !f.off);
  const dealsIn = (id: string) => x.rows.deals.filter((r) => r.stage === id);
  // With the deals that this draft sends there, so the counts say how it is going to be.
  const coming = (id: string) => Object.entries(value.moves ?? {}).filter(([from, to]) => to === id && !everywhere.some((s) => s.id === from)).flatMap(([from]) => dealsIn(from));
  const groups = { open: all.filter((s) => !resultOf(s)), ends: all.filter((s) => resultOf(s)) };
  const move = (group: Stage[]) => (from: number, to: number) => {
    const next = movedItem(group, from, to);
    set(putStages(value, pipe.id, group === groups.open ? [...next, ...groups.ends] : [...groups.open, ...next]));
  };
  const change = (id: string, c: Parameters<typeof setStage>[2]) => set(setStage(value, id, c));
  const gone = was.filter((s) => !all.some((y) => y.id === s.id));
  const putBack = (s: Stage) => {
    const at = was.slice(0, was.indexOf(s)).filter((y) => all.some((z) => z.id === y.id)).at(-1);
    const i = at ? all.findIndex((y) => y.id === at.id) + 1 : 0;
    const { [s.id]: _, ...moves } = value.moves ?? {};
    set({ ...putStages(value, pipe.id, [...all.slice(0, i), s, ...all.slice(i)]), moves: Object.keys(moves).length ? moves : undefined });
  };
  const remove = (s: Stage) => {
    if (!before(s.id)) return set(putStages(value, pipe.id, all.filter((y) => y.id !== s.id)));
    const near = nearStage(all, s.id);
    if (dealsIn(s.id).length || coming(s.id).length) setRemoving({ id: s.id, to: near });
    else set(removeStage(value, s.id, near));
  };

  const head = (id: string) => {
    const s = stage(id);
    const n = [...dealsIn(id), ...coming(id)];
    return (
      <>
        <input className="set-name" value={s.name} aria-label={`Name of the stage ${s.name}`} onChange={(e) => change(id, { name: e.target.value })} />
        {resultOf(s) && <span className={`tag stage-tag ${resultOf(s)}`}>{resultOf(s) === "won" ? "Won" : "Lost"}</span>}
        <span className="muted small set-count">{n.length ? `${plural(n.length, "deal")}${total(n) ? ` · ${money(total(n))}` : ""}` : "no deals"}</span>
      </>
    );
  };
  const body = (id: string) => {
    const s = stage(id);
    const result = resultOf(s);
    const last = lastOfItsKind(value.config, id);
    const held = [...dealsIn(id), ...coming(id)].length;
    const tick = (col: string, name: string) => (
      <Tick key={col} on={s.needs.includes(col)} set={(on) => change(id, { needs: on ? [...s.needs, col] : s.needs.filter((n) => n !== col) })}>{name}</Tick>
    );
    return (
      <>
        <Field t="A deal here is" group help={last ? `It cannot change: it is the only stage for the deals that are ${result ?? "open"}.` : undefined}>
          <Pills label="A deal here is" of={ENDS} value={result ?? "open"} disabled={last} set={(v) => change(id, { result: v === "open" ? null : (v as "won"), ...(v === "lost" && !s.needs.includes("lost_reason") && { needs: [...s.needs, "lost_reason"] }) })} />
        </Field>
        <Field t="What it means that a deal is here" help="In one line. It is shown under the name of the column."><input value={s.about ?? ""} placeholder={result ? "They are a customer" : "They have our price in writing"} onChange={(e) => change(id, { about: e.target.value })} /></Field>
        <Field t="What they did to get here" help="Something the other side did or said, and never something that we sent. Whoever moves a deal reads it first."><input value={s.proof ?? ""} placeholder={result === "won" ? "They signed or paid" : result === "lost" ? "They said no, or stopped answering" : "They asked for the price and said when they will answer"} onChange={(e) => change(id, { proof: e.target.value })} /></Field>
        <Field t="To be here, a deal needs" group help={<>The app asks for it when somebody moves a deal here. Need something else? <a href={settingsHref("fields")}>Add a field of your own</a>.</>}>
          <div className="set-ticks">
            {NEEDS.filter((c) => c !== "lost_reason" || result === "lost" || s.needs.includes(c)).map((c) => tick(c, fieldName(c)))}
            {own.map((f: OwnField) => tick(f.id, f.name))}
            {s.needs.filter((n) => !NEEDS.includes(n) && !own.some((f) => f.id === n)).map((n) => tick(n, fieldName(n)))}
          </div>
        </Field>
        {!result && (
          <div className="field-row">
            <Field t="Quiet after how many days" help={`Empty: ${String(value.config.quiet_days ?? DEFAULTS.quiet_days)}, like the others`}>
              <input type="number" min={1} max={365} value={s.quiet_days ?? ""} placeholder={String(value.config.quiet_days ?? DEFAULTS.quiet_days)} onChange={(e) => change(id, { quiet_days: number(e.target.value) })} />
            </Field>
            <Field t="Your chance of winning from here, %" help="You set it, from what has happened to you. With all of them, the app says what to expect. Empty, it says nothing.">
              <input type="number" min={0} max={100} value={s.chance ?? ""} onChange={(e) => change(id, { chance: number(e.target.value) })} />
            </Field>
          </div>
        )}
        <Field t="What to do when a deal comes in" group help={result ? "It opens by itself, as a task of whoever has the deal. Empty: nothing opens." : "It becomes the next step of the deal, unless somebody has said another one. Empty: nothing opens."}>
          <div className="field-row">
            <input aria-label="What to do when a deal comes in" value={s.then?.what ?? ""} placeholder={result === "won" ? "Ask how the first weeks went" : result ? "Ask if something has changed" : "Ask if they have seen the price"} onChange={(e) => change(id, { then: e.target.value ? { days: 3, ...s.then, what: e.target.value } : undefined })} />
            {s.then && <label className="field"><span>In how many days</span><input type="number" min={0} max={365} value={s.then.days ?? ""} onChange={(e) => change(id, { then: { ...s.then!, days: Number(e.target.value) } })} /></label>}
            {s.then && result && <label className="field"><span>Kind</span><select value={s.then.kind ?? "admin"} onChange={(e) => change(id, { then: { ...s.then!, kind: e.target.value } })}>{kindsFor(s.then.kind).map((k) => <option key={k.id} value={k.id}>{k.t}</option>)}</select></label>}
          </div>
        </Field>
        {removing?.id === id ? (
          <Question>
            <b>{held === 1 ? `1 deal is in ${s.name}. Where does it go?` : `${held} deals are in ${s.name}. Where do they go?`}</b>
            <select value={removing.to} onChange={(e) => setRemoving({ id, to: e.target.value })} aria-label="Where the deals go">{all.filter((y) => y.id !== id).map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
            <span className="muted small">They move and the stage goes in the same save. The history keeps the name {s.name}.</span>
            <div className="actions">
              <button onClick={() => setRemoving(null)}>Keep it</button>
              <button className="danger" onClick={() => { set(removeStage(value, id, removing.to)); setRemoving(null); setOpen(null); }}>{held === 1 ? "Move it and remove the stage" : `Move the ${held} and remove the stage`}</button>
            </div>
          </Question>
        ) : (
          <div className="actions"><button className="link danger" disabled={!!last} title={last ?? undefined} onClick={() => remove(s)}>Remove this stage</button>{last && <span className="muted small">{last}</span>}</div>
        )}
      </>
    );
  };
  return (
    <>
      <p className="muted set-lead">The way of a deal, from the first contact to the end. A new name keeps the deals where they are, and their history.</p>
      <Pipelines d={d} item={item} onAdded={choose} />
      {pipes.length > 1 && <div className="set-which"><h2>The stages of</h2><Pills label="The pipeline whose stages you see" of={pipes.map((p) => [p.id, p.name || "No name"])} value={pipe.id} set={(id) => { choose(id); setRemoving(null); setSets(false); }} /></div>}
      {pipe && <Section title="Open deals" n={groups.open.length}>
        <Rows ids={groups.open.map((s) => s.id)} onMove={move(groups.open)} name={(id) => stage(id).name} open={open} setOpen={setOpen} head={head} body={body} />
        <AddOne what="Add a stage" hint="Name of a new stage" taken={all.map((s) => s.name)} onAdd={(name) => { const next = addStage(value, name, undefined, pipe.id); set(next); setOpen(stagesOf(next.config).find((s) => !everywhere.some((y) => y.id === s.id))?.id ?? null); }} />
      </Section>}
      {pipe && <Section title="How a deal ends" n={groups.ends.length}>
        <Rows ids={groups.ends.map((s) => s.id)} onMove={move(groups.ends)} name={(id) => stage(id).name} open={open} setOpen={setOpen} head={head} body={body} />
        <NewEnd taken={all.map((s) => s.name)} add={(name, result) => set(addStage(value, name, result, pipe.id))} />
        {!sets && <div className="actions"><button onClick={() => setSets(true)}>Change them for a ready set</button></div>}
        {sets && <Sets key={pipe.id} d={d} pipe={pipe} onClose={() => setSets(false)} />}
      </Section>}
      {gone.length > 0 && (
        <Section title="Going when you save">
          {gone.map((s) => {
            const n = dealsIn(s.id).length;
            return <div key={s.id} className="set-gone small"><s>{s.name}</s> {n > 0 && <span className="muted">{plural(n, "deal")} to {all.find((y) => y.id === value.moves?.[s.id])?.name}</span>} <button className="link small" onClick={() => putBack(s)}>Put it back</button></div>;
          })}
        </Section>
      )}
      <Section title={pipes.length > 1 ? "All the pipelines" : "All of them"}>
        <Field t="A deal is quiet after how many days without a word" className="set-short">
          <input type="number" min={1} max={365} value={(value.config.quiet_days as number | undefined) ?? ""} placeholder={String(DEFAULTS.quiet_days)} onChange={(e) => set(put(value, "quiet_days", number(e.target.value)))} />
        </Field>
      </Section>
      {retiredOf(base.config).length > 0 && <p className="muted small">Stages that were removed, and stay in the history: {retiredOf(base.config).map((s) => s.name).join(", ")}.</p>}
      <SaveBar d={d} />
    </>
  );
};

const NewEnd: React.FC<{ taken: string[]; add: (name: string, result: "won" | "lost") => void }> = ({ taken, add }) => {
  const [result, setResult] = useState("lost");
  return <AddOne what="Add an end" hint={result === "won" ? "Another way of winning" : "Another way of losing, like “Declined by us”"} taken={taken} onAdd={(name) => add(name, result as "won")} extra={<Pills label="How it ends" of={[["won", "Won"], ["lost", "Lost"]]} value={result} set={setResult} />} />;
};

const Ready: React.FC<{ on: string; choose: (id: string) => void; label: string; of: typeof READY }> = ({ on, choose, label, of }) => (
  <div className="templates" role="group" aria-label={label}>
    {of.map((s) => <button key={s.id} type="button" className={on === s.id ? "on" : ""} aria-pressed={on === s.id} onClick={() => choose(s.id)}><b>{s.name}</b><span>{s.about}</span></button>)}
  </div>
);
const path = (p: Pipeline) => p.stages.map((s) => s.name).join(" → ");

// Which pipelines there are. Their stages are chosen below.
const Pipelines: React.FC<{ d: Editing; item: string; onAdded: (id: string) => void }> = ({ d, item, onAdded }) => {
  const { base, value, set, x } = d;
  const pipes = pipesOf(value.config);
  const before = pipesOf(base.config);
  const [open, setOpen] = useOpen(pipes.some((p) => p.id === item) ? item : "");
  const [adding, setAdding] = useState(!pipes.length);
  const taken = (name: string) => pipes.some((p) => p.name.trim().toLowerCase() === name.toLowerCase());
  const [ready, setReady] = useState(() => (READY.find((r) => !r.pipelines.some((p) => taken(p.name))) ?? READY[0]).id);
  const [removing, setRemoving] = useState<{ id: string; to: string; stage: string } | null>(null);
  const one = (id: string) => pipes.find((p) => p.id === id)!;
  const live = stagesOf(value.config);
  const dealsOf = (p: Pipeline) => x.rows.deals.filter((r) => p.stages.some((s) => s.id === r.stage || (value.moves?.[r.stage] === s.id && !live.some((y) => y.id === r.stage))));
  const gone = before.filter((p) => !pipes.some((y) => y.id === p.id));
  const add = (more: Pipeline[]) => {
    const next = addPipes(value, more);
    set(next);
    setAdding(false);
    onAdded(pipesOf(next.config)[pipes.length].id);
  };
  const putBack = (p: Pipeline) => {
    const moves = Object.fromEntries(Object.entries(value.moves ?? {}).filter(([from]) => !p.stages.some((s) => s.id === from)));
    const i = Math.min(before.indexOf(p), pipes.length);
    set({ ...putPipes(value, [...pipes.slice(0, i), p, ...pipes.slice(i)]), moves: Object.keys(moves).length ? moves : undefined });
  };
  const chosen = READY.find((r) => r.id === ready)!;
  // Two of them cannot have the same name. The second New business is called as the way of selling that it comes from.
  const coming = chosen.pipelines.length === 1 && taken(chosen.pipelines[0].name) ? [{ ...chosen.pipelines[0], id: slug(chosen.name), name: chosen.name }] : chosen.pipelines;
  const already = coming.filter((p) => taken(p.name)).map((p) => p.name);
  const body = (id: string) => {
    const p = one(id);
    const held = dealsOf(p);
    const others = pipes.filter((y) => y !== p);
    const to = removing && pipes.find((y) => y.id === removing.to);
    const stays = to ? cannotGo(p, to, held) : null;
    return (
      <>
        <Field t="What it is for" help="In one line"><input value={p.about ?? ""} placeholder="Companies that have never bought from us" onChange={(e) => set(setPipe(value, id, { about: e.target.value }))} /></Field>
        <Tick on={p.customers !== false} set={(on) => set(setPipe(value, id, { customers: on }))}>A win here is a customer who pays. Take it off for partners or investors, so nobody counts them as customers</Tick>
        {removing?.id === id && to ? (
          <Question>
            <b>{plural(held.length, "deal is", "deals are")} in {p.name}. Where do they go?</b>
            <label className="set-map"><span>The pipeline</span><select value={to.id} onChange={(e) => setRemoving({ id, to: e.target.value, stage: "" })}>{others.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
            <label className="set-map"><span>The open ones, in</span><select value={removing.stage || to.stages.find((s) => !resultOf(s))?.id} onChange={(e) => setRemoving({ ...removing, stage: e.target.value })}>{to.stages.filter((s) => !resultOf(s)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            {stays ? <span className="small late" role="alert">{stays}</span> : <span className="muted small">The ones that ended stay won or lost. The history keeps the names of the stages.</span>}
            <div className="actions">
              <button onClick={() => setRemoving(null)}>Keep it</button>
              <button className="danger" disabled={!!stays} onClick={() => { set(removePipe(value, id, to.id, removing.stage)); setRemoving(null); setOpen(null); onAdded(to.id); }}>Move them and remove the pipeline</button>
            </div>
          </Question>
        ) : (
          <div className="actions">
            <button className="link danger" disabled={!others.length} onClick={() => (held.length ? setRemoving({ id, to: (others.find((y) => !cannotGo(p, y, held)) ?? others[0]).id, stage: "" }) : (set(removePipe(value, id, others[0].id)), setOpen(null)))}>Remove this pipeline</button>
            {!others.length && <span className="muted small">It is the only one. Add another one first.</span>}
          </div>
        )}
      </>
    );
  };
  return (
    <Section title="Pipelines" n={pipes.length}>
      <p className="muted small set-lead">One for each thing that goes through different steps. A renewal and a first sale do. Two products that you sell in the same way do not.</p>
      <Rows ids={pipes.map((p) => p.id)} onMove={(a, b) => set(putPipes(value, movedItem(pipes, a, b)))} name={(id) => one(id).name} open={open} setOpen={setOpen} body={body}
        head={(id) => <><input className="set-name" value={one(id).name} aria-label={`Name of the pipeline ${one(id).name}`} onChange={(e) => set(setPipe(value, id, { name: e.target.value }))} /><span className="muted small set-count">{plural(one(id).stages.length, "stage")} · {dealsOf(one(id)).length ? plural(dealsOf(one(id)).length, "deal") : "no deals"}</span></>} />
      {gone.map((p) => {
        const n = x.rows.deals.filter((r) => p.stages.some((s) => s.id === r.stage)).length;
        return <div key={p.id} className="set-gone small"><s>{p.name}</s> <span className="muted">goes when you save{n > 0 && `, ${plural(n, "deal")} to ${pipeOf(value.config, value.moves?.[p.stages.find((s) => !resultOf(s))?.id ?? ""] ?? "")?.name ?? "another pipeline"}`}</span> <button className="link small" onClick={() => putBack(p)}>Put it back</button></div>;
      })}
      {adding ? (
        <Question>
          <Ready label="Ready pipelines" on={ready} choose={setReady} of={READY} />
          {coming.map((p) => <div key={p.id} className="small">{chosen.pipelines.length > 1 && <b>{p.name}. </b>}{path(p)}</div>)}
          <div className="actions">{pipes.length > 0 && <button onClick={() => setAdding(false)}>Cancel</button>}<button className="primary" disabled={already.length > 0} onClick={() => add(coming)}>Add {coming.map((p) => p.name).join(" and ")}</button>{already.length > 0 && <span className="muted small">{already.join(" and ")} {already.length > 1 ? "are" : "is"} here already.</span>}</div>
          <span className="muted small">Or start with a name and three stages, and write the rest.</span>
          <AddOne what="Add it empty" hint="Name of a new pipeline" taken={pipes.map((p) => p.name)} onAdd={(name) => add([emptyPipe(name)])} />
        </Question>
      ) : <div className="actions"><button onClick={() => setAdding(true)}>Add a pipeline</button></div>}
    </Section>
  );
};

// Other stages for a pipeline that is there. Its deals go where the person says.
const Sets: React.FC<{ d: Editing; pipe: Pipeline; onClose: () => void }> = ({ d, pipe, onClose }) => {
  const { base, value, set, x } = d;
  const sets = READY.flatMap((r) => r.pipelines.map((p) => ({ ...r, id: `${r.id}-${p.id}`, name: r.pipelines.length > 1 ? `${r.name}, ${p.name.toLowerCase()}` : r.name, pipelines: [p] })));
  const [which, setWhich] = useState(sets[0].id);
  const [moves, setMoves] = useState<Record<string, string>>({});
  const chosen = sets.find((s) => s.id === which)!.pipelines[0];
  const was = pipesOf(base.config).find((p) => p.id === pipe.id)?.stages ?? [];
  const from = was.length ? base.config : value.config; // a pipeline that is not saved yet has no deals to move
  const next = setAsStages(from, chosen.stages, pipe.id);
  const held = was.map((s) => ({ s, n: x.rows.deals.filter((r) => r.stage === s.id).length })).filter(({ s, n }) => n && !next.some((y) => y.id === s.id));
  return (
    <Question>
      <Ready label="Sets of stages" on={which} choose={(id) => { setWhich(id); setMoves({}); }} of={sets} />
      <div className="small">{path(chosen)}</div>
      {held.length > 0 && <b>Where do the deals of each stage go?</b>}
      {held.map(({ s, n }) => (
        <label key={s.id} className="set-map"><span>{s.name} <span className="muted small">{plural(n, "deal")}</span></span>
          <select value={moves[s.id] ?? guessStage(was, next, s.id)} onChange={(e) => setMoves({ ...moves, [s.id]: e.target.value })}>{next.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
        </label>
      ))}
      <span className="muted small">Nothing changes until you save. After this you can rename them, add others and take away the ones you do not use.</span>
      <div className="actions"><button onClick={onClose}>Cancel</button><button className="primary" onClick={() => { set(withSet(value, from, chosen.stages, moves, pipe.id)); onClose(); }}>Use these stages</button></div>
    </Question>
  );
};
