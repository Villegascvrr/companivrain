import React, { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { ask } from "../../components/base/Dialog";
import { toastError } from "../../components/base/Toast";
import { Ico } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import { config, memberName } from "../../lib/brain/config";
import { isDate, shortDate, today } from "../../lib/text/dates";
import { pipelines, severalPipelines } from "../../lib/crm/deals";
import type { Op } from "../../lib/github/saver";
import { opBatch, type RowChange, undoChanges } from "../../lib/tables/tables";
import { setParams } from "../../lib/screen/urlState";
import { editHref, fileHref, useBrain } from "../../store";
import { type Campaign, inNumbers, list, notReady, pairsOf, resultsOf, section, tableOf } from "./campaigns";
import { useMarket } from "../market/parts";
import { Field, Kept, Panel, plural, Says, useDraft } from "./CampaignBits";
import { slug } from "./campaignLists";
import { closePlan, header, LESSONS, opHeader, undoHeader, undoWith, under, WRITING } from "./campaignWrites";

// The rules of a campaign, starting it, and ending it.

type Segment = { was: string; name: string; country: string; zone: string; off: string[] };
type Values = { title: string; sender: string; approved_by_only: string; channel: string; pipeline: string; daily_limit: string; from: string; to: string; second_after: string; bounced: string; no: string; market: string; segments: Segment[] };
const valuesOf = (c: Campaign): Values => {
  const off = new Map(pairsOf(c.meta.days_off).map(([k, v]) => [k, list(v).filter(isDate)]));
  const stop = new Map(pairsOf(c.meta.stop_if));
  return {
    title: c.meta.title ?? c.title, sender: c.sender, approved_by_only: c.only, channel: c.channel, pipeline: c.meta.pipeline ?? "", daily_limit: c.meta.daily_limit ?? "", from: c.hours[0], to: c.hours[1], second_after: c.meta.second_after ?? "",
    bounced: stop.get("bounced") ?? "", no: stop.get("no") ?? "", market: c.market,
    segments: [...c.places].map(([name, [country, zone]]) => ({ was: name, name, country, zone, off: off.get(name) ?? [] })),
  };
};
const clean = (v: string) => v.replace(/[;,=]/g, " ").replace(/\s+/g, " ").trim();
// The lines of the header that these values write.
const linesOf = (c: Campaign, v: Values): Record<string, string> => {
  const stop = new Map(pairsOf(c.meta.stop_if));
  for (const k of ["bounced", "no"] as const) if (v[k]) stop.set(k, v[k]);
    else stop.delete(k);
  const join = (x: Iterable<[string, string]>) => [...x].map(([k, y]) => `${k} = ${y}`).join("; ");
  return {
    title: v.title.replace(/\s+/g, " ").trim(), sender: v.sender, approved_by_only: v.approved_by_only, channel: clean(v.channel), pipeline: v.pipeline, daily_limit: v.daily_limit, hours: `${v.from}-${v.to}`, second_after: v.second_after, stop_if: join(stop),
    ...(v.market || c.market ? { market: v.market } : {}),
    segments: join(v.segments.map((s): [string, string] => [slug(s.name), `${clean(s.country)}, ${s.zone.trim()}`])),
    days_off: join(v.segments.filter((s) => s.off.length).map((s): [string, string] => [slug(s.name), [...s.off].sort().join(", ")])),
  };
};
export const zones = (): string[] => {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone");
  } catch {
    return [config().timezone ?? "UTC"];
  }
};
export const isZone = (z: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: z.trim() || "x" });
    return true;
  } catch {
    return false;
  }
};
export const Zones: React.FC<{ id: string }> = ({ id }) => <datalist id={id}>{zones().map((z) => <option key={z} value={z} />)}</datalist>;
const wrongWith = (v: Values): string | null => {
  const whole = (x: string) => /^[1-9]\d*$/.test(x);
  if (!v.title.trim()) return "It needs a name.";
  if (!whole(v.daily_limit)) return "How many a day is a number, from 1 on.";
  if (!whole(v.second_after)) return "The days until the second message are a number, from 1 on.";
  if (!v.from || !v.to || v.from >= v.to) return "The hours go from an earlier one to a later one.";
  if ((v.bounced && !whole(v.bounced)) || (v.no && !whole(v.no))) return "It stops at a number, from 1 on. Empty is no rule.";
  if (new Set(v.segments.map((s) => slug(s.name))).size < v.segments.length || v.segments.some((s) => !slug(s.name))) return "Each segment needs a name, and a different one.";
  const bad = v.segments.find((s) => !isZone(s.zone));
  return bad ? `The time zone of ${bad.name} is like Europe/Paris.` : null;
};

