import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { type Crm, useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { isOpenDeal } from "../../lib/crm/deals";
import { noAccents } from "../../lib/docs/docs";
import { companyById, companyName, ofCompany, searchable } from "../../lib/tables/lookup";
import { exactly, sameName } from "../../lib/crm/names";
import type { Who } from "../../lib/crm/newcomers";
import { Ico } from "../base/ui";

// Choose a company by typing part of its name or of one of its aliases. First the ones with an open deal. With `onFresh`, a
// name that is not in the CRM is a new company, and whoever saves the form adds it (lib/crm/newcomers.ts). The whole name of one company
// is that company, with nothing to press. `once` is for what closes with the first answer: there, it waits while another name begins the same.
type Props = { value: string; onChange: (id: string) => void; autoFocus?: boolean; fresh?: string; onFresh?: (name: string) => void; once?: boolean };

export const CompanyPicker: React.FC<Props> = ({ value, onChange, autoFocus, fresh = "", onFresh, once }) => {
  const crm = useCrm();
  const [q, setQ] = useState(fresh);
  const [settled, setSettled] = useState(!!fresh);
  const [at, setAt] = useState(0);
  const [typing, setTyping] = useState(false); // the box stays while somebody writes, because the name can still go on
  const leaving = useRef(0);
  useEffect(() => () => clearTimeout(leaving.current), []);
  // A form that starts again leaves the box empty.
  useEffect(() => {
    if (!fresh) setSettled(false);
  }, [fresh]);
  const options = useMemo(() => {
    const n = noAccents(q.trim());
    if (n.length < 2 || !crm) return [];
    const names = searchable(crm.companies);
    const active = (id: string) => ofCompany(crm.deals, id).some(isOpenDeal);
    const whole = exactly(crm.companies, q);
    return crm.companies.filter((c, i) => c === whole || names[i].includes(n)).sort((a, b) => Number(b === whole) - Number(a === whole) || Number(active(b.company_id)) - Number(active(a.company_id))).slice(0, 8);
  }, [q, crm]);
  if (!crm) return <span className="muted small">Loading…</span>;

  const again = () => {
    onChange("");
    onFresh?.("");
    setSettled(false);
  };
  if (value && !typing && companyById(crm, value))
    return <div className="where-cur"><b>{companyName(crm, value)}</b><button type="button" className="link small" onClick={again}>change</button></div>;
  if (fresh && settled)
    return <div className="where-cur"><b>{fresh}</b><span className="tag ok">new</span><button type="button" className="link small" onClick={again}>change</button></div>;

  const name = q.trim();
  const known = name ? sameName(crm.companies, name)[0] : undefined;
  const canAdd = !!onFresh && name.length > 1 && !known;
  const type = (v: string) => {
    setQ(v);
    setAt(0);
    setTyping(true);
    const whole = exactly(crm.companies, v);
    const more = whole && searchable(crm.companies).filter((n) => n.includes(noAccents(v.trim()))).length > 1;
    if (whole && !(once && more)) {
      onFresh?.("");
      if (whole.company_id !== value) onChange(whole.company_id);
      return;
    }
    if (value) onChange("");
    // With nothing like it in the CRM, what is typed is already the new company, with nothing to press.
    const like = searchable(crm.companies).some((n) => noAccents(v.trim()).length > 1 && n.includes(noAccents(v.trim())));
    onFresh?.(v.trim().length > 1 && !like && !sameName(crm.companies, v)[0] ? v.trim() : "");
  };
  const pick = (id: string) => {
    onChange(id);
    onFresh?.("");
    setQ("");
    setTyping(false);
  };
  const add = () => {
    onFresh!(name);
    setSettled(true);
  };
  const total = options.length + (canAdd ? 1 : 0);
  const choose = (i: number) => (options[i] ? pick(options[i].company_id) : canAdd && add());
  return (
    <>
      <input
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => type(e.target.value)}
        onFocus={() => clearTimeout(leaving.current)}
        onBlur={() => { leaving.current = window.setTimeout(() => setTyping(false), 200); }} // after the click that took the cursor away, so that nothing moves under it
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setAt(Math.min(at + 1, total - 1));
          else if (e.key === "ArrowUp") setAt(Math.max(at - 1, 0));
          else if (e.key === "Enter" && total) choose(at);
          else return;
          e.preventDefault();
        }}
        placeholder={onFresh ? (crm.companies.length ? "Type the name. A new one is fine" : "Type its name") : "Type the name…"}
        aria-label="Company"
        autoComplete="off"
      />
      {value && options.length === 1 && <span className="muted small"><b>{options[0].name}</b> is already in your companies.</span>}
      {options.length > 0 && !(value && options.length === 1) && (
        <div className="opts">
          {options.map((c, i) => (
            <button type="button" key={c.company_id} className={i === at ? "at" : ""} onClick={() => pick(c.company_id)}>{c.name} <span className="muted small">{[c.type, c.region].filter(Boolean).join(" · ")}</span></button>
          ))}
          {canAdd && <button type="button" className={`opt-new ${at === options.length ? "at" : ""}`} onClick={add}><Ico i={Plus} size={14} /> Add "{name}" as a new company</button>}
        </div>
      )}
      {name.length > 1 && !options.length && (
        <span className="muted small">{onFresh ? <><b>{name}</b> is new. It goes into your companies when you save this.</> : "No company with that name in the CRM."}</span>
      )}
    </>
  );
};

