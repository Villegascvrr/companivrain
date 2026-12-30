import React from "react";
import type { Crm } from "../../lib/crm/crm";
import { KEY, liveColumns, ownTables, pathOf } from "../../lib/brain/ownTables";
import { OwnCell } from "./OwnCell";

// The rows of your own tables that are about a company, on its page.
export const OwnRows: React.FC<{ crm: Crm; company: string }> = ({ crm, company }) => (
  <>
    {ownTables().map((t) => {
      const rows = (crm.own?.[pathOf(t.id)] ?? []).filter((r) => r.company_id === company);
      const live = liveColumns(t);
      const more = [live.find((c) => c.type === "choice"), live.filter((c) => c.type === "date").at(-1)].flatMap((c) => c ?? []);
      return rows.length > 0 && (
        <section key={t.id} className="side-card">
          <h3><a href={`#/app/table/${t.id}?company_id=${company}`}>{t.name}</a> <span className="count">{rows.length}</span></h3>
          {rows.slice(0, 8).map((r) => <a key={r[KEY]} className="own-row" href={`#/app/table/${t.id}?company_id=${company}&row=${r[KEY]}`}><span>{r[t.columns[0].id]}</span>{more.map((c) => r[c.id] && <OwnCell key={c.id} c={c} v={r[c.id]} crm={crm} />)}</a>)}
          {rows.length > 8 && <a className="small" href={`#/app/table/${t.id}?company_id=${company}`}>{rows.length - 8} more</a>}
        </section>
      );
    })}
  </>
);
