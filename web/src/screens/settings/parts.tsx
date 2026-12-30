import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, GripVertical, Plus } from "lucide-react";
import { ask } from "../../components/base/Dialog";
import { useRun } from "../../components/base/useRun";
import { Ico } from "../../components/base/ui";
import { type Obj, same } from "../../lib/brain/brainJson";
import { CONFIG_PATH, type SettingsPart } from "../../lib/brain/config";
import { useCrm } from "../../lib/crm/crm";
import { parseCsv, parseRows, type Row } from "../../lib/tables/csv";
import { today } from "../../lib/text/dates";
import { GUARD_PATH } from "../../lib/gtm/guard";
import { useLocal } from "../../lib/screen/local";
import { type Context, type Draft, goalFrom, GOALS, movedItem, planOf, type Rule, type WordList, WORD_LISTS, wordsOf } from "../../lib/brain/settings";
import { COMPANIES, DEALS, EXPENSES, PEOPLE, SUBSCRIPTIONS, VIEWS } from "../../lib/tables/tables";
import { useFile } from "../../lib/screen/useFile";
import { useBrain } from "../../store";
import { useTexts } from "../work/useTexts";

// What the sections of Settings share: what is saved now, the draft of each section, its bar to save, and lists that can be
// put in order.

const json = <T,>(text: string | null | undefined): T | null => {
  try {
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
};
const isQueue = (p: string) => /^campaigns\/[^/]+\/queue\.csv$/.test(p);

export type Now = { base: Draft; x: Context };
// Everything as it is saved now, or null while it is read.
export const useNow = (): Now | "broken" | null => {
  const { me, blobOf, files } = useBrain();
  const crm = useCrm();
  const conf = useFile(CONFIG_PATH);
  const [companies, people, deals, subscriptions, expenses, views, rules, goals] = [COMPANIES.path, PEOPLE.path, DEALS.path, SUBSCRIPTIONS.path, EXPENSES.path, VIEWS.path, GUARD_PATH, GOALS].map(useFile);
  // The people who approved messages are in the queues of the campaigns.
  const paths = files.map((f) => f.path).filter(isQueue);
  const texts = useTexts(paths);
  const queues = useMemo(() => texts && Object.values(texts).flatMap(parseRows), [texts]);
  const raw = useMemo(() => json<Obj>(conf), [conf]);
  const logoPath = typeof raw?.logo === "string" && /\.svg$/i.test(raw.logo) ? raw.logo : "";
  const logo = useFile(logoPath);
  return useMemo(() => {
    if (conf && !raw) return "broken";
    if (!raw || !crm || !queues || [companies, people, deals, subscriptions, expenses, views, rules, goals].some((t) => t === undefined)) return null;
    const rows = { ...crm, subscriptions: parseRows(subscriptions ?? ""), expenses: parseRows(expenses ?? ""), views: parseRows(views ?? ""), others: [...crm.comments, ...queues] };
    const order = (v: Row) => Number(v.position) || 1e6;
    const words = Object.fromEntries((Object.keys(WORD_LISTS) as WordList[]).map((k) => [k, wordsOf(raw, rows, k)])) as Draft["words"];
    return {
      base: {
        config: raw,
        words,
        ...(logo && { logo }),
        goal: goalFrom(goals ?? null, raw.goal_counts === "won"),
        rules: json<Rule[]>(rules) ?? [],
        views: rows.views.filter((v) => !v.owner || v.owner === me).sort((a, b) => order(a) - order(b)),
      },
      x: {
        rows,
        day: today(),
        me,
        has: (p) => !!blobOf(p),
        columns: { companies: parseCsv(companies ?? "").fields, people: parseCsv(people ?? "").fields, deals: parseCsv(deals ?? "").fields },
      },
    };
  }, [conf, raw, crm, companies, people, deals, subscriptions, expenses, views, rules, goals, logo, queues, me]); // eslint-disable-line react-hooks/exhaustive-deps
};

// ---------- A draft for each section ----------
// It stays in this browser until it is saved or discarded, so nothing is lost by going to another page.
type Kept = { base: Draft; value: Draft };
export const draftKey = (part: SettingsPart) => `settings-${part}`;
export const useDraft = (part: SettingsPart, now: Now) => {
  const [kept, keep] = useLocal<Kept | null>(draftKey(part), null);
  const base = kept?.base ?? now.base;
  const value = kept?.value ?? now.base;
  const set = (next: Draft) => keep(same(next, base) ? null : { base, value: next });
  const plan = useMemo(() => planOf(base, value, now.x), [base, value, now.x]);
  return { base, value, set, plan, x: now.x, changed: !!kept, discard: () => keep(null) };
};
export type Editing = ReturnType<typeof useDraft>;

export const SaveBar: React.FC<{ d: Editing; confirm?: string | null }> = ({ d, confirm }) => {
  const run = useRun();
  const { session } = useBrain();
  const [busy, setBusy] = useState(false);
  const { says, notes, wrong, ops, undo } = d.plan;
  if (!d.changed || (!says.length && !wrong.length)) return null;
  const save = async () => {
    if (confirm && !(await ask(confirm))) return;
    setBusy(true);
    if (await run(ops, session?.kind === "example" ? "Saved" : "Saved for everybody", undo.length ? undo : undefined, true)) d.discard();
    setBusy(false);
  };
  return (
    <div className="set-bar" role="region" aria-label="Changes to save">
      <div className="set-bar-txt">
        <div className="set-says">{says.length > 0 && <b>{says.length === 1 ? "1 change." : `${says.length} changes.`}</b>} {says.map((s) => (/[.?!]$/.test(s) ? s : `${s}.`)).join(" ")}</div>
        {notes.map((n) => <div key={n} className="small muted">{n}</div>)}
        {wrong.map((w) => <div key={w} className="small late" role="alert">{w}</div>)}
      </div>
      <button onClick={d.discard} disabled={busy}>Discard</button>
      <button className="primary" disabled={busy || wrong.length > 0 || !ops.length} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
    </div>
  );
};

// ---------- Pieces ----------
export const Field: React.FC<{ t: React.ReactNode; help?: React.ReactNode; children: React.ReactNode; group?: boolean; className?: string }> = ({ t, help, children, group, className = "" }) => {
  const inside = <><span>{t}</span>{children}{help && <span className="muted small">{help}</span>}</>;
  return group ? <div className={`field ${className}`} role="group" aria-label={typeof t === "string" ? t : undefined}>{inside}</div> : <label className={`field ${className}`}>{inside}</label>;
};
export const Tick: React.FC<{ on: boolean; set: (on: boolean) => void; children: React.ReactNode; disabled?: boolean; title?: string }> = ({ on, set, children, disabled, title }) => (
  <label className="check-line" title={title}><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /> <span>{children}</span></label>
);
export const Pills: React.FC<{ of: [string, string][]; value: string; set: (v: string) => void; label: string; disabled?: string | null }> = ({ of, value, set, label, disabled }) => (
  <span className="seg small-seg nocap" role="group" aria-label={label} title={disabled ?? undefined}>
    {of.map(([v, t]) => <button key={v} type="button" className={value === v ? "on" : ""} aria-pressed={value === v} disabled={!!disabled && value !== v} onClick={() => set(v)}>{t}</button>)}
  </span>
);
// A name and a button, for anything new. What is typed and not added yet is added with Enter.
export const AddOne: React.FC<{ what: string; hint: string; onAdd: (name: string) => void; extra?: React.ReactNode; taken?: string[] }> = ({ what, hint, onAdd, extra, taken = [] }) => {
  const [name, setName] = useState("");
  const clash = taken.some((t) => t.trim().toLowerCase() === name.trim().toLowerCase());
  const add = () => {
    if (!name.trim() || clash) return;
    onAdd(name.trim());
    setName("");
  };
  return (
    <div className="set-add">
      <input value={name} placeholder={hint} aria-label={what} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      {extra}
      <button disabled={!name.trim() || clash} onClick={add}><Ico i={Plus} /> {what}</button>
      {clash && <span className="small late">There is one with that name already.</span>}
    </div>
  );
};

// Something to decide before going on. It comes into sight by itself, because it opens below what was pressed.
export const Question: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest" });
    box.current?.querySelector<HTMLElement>("select, button")?.focus({ preventScroll: true });
  }, []);
  return <div className="set-question" ref={box}>{children}</div>;
};

