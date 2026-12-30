import React, { useEffect, useRef, useState } from "react";
import { readLocal, writeLocal } from "../../lib/screen/local";

// What is typed in a form stays in this browser until it is saved, so Escape, a click outside, a change of page or a failed
// network lose nothing. Only what was changed is kept, and it is put on top of what the form starts with.
//
//   const [v, setV, kept] = useKeptDraft("follow-up", { what: "", due: today() });
//   <KeptNotice kept={kept} />        tells that it is back, with "Start again"
//   kept.clear();                     when it has been saved
//
// The key says which form it is, and of what: "follow-up F0012", "expense". With null, nothing is kept.

export const DAYS = 7;
export type Kept = { t: number; changes: Record<string, unknown> };
const nameOf = (key: string) => `kept-${key}`;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const changesOf = <T extends object>(start: T, now: T): Partial<T> => Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v ?? "", start[k as keyof T] ?? ""))) as Partial<T>;
export const readKept = <T extends object>(key: string, now = Date.now()): Partial<T> | null => {
  const k = readLocal<Kept | null>(nameOf(key), null);
  return k && now - k.t < DAYS * 86_400_000 && Object.keys(k.changes).length ? (k.changes as Partial<T>) : null;
};
export const forgetKept = (key: string) => void (readLocal(nameOf(key), null) !== null && writeLocal(nameOf(key), null));

export type KeptDraft = { recovered: boolean; dirty: boolean; clear: () => void; restart: () => void };
export const useKeptDraft = <T extends object>(key: string | null, start: T): [T, React.Dispatch<React.SetStateAction<T>>, KeptDraft] => {
  const [first] = useState(start);
  const [found] = useState(() => (key ? readKept<T>(key) : null));
  const [v, setV] = useState<T>(() => ({ ...first, ...found }));
  const [recovered, setRecovered] = useState(!!found);
  const done = useRef(false);
  const latest = useRef(v);
  latest.current = v;
  const changes = changesOf(first, v);
  const dirty = Object.keys(changes).length > 0;
  const text = JSON.stringify(changes);
  useEffect(() => {
    if (!key || done.current) return;
    if (dirty) writeLocal(nameOf(key), { t: Date.now(), changes: changesOf(first, latest.current) } satisfies Kept);
    else forgetKept(key);
  }, [key, text]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV, {
    recovered,
    dirty,
    clear: () => {
      done.current = true;
      if (key) forgetKept(key);
      setRecovered(false);
    },
    restart: () => {
      setV(first);
      setRecovered(false);
    },
  }];
};

export const KeptNotice: React.FC<{ kept: KeptDraft }> = ({ kept }) =>
  kept.recovered
    ? React.createElement("div", { className: "notice small" }, "This is what you wrote the last time and did not save. ", React.createElement("button", { type: "button", className: "link small", onClick: kept.restart }, "Start again"))
    : null;
