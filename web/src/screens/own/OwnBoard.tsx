import React, { useRef, useState } from "react";
import { ArrowRight, Ellipsis } from "lucide-react";
import { MenuButton } from "../../components/base/Menu";
import { NewRow } from "../../components/tables/TableView";
import { Ico } from "../../components/base/ui";
import { optionsOf } from "../../lib/tables/columns";
import type { Crm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { KEY, liveColumns, pathOf } from "../../lib/brain/ownTables";
import { tableAt } from "../../lib/tables/tables";
import { OwnCell, type OwnProps } from "./OwnCell";

// The rows as cards, in a column for each value. A card moves by dragging it, with [ and ] on the keyboard, or from its menu,
// which is also the way with a finger. A new one is written at the end of its column.
const DRAG = "text/x-row";

export const OwnBoard: React.FC<OwnProps & { crm: Crm | null; add: (preset: Row) => Promise<boolean> }> = ({ own, by, rows, crm, open, add, change }) => {
  const [over, setOver] = useState<string | null>(null);
  const said = useRef<HTMLDivElement>(null);
  const first = own.columns[0].id;
  const listed = optionsOf(tableAt(pathOf(own.id))!, by.id) ?? [];
  const extra = [...new Set(rows.map((r) => r[by.id] ?? ""))].filter((v) => v && !listed.some((o) => o.v === v)).map((v) => ({ v, t: v }));
  const none = { v: "", t: `No ${by.name.toLowerCase()}` };
  const columns = [...(rows.some((r) => !r[by.id]) || !listed.length ? [none] : []), ...listed, ...extra];
  const rest = liveColumns(own).filter((c) => c.id !== first && c.id !== by.id);
  const move = async (r: Row, to: { v: string; t: string }) => {
    if ((r[by.id] ?? "") === to.v) return;
    if (await change(r, { [by.id]: to.v }, `"${r[first]}" is in ${to.t}`)) requestAnimationFrame(() => said.current?.querySelector<HTMLElement>(`[data-row="${r[KEY]}"] .own-open`)?.focus({ preventScroll: true }));
  };
  const zone = (to: { v: string; t: string }) => ({
    onDragOver: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); setOver(to.v); },
    onDragLeave: (e: React.DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver((o) => (o === to.v ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); const r = rows.find((x) => x[KEY] === e.dataTransfer.getData(DRAG)); if (r) void move(r, to); },
  });
  return (
    <div className="own-board" ref={said} tabIndex={-1} role="group" aria-label={`${own.name} by ${by.name.toLowerCase()}`}>
      {columns.map((c, k) => {
        const cards = rows.filter((r) => (r[by.id] ?? "") === c.v);
        return (
          <section key={c.v} className={`own-col ${over === c.v ? "drop" : ""}`} aria-label={`${c.t}, ${cards.length}`} {...zone(c)}>
            <h2><OwnCell c={by} v={c.v} crm={crm} />{!c.v && <span className="muted">{c.t}</span>}<span className="count">{cards.length}</span></h2>
            {cards.map((r) => (
              <article key={r[KEY]} data-row={r[KEY]} className="own-card" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, r[KEY]); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setOver(null)}
                onClick={(e) => !(e.target as Element).closest("a, button") && open(r)}
                onKeyDown={(e) => { const to = e.key === "]" ? columns[k + 1] : e.key === "[" ? columns[k - 1] : null; if (to) { e.preventDefault(); void move(r, to); } }}>
                <button type="button" className="own-open" title="Open it. [ and ] move it to the column beside" onClick={() => open(r)}>{r[first] || r[KEY]}</button>
                <MenuButton label={`Move "${r[first]}"`} className="own-move" side="right" items={() => [{ title: `Move to` }, ...columns.map((x) => ({ t: x.t, on: x.v === c.v, i: x.v === c.v ? undefined : ArrowRight, run: () => void move(r, x) }))]}><Ico i={Ellipsis} size={15} /></MenuButton>
                {rest.some((x) => r[x.id]) && <dl>{rest.filter((x) => r[x.id]).slice(0, 4).map((x) => <div key={x.id}><dt className={["number", "yesno", "date"].includes(x.type) ? "" : "cp-sr"}>{x.name}</dt><dd title={x.name}><OwnCell c={x} v={r[x.id]} crm={crm} /></dd></div>)}</dl>}
              </article>
            ))}
            <div className="own-new"><NewRow noun={c.v ? `in ${c.t}` : "row"} add={(name) => add({ [first]: name, [by.id]: c.v })} /></div>
          </section>
        );
      })}
    </div>
  );
};