// Who it was with: somebody of the company, or somebody new, with the name and what they do.
type PersonProps = { people: readonly Row[]; value: string; onChange: (id: string) => void; name: string; role: string; onName: (name: string) => void; onRole: (role: string) => void; label?: string };
const NEW = "new";
export const PersonPicker: React.FC<PersonProps> = ({ people, value, onChange, name, role, onName, onRole, label = "Who with" }) => {
  const [adding, setAdding] = useState(!!name);
  const typing = adding || !people.length;
  const prefers = people.find((p) => p.person_id === value)?.prefers;
  return (
    <div className="field">
      <span>{label}</span>
      {people.length > 0 && (
        <select
          aria-label={label}
          value={adding ? NEW : value}
          onChange={(e) => {
            setAdding(e.target.value === NEW);
            onChange(e.target.value === NEW ? "" : e.target.value);
            onName("");
          }}
        >
          <option value="">Nobody in particular</option>
          {people.map((p) => <option key={p.person_id} value={p.person_id}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}
          <option value={NEW}>Somebody new…</option>
        </select>
      )}
      {typing && (
        <div className="field-row two-in">
          <input value={name} autoFocus={adding && !name} onChange={(e) => onName(e.target.value)} placeholder="Name and surname, if you know it" aria-label="Name of the person" autoComplete="off" />
          <input value={role} onChange={(e) => onRole(e.target.value)} placeholder="What they do there" aria-label="What the person does" autoComplete="off" disabled={!name.trim()} />
        </div>
      )}
      {prefers && <span className="muted small">Prefers {prefers}</span>}
    </div>
  );
};

// The state of both boxes together, for a form that lets the company be new.
export type WhoFields = { company_id: string; person_id: string; company: string; person: string; role: string };
export const NOBODY: WhoFields = { company_id: "", person_id: "", company: "", person: "", role: "" };
// With one person in a company, it was with that person.
export const withCompany = (crm: Crm, company_id: string): WhoFields => {
  const people = ofCompany(crm.people, company_id);
  return { ...NOBODY, company_id, person_id: people.length === 1 ? people[0].person_id : "" };
};
export const hasCompany = (w: WhoFields) => !!(w.company_id || w.company.trim());
export const whoOf = (w: WhoFields, source: string): Who => ({
  company_id: w.company_id,
  person_id: w.person_id,
  company: w.company_id ? undefined : { name: w.company, source },
  person: w.person.trim() ? { name: w.person, role: w.role } : undefined,
});
