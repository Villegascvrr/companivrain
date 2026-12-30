import React, { useMemo, useState } from "react";
import { CalendarDays, Columns3, Pencil, Plus, Rows3, Trash2 } from "lucide-react";
import type { Entry } from "../components/base/Menu";
import { RowForm } from "../components/tables/RowForm";
import { Skeleton } from "../components/base/Skeleton";
import { type TableSpec, TableView } from "../components/tables/TableView";
import { Blank, Ico, PageHead } from "../components/base/ui";
import { ask } from "../components/base/Dialog";
import { toastError } from "../components/base/Toast";
import { useRun } from "../components/base/useRun";
import { useCrm } from "../lib/crm/crm";
import { parseRows, type Row } from "../lib/tables/csv";
import { boardColumns, dayColumns, KEY, liveColumns, ownAt, type OwnView, pathOf } from "../lib/brain/ownTables";
import { opAdd, opBatch, opEdit, opRemoveNew, tableAt, undoChanges } from "../lib/tables/tables";
import { checkOf } from "../lib/tables/columns";
import { setParams } from "../lib/screen/urlState";
import { useFile } from "../lib/screen/useFile";
import { go, useBrain, useRoute } from "../store";
import { OwnCell } from "./own/OwnCell";
import { useDescribe } from "./own/describe";
import { OwnBoard } from "./own/OwnBoard";
import { OwnCalendar } from "./own/OwnCalendar";
import "./own/own.css";

// A table that the company made for itself, seen as a table, as a board by one of its columns, or as a calendar by one of its
// days. The three are the same rows, with the same search and filters, and the address says which one, so a view can be saved.

const VIEWS = [{ id: "table", t: "Table", i: Rows3 }, { id: "board", t: "Board", i: Columns3 }, { id: "calendar", t: "Calendar", i: CalendarDays }] as const;

