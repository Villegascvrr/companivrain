import React from "react";
import type { Row } from "../../lib/tables/csv";

// Who decides in a deal is written by name, sometimes with a doubt ("Maeve Tierney (inferred)"), so what was there is kept.
export const WhoDecides: React.FC<{ value: string; people: readonly Row[]; onChange: (name: string) => void }> = ({ value, people, onChange }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{people.length ? "Not chosen" : "This company has nobody in the CRM"}</option>
    {value && !people.some((p) => p.name === value) && <option value={value}>{value}</option>}
    {people.map((p) => <option key={p.person_id} value={p.name}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}
  </select>
);
