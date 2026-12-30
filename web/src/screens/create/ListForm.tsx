import React, { useMemo, useState } from "react";
import { CopyAsk } from "../../components/first/Guide";
import { useRun } from "../../components/base/useRun";
import { useCrm } from "../../lib/crm/crm";
import { today } from "../../lib/text/dates";
import { useKept } from "../../lib/screen/kept";
import { opsOfList, planOf, readSheet, type State, type Target, TARGETS } from "../../lib/tables/pasteList";
import { companyHref, go } from "../../store";
import { FormEnd, Recovered } from "./parts";

const SAYS: Record<State, [string, string]> = {
  new: ["ok", "new"],
  person: ["ok", "new person"],
  repeated: ["grey", "repeated in the list"],
  here: ["grey", "already here"],
  empty: ["amber", "without a company"],
};
const SHOWN = 10;

export const ListForm: React.FC = () => {
  const crm = useCrm();
  const run = useRun();
  const { value: text, set: setText, forget, recovered, restart } = useKept("create-list", "");
  const [own, setOwn] = useState<Target[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const read = useMemo(() => (text.trim() ? readSheet(text) : null), [text]);
  const sheet = useMemo(() => read && { ...read, map: own && own.length === read.map.length ? own : read.map }, [read, own]);
  const plan = useMemo(() => (sheet && crm ? planOf(sheet, crm, today()) : []), [sheet, crm]);
  const work = useMemo(() => opsOfList(plan), [plan]);
  const count = (s: State) => plan.filter((p) => p.state === s).length;
  const type = (t: string) => {
    setText(t);
    setOwn(null);
  };
  const choose = (i: number, t: Target) => sheet && setOwn(sheet.map.map((was, k) => (k === i ? t : t && was === t ? "" : was)));
  const left = [count("here") && `${count("here")} already here`, count("repeated") && `${count("repeated")} repeated`, count("empty") && `${count("empty")} without a company`].filter(Boolean).join(", ");
  const add = [work.companies && `${work.companies} ${work.companies === 1 ? "company" : "companies"}`, work.people && `${work.people} ${work.people === 1 ? "person" : "people"}`].filter(Boolean).join(" and ");
  const submit = async () => {
    if (busy || !add) return;
    setBusy(true);
    if (!(await run(work.ops, `${add} added`, work.undo, true))) return setBusy(false);
    forget();
    const one = plan.length === 1 && plan[0].id;
    go(one ? companyHref(one) : "#/app/companies?show=all");
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Recovered on={recovered} restart={() => { restart(); setOwn(null); }} />
      <label className="field">
        <span>Copy the rows in your spreadsheet and paste them here</span>
        <textarea autoFocus rows={sheet ? 4 : 9} value={text} onChange={(e) => type(e.target.value)} spellCheck={false} className="paste-box" placeholder={"Company\tContact\tEmail\tCity\nCorner Bakery\tAna Ruiz\tana@example.com\tSeville"} />
        <span className="muted small">With or without the row of titles. <label className="link paste-file">Or choose a CSV file<input type="file" accept=".csv,.tsv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(type); e.target.value = ""; }} /></label></span>
      </label>
      {sheet && (
        <>
          <h3 className="form-part">Check what each column is <span className="muted small">{sheet.rows.length} {sheet.rows.length === 1 ? "row" : "rows"}. Nothing is saved yet</span></h3>
          <div className="table-wrap paste-table">
            <table className="grid">
              <thead><tr><th>In the brain</th>{sheet.map.map((t, i) => <th key={i}>{sheet.header?.[i] && <span className="muted">{sheet.header[i]}</span>}<select aria-label={`What column ${i + 1} is`} value={t} onChange={(e) => choose(i, e.target.value as Target)}>{TARGETS.map((x) => <option key={x.id} value={x.id}>{x.t}</option>)}</select></th>)}</tr></thead>
              <tbody>{sheet.rows.slice(0, all ? undefined : SHOWN).map((r, n) => {
                const [cls, says] = SAYS[plan[n]?.state ?? "empty"];
                return <tr key={n} className={cls === "ok" ? "" : "greyed"}><td><span className={`tag ${cls}`}>{says}</span></td>{r.map((c, i) => <td key={i} className={sheet.map[i] ? "" : "muted"}>{c}</td>)}</tr>;
              })}</tbody>
            </table>
          </div>
          {sheet.rows.length > SHOWN && <button type="button" className="link small" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${sheet.rows.length}`}</button>}
          <p>{add ? <>It adds <b>{add}</b>.</> : "There is nothing new to add."}{left && ` It leaves out ${left}.`}</p>
        </>
      )}
      <FormEnd busy={busy} t={add ? `Add ${add}` : "Add them"} missing={[!sheet ? "the rows" : !sheet.map.includes("name") ? "which column is the company" : !add && "something new"]} />
      <p className="muted small paste-else">A big list, or one with a story in each row? The agent reads it with you, joins what is repeated and keeps what does not fit in a column. <CopyAsk t="Copy what to ask" p="Use the skill import with prompts/12-crm-or-spreadsheet.md. I have a list of customers in another place. Look at it first, tell me what is repeated and what is missing, and add nothing until I say yes." /></p>
    </form>
  );
};
