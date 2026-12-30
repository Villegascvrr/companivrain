import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { checkOf, columnName, optionsOf } from "../../lib/tables/columns";
import { useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { noAccents } from "../../lib/docs/docs";
import { ownColumn } from "../../lib/brain/ownTables";
import { tidyRow } from "../../lib/tables/rowRules";
import { opBatch, opEdit, type Table, undoChanges } from "../../lib/tables/tables";
import { CompanyPicker } from "../crm/CompanyPicker";
import "./table.css";
import { Ico } from "../base/ui";
import { useFocusTrap } from "../base/useFocusTrap";
import { useRun } from "../base/useRun";

// The pieces of a table: a box with ticks to filter or to choose columns, and a cell that is written in.

export type Pick = { v: string; t: string; n?: number };
export const PickMany: React.FC<{ label: string; text: React.ReactNode; on: boolean; options: Pick[]; value: string[]; onChange: (v: string[]) => void; foot?: React.ReactNode }> = ({ label, text, on, options, value, onChange, foot }) => {
  const [open, setOpen] = useState(false);
  return (
    <span className="pick-many">
      <button type="button" className={`pick-btn ${on ? "on" : ""}`} aria-haspopup="dialog" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}><span>{text}</span><Ico i={ChevronDown} size={13} /></button>
      {open && <PickPop label={label} options={options} value={value} onChange={onChange} onClose={() => setOpen(false)} foot={foot} />}
    </span>
  );
};
const PickPop: React.FC<{ label: string; options: Pick[]; value: string[]; onChange: (v: string[]) => void; onClose: () => void; foot?: React.ReactNode }> = ({ label, options, value, onChange, onClose, foot }) => {
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [shift, setShift] = useState(0);
  useFocusTrap(box, onClose);
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    setShift(Math.min(0, window.innerWidth - 8 - r.right));
  }, []);
  useEffect(() => {
    const away = (e: PointerEvent) => !box.current?.parentElement?.contains(e.target as Node) && onClose();
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = q ? options.filter((o) => noAccents(o.t).includes(noAccents(q))) : options;
  return (
    <div ref={box} className="pick-pop" role="dialog" aria-label={label} tabIndex={-1} style={{ left: shift }} onKeyDown={(e) => e.key !== "Tab" && e.key !== "Escape" && e.stopPropagation()}>
      {options.length > 9 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find…" aria-label="Find in the list" />}
      <div className="pick-list">
        {shown.map((o) => (
          <label key={o.v}>
            <input type="checkbox" checked={value.includes(o.v)} onChange={(e) => onChange(e.target.checked ? [...value, o.v] : value.filter((x) => x !== o.v))} />
            <span>{o.t}</span>{o.n !== undefined && <span className="muted">{o.n}</span>}
          </label>
        ))}
        {!shown.length && <div className="muted small">Nothing with that name</div>}
      </div>
      {foot}
    </div>
  );
};

// ---------- Writing in a cell ----------
// What is not written here: the ids, and what has its own rules in the form of the row.
const IN_FORM = ["stage", "closed", "lost_from", "lost_kind", "lost_reason", "decision_maker", "aliases"];
export const canWrite = (table: Table | undefined, col: string) => !!table && col !== table.cols[0] && !col.startsWith("_") && !IN_FORM.includes(col) && (ownColumn(table.path, col) ? true : !["company_id", "person_id"].includes(col));

// Saves one cell of a row, read and checked like in the form. What is wrong comes back in words.
export const useCellSave = (table: Table | undefined, all: Row[]) => {
  const run = useRun();
  return async (row: Row, col: string, v: string): Promise<string | null> => {
    if (!table || v === (row[col] ?? "")) return null;
    const t = tidyRow(table, { ...row, [col]: v }, row, all);
    const wrong = t.wrong[col] ?? checkOf(table)?.(t.row, row);
    if (wrong) return wrong;
    if (t.row[col] === (row[col] ?? "")) return null;
    const changes = { [col]: t.row[col] };
    const name = columnName(col, table);
    const label = `${name.toLowerCase()} of ${row[table.cols[0]]}`;
    const ok = await run(opEdit(table, row, changes, label, checkOf(table)), `${name} saved`, opBatch(table, undoChanges([{ before: row, changes }]), `undo ${label}`));
    return ok ? null : "It could not be saved.";
  };
};

const DAY = /^(date|due|opened|next_date)$/;
// Enter saves and stays, Tab saves and goes to the next cell, Escape leaves it as it was. A click outside saves.
export const CellEdit: React.FC<{ table: Table; row: Row; col: string; save: (v: string) => Promise<string | null>; onClose: (next: 0 | 1 | -1) => void }> = ({ table, row, col, save, onClose }) => {
  const crm = useCrm();
  const was = row[col] ?? "";
  const [v, setV] = useState(was);
  const [wrong, setWrong] = useState<string | null>(null);
  const over = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<React.CSSProperties>();
  const floats = ownColumn(table.path, col)?.type === "company";
  // The names that are found need room, so this one goes over the table and not inside of its cell.
  useLayoutEffect(() => {
    const r = floats && box.current!.parentElement!.getBoundingClientRect();
    if (r) setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - 308)), top: Math.max(8, Math.min(r.top, window.innerHeight - 320)) });
  }, [floats]);
  useEffect(() => {
    if (!floats) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose(0);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [floats]); // eslint-disable-line react-hooks/exhaustive-deps
  const own = ownColumn(table.path, col);
  const options = optionsOf(table, col);
  const end = async (value: string, next: 0 | 1 | -1) => {
    if (over.current) return;
    over.current = true;
    const bad = await save(value);
    if (bad) {
      over.current = false;
      return setWrong(bad);
    }
    onClose(next);
  };
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") { over.current = true; onClose(0); }
    else if (e.key === "Tab") { e.preventDefault(); void end(v, e.shiftKey ? -1 : 1); }
    else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void end(v, 0); }
  };
  const label = columnName(col, table);
  const common = { "aria-label": label, "aria-invalid": !!wrong, autoFocus: true, onKeyDown: keys, onBlur: () => void end(v, 0) };
  return (
    <div ref={box} className={`cell-edit ${floats ? "over" : ""}`} style={at} onClick={(e) => e.stopPropagation()}>
      {own?.type === "company" ? <div onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose(0))}><CompanyPicker autoFocus once value="" onChange={(id) => void end(id, 0)} /><span className="cell-edit-foot">{was && <button type="button" className="link small" onClick={() => void end("", 0)}>Take it out</button>}<button type="button" className="link small" onClick={() => onClose(0)}>Leave it</button></span></div>
      : own?.type === "person" ? <select {...common} value={v} onChange={(e) => { setV(e.target.value); void end(e.target.value, 0); }}><option value="">Nobody</option>{(crm?.people ?? []).filter((p) => !row.company_id || p.company_id === row.company_id).map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select>
      : options ? <select {...common} value={v} onChange={(e) => { setV(e.target.value); void end(e.target.value, 0); }}><option value="">Not said</option>{[...options, ...(was && !options.some((o) => o.v === was) ? [{ v: was, t: was }] : [])].map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select>
      : own?.type === "date" || (!own && DAY.test(col)) ? <input type="date" {...common} value={v} onChange={(e) => setV(e.target.value)} />
      : was.length > 40 ? <textarea {...common} rows={Math.min(6, Math.ceil(was.length / 34) + 1)} value={v} onChange={(e) => setV(e.target.value)} />
      : <input {...common} value={v} inputMode={own?.type === "number" ? "decimal" : undefined} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} />}
      {wrong && <span className="cell-wrong" role="alert">{wrong}</span>}
    </div>
  );
};
