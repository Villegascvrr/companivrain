import React from "react";
import { addDays, today } from "../../lib/text/dates";
import { DateText, dayText } from "../base/DateText";

// After saying that a message went out: when to look at it again if nobody answers.
export const REMIND_DAYS = 3;
export const usualReminder = () => addDays(today(), REMIND_DAYS);
export const Remind: React.FC<{ value: string | null; onChange: (d: string | null) => void }> = ({ value, onChange }) => {
  const usual = [["In 3 days", usualReminder()], ["In a week", addDays(today(), 7)]] as const;
  return (
    <div className="queue-postpone quick-dates remind">
      <span className="muted small">Once it is out, if there is no answer, remind me</span>
      {usual.map(([t, d]) => <button key={t} type="button" className={value === d ? "on" : ""} aria-pressed={value === d} onClick={() => onChange(d)}>{t}</button>)}
      <button type="button" className={value === null ? "on" : ""} aria-pressed={value === null} onClick={() => onChange(null)}>Never</button>
      <DateText onDate={onChange} />
      {value && !usual.some(([, d]) => d === value) && <span className="tag">{dayText(value)}</span>}
    </div>
  );
};
