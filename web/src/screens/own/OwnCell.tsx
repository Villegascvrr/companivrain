import React from "react";
import { dateTone, Owner, relDate } from "../../components/base/ui";
import type { Crm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { shortDate } from "../../lib/text/dates";
import { companyName, personById } from "../../lib/tables/lookup";
import type { OwnColumn, OwnTable } from "../../lib/brain/ownTables";
import { companyHref } from "../../store";
import "./own.css";

// Each value of a list has a colour by its place, out of the ones that the app has.
const TONES = ["grey", "stage-tag", "stage-tag mid", "ok", "amber"];
// A cell as it is read: a company leads to its page, a day says how far it is, a tick is a tick.
export const OwnCell: React.FC<{ c: OwnColumn; v: string; crm: Crm | null }> = ({ c, v, crm }) => {
  if (!v) return null;
  if (c.type === "company") return <a href={companyHref(v)}>{crm ? companyName(crm, v) : v}</a>;
  if (c.type === "person") return <>{(crm && personById(crm, v)?.name) || v}</>;
  if (c.type === "who") return <Owner who={v} withName />;
  if (c.type === "date") return <span className={`nowrap ${dateTone(v)}`} title={relDate(v)}>{shortDate(v)}</span>;
  if (c.type === "yesno") return <>{v === "yes" ? "Yes" : "No"}</>;
  if (c.type === "choice") return <span className={`tag ${TONES[Math.max(0, (c.options ?? []).indexOf(v)) % TONES.length]}`}>{v}</span>;
  return <>{v}</>;
};
export type OwnProps = { own: OwnTable; by: OwnColumn; rows: Row[]; open: (r: Row) => void; change: (r: Row, changes: Row, done: string) => Promise<boolean> };
