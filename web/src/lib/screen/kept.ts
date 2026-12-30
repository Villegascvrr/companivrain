import { useEffect, useRef, useState } from "react";
import { readLocal, writeLocal } from "./local";

// What somebody has typed in a form that is not saved yet. It is kept in this browser for three days, so closing the form,
// going back or reloading loses nothing. Whoever saves the form calls `forget`.
type Kept<T> = { v: T; t: number };
const DAYS = 3;

export const useKept = <T,>(key: string | null, initial: T): { value: T; set: React.Dispatch<React.SetStateAction<T>>; forget: () => void; recovered: boolean; restart: () => void } => {
  const name = `kept-${key}`;
  const [first] = useState(initial);
  const [was] = useState(() => {
    const k = key ? readLocal<Kept<T> | null>(name, null) : null;
    return k && Date.now() - k.t < DAYS * 86_400_000 ? k.v : null;
  });
  const [value, set] = useState<T>(was ?? initial);
  const [recovered, setRecovered] = useState(was !== null);
  const over = useRef(false);
  useEffect(() => {
    if (!key || over.current) return;
    if (JSON.stringify(value) !== JSON.stringify(first)) writeLocal(name, { v: value, t: Date.now() } satisfies Kept<T>);
    else if (readLocal(name, null)) writeLocal(name, null);
  }, [key, name, value, first]);
  const forget = () => {
    over.current = true;
    if (key) writeLocal(name, null);
  };
  return { value, set, forget, recovered, restart: () => { set(first); setRecovered(false); } };
};
