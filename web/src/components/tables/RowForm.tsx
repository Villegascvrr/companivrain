import React, { useRef, useState } from "react";
import { checkOf, columnName, optionsOf } from "../../lib/tables/columns";
import { useCrm } from "../../lib/crm/crm";
import { parseRows, type Row } from "../../lib/tables/csv";
import { today } from "../../lib/text/dates";
import { colsOf, ownFields } from "../../lib/brain/fields";
import { hangsFrom, inQueue, QUEUE, removable, removeOf } from "../../lib/tables/merge";
import { isShared, tidyRow } from "../../lib/tables/rowRules";
import { ownAt, ownColumn } from "../../lib/brain/ownTables";
import { keyOf, opAdd, opBatch, opEdit, opRemoveNew, type Table, undoChanges } from "../../lib/tables/tables";
import { useBrain } from "../../store";
import { CompanyPicker } from "../crm/CompanyPicker";
import { DateText, dayText } from "../base/DateText";
import { ask } from "../base/Dialog";
import { Drawer, DrawerHead } from "../base/Drawer";
import { OwnInput } from "./OwnFields";
import { KeptNotice, useKeptDraft } from "../base/useKeptDraft";
import { useRun } from "../base/useRun";
import { WhoDecides } from "../crm/WhoDecides";

// One row of a table in a form at the side, from any page: a company, a person, a contact, or a row of any table that is
// opened as a document. What is typed is read and cleaned (lib/tables/rowRules.ts), and what cannot be read is said next to it.

// What a row is called, for the messages.
const called = (table: Table, r: Row) => r.name || r.summary || r.what || r[ownAt(table.path)?.columns[0].id ?? ""] || "";

const LONG = ["notes", "summary", "what", "comment", "next_step", "source", "lost_reason"];
const HINTS: Record<string, string> = { aliases: "Separated by semicolons: brand, initials…", email: "ana@example.com", phone: "+353 89 011 0123", prefers: "WhatsApp, early in the morning…", source: "Who told you or where you saw it, and when", role: "What they do there", looked_for: "Restaurants with a grill in Brittany", match: "As in the source of the companies", found: "0 is an answer too" };