export const Settings: React.FC<{ c: Campaign; onClose: () => void; onEnd: () => void }> = ({ c, onClose, onEnd }) => {
  const run = useRun();
  const draft = useDraft(`settings-${c.id}`, valuesOf(c));
  const v = draft.value;
  const wrong = wrongWith(v);
  const input = (k: Exclude<keyof Values, "segments">) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => draft.put({ [k]: e.target.value }) });
  const world = useMarket()?.world;
  const segment = (i: number, changes: Partial<Segment>) => draft.put({ segments: v.segments.map((s, j) => (j === i ? { ...s, ...changes } : s)) });
  const changes = useMemo(() => Object.fromEntries(Object.entries(linesOf(c, v)).filter(([k, x]) => x !== (k === "hours" ? c.hours.join("-") : k === "segments" || k === "days_off" || k === "stop_if" ? linesOf(c, valuesOf(c))[k] : c.meta[k] ?? (k === "title" ? c.title : k === "channel" ? c.channel : "")))), [c, v]);
  // The rows of a segment go with it when it gets another name.
  const renamed: RowChange[] = v.segments.filter((s) => s.was && slug(s.name) !== s.was).flatMap((s) => c.rows.filter((r) => r.segment === s.was).map((r) => ({ before: r, changes: { segment: slug(s.name) } })));
  const count = (s: Segment) => (s.was ? c.rows.filter((r) => r.segment === s.was).length : 0);
  const save = async () => {
    const label = `settings of ${c.title}`;
    const ops: Op[] = [opHeader(c, changes, label), ...(renamed.length ? [opBatch(tableOf(c), renamed, label)] : [])];
    const undo: Op[] = [undoHeader(c, changes, `undo. ${label}`), ...(renamed.length ? [opBatch(tableOf(c), undoChanges(renamed), `undo. ${label}`)] : [])];
    if (await run(ops, "Settings saved", undo)) {
      draft.drop();
      onClose();
    }
  };
  return (
    <Panel title="Settings" onClose={onClose} wide>
      <form className="cp-form cp-plain" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Phase c={c} onEnd={onEnd} />
        <Field t="Name"><input {...input("title")} /></Field>
        <div className="field-row">
          <Field t="Signed and sent by"><select {...input("sender")}>{!v.sender && <option value="">Nobody yet</option>}{config().people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field t="Who approves"><select {...input("approved_by_only")}><option value="">Anybody of the team</option>{config().people.map((p) => <option key={p.id} value={p.id}>Only {p.name}</option>)}</select></Field>
          <Field t="Channel"><input list="cp-channels" {...input("channel")} /><datalist id="cp-channels">{["email", "linkedin", "whatsapp", "letter"].map((x) => <option key={x} value={x} />)}</datalist></Field>
          {severalPipelines() && <Field t="A yes opens a deal in" hint="The pipeline where they go"><select {...input("pipeline")}><option value="">{pipelines()[0].name}</option>{pipelines().slice(1).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        </div>
        {(!!world?.market.segments.length || v.market) && <Field t="Who it is for" hint="A segment of who we sell to. One who is not in it says so before the yes"><select {...input("market")}><option value="">Not one of them</option>{world?.market.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
        <h3>When they go out</h3>
        <div className="field-row">
          <Field t="At most a day" hint="First and second messages together"><input type="number" min={1} {...input("daily_limit")} /></Field>
          <Field t="From" hint="In the clock of the reader"><input type="time" {...input("from")} /></Field>
          <Field t="To"><input type="time" {...input("to")} /></Field>
        </div>
        <div className="field-row">
          <Field t="Days until the second message" hint="Only for who has not answered"><input type="number" min={1} {...input("second_after")} /></Field><span /><span />
        </div>
        <h3>When it stops by itself</h3>
        <div className="field-row">
          <Field t="Addresses that bounce" hint="The list is bad"><input type="number" min={1} {...input("bounced")} placeholder="No rule" /></Field>
          <Field t="People who say no" hint="The message is wrong, or they are"><input type="number" min={1} {...input("no")} placeholder="No rule" /></Field>
        </div>
        <h3>Segments</h3>
        <p className="muted small">Who goes together, where they are and the days when nothing goes out there. The clock and the days off come from here.</p>
        <Zones id="cp-zones" />
        {v.segments.map((s, i) => (
          <div key={i} className="cp-segment">
            <div className="field-row">
              <Field t="Name"><input value={s.name} onChange={(e) => segment(i, { name: e.target.value })} /></Field>
              <Field t="Country"><input value={s.country} onChange={(e) => segment(i, { country: e.target.value })} /></Field>
              <Field t="Time zone" missing={!isZone(s.zone)}><input list="cp-zones" value={s.zone} onChange={(e) => segment(i, { zone: e.target.value })} placeholder="Europe/Paris" /></Field>
            </div>
            <div className="cp-off">
              <span className="muted small">Days off</span>
              {s.off.map((d) => <button key={d} type="button" className="chip" onClick={() => segment(i, { off: s.off.filter((x) => x !== d) })} title="Remove this day">{shortDate(d)} <Ico i={X} size={12} /></button>)}
              <AddDay onAdd={(d) => segment(i, { off: [...new Set([...s.off, d])].sort() })} />
              {count(s) ? <span className="muted small cp-right">{plural(count(s), "row", "rows")}</span> : <button type="button" className="link small cp-right" onClick={() => draft.put({ segments: v.segments.filter((_, j) => j !== i) })}>Remove</button>}
            </div>
          </div>
        ))}
        <div><button type="button" onClick={() => draft.put({ segments: [...v.segments, { was: "", name: "", country: "", zone: config().timezone ?? "UTC", off: [] }] })}><Ico i={Plus} size={14} /> Segment</button></div>
        {wrong && draft.changed && <div className="error">{wrong}</div>}
        <div className="drawer-foot cp-foot-bar"><Kept of={draft} /><button type="button" onClick={onClose}>Close</button><button className="primary" disabled={!!wrong || !Object.keys(changes).length}>Save</button></div>
      </form>
    </Panel>
  );
};
const AddDay: React.FC<{ onAdd: (d: string) => void }> = ({ onAdd }) => {
  const [d, setD] = useState("");
  return <span className="cp-add-day"><input type="date" value={d} onChange={(e) => setD(e.target.value)} aria-label="Another day off" /><button type="button" disabled={!isDate(d)} onClick={() => { onAdd(d); setD(""); }}>Add</button></span>;
};

// ---------- Start, pause, and what is missing ----------

export const usePhase = (c: Campaign) => {
  const run = useRun();
  const set = (phase: string, done: string) => run(opHeader(c, { phase }, `${c.title}, ${phase}`), done, undoHeader(c, { phase }, `undo. ${c.title}, ${phase}`));
  return {
    start: async () => {
      if (await ask(`Start "${c.title}"? The app sends nothing. Each text still needs its yes, and then ${memberName(c.sender)} sends it.`)) await set("running", "It is running");
    },
    pause: () => set("paused", "Paused. Nothing goes out until somebody starts it again"),
  };
};
const Phase: React.FC<{ c: Campaign; onEnd: () => void }> = ({ c, onEnd }) => {
  const { start, pause } = usePhase(c);
  const missing = notReady(c);
  if (c.phase === "finished") return <div className="notice">It is finished. Answers can still be noted.</div>;
  return (
    <div className="cp-phase">
      <span>It is <b>{c.phase}</b>.</span>
      {c.phase === "running" ? <button type="button" onClick={() => void pause()}>Pause</button> : <button type="button" disabled={missing.length > 0} title={missing.length ? `Before: ${missing.join(". ")}` : undefined} onClick={() => void start()}>Start</button>}
      {c.phase !== "draft" && <button type="button" onClick={onEnd}>Close it</button>}
    </div>
  );
};
// What a draft or a paused campaign still needs, each with the place where it is done.
export const Before: React.FC<{ c: Campaign; open: (what: string) => void }> = ({ c, open }) => {
  const run = useRun();
  const { start } = usePhase(c);
  const missing = notReady(c);
  const draft = useDraft(`expect-${c.id}`, { text: "" });
  const page = `${c.folder}/README.md`;
  const expect = async () => {
    const label = `what we expect of ${c.title}`;
    const said = `Written on ${today()}, before the first one. ${draft.value.text.trim()}`;
    const op: Op = { path: page, label, apply: (t) => {
      if (t === null) throw new Error("The page of the campaign is no longer there.");
      return header(under(t, "What we expect", said), { updated: today() });
    } };
    if (await run(op, "Written in its page", undoWith([op], { [page]: c.page }))) draft.drop();
  };
  const place = (t: string) => {
    if (t.includes("queue is empty")) return <button className="link small" onClick={() => open("add")}>Add people</button>;
    if (t.includes("no text in")) return <button className="link small" onClick={() => open(`text:${t.match(/messages\/(.+)\.md/)![1]}`)}>Write it</button>;
    if (t.includes("what we expect")) return null;
    return <button className="link small" onClick={() => open("settings")}>Settings</button>;
  };
  return (
    <section className="card cp-before">
      <div className="cp-card-h"><h2>{c.phase === "paused" ? "It is paused" : "Before it starts"}</h2><button className="primary" disabled={missing.length > 0} onClick={() => void start()}>Start</button></div>
      {c.phase === "paused" && <p className="muted small">Nothing goes out, first or second. Texts can be read and answers can be noted.</p>}
      {missing.length > 0 ? <ul>{missing.map((t) => <li key={t}>{t.charAt(0).toUpperCase() + t.slice(1)}. {place(t)}</li>)}</ul> : c.phase === "draft" && <p className="muted small">Nothing is missing.</p>}
      {missing.some((t) => t.includes("what we expect")) && (
        <form className="cp-form cp-plain" onSubmit={(e) => { e.preventDefault(); void expect(); }}>
          <Field t="What we expect" hint="In numbers, before the first one. At the end it is put next to what happened"><textarea rows={2} value={draft.value.text} onChange={(e) => draft.put({ text: e.target.value })} placeholder={`Of ${c.rows.filter((r) => r.status !== "skipped").length || 30} that arrive, three answer and one wants to talk.`} /></Field>
          <div className="cp-actions"><button disabled={!draft.value.text.trim()}>Write it in its page</button><a className="small" href={editHref(page)}>Open the whole page</a></div>
        </form>
      )}
    </section>
  );
};

// ---------- The end ----------

export const Close: React.FC<{ c: Campaign; onClose: () => void }> = ({ c, onClose }) => {
  const run = useRun();
  const { blobOf, read, flush } = useBrain();
  const draft = useDraft(`close-${c.id}`, { learned: "", title: "", rule: "", writing: "" });
  const v = draft.value;
  const numbers = inNumbers(resultsOf(c)).split("\n");
  const half = !!v.title.trim() !== !!v.rule.trim();
  const plan = useMemo(() => {
    try {
      return closePlan(c, { ...v, title: half ? "" : v.title, rule: half ? "" : v.rule });
    } catch {
      return null;
    }
  }, [c, v, half]);
  const put = (k: keyof typeof v) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => draft.put({ [k]: e.target.value }) });
  const save = async () => {
    if (!plan) return;
    try {
      await flush();
      const now: Record<string, string> = {};
      for (const path of new Set(plan.ops.map((o) => o.path))) now[path] = await read(path);
      if (await run(plan.ops, `${c.title} is finished`, undoWith(plan.ops, now), true)) {
        draft.drop();
        onClose();
        setParams({ tab: "results", show: null, row: null });
      }
    } catch (e) {
      toastError(e);
    }
  };
  if (!plan) return <Panel title="Close it" onClose={onClose}><div className="notice">It is {c.phase}, so there is nothing to close.</div></Panel>;
  return (
    <Panel title="Close it" onClose={onClose} wide>
      <div className="cp-two">
        <div><div className="sub">What we expected</div><p>{section(c.page, "What we expect") || <span className="muted">Nobody wrote it before the first message.</span>}</p></div>
        <div><div className="sub">What happened</div><p>{numbers[0]}<br />{numbers[1]}</p></div>
      </div>
      <form className="cp-form cp-plain" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field t="What we learned" hint="Say how many it comes from. One case is a hint"><textarea autoFocus rows={4} {...put("learned")} /></Field>
        {blobOf(LESSONS) && (
          <>
            <h3>A lesson for everybody <span className="muted small">if there is one</span></h3>
            <div className="field-row"><Field t="Its name"><input {...put("title")} placeholder="Ask first who can say no" /></Field><Field t="The rule, in one sentence" missing={half && !v.rule.trim()}><input {...put("rule")} /></Field></div>
          </>
        )}
        {blobOf(WRITING) && <Field t="What changes in how we write" hint="One line, for the page that every message is written with"><input {...put("writing")} /></Field>}
        <Says says={plan.says} />
        <div className="drawer-foot cp-foot-bar"><Kept of={draft} /><button type="button" onClick={onClose}>Not yet</button><button className="primary" disabled={!v.learned.trim() || half}>Finish the campaign</button></div>
      </form>
      <p className="muted small">Its page stays as the record. <a href={fileHref(`${c.folder}/README.md`)}>Read it</a> before you write, it says what we wanted to find out.</p>
    </Panel>
  );
};
