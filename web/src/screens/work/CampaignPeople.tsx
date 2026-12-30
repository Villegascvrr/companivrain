import React, { useMemo } from "react";
import { Search } from "lucide-react";
import { Ico } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import type { Row } from "../../lib/tables/csv";
import { addDays, shortDate, today } from "../../lib/text/dates";
import { noAccents } from "../../lib/docs/docs";
import { GONE } from "../../lib/gtm/market";
import { type Campaign, type World } from "./campaigns";
import { capital, Field, Panel, plural, readableDays, useDraft } from "./CampaignBits";
import { addPlan, cannot, FIELDS, fromCrm, namedColumns, newRow, OURS, previewOf, readList } from "./campaignLists";

// Who goes in the queue: people of the CRM, or a list from somewhere else.

const useAdd = (c: Campaign, world: World, onClose: () => void) => {
  const run = useRun();
  return async (rows: Row[]) => {
    const plan = addPlan(c, rows, world);
    if (!(await run(plan.ops, `${plural(rows.length, "row", "rows")} in the queue. Each one waits for its yes`, plan.undo, true))) return false;
    onClose();
    return true;
  };
};
const SegmentPick: React.FC<{ c: Campaign; value: string; onPick: (v: string) => void }> = ({ c, value, onPick }) => (
  <Field t="Segment"><select value={value} onChange={(e) => onPick(e.target.value)}><option value="">By their country</option>{[...c.places].map(([s, [country]]) => <option key={s} value={s}>{s}, {country}</option>)}</select></Field>
);

