import React, { useState } from "react";
import { CornerDownLeft } from "lucide-react";
import { isDate, readable, today } from "../../lib/text/dates";
import { naturalDate } from "../../lib/text/naturalDate";
import { Ico } from "./ui";

export const dayText = (d: string) => (isDate(d) ? readable(d, { weekday: "short", day: "numeric", month: "short" }) : "no date");

// A date written as people say it, with the day it understands in sight. Enter applies it. The calendar stays next to it.
export const DateText: React.FC<{ value?: string; onDate: (d: string) => void; autoFocus?: boolean; placeholder?: string }> = ({ value, onDate, autoFocus, placeholder }) => {
  const [t, setT] = useState("");
  const d = t.trim() ? naturalDate(t, today()) : null;
  const apply = () => {
    if (!d) return;
    onDate(d);
    setT("");
  };
  return (
    <span className="date-text">
      <input
        value={t}
        autoFocus={autoFocus}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.stopPropagation();
          apply();
        }}
        placeholder={placeholder ?? "Monday, in 3 days, 15 Oct…"}
        aria-label="Type a date"
      />
      {t.trim() && (d ? <button type="button" className="link small" onClick={apply}>{dayText(d)} <Ico i={CornerDownLeft} size={14} /></button> : <span className="muted small">not a date I know</span>)}
      {!t.trim() && isDate(value) && <input type="date" value={value} onChange={(e) => e.target.value && onDate(e.target.value)} aria-label="Pick it in the calendar" />}
    </span>
  );
};
