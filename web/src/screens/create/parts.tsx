import React from "react";
import { go } from "../../store";

export const Field: React.FC<{ t: string; hint?: React.ReactNode; children: React.ReactNode }> = ({ t, hint, children }) => <label className="field"><span>{t}</span>{children}{hint && <span className="muted small">{hint}</span>}</label>;
// A list that suggests and lets anything else be typed.
export const Suggest: React.FC<{ id: string; of: string[] }> = ({ id, of }) => <datalist id={id}>{of.map((v) => <option key={v} value={v} />)}</datalist>;
export const valuesOf = (rows: readonly Record<string, string>[], col: string) => [...new Set(rows.map((r) => r[col]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export type Change = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

// The foot of every form: what is still missing, in words, and the button that saves.
export const FormEnd: React.FC<{ missing?: (string | false)[]; busy: boolean; t: string; error?: React.ReactNode }> = ({ missing = [], busy, t, error }) => {
  const left = missing.filter(Boolean);
  return (
    <>
      {error && <div className="error">{error}</div>}
      <div className="actions form-end">
        <button type="submit" className="primary" disabled={!!left.length || busy}>{busy ? "Saving…" : t}</button>
        <button type="button" onClick={() => go("#/app")}>Cancel</button>
        {left.length > 0 && <span className="muted small" role="status">Still missing: {left.join(", ")}</span>}
      </div>
    </>
  );
};
// What was typed before and not saved.
export const Recovered: React.FC<{ on: boolean; restart: () => void }> = ({ on, restart }) => (on ? <div className="notice small">This is what you wrote the last time and did not save. <button type="button" className="link small" onClick={restart}>Start again</button></div> : null);
