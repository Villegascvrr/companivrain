import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Ico } from "../../components/base/ui";
import { addDays, mondayOf, readable, today } from "../../lib/text/dates";
import { KEY } from "../../lib/brain/ownTables";
import type { OwnProps } from "./OwnCell";

// The rows on the day that a column says, month by month. Dragging one to another day changes it. On a phone a month does not
// fit, so it is the list of its days that have something.
const DRAG = "text/x-row";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthOf = (day: string, step = 0) => {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 10);
};

export const OwnCalendar: React.FC<OwnProps & { add: (day: string) => void }> = ({ own, by, rows, open, add, change }) => {
  const [month, setMonth] = useState(() => monthOf(today()));
  const [over, setOver] = useState("");
  const first = own.columns[0].id;
  const start = mondayOf(month);
  const next = monthOf(month, 1);
  const days = Array.from({ length: addDays(start, 28) >= next ? 28 : addDays(start, 35) >= next ? 35 : 42 }, (_, i) => addDays(start, i));
  const none = rows.filter((r) => !r[by.id]).length;
  const inMonth = rows.filter((r) => r[by.id] >= month && r[by.id] < next).length;
  const drop = (day: string) => (e: React.DragEvent) => {
    e.preventDefault();
    setOver("");
    const r = rows.find((x) => x[KEY] === e.dataTransfer.getData(DRAG));
    if (r && r[by.id] !== day) void change(r, { [by.id]: day }, `"${r[first]}" is on ${readable(day, { weekday: "long", day: "numeric", month: "long" })}`);
  };
  return (
    <div className="own-cal">
      <div className="own-cal-head">
        <h2 aria-live="polite">{readable(month, { month: "long", year: "numeric" })}</h2>
        <button type="button" aria-label="The month before" onClick={() => setMonth(monthOf(month, -1))}><Ico i={ChevronLeft} /></button>
        <button type="button" onClick={() => setMonth(monthOf(today()))}>Today</button>
        <button type="button" aria-label="The month after" onClick={() => setMonth(monthOf(month, 1))}><Ico i={ChevronRight} /></button>
        <span className="muted small">{inMonth} this month{none ? `, and ${none} without a day` : ""}</span>
      </div>
      <div className="own-week" aria-hidden>{DAYS.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="own-days">
        {days.map((day) => {
          const here = rows.filter((r) => r[by.id] === day);
          return (
            <section key={day} className={`own-day ${day < month || day >= next ? "out" : ""} ${day === today() ? "now" : ""} ${over === day ? "drop" : ""} ${here.length ? "" : "empty"}`} aria-label={readable(day, { weekday: "long", day: "numeric", month: "long" })}
              onDragOver={(e) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); setOver(day); }} onDrop={drop(day)}>
              <div className="own-day-n"><span className="own-day-long">{readable(day, { weekday: "short" })}</span> <span>{Number(day.slice(8))}</span>
                <button type="button" className="own-day-add" aria-label={`New row on ${readable(day, { day: "numeric", month: "long" })}`} onClick={() => add(day)}><Ico i={Plus} size={13} /></button></div>
              {here.map((r) => <button key={r[KEY]} type="button" className="own-chip" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, r[KEY]); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setOver("")} onClick={() => open(r)} title={r[first]}>{r[first] || r[KEY]}</button>)}
            </section>
          );
        })}
        {!inMonth && <p className="own-cal-none muted">Nothing in this month.</p>}
      </div>
    </div>
  );
};
