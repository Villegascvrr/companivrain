import React from "react";
import { Drawer, DrawerHead } from "../../components/base/Drawer";
import { diffLines } from "../../lib/github/diff";
import { DAYS, type Kept as KeptChanges } from "../../components/base/useKeptDraft";
import { useLocal } from "../../lib/screen/local";
import { shortDate } from "../../lib/text/dates";
import type { Plan } from "./campaignWrites";

// What the forms of a campaign share.

// What somebody types stays in this browser until it is saved, so closing a form by mistake loses nothing. Only what is
// different is kept, and the rest follows the file. It is written like useKeptDraft does, with its days, and it is another hook
// because the message beside the form has to follow what is typed, and the form has to follow the file after an Undo.
export const useDraft = <T extends object>(key: string, initial: T) => {
  const [old, put] = useLocal<KeptChanges | null>(`kept-campaign ${key}`, null);
  const kept = old && Date.now() - old.t < DAYS * 86_400_000 ? (old.changes as Partial<T>) : null;
  const keep = (changes: Partial<T> | null) => put(changes && { t: Date.now(), changes });
  const value = { ...initial, ...kept };
  const changed = !!kept && (Object.keys(kept) as (keyof T)[]).some((k) => JSON.stringify(kept[k]) !== JSON.stringify(initial[k]));
  return { value, changed, put: (changes: Partial<T>) => keep({ ...kept, ...changes }), drop: () => keep(null) };
};
export type Draft<T extends object> = ReturnType<typeof useDraft<T>>;

export const Field: React.FC<{ t: React.ReactNode; hint?: React.ReactNode; missing?: boolean; children: React.ReactNode }> = ({ t, hint, missing, children }) => (
  <label className={`field ${missing ? "missing" : ""}`}><span>{t}</span>{children}{hint && <small className="muted">{hint}</small>}</label>
);
export const Pick: React.FC<{ label: string; of: [string, string][]; value: string; onPick: (v: string) => void }> = ({ label, of, value, onPick }) => (
  <div className="cp-pick" role="group" aria-label={label}>{of.map(([id, t]) => <button key={id} type="button" className={value === id ? "on" : ""} aria-pressed={value === id} onClick={() => onPick(id)}>{t}</button>)}</div>
);
// A panel on the right, for what does not belong to one row.
export const Panel: React.FC<{ title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }> = ({ title, onClose, wide, children }) => (
  <Drawer label={title} onClose={onClose} className={`cp-panel ${wide ? "cp-wide" : ""}`}><DrawerHead onClose={onClose}>{title}</DrawerHead>{children}</Drawer>
);
export const Kept: React.FC<{ of: { changed: boolean; drop: () => void } }> = ({ of }) => (of.changed ? <span className="muted small">Not saved yet. It waits here if you leave. <button type="button" className="link small" onClick={of.drop}>Forget it</button></span> : null);

// What saving is going to write, file by file.
export const Says: React.FC<{ says: Plan["says"] }> = ({ says }) =>
  says.length > 0 && <div className="cp-says"><b>Saving this writes</b><ul>{says.map((s) => <li key={s.where + s.text}>{readableDays(s.text)} <span className="muted">· {s.where}</span></li>)}</ul></div>;

// The words that change from one text to another.
const words = (s: string) => s.replace(/\n/g, " \u00b6 ").split(/\s+/).join("\n");
export const Words: React.FC<{ before: string; after: string }> = ({ before, after }) => {
  const parts: { kind: string; text: string }[] = [];
  for (const l of diffLines(words(before), words(after))) {
    if (parts.at(-1)?.kind === l.kind) parts.at(-1)!.text += ` ${l.text}`;
    else parts.push({ kind: l.kind, text: l.text });
  }
  const short = (t: string, first: boolean, last: boolean) => {
    const w = t.replace(/\u00b6/g, "").split(/\s+/).filter(Boolean);
    return w.length <= 10 ? w.join(" ") : `${first ? "" : `${w.slice(0, 5).join(" ")} `}\u2026${last ? "" : ` ${w.slice(-5).join(" ")}`}`;
  };
  return <p className="cp-words">{parts.map((p, i) => (p.kind === "same" ? <span key={i}>{short(p.text, i === 0, i === parts.length - 1)} </span> : p.kind === "del" ? <del key={i}>{p.text} </del> : <ins key={i}>{p.text} </ins>))}</p>;
};
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
// The checks say the days like the tables. On the screen they are read by people.
export const readableDays = (s: string) => s.replace(/\b\d{4}-\d\d-\d\d\b(?![\w-])/g, (d) => shortDate(d));
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