// Rows that are put in order by dragging the handle, with the mouse or a finger, or with the two buttons.
export const Rows: React.FC<{ ids: string[]; onMove?: (from: number, to: number) => void; name: (id: string) => string; open?: string | null; setOpen?: (id: string | null) => void; head: (id: string, i: number) => React.ReactNode; body?: (id: string) => React.ReactNode }> = ({ ids, onMove, name, open, setOpen, head, body }) => {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const placeAt = (y: number) => {
    const rows = [...box.current!.querySelectorAll<HTMLElement>(":scope > .set-row")].map((r) => r.getBoundingClientRect());
    const i = rows.findIndex((r) => y < r.top + r.height / 2);
    return i < 0 ? rows.length : i;
  };
  const to = drag ? (drag.to > drag.from ? drag.to - 1 : drag.to) : -1;
  return (
    <div className={`set-rows ${drag ? "dragging" : ""}`} ref={box}>
      {ids.map((id, i) => {
        const isOpen = open === id;
        return (
          <div key={id} className={`set-row ${drag?.from === i ? "moving" : ""} ${drag && to !== drag.from && drag.to === i ? "above" : ""} ${drag && to !== drag.from && drag.to === ids.length && i === ids.length - 1 ? "below" : ""} ${isOpen ? "open" : ""}`} data-id={id}>
            <div className="set-row-head">
              {onMove && ids.length > 1 && (
                <span
                  className="set-handle"
                  title="Drag it to its place"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag({ from: i, to: i });
                  }}
                  onPointerMove={(e) => drag && setDrag({ from: i, to: placeAt(e.clientY) })}
                  onPointerUp={() => {
                    if (drag && to !== drag.from) onMove(drag.from, to);
                    setDrag(null);
                  }}
                  onPointerCancel={() => setDrag(null)}
                ><Ico i={GripVertical} /></span>
              )}
              {head(id, i)}
              {onMove && ids.length > 1 && (
                <span className="set-order">
                  <button className="link" disabled={i === 0} onClick={() => onMove(i, i - 1)} title="Move up" aria-label={`Move ${name(id)} up`}><Ico i={ArrowUp} size={14} /></button>
                  <button className="link" disabled={i === ids.length - 1} onClick={() => onMove(i, i + 1)} title="Move down" aria-label={`Move ${name(id)} down`}><Ico i={ArrowDown} size={14} /></button>
                </span>
              )}
              {setOpen && <button className="link set-more" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Change"} ${name(id)}`} onClick={() => setOpen(isOpen ? null : id)}>{isOpen ? "Close" : "Change"} <Ico i={isOpen ? ChevronDown : ChevronRight} size={14} /></button>}
            </div>
            {isOpen && body && <div className="set-row-body">{body(id)}</div>}
          </div>
        );
      })}
    </div>
  );
};
export { movedItem };

// Opens the thing that the address names, once.
export const useOpen = (item: string): [string | null, (id: string | null) => void] => {
  const [open, setOpen] = useState<string | null>(item || null);
  useEffect(() => {
    if (!item) return;
    setOpen(item);
    requestAnimationFrame(() => document.querySelector(`[data-id="${CSS.escape(item)}"]`)?.scrollIntoView({ block: "center" }));
  }, [item]);
  return [open, setOpen];
};
