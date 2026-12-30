import React from "react";
import { shortDate } from "../../lib/text/dates";
import { useDoNotWrite } from "./useQueue";

// A red line for whoever asked us not to write to them.
export const DoNotWrite: React.FC<{ people: { name: string; email: string }[]; className?: string }> = ({ people, className }) => {
  const stopped = useDoNotWrite();
  const found = people.flatMap((p) => {
    const row = stopped(p.email);
    return row ? [{ p, row }] : [];
  });
  return found.length > 0 && <div className={`notice bad ${className ?? ""}`}>{found.map(({ p, row }) => <div key={p.email}><b>Do not write to {p.name || p.email}{row.until && ` until ${shortDate(row.until)}`}.</b> Since {shortDate(row.date)}. {row.reason} <a href="#/app/campaigns?tab=never">See the list</a></div>)}</div>;
};