type Props = {
  table: Table;
  row?: Row;
  all: Row[];
  noun?: string;
  title?: string;
  preset?: Row;
  warn?: (r: Row, all: Row[]) => string | null;
  skip?: string[]; // columns that this form does not ask for
  onClose: () => void;
  onRemoved?: () => void;
};
export const RowForm: React.FC<Props> = ({ table, row, all, noun = "row", title, preset, warn, skip = [], onClose, onRemoved }) => {
  const { me, files, read: readFile } = useBrain();
  const crm = useCrm();
  const run = useRun();
  const key = keyOf(table);
  const [v, setV, kept] = useKeptDraft<Row>(`row ${table.path} ${row?.[key] ?? preset?.company_id ?? "new"}`, row ?? { ...Object.fromEntries(colsOf(table).map((c) => [c, c === "date" || c === "opened" ? today() : c === "by" || c === "owner" ? me : ""])), ...preset });
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const warned = useRef("");
  const own = ownFields(table);
  const every = colsOf(table);
  const set = (c: string, x: string) => {
    setV((was) => ({ ...was, [c]: x }));
    setWrong(({ [c]: _, ...rest }) => rest);
  };
  const close = () => {
    kept.clear();
    onClose();
  };
  const read = () => tidyRow(table, Object.fromEntries(every.map((c) => [c, v[c] ?? ""])), row ?? preset ?? {}, all);

  const submit = async () => {
    const t = read();
    setWrong(t.wrong);
    if (Object.keys(t.wrong).length) return setError(null);
    const changes = Object.fromEntries(every.filter((c) => c !== key && t.row[c] !== (row?.[c] ?? "")).map((c) => [c, t.row[c]]));
    if (row && !Object.keys(changes).length) return close();
    const bad = checkOf(table)?.({ ...row, ...t.row }, row ?? {});
    if (bad) return setError(bad);
    const warnings = [...new Set(t.warn), !row && warn?.(t.row, all)].filter(Boolean).join(" ");
    if (warnings && warned.current !== warnings) {
      warned.current = warnings;
      return setError(`${warnings} To go ahead anyway, save again.`);
    }
    setBusy(true);
    const label = row ? `edit ${row[key]}` : `new ${noun} "${called(table, t.row).slice(0, 40)}"`;
    const ok = row
      ? await run(opEdit(table, row, changes, label, checkOf(table)), "Changes saved", opBatch(table, undoChanges([{ before: row, changes }]), `undo ${label}`), true)
      : await run(opAdd(table, changes, label), "Added", opRemoveNew(table, changes, `undo ${label}`), true);
    setBusy(false);
    if (ok) close();
  };

  const canRemove = !!row && !!crm && removable(table);
  const remove = async () => {
    if (!row || !crm) return;
    const on = hangsFrom(crm, table, row);
    const queues = (await Promise.all(files.filter((f) => QUEUE.test(f.path)).map((f) => readFile(f.path)))).flatMap(parseRows);
    if (inQueue(table, row[key], queues)) on.push("a place in a campaign");
    if (on.length) return setError(`${called(table, row) || row[key]} has ${on.join(", ")}. If it is repeated, merge it with the other one. If not, remove those first.`);
    if (!(await ask(`Remove ${called(table, row) || row[key]}? This is for a row noted by mistake. It can be undone, and it stays in the history.`, "Remove"))) return;
    const c = removeOf(crm, table, row);
    setBusy(true);
    if (await run(c.ops, `${called(table, row) || row[key]} is removed`, c.undo, true)) {
      close();
      onRemoved?.();
    }
    setBusy(false);
  };

  const input = (c: string) => {
    const now = v[c] ?? "";
    const label = columnName(c, table);
    if (c === "company_id" && key !== c) return <CompanyPicker value={now} onChange={(id) => set(c, id)} />;
    const people = crm?.people.filter((p) => !v.company_id || p.company_id === v.company_id) ?? [];
    if (c === "decision_maker") return <WhoDecides value={now} people={people} onChange={(name) => set(c, name)} />;
    if (c === "person_id" && key !== c)
      return <select aria-label={label} value={now} onChange={(e) => set(c, e.target.value)}><option value="">Nobody</option>{people.map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select>;
    const options = optionsOf(table, c);
    // An old value that is not in the list is kept.
    if (options) return <select aria-label={label} value={now} onChange={(e) => set(c, e.target.value)}><option value="">Not said</option>{[...options, ...(now && !options.some((o) => o.v === now) ? [{ v: now, t: now }] : [])].map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select>;
    if (/^(date|due|opened|next_date|closed|again_on)$/.test(c)) return <div className="row-form-day"><input type="date" aria-label={label} value={now} onChange={(e) => set(c, e.target.value)} /><DateText onDate={(d) => set(c, d)} />{now && <span className="muted small">{dayText(now)}</span>}</div>;
    if (LONG.includes(c) || now.length > 60) return <textarea aria-label={label} rows={3} value={now} placeholder={HINTS[c]} onChange={(e) => set(c, e.target.value)} />;
    const list = isShared(table, c) ? `row-${c}` : undefined;
    return (
      <>
        <input aria-label={label} value={now} list={list} placeholder={HINTS[c]} inputMode={c === "email" ? "email" : c === "phone" ? "tel" : undefined} onChange={(e) => set(c, e.target.value)} />
        {list && <datalist id={list}>{[...new Set(all.map((r) => r[c]).filter(Boolean))].sort().map((x) => <option key={x} value={x} />)}</datalist>}
      </>
    );
  };
  // The fields of the company come last. On a new row, only the ones it wants to ask for then. The columns that a table gets when
  // somebody writes in them are here only when the row has them.
  const cols = every.filter((c) => c !== key && !skip.includes(c) && (!table.later?.includes(c) || !!row?.[c] || c === "written_in") && (row || !own.some((f) => f.id === c && !f.ask)) && !ownColumn(table.path, c)?.off);
  return (
    <Drawer onClose={onClose} className="row-drawer" label={title ?? "Edit"}>
      <DrawerHead onClose={onClose}>{title ?? (row ? called(table, row) || row[key] : `New ${noun}`)}</DrawerHead>
      <KeptNotice kept={kept} />
      {cols.map((c) => own.some((f) => f.id === c) ? <OwnInput key={c} f={own.find((f) => f.id === c)!} value={v[c] ?? ""} onChange={(x) => set(c, x)} /> : (
        <div key={c} className={`field ${wrong[c] ? "missing" : ""}`}>
          <span>{columnName(c, table)}{c === "name" ? " *" : ""}</span>
          {input(c)}
          {wrong[c] && <span className="small late" role="alert">{wrong[c]}</span>}
        </div>
      ))}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="drawer-foot">
        {canRemove && <button className="link small danger drawer-foot-left" disabled={busy} onClick={() => void remove()}>Remove</button>}
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={busy} onClick={() => void submit()}>{busy ? "Saving…" : row ? "Save" : "Add"}</button>
      </div>
    </Drawer>
  );
};
