import { useSyncExternalStore } from "react";

// Small things that only matter in this browser. Other pages can live on the same address (github.io,
// a site of the company), so everything of the app starts with its name, and leaving removes that and nothing else. What belongs
// to a brain has its name in the key, so a form that was half written in one does not open in another.
export const PREFIX = "companivrain-";
const cache = new Map<string, { raw: string | null; value: unknown }>();
const listeners = new Set<() => void>();

// How the screen is laid out. It is the same for every brain. The drafts of documents say in their own key which brain they are of.
const SHARED = /^(sidebar-folded|pinned-folded|meeting-width|example-band-closed|tour|start-here|drafts)$/;
// What somebody has typed. It outlives the tab, whatever happens to the session.
const WORK = /^(drafts|capture-drafts|rescued|kept-|routine-draft-|marks-|meeting-noted-)/;
// The brain that is open, and whether this browser is one that remembers it. If not, only what was typed is left after the tab.
let place = "";
let remembers = true;
let shut = false;

export const nameOf = (key: string) => PREFIX + (place && !SHARED.test(key) ? `${place}:` : "") + key;
const boxOf = (key: string) => (remembers || WORK.test(key) ? localStorage : sessionStorage);

export const setPlace = (repo: string, remember = true) => {
  place = repo.toLowerCase();
  remembers = remember;
  shut = false;
  cache.clear();
  if (!place || remember) return;
  try {
    const own = `${PREFIX}${place}:`;
    for (const k of Object.keys(localStorage)) if (k.startsWith(own) && !WORK.test(k.slice(own.length))) localStorage.removeItem(k);
  } catch {
    /* no storage */
  }
};

export const readLocal = <T,>(key: string, initial: T): T => {
  const name = nameOf(key);
  let raw: string | null = null;
  try {
    raw = boxOf(key).getItem(name);
  } catch {
    return (cache.get(name)?.value as T) ?? initial;
  }
  const hit = cache.get(name);
  if (hit && hit.raw === raw && raw !== null) return hit.value as T;
  if (raw === null) return initial;
  try {
    const value = JSON.parse(raw) as T;
    cache.set(name, { raw, value });
    return value;
  } catch {
    return initial;
  }
};
export const writeLocal = (key: string, value: unknown) => {
  if (shut) return;
  const name = nameOf(key);
  const raw = JSON.stringify(value);
  cache.set(name, { raw, value });
  try {
    boxOf(key).setItem(name, raw);
  } catch {
    /* no storage: it lasts as long as the page */
  }
  listeners.forEach((f) => f());
};
// Leaving: everything of this brain, but for what is said. The screens that are closing at that moment write nothing more.
export const clearLocal = (keep: string[] = []) => {
  shut = true;
  cache.clear();
  try {
    const own = place ? `${PREFIX}${place}:` : PREFIX;
    for (const box of [localStorage, sessionStorage]) for (const k of Object.keys(box)) if (k.startsWith(own) && !keep.includes(k.slice(own.length))) box.removeItem(k);
    const drafts = JSON.parse(localStorage.getItem(`${PREFIX}drafts`) ?? "{}") as Record<string, unknown>;
    const others = Object.entries(drafts).filter(([k]) => !k.toLowerCase().startsWith(`${place || "example"}:`));
    if (others.length) localStorage.setItem(`${PREFIX}drafts`, JSON.stringify(Object.fromEntries(others)));
    else localStorage.removeItem(`${PREFIX}drafts`);
  } catch {
    /* no storage */
  }
  listeners.forEach((f) => f());
};
// How many things are half written in this brain: documents, forms and notes.
export const typedCount = (): number => {
  let n = 0;
  try {
    const own = `${PREFIX}${place ? `${place}:` : ""}`;
    n += Object.keys(readLocal<Record<string, unknown>>("drafts", {})).filter((k) => k.toLowerCase().startsWith(`${place || "example"}:`)).length;
    for (const k of Object.keys(localStorage)) {
      const key = k.startsWith(own) ? k.slice(own.length) : "";
      if (/^(kept-|routine-draft-)/.test(key) && localStorage.getItem(k) !== "null") n++;
    }
    n += Object.keys(readLocal<Record<string, unknown>>("capture-drafts", {})).length;
  } catch {
    /* no storage */
  }
  return n;
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", f);
  };
};
// `initial` has to be the same object every time.
export const useLocal = <T,>(key: string, initial: T): [T, (v: T) => void] => [useSyncExternalStore(subscribe, () => readLocal(key, initial)), (v) => writeLocal(key, v)];
