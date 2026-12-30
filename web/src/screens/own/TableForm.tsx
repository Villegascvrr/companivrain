import React, { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { KeptNotice, useKeptDraft } from "../../components/base/useKeptDraft";
import { Ico } from "../../components/base/ui";
import { useCrm } from "../../lib/crm/crm";
import { headerOf, liveColumns, newTable, OWN_TYPES, ownAt, ownTables, type OwnColumn, type OwnTable, type OwnType, columnId, pathOf } from "../../lib/brain/ownTables";
import { readRows } from "../../lib/tables/pastedTable";
import { go, useBrain } from "../../store";
import { useDescribe } from "./describe";
import "./own.css";

// A new table: its name and what each column is, or the rows of a spreadsheet pasted as they are. The same form changes the
// name and the columns of one that exists. A column that is taken out stays in the file, so nothing written is lost.
type Line = { id?: string; name: string; type: OwnType; options: string };
type Draft = { name: string; about: string; lines: Line[]; paste: string };
const START: Draft = { name: "", about: "", paste: "", lines: [{ name: "Name", type: "text", options: "" }, { name: "State", type: "choice", options: "To do, Doing, Done" }, { name: "Who", type: "who", options: "" }] };
const asLine = (c: OwnColumn): Line => ({ id: c.id, name: c.name, type: c.type, options: (c.options ?? []).join(", ") });
const listOf = (s: string) => s.split(/[,;\n]/).map((o) => o.trim()).filter((o, i, all) => o && all.findIndex((x) => x.toLowerCase() === o.toLowerCase()) === i);

export const TableForm: React.FC<{ of?: string }> = ({ of }) => {
  const { files } = useBrain();
  const crm = useCrm();
  const describe = useDescribe();
  const was = of ? ownAt(pathOf(of)) : undefined;
  const [v, set, kept] = useKeptDraft<Draft>(`table ${of ?? "new"}`, was ? { name: was.name, about: was.about ?? "", paste: "", lines: liveColumns(was).map(asLine) } : START);
  const [pasting, setPasting] = useState(!!v.paste);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = pasting && v.paste.trim() ? readRows(v.paste, crm) : null;
  const lines = v.lines;
  const put = (i: number, change: Partial<Line>) => set({ ...v, lines: lines.map((l, k) => (k === i ? { ...l, ...change } : l)) });
  useEffect(() => setError(null), [v]);

  // What was pasted says the columns once. After that they are changed by hand.
  const [readAs, setReadAs] = useState("");
  useEffect(() => {
    if (!read?.columns.length) return;
    const now = read.columns.map((c) => c.name).join("|");
    if (now !== readAs) {
      setReadAs(now);
      set({ ...v, lines: read.columns.map((c) => ({ name: c.name, type: c.type, options: (c.options ?? []).join(", ") })) });
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const taken = ownTables().some((t) => t.id !== was?.id && t.name.toLowerCase() === v.name.trim().toLowerCase());
  const one = (["who", "company", "person"] as OwnType[]).find((t) => lines.filter((l) => l.type === t).length > 1);
  const missing = !v.name.trim() ? "It needs a name." : taken ? "There is already a table with that name." : lines.some((l) => !l.name.trim()) ? "Every column needs a name." : new Set(lines.map((l) => l.name.trim().toLowerCase())).size < lines.length ? "Two columns have the same name." : one ? `There can be only one column of the type "${OWN_TYPES.find((t) => t.id === one)!.t}".` : (lines.find((l) => l.type === "choice" && !listOf(l.options).length) ? `Write the values of ${lines.find((l) => l.type === "choice" && !listOf(l.options).length)!.name}.` : read?.error ?? null);

  // The rows that say something that is not on the list any more keep it, and whoever edits the list should know.
  const left = (l: Line) => {
    const list = listOf(l.options).map((o) => o.toLowerCase());
    const said = (was && l.id && crm?.own?.[pathOf(was.id)] ? crm.own[pathOf(was.id)] : []).map((r) => r[l.id!]).filter((x) => x && !list.includes(x.toLowerCase()));
    return said.length ? `${said.length === 1 ? "One row still says" : `${said.length} rows still say`} ${[...new Set(said)].join(", ")}, and ${said.length === 1 ? "keeps" : "keep"} it until you change ${said.length === 1 ? "it" : "them"}.` : "";
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missing) return setError(missing);
    const cols = lines.map((l) => ({ name: l.name.trim(), type: l.type, ...(l.type === "choice" && { options: listOf(l.options) }) }));
    let t: OwnTable;
    if (was) {
      const ids = was.columns.map((c) => c.id);
      const out: OwnColumn[] = [];
      for (const [i, l] of lines.entries()) {
        // Somebody of the team, a company or a person have one column, so one that was taken out comes back.
        const id = l.id ?? columnId(l.name, l.type, [...ids, ...out.map((c) => c.id)]);
        out.push({ id, ...cols[i] });
      }
      const gone = was.columns.filter((c) => !out.some((o) => o.id === c.id)).map((c) => ({ ...c, off: true }));
      const by = was.view?.by && out.some((c) => c.id === was.view!.by) ? was.view : undefined;
      t = { ...was, name: v.name.trim(), columns: [...out, ...gone], ...(was.view && { view: by ?? { as: "table" } }) };
      if (v.about.trim()) t.about = v.about.trim();
      else delete t.about;
    } else t = newTable(v.name, v.about, cols, files.map((f) => f.path));
    const wrong = await describe.wrong(t);
    if (wrong) return setError(`${wrong}.`);
    setBusy(true);
    const rows = !was && read ? read.records(t.columns, t.letters, headerOf(t)) : "";
    const ok = await describe.save(t, was ? `${t.name} is changed` : read?.n ? `${t.name} is ready, with ${read.n} ${read.n === 1 ? "row" : "rows"}` : `${t.name} is ready. Write the first row`, rows);
    setBusy(false);
    if (ok) {
      kept.clear();
      go(`#/app/table/${t.id}`);
    }
  };
  if (of && !was) return <p>This table is not here any more. <a href="#/app/create?t=table">Make a new one</a></p>;
  return (
    <form className="create-form" onSubmit={(e) => void send(e)}>
      <KeptNotice kept={kept} />
      <label className="field"><span>What it is called</span><input autoFocus value={v.name} placeholder="Machines, Samples, Candidates…" onChange={(e) => set({ ...v, name: e.target.value })} /></label>
      <label className="field"><span>What it is for (optional)</span><input value={v.about} placeholder="Your agents read this to know when to use it" onChange={(e) => set({ ...v, about: e.target.value })} /></label>
      {!was && (pasting ? (
        <div className="field paste-rows">
          <label htmlFor="paste-rows">Paste the rows, with the names of the columns in the first line</label>
          <textarea id="paste-rows" rows={5} value={v.paste} onChange={(e) => set({ ...v, paste: e.target.value })} placeholder={"Name\tState\tPrice\nSaw 2\tWorks\t1200"} />
          <span className="muted small">{read ? read.error ?? `${read.n} ${read.n === 1 ? "row" : "rows"}. Look at what each column is, below.${read.odd ? ` ${read.odd}` : ""}` : "From Excel, Google Sheets, a CSV or an export of Notion."} <button type="button" className="link small" onClick={() => { setPasting(false); setReadAs(""); set({ ...START, name: v.name, about: v.about }); }}>Start without rows</button></span>
        </div>
      ) : <div><button type="button" onClick={() => setPasting(true)}>Paste the rows of a spreadsheet</button></div>)}
      <div className="field" role="group" aria-label="Columns">
        <span>Columns</span>
        <div className="col-form">
          {lines.map((l, i) => (
            <div key={i} className="col-line">
              <input value={l.name} aria-label={i ? `Name of the column ${i + 1}` : "Name of the first column, which is what each row is called"} onChange={(e) => put(i, { name: e.target.value })} />
              {i === 0 ? <select disabled aria-label="Type of the first column"><option>What each row is called</option></select> : (
                <select value={l.type} disabled={!!l.id} title={l.id ? "The type of a column with data does not change. Add another one" : undefined} aria-label={`Type of ${l.name || `the column ${i + 1}`}`} onChange={(e) => put(i, { type: e.target.value as OwnType })}>
                  {OWN_TYPES.map((t) => <option key={t.id} value={t.id} title={t.d}>{t.t}</option>)}
                </select>
              )}
              {i > 0 && <button type="button" className="col-out" aria-label={`Take out ${l.name || `the column ${i + 1}`}`} title="Take it out" onClick={() => set({ ...v, lines: lines.filter((_, k) => k !== i) })}><Ico i={X} size={14} /></button>}
              {l.type === "choice" && <label className="col-list"><input value={l.options} aria-label={`Values of ${l.name}, with commas`} placeholder="The values, with commas" onChange={(e) => put(i, { options: e.target.value })} />{l.id && left(l) && <span className="muted small">{left(l)}</span>}</label>}
            </div>
          ))}
          <div><button type="button" onClick={() => set({ ...v, lines: [...lines, { name: "", type: "text", options: "" }] })}><Ico i={Plus} size={14} /> Column</button></div>
        </div>
        <span className="muted small">{was ? "A column that you take out is hidden, and what it says stays in the file." : "A list of values makes a board. A date makes a calendar. A company puts each row on its page."}</span>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="actions form-end"><button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : was ? "Save" : "Create the table"}</button><button type="button" onClick={() => { kept.clear(); history.back(); }}>Cancel</button></div>
    </form>
  );
};
