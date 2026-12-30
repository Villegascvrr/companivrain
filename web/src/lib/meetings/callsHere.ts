import { useSyncExternalStore } from "react";
import { clear, createStore, keys } from "idb-keyval";

// What recording leaves in this browser, and how it goes away: the recordings that nobody has saved yet, and the key of the
// person to turn them into text. This part loads with the app, because leaving has to erase both. The recorder loads apart.

export const takes = typeof indexedDB === "undefined" ? null : createStore("brain-recordings", "takes");

// ---- The key. Like the GitHub token: only this tab, unless they ask to remember it.
const KEY = "brain-transcription-key";
export type Key = { key: string; remember: boolean };
export const readKey = (): Key | null => {
  try {
    const here = sessionStorage.getItem(KEY);
    const kept = localStorage.getItem(KEY);
    return here ? { key: here, remember: false } : kept ? { key: kept, remember: true } : null;
  } catch {
    return null;
  }
};
export const storeKey = (k: Key | null) => {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
    if (k) (k.remember ? localStorage : sessionStorage).setItem(KEY, k.key);
  } catch {
    /* no storage: it has to be written again */
  }
};

// 02:07, or 1:02:07.
const pad = (n: number) => String(n).padStart(2, "0");
export const clock = (seconds: number) => {
  const t = Math.max(0, Math.floor(seconds + 0.5));
  return `${t >= 3600 ? `${Math.floor(t / 3600)}:` : ""}${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
};

// ---- What is being recorded now. The notice of the recording and the page read the same thing.
export type Live = { id: string; about: string; meeting: string; seconds: number; paused: boolean; mic: number; call: number | null; warning: string | null; stop: () => Promise<void> };
let live: Live | null = null;
const listeners = new Set<() => void>();
export const setLive = (next: Live | null) => {
  live = next;
  listeners.forEach((f) => f());
};
export const getLive = () => live;
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useLive = () => useSyncExternalStore(subscribe, getLive);

// How many recordings are only here.
export const unsavedTakes = async (): Promise<number> => {
  if (!takes) return 0;
  const all = await keys<string>(takes).catch(() => [] as string[]);
  return all.filter((k) => k.endsWith("/about")).length;
};
export const forgetCalls = async (keepTakes = false) => {
  await live?.stop().catch(() => undefined);
  setLive(null);
  storeKey(null);
  if (takes && !keepTakes) await clear(takes).catch(() => undefined);
};
