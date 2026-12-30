import React from "react";
import { Skeleton } from "../components/base/Skeleton";
import { type TableSpec, TableView } from "../components/tables/TableView";
import { PageHead } from "../components/base/ui";
import { config } from "../lib/brain/config";
import type { Crm } from "../lib/crm/crm";
import { useFile } from "../lib/screen/useFile";
import type { Table } from "../lib/tables/tables";
import { go } from "../store";
import "./sales.css";

// The frame of Companies, People and Contacts: the title, the way from one to another, and the table.

const TABLES = [["companies", "Companies"], ["people", "People"], ["contacts", "Activity log"], ["market", "Who we sell to"]] as const;
export const TablesNav: React.FC<{ at: (typeof TABLES)[number][0] }> = ({ at }) => (
  <div className="tabs" role="group" aria-label="Table">
    {TABLES.filter(([k]) => k === at || !config().sidebar?.hidden?.includes(k)).map(([k, t]) => <button key={k} className={k === at ? "on" : ""} aria-pressed={k === at} onClick={() => go(`#/app/${k}`)}>{t}</button>)}
  </div>
);
type Props = {
  at: "companies" | "people" | "contacts";
  table: Table;
  crm: Crm | null;
  spec: TableSpec | null;
  context: React.ReactNode;
  actions?: React.ReactNode;
  before?: React.ReactNode; // what goes in the bar before the search
  blank: React.ReactNode; // when there is nothing in the table
  part?: string; // which rows of it are shown, if not all
};
export const CrmTable: React.FC<Props> = ({ at, table, crm, spec, context, actions, before, blank, part }) => {
  const text = useFile(table.path);
  const rows = crm?.[at === "contacts" ? "interactions" : at];
  return (
    <div className={`page wide crm-page crm-${at}`}>
      <PageHead title={TABLES.find(([k]) => k === at)![1]} context={rows && context} actions={actions} />
      <TablesNav at={at} />
      {!rows || !spec || text === undefined ? <Skeleton title={false} lines={12} /> : (
        <div className={rows.length ? "" : "crm-none"}>
          {(rows.length > 0 || spec.addLabel) && <TableView key={part} path={table.path} text={text ?? `${table.cols.join(",")}\n`} spec={spec} inUrl lead={before} />}
          {!rows.length && blank}
        </div>
      )}
    </div>
  );
};
