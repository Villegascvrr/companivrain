import { useSyncExternalStore } from "react";

// What of the brain could not be read, by its file and with the reason. A file that is there and cannot be read is never taken
// for an empty one: what needs it waits, and components/base/Unread.tsx says why. `damaged` is what is written wrong in the
// repository, which does not go away by asking again.
export type Trouble = { path: string; why: string; damaged: boolean };
const found = new Map<string, Trouble>();
let shown: Trouble[] = [];
const listeners = new Set<() => void>();
const tell = () => {
  shown = [...found.values()].sort((a, b) => Number(b.damaged) - Number(a.damaged));
  listeners.forEach((f) => f());
};
export const troubleWith = (path: string, why: string, damaged = false) => {
  const was = found.get(path);
  if (was?.why === why && was.damaged === damaged) return;
  found.set(path, { path, why, damaged });
  tell();
};
// It has arrived. If what was wrong is what it says, that is for whoever understands it to say.
export const readWell = (path: string, understood = false) => {
  const was = found.get(path);
  if (was && (understood || !was.damaged) && found.delete(path)) tell();
};
export const forgetTrouble = () => {
  if (found.size) found.clear(), tell();
};
export const troubles = () => shown;
export const useTrouble = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), troubles);

// How long until something that could not be read is asked for again.
const RETRY_MS = [5_000, 15_000, 45_000, 120_000];
export const nextTry = (attempt: number) => RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)];
// Somebody does not want to wait.
const now = new Set<() => void>();
export const onTryNow = (f: () => void) => (now.add(f), () => void now.delete(f));
export const tryNow = () => [...now].forEach((f) => f());
