import React, { useEffect, useMemo, useState } from "react";
import { CircleCheck, type LucideIcon, Menu, Plus, Search, Sun } from "lucide-react";
import { useCrm } from "../../lib/crm/crm";
import { today } from "../../lib/text/dates";
import { pendingOf, sideCount } from "../../lib/crm/pending";
import { go, useBrain, useRoute } from "../../store";
import { openCapture, openMenu, openPalette } from "../base/events";
import { Ico } from "../base/ui";

// On a phone: a bar at the bottom with what is used every day, and the sidebar as a menu.

const Tab: React.FC<{ on?: boolean; label: string; icon: LucideIcon; onClick: () => void; n?: { n: number; late: boolean } | null; className?: string }> = ({ on, label, icon, onClick, n, className = "" }) => (
  <button className={`mtab ${on ? "on" : ""} ${className}`} onClick={onClick}>
    <span className="mtab-ico" aria-hidden><Ico i={icon} size={20} />{n && n.n > 0 && <span className={`mtab-n ${n.late ? "late" : ""}`}>{n.n}</span>}</span>
    <span>{label}</span>
  </button>
);

const CREATE: { t: string; d: string; run: () => void }[] = [
  { t: "Note a call or message", d: "Who it was, what was said and what comes next. A new customer goes in at the same time", run: () => openCapture() },
  { t: "Follow-up", d: "Something to do, with a day and an owner", run: () => go(`#/app/todo?new=${Date.now()}`) },
  { t: "Notes of a meeting", d: "What was said and what was agreed", run: () => go("#/app/create?t=notes") },
  { t: "Record a call or a meeting", d: "Or bring a voice memo. It becomes text with who said what", run: () => go("#/app/record") },
  { t: "Send a receipt", d: "A photo when you pay. The agent writes the expense", run: () => go(`#/app/money?t=receipts&new=receipt${Date.now()}`) },
  { t: "New company", d: "With somebody who works there, if you know anybody", run: () => go("#/app/create?t=company") },
  { t: "Something else…", d: "Prepare a meeting, a decision, paste a list of customers", run: () => go("#/app/create") },
];

export const MobileBar: React.FC = () => {
  const { view } = useRoute();
  const { me } = useBrain();
  const crm = useCrm();
  const [create, setCreate] = useState(false);
  const count = useMemo(() => (crm && me ? sideCount(pendingOf(crm.followUps, me, today())) : null), [crm, me]);
  useEffect(() => {
    if (!create) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setCreate(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [create]);
  return (
    <>
      <nav className="mobile-bar" aria-label="Main">
        <Tab on={view === ""} label="Today" icon={Sun} onClick={() => go("#/app")} />
        <Tab on={view === "todo" || view === "queue"} label="To do" icon={CircleCheck} onClick={() => go("#/app/todo")} n={count} />
        <Tab label="Create" icon={Plus} onClick={() => setCreate(true)} className="mtab-new" />
        <Tab label="Search" icon={Search} onClick={openPalette} />
        <Tab label="Menu" icon={Menu} onClick={openMenu} />
      </nav>
      {create && (
        <div className="sheet-back" onClick={() => setCreate(false)}>
          <div className="sheet" role="dialog" aria-label="Create" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" />
            {CREATE.map((c, i) => (
              <button key={c.t} className={`sheet-item ${i === 0 ? "main" : ""}`} onClick={() => { setCreate(false); c.run(); }}><b>{c.t}</b><span>{c.d}</span></button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
