import React from "react";
import type { Field } from "../../lib/brain/config";
import type { Row } from "../../lib/tables/csv";
import { ownFields, shownValue } from "../../lib/brain/fields";
import type { Table } from "../../lib/tables/tables";

// The fields that a company added in Settings: how they are filled in and how they are shown, the same in every screen.

const Choices: React.FC<{ of: [string, string][]; value: string; onChange: (v: string) => void }> = ({ of, value, onChange }) => (
  <div className="quick-dates">
    {[...of, ...(value && !of.some(([v]) => v === value) ? [[value, value] as [string, string]] : [])].map(([v, t]) => (
      <button key={v} type="button" className={value === v ? "on" : ""} aria-pressed={value === v} title={value === v ? "Click again to leave it empty" : undefined} onClick={() => onChange(value === v ? "" : v)}>{t}</button>
    ))}
  </div>
);

export const OwnInput: React.FC<{ f: Field; value: string; needed?: boolean; missing?: boolean; onChange: (v: string) => void }> = ({ f, value, needed, missing, onChange }) => {
  const cls = `field ${missing ? "missing" : ""}`;
  const label = <span>{f.name}{needed ? " *" : ""}</span>;
  const few = f.type === "yesno" || (f.type === "choice" && (f.options ?? []).length <= 6);
  if (few)
    return (
      <div className={cls} role="group" aria-label={f.name}>
        {label}
        <Choices of={f.type === "yesno" ? [["yes", "Yes"], ["no", "No"]] : (f.options ?? []).map((o) => [o, o])} value={value} onChange={onChange} />
      </div>
    );
  return (
    <label className={cls}>
      {label}
      {f.type === "choice" ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Not said</option>
          {[...(f.options ?? []), ...(value && !f.options?.includes(value) ? [value] : [])].map((o) => <option key={o}>{o}</option>)}
        </select>
      ) : f.type === "date" ? <input type="date" value={value} onChange={(e) => onChange(e.target.value)} />
        : <input value={value} inputMode={f.type === "number" ? "decimal" : undefined} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
};

// What a row has in the fields of the company, as [name, value], without the empty ones.
export const ownData = (table: Table, row: Row): [string, string][] => ownFields(table).filter((f) => row[f.id]).map((f) => [f.name, shownValue(f, row[f.id])]);
