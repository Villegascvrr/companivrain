import React, { useMemo, useState } from "react";
import { columnName, inWords } from "../../lib/tables/columns";
import type { Crm, Row } from "../../lib/crm/crm";
import { colsOf } from "../../lib/brain/fields";
import { companyName, ofCompany } from "../../lib/tables/lookup";
import { hangsFrom, mergedRow, mergeOf } from "../../lib/tables/merge";
import { aliasesOf, tokens } from "../../lib/crm/names";
import { COMPANIES, keyOf, PEOPLE } from "../../lib/tables/tables";
import { useBrain } from "../../store";
import { CompanyPicker } from "../crm/CompanyPicker";
import { Drawer, DrawerHead } from "../base/Drawer";
import { useRun } from "../base/useRun";

// Two rows that are the same company or the same person. The one on the screen stays, the other one goes, and everything
// that was with it comes along. Where they say different things, a person chooses.

export const MergeBox: React.FC<{ crm: Crm; table: typeof COMPANIES | typeof PEOPLE; row: Row; onClose: () => void }> = ({ crm, table, row, onClose }) => {
  const { files } = useBrain();
  const run = useRun();
  const key = keyOf(table);
  const all = table === COMPANIES ? crm.companies : crm.people;
  // Another row that shares a word of its name goes first.
  const alike = useMemo(() => {
    // "Restaurant" says nothing when half of them are called that.
    const usual = new Map<string, number>();
    for (const r of all) for (const w of new Set(aliasesOf(r).flatMap(tokens))) usual.set(w, (usual.get(w) ?? 0) + 1);
    const words = new Set(aliasesOf(row).flatMap(tokens).filter((w) => w.length > 2 && usual.get(w)! <= 3));
    const share = (r: Row) => aliasesOf(r).flatMap(tokens).filter((w) => words.has(w)).length;
    return all.filter((r) => r !== row && share(r)).sort((a, b) => share(b) - share(a)).slice(0, 5);
  }, [all, row]);
  const [id, setId] = useState("");
  const [chosen, setChosen] = useState<Row>({});
  const [busy, setBusy] = useState(false);
  const other = id && id !== row[key] ? all.find((r) => r[key] === id) : undefined;
  const result = other && mergedRow(table, row, other, chosen);
  const differ = other ? colsOf(table).filter((c) => ![key, "aliases", "notes"].includes(c) && row[c] && other[c] && row[c] !== other[c]) : [];
  const comes = other ? hangsFrom(crm, table, other) : [];
  const say = (c: string, v: string) => (c === "company_id" ? companyName(crm, v) : inWords(table, c, v));
  const pick = (c: string, v: string) => setChosen({ ...chosen, [c]: v });
  const go = async () => {
    if (!other) return;
    setBusy(true);
    const c = mergeOf(crm, table, row, other, chosen, files.map((f) => f.path));
    if (await run(c.ops, `${other.name} (${other[key]}) is now part of ${result!.name}`, c.undo, true)) onClose();
    else setBusy(false);
  };
  return (
    <Drawer onClose={onClose} className="merge-box" label="Merge two that are the same">
      <DrawerHead onClose={onClose}>Merge {row.name} with…</DrawerHead>
      <p className="muted small">For when the same {table === COMPANIES ? "company" : "person"} is there twice. {row.name} ({row[key]}) stays, and what the other one has moves to it. It is one change, and it can be undone.</p>
      <div className="field">
        <span>The one that goes</span>
        {table === COMPANIES ? <CompanyPicker autoFocus={!alike.length} value={id} onChange={(x) => { setId(x); setChosen({}); }} /> : (
          <select value={id} onChange={(e) => { setId(e.target.value); setChosen({}); }}>
            <option value="">Choose somebody</option>
            {[...alike, ...all.filter((r) => r !== row && !alike.includes(r)).sort((a, b) => a.name.localeCompare(b.name))].map((r) => <option key={r[key]} value={r[key]}>{r.name} · {companyName(crm, r.company_id) || "no company"} ({r[key]})</option>)}
          </select>
        )}
        {!other && alike.length > 0 && <span className="quick-dates">{alike.map((r) => <button key={r[key]} type="button" onClick={() => setId(r[key])}>{r.name}</button>)}</span>}
        {id === row[key] && <span className="small late">That is the same row.</span>}
      </div>
      {other && result && (
        <>
          {differ.map((c) => (
            <div key={c} className="field" role="group" aria-label={columnName(c)}>
              <span>{columnName(c)}</span>
              <div className="merge-pick">
                {[row[c], other[c]].map((v, i) => <button key={i} type="button" className={result[c] === v ? "on" : ""} aria-pressed={result[c] === v} onClick={() => pick(c, v)}>{say(c, v)}</button>)}
              </div>
            </div>
          ))}
          <div className="notice small">
            {comes.length ? `${comes.join(", ")} of ${other.name} ${comes.length === 1 && comes[0].startsWith("1 ") ? "moves" : "move"} to ${result.name}.` : `${other.name} has nothing else on record.`}
            {table === COMPANIES && ofCompany(crm.people, row.company_id).some((a) => ofCompany(crm.people, other.company_id).some((b) => tokens(a.name).join() === tokens(b.name).join())) && " Somebody is in both. Merge that person afterwards, in People."}
            {" "}It will also go by {result.aliases.split("; ").slice(0, 4).join(", ")}.
          </div>
        </>
      )}
      <div className="drawer-foot">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!other || busy} onClick={() => void go()}>{busy ? "Merging…" : "Merge"}</button>
      </div>
    </Drawer>
  );
};
