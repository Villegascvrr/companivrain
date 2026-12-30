import React, { useState } from "react";
import { ListPlus } from "lucide-react";
import { copyText } from "../../lib/screen/copy";
import type { Option } from "../../lib/tables/columns";
import type { Row } from "../../lib/tables/csv";
import { downloadCsv } from "../../lib/tables/csv";
import { addDays, readable, today } from "../../lib/text/dates";
import { colsOf } from "../../lib/brain/fields";
import { clean, opNewFollowUp, opUndoNewFollowUp } from "../../lib/crm/followUps";
import { addWorkingDays } from "../../lib/text/naturalDate";
import { opBatch, type Table, undoChanges } from "../../lib/tables/tables";
import { useDoNotWrite, useOpenCampaigns } from "../../screens/work/useQueue";
import { go, useBrain } from "../../store";
import { DateText } from "../base/DateText";
import { ask } from "../base/Dialog";
import { toast } from "../base/Toast";
import { Ico } from "../base/ui";
import { useRun } from "../base/useRun";

// What can be done with the rows that are selected in Companies or People. Everything goes in one save, asks first with what
// it is going to do and to how many, and can be undone.

export type BatchField = { col: string; t: string; options: Option[] };
type Props = { table: Table; rows: Row[]; fields: BatchField[]; noun: [string, string]; companyOf: (r: Row) => string; emailsOf: (r: Row) => string[]; onClear: () => void };

export const BatchBar: React.FC<Props> = ({ table, rows, fields, noun, companyOf, emailsOf, onClear }) => {
  const { me } = useBrain();
  const run = useRun();
  const campaigns = useOpenCampaigns();
  const stopped = useDoNotWrite();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(false);
  const [what, setWhat] = useState("");
  const [due, setDue] = useState(addWorkingDays(today(), 1));
  const count = (n: number) => `${n} ${n === 1 ? noun[0] : noun[1]}`;
  const work = async (f: () => Promise<unknown>) => {
    setBusy(true);
    await f();
    setBusy(false);
  };

  const change = async (f: BatchField, value: string) => {
    const said = f.options.find((o) => o.v === value)?.t ?? value;
    const which = rows.filter((r) => (r[f.col] ?? "") !== value);
    if (!which.length) return toast(`They all have ${f.t.toLowerCase()} "${said}" already`);
    if (!(await ask(`Set ${f.t.toLowerCase()} "${said}" on ${count(which.length)}? It goes in one save and can be undone.`, "Change them"))) return;
    const changes = which.map((r) => ({ before: r, changes: { [f.col]: value } }));
    const label = `${f.t.toLowerCase()} "${said}" on ${count(which.length)}`;
    await work(() => run(opBatch(table, changes, label), `${f.t} "${said}" on ${count(which.length)}`, opBatch(table, undoChanges(changes), `undo ${label}`), true));
  };
  // One for each company. Several people of the same one share it.
  const followUps = async () => {
    const ids = [...new Set(rows.map(companyOf))].filter(Boolean);
    const day = readable(due, { weekday: "long", day: "numeric", month: "long" });
    if (!(await ask(`Create ${ids.length} ${ids.length === 1 ? "follow-up" : "follow-ups"} for ${day}, in your name: "${what.trim()}"?`, "Create"))) return;
    const fresh = ids.map((company_id) => clean({ due, owner: me, company_id, what: what.trim(), kind: "email", status: "open", source: "" }));
    await work(async () => {
      if (!(await run(fresh.map(opNewFollowUp), `${ids.length} ${ids.length === 1 ? "follow-up" : "follow-ups"} created`, fresh.map(opUndoNewFollowUp), true))) return;
      setForm(false);
      setWhat("");
    });
  };
  const emails = () => {
    const all = [...new Set(rows.flatMap(emailsOf))];
    const list = all.filter((e) => !stopped(e));
    const out = all.length - list.length ? `. ${all.length - list.length} left out, because they asked us not to write` : "";
    return list.length ? copyText(list.join(", "), `${list.length} ${list.length === 1 ? "address" : "addresses"} copied${out}`) : toast(all.length ? "All of them asked us not to write" : "None of them has an email");
  };

  return (
    <div className="batch-bar" role="toolbar" aria-label="What to do with the selected rows">
      <b>{count(rows.length)}</b>
      {fields.map((f) => (
        <select key={f.col} disabled={busy} value="" onChange={(e) => e.target.value && void change(f, e.target.value)} aria-label={`Change ${f.t.toLowerCase()}`}>
          <option value="">{f.t}…</option>
          {f.options.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
        </select>
      ))}
      {campaigns.length > 0 && (
        <select disabled={busy} value="" onChange={(e) => e.target.value && go(`#/app/campaign/${e.target.value}?open=add&companies=${[...new Set(rows.map(companyOf))].filter(Boolean).join(",")}`)} aria-label="Add to a campaign">
          <option value="">Add to a campaign…</option>
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      )}
      <span className="batch-followup-wrap">
        <button disabled={busy} onClick={() => setForm(!form)} aria-expanded={form}><Ico i={ListPlus} /> Follow-up</button>
        {form && (
          <div className="pop batch-pop">
            <input autoFocus value={what} onChange={(e) => setWhat(e.target.value)} placeholder="What has to be done" onKeyDown={(e) => { if (e.key === "Enter" && what.trim()) void followUps(); if (e.key === "Escape") { e.stopPropagation(); setForm(false); } }} />
            <div className="quick-dates">
              {([["Tomorrow", addDays(today(), 1)], ["In 3 working days", addWorkingDays(today(), 3)], ["In a week", addDays(today(), 7)]] as const).map(([t, d]) => <button key={t} className={due === d ? "on" : ""} onClick={() => setDue(d)}>{t}</button>)}
              <DateText onDate={setDue} />
            </div>
            <div className="muted small">For {readable(due, { weekday: "short", day: "numeric", month: "short" })}, one for each company, in your name.</div>
            <button className="primary" disabled={busy || !what.trim()} onClick={() => void followUps()}>Create</button>
          </div>
        )}
      </span>
      <button onClick={() => void emails()}>Copy emails</button>
      <button onClick={() => downloadCsv(`${noun[1]}-${today()}.csv`, colsOf(table), rows)}>Export CSV</button>
      <button className="link" onClick={onClear} title="Clear the selection (Esc)">Clear</button>
    </div>
  );
};
