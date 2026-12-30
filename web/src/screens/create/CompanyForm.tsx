import React, { useMemo, useState } from "react";
import { OwnInput } from "../../components/tables/OwnFields";
import { useRun } from "../../components/base/useRun";
import { fitAbout, fitName, FITS, wordsFor } from "../../lib/tables/columns";
import { config, fieldsOf } from "../../lib/brain/config";
import { useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { today } from "../../lib/text/dates";
import { noAccents } from "../../lib/docs/docs";
import { wrongValue } from "../../lib/brain/fields";
import { useKept } from "../../lib/screen/kept";
import { searchable } from "../../lib/tables/lookup";
import { sameName } from "../../lib/crm/names";
import { addWho } from "../../lib/crm/newcomers";
import { companyHref, go, useBrain } from "../../store";
import { type Change, Field, FormEnd, Recovered, Suggest, valuesOf } from "./parts";

const EMPTY = { c: { name: "", type: "", country: "", region: "", size: "", fit: "", aliases: "", source: "", notes: "" }, p: { name: "", role: "", email: "", phone: "" }, own: { companies: {} as Row, people: {} as Row } };

export const CompanyForm: React.FC = () => {
  const crm = useCrm();
  const run = useRun();
  const { flush } = useBrain();
  const { value, set, forget, recovered, restart } = useKept("create-company", EMPTY);
  const { c, p } = value;
  const own = value.own ?? EMPTY.own;
  // The fields that this company asks for when it creates a company or a person (Settings, Your own fields).
  const ownInputs = (of: "companies" | "people") => {
    const asks = fieldsOf(of).filter((f) => f.ask);
    return asks.length > 0 && <div className="field-row own-row">{asks.map((f) => <OwnInput key={f.id} f={f} value={own[of][f.id] ?? ""} onChange={(v) => set((x) => ({ ...x, own: { ...own, [of]: { ...own[of], [f.id]: v } } }))} />)}</div>;
  };
  const wrong = [...fieldsOf("companies").map((f) => wrongValue(f, own.companies[f.id])), ...(p.name.trim() ? fieldsOf("people").map((f) => wrongValue(f, own.people[f.id])) : [])].find(Boolean);
  const [busy, setBusy] = useState(false);
  const setC = (k: keyof typeof c) => (e: Change) => set((x) => ({ ...x, c: { ...x.c, [k]: e.target.value } }));
  const setP = (k: keyof typeof p) => (e: Change) => set((x) => ({ ...x, p: { ...x.p, [k]: e.target.value } }));
  const alike = useMemo(() => {
    const n = noAccents(c.name.trim());
    if (!crm || n.length < 3) return [];
    const names = searchable(crm.companies);
    const first = n.split(/\s+/)[0];
    return crm.companies.filter((_, i) => names[i].includes(n) || (first.length > 3 && names[i].split(/[\s;]+/).includes(first))).slice(0, 6);
  }, [crm, c.name]);
  const same = useMemo(() => (crm ? sameName(crm.companies, c.name)[0] : undefined), [crm, c.name]);
  const companies = crm?.companies ?? [];
  const submit = async () => {
    if (busy || wrong) return;
    setBusy(true);
    const { ops, undo, ids } = addWho({ company_id: "", person_id: "", company: { ...own.companies, ...c }, person: p.name.trim() ? { ...own.people, ...p } : undefined });
    if (!(await run(ops, `${c.name.trim()} is in your companies`, undo, true))) return setBusy(false);
    forget();
    // Somebody else could have taken the id that it had here. Once it is saved, it is the good one.
    await flush();
    go(companyHref(ids.company_id));
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Recovered on={recovered} restart={restart} />
      <Field t="Name"><input autoFocus value={c.name} onChange={setC("name")} placeholder="The name people use" /></Field>
      {alike.length > 0 && (
        <div className={`notice ${same ? "bad" : ""}`}>
          {same ? "This company is already here. Open it instead of adding it again." : "There are companies with a similar name. Check that it is not one of these."}
          {(same ? [same] : alike).map((x) => <div key={x.company_id}><a href={companyHref(x.company_id)}>{x.name}</a> <span className="muted small">{[x.region, x.country].filter(Boolean).join(", ")}</span></div>)}
        </div>
      )}
      <div className="field-row">
        <Field t="What it is"><input list="new-types" value={c.type} onChange={setC("type")} placeholder="Customer, partner, supplier…" /><Suggest id="new-types" of={wordsFor(config().company_types, companies, "type")} /></Field>
        <Field t="Region or city"><input list="new-regions" value={c.region} onChange={setC("region")} /><Suggest id="new-regions" of={valuesOf(companies, "region")} /></Field>
        <Field t="Country"><input list="new-countries" value={c.country} onChange={setC("country")} /><Suggest id="new-countries" of={valuesOf(companies, "country")} /></Field>
      </div>
      {ownInputs("companies")}
      <h3 className="form-part">Somebody who works there <span className="muted small">if you know anybody</span></h3>
      <div className="field-row">
        <Field t="Name and surname"><input value={p.name} onChange={setP("name")} /></Field>
        <Field t="What they do"><input value={p.role} onChange={setP("role")} placeholder="Owner, buyer, accounts…" /></Field>
      </div>
      <div className="field-row">
        <Field t="Email"><input type="email" value={p.email} onChange={setP("email")} /></Field>
        <Field t="Phone"><input type="tel" value={p.phone} onChange={setP("phone")} /></Field>
      </div>
      {ownInputs("people")}
      <details className="form-more" open={!!(c.fit || c.size || c.aliases || c.source || c.notes)}>
        <summary>More about the company</summary>
        <div className="field-row">
          <Field t="Fit"><select value={c.fit} onChange={setC("fit")}><option value="">Not known yet</option>{FITS.map((f) => <option key={f} value={f}>{fitName(f)}{fitAbout(f) ? ` · ${fitAbout(f)}` : ""}</option>)}</select></Field>
          <Field t="Size"><input value={c.size} onChange={setC("size")} placeholder="People, sites…" /></Field>
        </div>
        <Field t="Other names it goes by"><input value={c.aliases} onChange={setC("aliases")} placeholder="Separated by semicolons: brand, initials…" /></Field>
        <Field t="Where it comes from"><input value={c.source} onChange={setC("source")} placeholder={`Who told you or where you saw it, ${today()}`} /></Field>
        <Field t="Notes"><textarea rows={2} value={c.notes} onChange={setC("notes")} /></Field>
      </details>
      <FormEnd busy={busy} t="Add the company" missing={[!c.name.trim() && "the name", !!same && "a name that is not here already"]} error={wrong} />
    </form>
  );
};