export const OwnTable: React.FC<{ id: string }> = ({ id }) => {
  const { files, me } = useBrain();
  const own = ownAt(pathOf(id));
  const table = tableAt(pathOf(id));
  const text = useFile(pathOf(id));
  const { params } = useRoute();
  const crm = useCrm();
  const run = useRun();
  const describe = useDescribe();
  const rows = useMemo(() => parseRows(text ?? ""), [text]);
  const [adding, setAdding] = useState<Row | null>(null);
  if (!own || !table) {
    if (!files.length) return <Skeleton page lines={10} />;
    return <div className="page"><PageHead title="This table is not here" context="It may have been removed or have another name." /><p><a href="#/app/create?t=table">Make a new one</a> or see <a href="#/app/documents">the documents</a>.</p></div>;
  }

  const view = ((params.get("as") ?? own.view?.as ?? "table") as OwnView["as"]);
  const boards = boardColumns(own);
  const days = dayColumns(own);
  const wanted = params.get("by") ?? own.view?.by;
  const by = (view === "calendar" ? days : boards).find((c) => c.id === wanted) ?? (view === "calendar" ? days : boards)[0];
  const first = own.columns[0].id;
  const open = params.get("row");
  const usual = (own.view?.as ?? "table") === view && (view === "table" || !own.view?.by || own.view.by === by?.id);

  const add = async (preset: Row) => {
    const row: Row = { ...Object.fromEntries(own.columns.filter((c) => c.type === "who" && !c.off).map((c) => [c.id, me])), ...preset };
    return run(opAdd(table, row, `new row "${row[first].slice(0, 40)}" in ${own.name}`), `"${row[first].slice(0, 40)}" is in ${own.name}`, opRemoveNew(table, row, `undo a new row in ${own.name}`));
  };
  const change = (r: Row, changes: Row, done: string) => {
    const label = `${r[KEY]} of ${own.name}`;
    return run(opEdit(table, r, changes, label, checkOf(table)), done, opBatch(table, undoChanges([{ before: r, changes }]), `undo ${label}`));
  };
  const show = (r: Row) => setParams({ row: r[KEY] });

  const menu = (): Entry[] => [
    { t: "Edit its name and columns", i: Pencil, run: () => go(`#/app/create?t=table&of=${own.id}`) },
    ...(usual ? [] : [{ t: `Open it as a ${view} from now on`, i: VIEWS.find((v) => v.id === view)!.i, run: () => void describe.save({ ...own, view: { as: view, ...(view !== "table" && by && { by: by.id }) } }, `${own.name} opens as a ${view}`).catch(toastError) }]),
    "-",
    { t: "Remove the table", i: Trash2, bad: true, run: async () => {
      if (rows.length && !(await ask(`Remove ${own.name} and its ${rows.length} ${rows.length === 1 ? "row" : "rows"}? It can be undone now, and it stays in the history.`, "Remove"))) return;
      if (await describe.remove(own, text ?? "")) go("#/app/documents");
    } },
  ];

  const spec: TableSpec = {
    noun: ["row", "rows"],
    called: own.name,
    cols: liveColumns(own).map((c) => c.id),
    filters: liveColumns(own).filter((c) => ["choice", "yesno", "who", "company"].includes(c.type)).map((c) => c.id),
    render: Object.fromEntries(liveColumns(own).filter((c) => c.type !== "text").map((c) => [c.id, (r: Row) => <OwnCell c={c} v={r[c.id] ?? ""} crm={crm} />])),
    openForm: show,
    writes: true,
    add: (name, preset) => add({ ...preset, [first]: name }),
    ...(view === "board" && by && { body: (rs: Row[]) => <OwnBoard own={own} by={by} rows={rs} crm={crm} open={show} add={add} change={change} /> }),
    ...(view === "calendar" && by && { body: (rs: Row[]) => <OwnCalendar own={own} by={by} rows={rs} open={show} add={(day) => setAdding({ [by.id]: day })} change={change} /> }),
  };
  const row = open ? rows.find((r) => r[KEY] === open) : undefined;
  return (
    <div className="page wide own-page">
      <PageHead
        title={own.name}
        context={own.about || <>A plain file, <code>{pathOf(own.id)}</code>, that your agents fill too.</>}
        more={menu()}
        actions={<button className="primary" onClick={() => setAdding({})}><Ico i={Plus} /> New row</button>}
      />
      <div className="filter-bar">
        <div className="seg nocaps" role="group" aria-label="How it is shown">
          {VIEWS.filter((v) => v.id === "table" || (v.id === "board" ? boards.length : days.length)).map((v) => <button key={v.id} className={view === v.id ? "on" : ""} aria-pressed={view === v.id} onClick={() => setParams({ as: v.id === (own.view?.as ?? "table") ? null : v.id, by: null, group: null })}><Ico i={v.i} size={14} /> {v.t}</button>)}
        </div>
        {view !== "table" && by && (view === "board" ? boards : days).length > 1 && (
          <select className="tool-select" aria-label="By which column" value={by.id} onChange={(e) => setParams({ as: view, by: e.target.value })}>
            {(view === "board" ? boards : days).map((c) => <option key={c.id} value={c.id}>By {c.name.toLowerCase()}</option>)}
          </select>
        )}
      </div>
      {text === undefined ? <Skeleton title={false} lines={10} /> : (
        <>
          <TableView key={view} path={table.path} text={text ?? `${table.cols.join(",")}\n`} spec={spec} inUrl />
          {!rows.length && view === "table" && <Blank i={Rows3} title="No rows yet" compact>Write a name in the line above and press Enter. Or give your agent a list and say "put this in {own.name}".</Blank>}
        </>
      )}
      {row && <RowForm key={row[KEY]} table={table} row={row} all={rows} noun="row" onClose={() => setParams({ row: null })} />}
      {adding && <RowForm table={table} all={rows} noun="row" title={`New row in ${own.name}`} preset={{ ...Object.fromEntries(own.columns.filter((c) => c.type === "who").map((c) => [c.id, me])), ...adding }} onClose={() => setAdding(null)} />}
    </div>
  );
};
