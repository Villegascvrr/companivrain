import React, { useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Ico } from "./ui";
import { useFocusTrap } from "./useFocusTrap";

// A menu of actions that opens beside what it is about. The arrows go through it, a letter goes to the action that starts
// with it, and Escape closes it and leaves the focus where it was.
export type Action = { t: string; i?: LucideIcon; keys?: string; on?: boolean; bad?: boolean; off?: string; run: () => void };
export type Entry = Action | { title: string } | "-";
type Place = { left: number; right: number; top: number; bottom: number };
const isAction = (e: Entry): e is Action => typeof e !== "string" && "run" in e;

export const Menu: React.FC<{ at: Place; label: string; items: Entry[]; onClose: () => void; side?: "left" | "right" }> = ({ at, label, items, onClose, side = "left" }) => {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({ opacity: 0 }); // not visibility: what is hidden cannot take the focus
  useLayoutEffect(() => {
    const el = box.current!;
    const { offsetWidth: w, offsetHeight: h } = el;
    const below = at.bottom + 4 + h <= window.innerHeight - 8;
    setPos({
      left: Math.max(8, Math.min(side === "right" ? at.right - w : at.left, window.innerWidth - w - 8)),
      top: Math.max(8, below ? at.bottom + 4 : Math.min(at.top - h - 4, window.innerHeight - h - 8)),
    });
  }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusTrap(box, onClose);
  const buttons = () => [...box.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const key = (e: React.KeyboardEvent) => {
    const all = buttons();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      e.key === "ArrowDown" ? all[(i + 1) % all.length]
      : e.key === "ArrowUp" ? all[(i <= 0 ? all.length : i) - 1]
      : e.key === "Home" ? all[0]
      : e.key === "End" ? all[all.length - 1]
      : e.key.length === 1 && !e.ctrlKey && !e.metaKey && e.key !== " " ? [...all.slice(i + 1), ...all.slice(0, i + 1)].find((b) => b.innerText.trim().toLowerCase().startsWith(e.key.toLowerCase()))
      : undefined;
    if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  return (
    <>
      <div className="menu-back" onMouseDown={(e) => { e.preventDefault(); onClose(); }} />
      <div ref={box} className="menu" role="menu" aria-label={label} tabIndex={-1} style={pos} onKeyDown={key}>
        {items.map((e, k) =>
          e === "-" ? <hr key={k} />
          : !isAction(e) ? <div key={k} className="menu-label" role="presentation">{e.title}</div>
          : (
            <button key={k} type="button" role={e.on === undefined ? "menuitem" : "menuitemradio"} aria-checked={e.on} className={`${e.on ? "on" : ""} ${e.bad ? "bad" : ""}`} disabled={!!e.off} title={e.off} onClick={() => { onClose(); e.run(); }}>
              {e.i && <Ico i={e.i} size={15} />}<span>{e.t}</span>{e.keys && <kbd>{e.keys}</kbd>}
            </button>
          ),
        )}
      </div>
    </>
  );
};

// A button that opens one.
export const MenuButton: React.FC<{ label: string; items: () => Entry[]; className?: string; children: React.ReactNode; side?: "left" | "right" }> = ({ label, items, className, children, side }) => {
  const [open, setOpen] = useState<{ at: DOMRect; items: Entry[] } | null>(null);
  return (
    <>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={!!open} aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={(e) => setOpen({ at: e.currentTarget.getBoundingClientRect(), items: items() })}>{children}</button>
      {open && <Menu at={open.at} label={label} items={open.items} side={side} onClose={() => setOpen(null)} />}
    </>
  );
};
