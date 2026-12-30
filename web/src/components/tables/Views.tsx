import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Row } from "../../lib/tables/csv";
import { currentLink } from "../../lib/screen/urlState";
import { opNewView, opRemoveView, useViews } from "../../lib/brain/views";
import { useBrain, useRoute } from "../../store";
import { ask } from "../base/Dialog";
import { toast, toastError } from "../base/Toast";
import { Ico } from "../base/ui";

// "Save view", in the bars with filters: it keeps this screen with its filters in the sidebar.
// With `held` it has no button of its own: the menu of the page opens it.
export const SaveView: React.FC<{ suggestion?: string; held?: { open: boolean; set: (on: boolean) => void } }> = ({ suggestion = "", held }) => {
  const { me, save } = useBrain();
  const [mine, setMine] = useState(false);
  const [open, setOpen] = held ? [held.open, held.set] : [mine, setMine];
  const [name, setName] = useState(suggestion);
  const [onlyMe, setOnlyMe] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (held?.open) setName(suggestion); }, [held?.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await save(opNewView(name, currentLink(), onlyMe ? me : ""), true);
      toast(`"${name.trim()}" is in the sidebar`);
      setOpen(false);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="view-wrap">
      {!held && <button className="small" onClick={() => { setName(suggestion); setOpen(!open); }} title="Keep this screen with its filters in the sidebar">Save view</button>}
      {open && (
        <div className="pop view-pop" onClick={(e) => e.stopPropagation()}>
          <input autoFocus onFocus={(e) => e.target.select()} value={name} placeholder="Name of the view" aria-label="Name of the view" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void keep(); if (e.key === "Escape") setOpen(false); }} />
          <div className="seg small nocap">
            <button className={onlyMe ? "on" : ""} onClick={() => setOnlyMe(true)}>Only me</button>
            <button className={onlyMe ? "" : "on"} onClick={() => setOnlyMe(false)}>Everybody</button>
          </div>
          <button className="primary" disabled={busy || !name.trim()} onClick={() => void keep()}>{busy ? "Saving…" : "Save"}</button>
        </div>
      )}
    </span>
  );
};

// The same screen with the same filters, in whatever order they come.
const same = (link: string) => {
  const [path, query = ""] = link.replace(/^#/, "").split("?");
  return `${path}?${new URLSearchParams([...new URLSearchParams(query)].sort(([a], [b]) => a.localeCompare(b)))}`;
};

export const SideViews: React.FC = () => {
  const { me, save } = useBrain();
  const views = useViews(me);
  useRoute(); // to mark the open one when the address changes
  if (!views.length) return null;
  const now = same(currentLink());
  const remove = async (v: Row) => {
    if (!(await ask(`Remove the view "${v.name}"?${v.owner ? "" : " It also goes for everybody else."}`, "Remove"))) return;
    try {
      await save(opRemoveView(v), true);
      toast(`"${v.name}" removed`);
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <div className="side-favs side-views">
      <div className="side-label">Views</div>
      {views.map((v) => (
        <div key={v.view_id} className={`item view ${now === same(v.link) ? "on" : ""}`}>
          <a href={v.link} title={`${v.name} · ${v.owner ? "only yours" : "for everybody"}`}>{v.name}</a>
          <button className="x" aria-label={`Remove the view ${v.name}`} title="Remove the view" onClick={() => void remove(v)}><Ico i={X} size={14} /></button>
        </div>
      ))}
    </div>
  );
};
