import React, { useRef } from "react";
import { useFocusTrap } from "./useFocusTrap";

// The side panel. It closes with Escape or by clicking outside, keeps the keyboard inside while it is open, and gives the
// focus back when it closes.
export const Drawer: React.FC<{ onClose: () => void; className?: string; label: string; children: React.ReactNode }> = ({ onClose, className, label, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // A click that starts inside and ends outside, as when a text is selected, does not close it.
  const from = useRef<EventTarget | null>(null);
  useFocusTrap(ref, () => close.current());
  return (
    <div className="drawer-back" onMouseDown={(e) => (from.current = e.target)} onClick={(e) => e.target === e.currentTarget && from.current === e.currentTarget && onClose()}>
      <div ref={ref} className={`drawer ${className ?? ""}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
};
export const DrawerHead: React.FC<{ children: React.ReactNode; onClose: () => void }> = ({ children, onClose }) => (
  <div className="drawer-head">
    <b>{children}</b>
    <button className="link" onClick={onClose}>Close</button>
  </div>
);