const LAST: [string, string][] = [["", "Any last contact"], ["90", "Quiet for 3 months"], ["180", "Quiet for 6 months"], ["never", "Never spoken to"]];
const FromCrm: React.FC<{ c: Campaign; world: World; only: string[]; onClose: () => void }> = ({ c, world, only, onClose }) => {
  const { value: v, put, drop } = useDraft(`crm-${c.id}`, { q: "", country: "", type: "", fit: "", last: "", segment: "", market: c.market, hide: false, picked: [] as string[] });
  const add = useAdd(c, world, onClose);
  const people = useMemo(() => {
    const last = new Map<string, string>();
    for (const i of world.crm.interactions) if (i.direction !== "draft" && i.date > (last.get(i.company_id) ?? "")) last.set(i.company_id, i.date);
    return world.crm.people.flatMap((p) => {
      const company = world.crm.companies.find((x) => x.company_id === p.company_id);
      if (!company || p.name === GONE || (only.length && !only.includes(p.company_id))) return [];
      const row = fromCrm(c, world, p, v.segment);
      return [{ p, company, row, why: cannot(c, row, world), last: last.get(p.company_id) ?? "" }];
    });
  }, [c, world, v.segment, only.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const words = noAccents(v.q).split(/\s+/).filter(Boolean);
  const list = people.filter(({ p, company, last, why }) =>
    (!v.country || company.country === v.country) && (!v.type || company.type === v.type) && (!v.fit || company.fit === v.fit) && (!v.market || world.market.segmentsOf(company).includes(v.market)) && (!v.hide || !why.length)
    && (!v.last || (v.last === "never" ? !last : last < addDays(today(), -Number(v.last)))) && words.every((w) => noAccents(`${p.name} ${p.role} ${company.name} ${company.aliases}`).includes(w)));
  list.sort((a, b) => Number(a.why.length > 0) - Number(b.why.length > 0) || a.company.name.localeCompare(b.company.name));
  const free = list.filter((x) => !x.why.length);
  const picked = people.filter((x) => v.picked.includes(x.p.person_id) && !x.why.length);
  const flip = (id: string) => put({ picked: v.picked.includes(id) ? v.picked.filter((x) => x !== id) : [...v.picked, id] });
  const filter = (k: "country" | "type" | "fit", t: string) => (
    <select value={v[k]} onChange={(e) => put({ [k]: e.target.value })} aria-label={t}><option value="">{t}</option>{[...new Set(people.map((x) => x.company[k]).filter(Boolean))].sort().map((o) => <option key={o}>{o}</option>)}</select>
  );
  const save = async () => {
    if (await add(picked.map((x) => x.row))) drop();
  };
  return (
    <>
      <div className="filters cp-filters">
        <label className="cp-find"><Ico i={Search} size={14} /><input value={v.q} onChange={(e) => put({ q: e.target.value })} placeholder="Company or person" aria-label="Find in the CRM" /></label>
        {filter("country", "Any country")}{filter("type", "Any type")}{filter("fit", "Any fit")}
        {world.market.market.segments.length > 0 && <select value={v.market} onChange={(e) => put({ market: e.target.value })} aria-label="Who we sell to"><option value="">Anybody we sell to</option>{world.market.market.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <select value={v.last} onChange={(e) => put({ last: e.target.value })} aria-label="Last contact">{LAST.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      </div>
      <div className="cp-tools">
        <label className="check-line"><input type="checkbox" checked={free.length > 0 && free.every((x) => v.picked.includes(x.p.person_id))} disabled={!free.length} onChange={(e) => put({ picked: e.target.checked ? [...new Set([...v.picked, ...free.map((x) => x.p.person_id)])] : v.picked.filter((id) => !free.some((x) => x.p.person_id === id)) })} /> {free.length ? `All ${free.length} who could get a message` : "Nobody here could get a message"}</label>
        <label className="check-line"><input type="checkbox" checked={v.hide} onChange={(e) => put({ hide: e.target.checked })} /> Hide the others</label>
      </div>
      <ul className="cp-people">
        {list.map(({ p, company, why, last }) => (
          <li key={p.person_id} className={why.length ? "off" : ""}>
            <label>
              <input type="checkbox" checked={!why.length && v.picked.includes(p.person_id)} disabled={why.length > 0} onChange={() => flip(p.person_id)} />
              <span><b>{p.name}</b> <span className="muted">{company.name}</span><span className="muted small">{[company.type, company.country, company.fit && `fit ${company.fit}`, last ? `last contact ${shortDate(last)}` : "never spoken to"].filter(Boolean).join(" · ")}</span>{why.length > 0 && <span className="small cp-no">{readableDays(why.map(capital).join(". "))}</span>}</span>
            </label>
          </li>
        ))}
      </ul>
      {!list.length && <p className="muted">Nobody with these filters.</p>}
      <div className="drawer-foot cp-foot-bar"><SegmentPick c={c} value={v.segment} onPick={(segment) => put({ segment })} /><button onClick={onClose}>Close</button><button className="primary" disabled={!picked.length} onClick={() => void save()}>Add {picked.length || ""}</button></div>
      <p className="muted small">They go in without a reason to write to them now. A person or your agent finds it, and until then they cannot be approved.</p>
    </>
  );
};

const FromList: React.FC<{ c: Campaign; world: World; onClose: () => void }> = ({ c, world, onClose }) => {
  const { value: v, put, drop } = useDraft(`list-${c.id}`, { text: "", segment: "", evidence: "", columns: {} as Record<string, string>, out: [] as number[] });
  const add = useAdd(c, world, onClose);
  const { heads, rows } = useMemo(() => readList(v.text), [v.text]);
  const guessed = useMemo(() => namedColumns(heads), [heads]);
  // By column, what it says. What a person chooses goes over what the name of the column suggests.
  const says = (h: string) => v.columns[h] ?? Object.entries(guessed).find(([, x]) => x === h)?.[0] ?? "";
  const mine = heads.map((h) => says(h));
  const chosen = JSON.stringify(mine);
  const made = useMemo(() => rows.map((r) => newRow(c, Object.fromEntries(mine.flatMap((f, i) => (f ? [[f, r[i] ?? ""]] : []))), v.segment, v.evidence)), [c, rows, chosen, v.segment, v.evidence]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useMemo(() => previewOf(c, made, world), [c, made, world]);
  const named = mine.includes("company") || mine.includes("email");
  const good = seen.map((p, i) => ({ ...p, i })).filter((p) => (p.row.company || p.row.email) && !v.out.includes(p.i) && !p.stops.some((s) => s !== "no address"));
  const file = async (f: File | undefined) => f && put({ text: await f.text(), columns: {}, out: [] });
  const save = async () => {
    if (await add(good.map((p) => p.row))) drop();
  };
  return (
    <div className="cp-form cp-plain">
      <Field t="The list, with the names of its columns in the first row" hint="Copied from a spreadsheet, or a CSV that another program exported">
        <textarea rows={v.text ? 5 : 9} className="cp-paste" value={v.text} onChange={(e) => put({ text: e.target.value, columns: {}, out: [] })} placeholder={"Company,First name,Last name,Email,Country,Why,Source\n"} spellCheck={false} />
      </Field>
      <div className="cp-tools"><label className="btn cp-file">Open a CSV<input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => { void file(e.target.files?.[0]); e.target.value = ""; }} /></label>{v.text && <button className="link small" onClick={drop}>Empty it</button>}</div>
      {v.text.trim() && !rows.length && <div className="notice review">There is only one line. The first one has the names of the columns, and each row goes below.</div>}
      {rows.length > 0 && (
        <>
          <h3>What each column is</h3>
          <div className="cp-columns">
            {heads.map((h, i) => (
              <label key={`${h}-${i}`}><span title={rows.slice(0, 3).map((r) => r[i]).join(", ")}><b>{h || `Column ${i + 1}`}</b> <span className="muted small">{rows.find((r) => r[i]?.trim())?.[i] ?? "empty"}</span></span>
                {OURS.includes(h) ? <span className="muted small">Left out. Only a yes and a message change it</span> : <select value={mine[i]} className={mine[i] ? "" : "cp-none"} onChange={(e) => put({ columns: { ...Object.fromEntries(heads.map((x, j) => [x, mine[j] === e.target.value ? "" : mine[j]])), [h]: e.target.value } })}><option value="">Leave it out</option>{FIELDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}
              </label>
            ))}
          </div>
          <div className="field-row">
            <SegmentPick c={c} value={v.segment} onPick={(segment) => put({ segment })} />
            <Field t="Where the list comes from" hint="The evidence of the rows that do not bring their own. A link, a file or an id"><input value={v.evidence} onChange={(e) => put({ evidence: e.target.value })} placeholder={`notes/${today()}-list.csv`} /></Field>
          </div>
          {!named ? <div className="notice bad">Say which column has the company or the address.</div> : (
            <>
              <h3>What goes in <span className="count">{good.length} of {rows.length}</span></h3>
              <ul className="cp-people">
                {seen.map(({ row, problems, stops }, i) => {
                  const never = stops.some((s) => s !== "no address") || !(row.company || row.email);
                  const later = problems.filter((p) => p.level === "block" && (p.text === "no address" || !stops.includes(p.text))).map((p) => p.text);
                  return (
                    <li key={i} className={never ? "off" : ""}>
                      <label>
                        <input type="checkbox" disabled={never} checked={!never && !v.out.includes(i)} onChange={() => put({ out: v.out.includes(i) ? v.out.filter((x) => x !== i) : [...v.out, i] })} />
                        <span><b>{row.company || "No company"}</b> <span className="muted">{row.name}</span><span className="muted small">{[row.email || "no address", row.segment || "no segment", row.language].filter(Boolean).join(" · ")}</span>
                          {never ? <span className="small cp-no">{readableDays(stops.map(capital).join(". ")) || "Nothing says who it is"}</span> : later.length > 0 && <span className="small cp-later">To complete later. {readableDays(later.map(capital).join(". "))}</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
      <div className="drawer-foot cp-foot-bar"><button type="button" onClick={onClose}>Close</button><button type="button" className="primary" disabled={!named || !good.length} onClick={() => void save()}>Add {good.length || ""}</button></div>
    </div>
  );
};

export const AddPeople: React.FC<{ c: Campaign; world: World; from: string; only: string[]; onFrom: (v: string) => void; onClose: () => void }> = ({ c, world, from, only, onFrom, onClose }) => (
  <Panel title="Add people" onClose={onClose} wide>
    <div className="tabs" role="tablist">
      {[["crm", "From the CRM"], ["list", "A list from somewhere else"]].map(([k, t]) => <button key={k} role="tab" aria-selected={from === k} className={from === k ? "on" : ""} onClick={() => onFrom(k)}>{t}</button>)}
    </div>
    {c.places.size === 0 && <div className="notice review">This campaign has no segments yet. Add one in its settings, with its time zone.</div>}
    {from === "list" ? <FromList c={c} world={world} onClose={onClose} /> : <FromCrm c={c} world={world} only={only} onClose={onClose} />}
  </Panel>
);
