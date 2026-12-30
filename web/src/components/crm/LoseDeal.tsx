import React, { useState } from "react";
import { endStages, leftOpen, lostReasons, whyLost } from "../../lib/crm/closing";
import { type Field, fieldsOf, type Stage } from "../../lib/brain/config";
import type { Row } from "../../lib/tables/csv";
import { shortDate } from "../../lib/text/dates";
import { fieldName, pipelineId } from "../../lib/crm/deals";
import { firstSentence } from "../../lib/docs/docs";
import { readMoney, twoWays } from "../../lib/tables/parse";
import { OwnInput } from "../tables/OwnFields";

// Why a deal was lost: one of the kinds of brain.json, so that they can be counted, and the reason in words. And what was open
// with the company, to close it at the same time.

export const LostKind: React.FC<{ value: string; onChange: (kind: string) => void }> = ({ value, onChange }) => {
  const all = lostReasons();
  return (
    <div className="quick-dates" role="group" aria-label="Kind of reason">
      {(value && !all.includes(value) ? [value, ...all] : all).map((r) => <button key={r} type="button" className={value === r ? "on" : ""} aria-pressed={value === r} onClick={() => onChange(value === r ? "" : r)}>{r}</button>)}
    </div>
  );
};

// The follow-ups that are still open with a company, all ticked, for the moment a deal closes.
export const CloseThese: React.FC<{ rows: Row[]; keep: Set<string>; onKeep: (keep: Set<string>) => void }> = ({ rows, keep, onKeep }) =>
  rows.length > 0 ? (
    <div className="field close-followups">
      <span>Still open with them. The ticked ones are dropped with the deal</span>
      {rows.map((f) => (
        <label key={f.followup_id} className="check-line">
          <input type="checkbox" checked={!keep.has(f.followup_id)} onChange={(e) => { const n = new Set(keep); if (e.target.checked) n.delete(f.followup_id); else n.add(f.followup_id); onKeep(n); }} />
          <span><span className="muted small">{shortDate(f.due)} ·</span> {firstSentence(f.what, 120)}</span>
        </label>
      ))}
    </div>
  ) : null;

// With one way to win or to lose there is nothing to choose.
const EndChoice: React.FC<{ of: Stage[]; value: string; onChange: (id: string) => void }> = ({ of, value, onChange }) =>
  of.length > 1 ? (
    <div className="field" role="group" aria-label="How it ends"><span>How it ends</span>
      <div className="quick-dates">{of.map((s) => <button key={s.id} type="button" className={value === s.id ? "on" : ""} aria-pressed={value === s.id} onClick={() => onChange(s.id)}>{s.name}</button>)}</div>
    </div>
  ) : null;
// What the stage needs besides what these forms ask for already.
const asked = (d: Row, s: Stage | undefined) => (s?.needs ?? []).filter((n) => !d[n]?.trim() && !["value_eur", "lost_reason", "lost_kind", "next_step", "next_date", "their_move"].includes(n));
const Asked: React.FC<{ of: string[]; v: Row; onChange: (v: Row) => void }> = ({ of, v, onChange }) => (
  <>
    {of.map((n) => {
      const own: Field | undefined = fieldsOf("deals").find((f) => f.id === n);
      return own ? <OwnInput key={n} f={own} value={v[n] ?? ""} needed onChange={(x) => onChange({ ...v, [n]: x })} /> : <label key={n} className="field"><span>{fieldName(n)} *</span><input value={v[n] ?? ""} onChange={(e) => onChange({ ...v, [n]: e.target.value })} /></label>;
    })}
  </>
);

export const LoseDeal: React.FC<{ d: Row; followUps: Row[]; busy?: boolean; onLose: (changes: Row, also: Row[]) => void; onClose: () => void }> = ({ d, followUps, busy, onLose, onClose }) => {
  const [kind, setKind] = useState("");
  const [reason, setReason] = useState("");
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const open = leftOpen(followUps, d.company_id);
  const ends = endStages("lost", pipelineId(d));
  const [end, setEnd] = useState(ends[0]?.id ?? "");
  const [more, setMore] = useState<Row>({});
  const lost = ends.find((s) => s.id === end);
  const why = whyLost(kind, reason);
  const needs = asked(d, lost);
  if (!lost) return null;
  return (
    <form
      className="lose-deal"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
      onSubmit={(e) => {
        e.preventDefault();
        if (why) onLose({ ...Object.fromEntries(needs.map((n) => [n, more[n] ?? ""])), stage: lost.id, lost_reason: why, lost_kind: kind }, open.filter((f) => !keep.has(f.followup_id)));
      }}
    >
      <EndChoice of={ends} value={end} onChange={setEnd} />
      <div className="field"><span>Why it was lost</span><LostKind value={kind} onChange={setKind} /></div>
      <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="In their words, if they gave a reason" aria-label="Why it was lost, in words" />
      <Asked of={needs} v={more} onChange={setMore} />
      <CloseThese rows={open} keep={keep} onKeep={setKeep} />
      <div className="actions"><button type="submit" className="primary" disabled={busy || !why}>It is lost</button><button type="button" onClick={onClose}>Cancel</button></div>
    </form>
  );
};

// Winning asks for what it was worth and for whatever else brain.json says that the stage needs.
export const WinDeal: React.FC<{ d: Row; followUps: Row[]; busy?: boolean; onWin: (changes: Row, also: Row[]) => void; onClose: () => void }> = ({ d, followUps, busy, onWin, onClose }) => {
  const ends = endStages("won", pipelineId(d));
  const [end, setEnd] = useState(ends[0]?.id ?? "");
  const won = ends.find((s) => s.id === end);
  const needs = asked(d, won);
  const [v, setV] = useState<Row>({ value_eur: d.value_eur ?? "" });
  const [keep, setKeep] = useState<Set<string>>(new Set(leftOpen(followUps, d.company_id).map((f) => f.followup_id)));
  const [error, setError] = useState("");
  if (!won) return null;
  const open = leftOpen(followUps, d.company_id);
  return (
    <form
      className="lose-deal"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
      onSubmit={(e) => {
        e.preventDefault();
        const value = v.value_eur.trim() ? readMoney(v.value_eur, "The value") : null;
        if (value && !value.ok) return setError(value.why);
        const either = v.value_eur !== d.value_eur && twoWays(v.value_eur);
        const ask = either && `${either} If it is right, press it again.`;
        if (ask && ask !== error) return setError(ask);
        onWin({ ...Object.fromEntries(needs.map((n) => [n, v[n] ?? ""])), stage: won.id, value_eur: value?.value ?? "" }, open.filter((f) => !keep.has(f.followup_id)));
      }}
    >
      <EndChoice of={ends} value={end} onChange={setEnd} />
      <label className="field"><span>What it was worth</span><input autoFocus value={v.value_eur} onChange={(e) => { setError(""); setV({ ...v, value_eur: e.target.value }); }} /></label>
      {won.proof && <span className="small muted">It is won when: {won.proof}.</span>}
      <Asked of={needs} v={v} onChange={setV} />
      <CloseThese rows={open} keep={keep} onKeep={setKeep} />
      {error && <div className="error" role="alert">{error}</div>}
      <div className="actions"><button type="submit" className="primary" disabled={busy}>It is won</button><button type="button" onClick={onClose}>Cancel</button></div>
    </form>
  );
};
