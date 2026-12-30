import React from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { Ico } from "../../components/base/ui";
import { member } from "../../lib/brain/config";
import { dayOfWall } from "./clock";
import { GROUPS, isBad, WEEKDAYS } from "./routines";
import { useRoutines } from "./useRoutines";
import "../work.css";

// One line in Today for whoever looks after a routine that did not do its work. Nothing when all of them did.
export const RoutinesToday: React.FC<{ me: string }> = ({ me }) => {
  const list = useRoutines()?.troubles.filter((t) => isBad(t.group) && (t.owner === me || !member(t.owner))) ?? [];
  if (!list.length) return null;
  const [t] = list;
  const on = t.group === "cron" ? "" : ` on ${WEEKDAYS[new Date(`${dayOfWall(t.at)}T12:00:00Z`).getUTCDay()]}`;
  return (
    <a className="notice bad rt-today" href={list.length === 1 && !t.run && !t.slots.length ? `#/app/routines?open=${t.routine}` : list.length === 1 ? `#/app/routines?open=${t.routine}&do=settle&about=${t.run?.run_id ?? t.group}` : "#/app/routines"}>
      <Ico i={TriangleAlert} size={14} />
      <span><b>{t.name}</b>: {GROUPS[t.group].charAt(0).toLowerCase() + GROUPS[t.group].slice(1)}{on}{list.length > 1 && `, and ${list.length - 1} more`}.</span>
      <span className="rt-today-go">{list.length === 1 ? "Settle it" : "See them"} <Ico i={ArrowRight} size={14} /></span>
    </a>
  );
};
