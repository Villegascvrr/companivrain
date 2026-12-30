import data from "./sessions.json";

// The conversations of "Watch it work". The front page needs their words and not what plays them.
export type Diff = { path: string; lines: string[]; header?: string[] };
export type Step = {
  k: "user" | "say" | "hook" | "read" | "run" | "write" | "save" | "deny";
  who?: string; text?: string; title?: string; note?: string; cmd?: string; out?: string;
  reads?: string[]; writes?: string[]; diffs?: Diff[];
};
export type Session = { id: string; title: string; about: string; notice: string; steps: Step[] };
export const sessions = data as Session[];
