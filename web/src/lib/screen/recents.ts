import { readLocal, writeLocal } from "./local";

// The last companies and documents opened, in this browser. The palette shows them before anybody types.
export type Recent = { href: string; title: string; kind: string; t: number };
const NONE: Recent[] = [];
export const readRecents = () => readLocal<Recent[]>("recents", NONE);
export const noteRecent = (r: Omit<Recent, "t">) => {
  if (r.title) writeLocal("recents", [{ ...r, t: Date.now() }, ...readRecents().filter((x) => x.href !== r.href)].slice(0, 15));
};
