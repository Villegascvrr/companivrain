import React from "react";

// Whose things to show. Buttons while they fit, and a list in a team that is larger or in a bar with little room (`list`).
export const PersonFilter: React.FC<{ options: [string, string][]; value: string; onChange: (v: string) => void; className?: string; list?: boolean }> = ({ options, value, onChange, className = "", list }) =>
  list || options.length > 6 ? (
    <select className={`pick ${value !== options[0][0] ? "on" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Whose">
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  ) : (
    <span className={`seg nocap ${className}`} role="group" aria-label="Whose">
      {options.map(([v, t]) => <button key={v} className={value === v ? "on" : ""} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>)}
    </span>
  );
