import React, { useEffect, useState } from "react";

// Short messages with "Undo". Things are done at once and can be taken back, instead of asking first.
const CLEAR = "brain-toast-clear";
// When something is taken back somewhere else, the "Undo" of the messages that are still there is no longer right.
export const clearToasts = () => void window.dispatchEvent(new Event(CLEAR));
type T = { id: number; msg: string; undo?: () => void; error: boolean };
const EVENT = "brain-toast";
let seq = 0;

export const toast = (msg: string, undo?: () => void, error = false) => void window.dispatchEvent(new CustomEvent<T>(EVENT, { detail: { id: ++seq, msg, undo, error } }));
export const toastError = (e: unknown) => toast(e instanceof Error ? e.message : String(e), undefined, true);

export const Toaster: React.FC = () => {
  const [items, setItems] = useState<T[]>([]);
  const remove = (id: number) => setItems((s) => s.filter((x) => x.id !== id));
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<T>).detail;
      setItems((s) => [...s.slice(-2), t]);
      setTimeout(() => remove(t.id), t.undo ? 7000 : 4000);
    };
    const clear = () => setItems([]);
    window.addEventListener(EVENT, on);
    window.addEventListener(CLEAR, clear);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener(CLEAR, clear);
    };
  }, []);
  return (
    <div className="toaster" role="status">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.error ? "bad" : ""}`}>
          <span>{t.msg}</span>
          {t.undo && <button className="link" onClick={() => { t.undo!(); remove(t.id); }}>Undo</button>}
        </div>
      ))}
    </div>
  );
};
