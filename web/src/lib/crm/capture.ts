import type { Row } from "../tables/csv";
import { addDays } from "../text/dates";
import { isOpen, type Kind } from "./followUps";
import { WRITTEN } from "./interactions";
import { addWorkingDays } from "../text/naturalDate";

// What the form "Note a call or message" proposes. It only proposes: everything can be changed before it is saved.

export const isWritten = (channel: string) => WRITTEN.includes(channel);
// Who spoke is known when we talked. In a message it is not, and nobody guesses it.
export const directionFor = (channel: string) => (channel && !isWritten(channel) ? "both" : "");

// What each way of talking can have been. A meeting is always both.
const SAID: Record<"written" | "call", { id: string; t: string }[]> = {
  written: [{ id: "out", t: "We wrote" }, { id: "in", t: "They wrote" }, { id: "both", t: "We wrote to each other" }, { id: "draft", t: "Written, not sent yet" }],
  call: [{ id: "both", t: "We talked" }, { id: "out", t: "We rang, nobody answered" }, { id: "in", t: "They rang and we missed it" }],
};
export const directionsOf = (channel: string) => (isWritten(channel) ? SAID.written : channel === "call" ? SAID.call : []);

export type Next = { what: string; due: string; waiting: boolean };
// After a message of ours, one reminder. After a call that nobody answered, ring again. After talking, only the person
// knows, so it stays empty.
export const proposalFor = (channel: string, direction: string, day: string): Next => {
  if (direction === "out" && channel === "call") return { what: "Ring them again", due: addWorkingDays(day, 1), waiting: false };
  if (direction === "out") return { what: "Remind them once if there is no answer", due: addWorkingDays(day, 3), waiting: true };
  if (direction === "in" && channel === "call") return { what: "Ring them back", due: day, waiting: false };
  return { what: "", due: addWorkingDays(day, 1), waiting: false };
};
export const IDEAS: Record<string, string[]> = {
  in: ["Answer them"],
  both: ["Send them what we agreed", "Send a quote", "Call them again"],
};

const RING = /\b(call|ring|phone|talk|speak)\b/i;
const WRITE = /\b(send|write|answer|reply|email|message|remind|tell)\b/i;
const MEET = /\b(meet|meeting|visit|demo|show)\b/i;
const MONEY = /\b(quote|price|invoice|offer|proposal|contract|payment|discount)\b/i;
// The kind of a follow-up, from what it says.
export const kindFor = (what: string, channel: string): Kind =>
  MONEY.test(what) ? "deal" : MEET.test(what) ? "meeting" : RING.test(what) ? "call" : WRITE.test(what) || isWritten(channel) ? "email" : "call";

const SOON = 3;
// Is this open follow-up done with what has just happened? An answer closes what was waiting for one. A call closes what
// asked to call, and a message what asked to write. What is for later than a few days is another conversation.
export const answers = (f: Row, channel: string, direction: string, day: string): boolean => {
  if (!isOpen(f) || !channel || !direction || direction === "draft" || f.due > addDays(day, SOON)) return false;
  if (f.status === "waiting") return direction !== "out";
  if (direction === "in") return false;
  if (isWritten(channel)) return WRITE.test(f.what);
  if (channel === "call") return direction === "both" && (RING.test(f.what) || f.kind === "call");
  return MEET.test(f.what) || f.kind === "meeting" || RING.test(f.what);
};

// How a deal is left. The stage stays: the form proposes the next one, and a person says so.
export const dealAfter = (direction: string, next: Next | null, day: string): Row => {
  const waiting = next ? next.waiting : direction === "out";
  const step: Row = next ? { next_step: next.what, next_date: next.due } : waiting ? { next_step: "Remind them if there is no answer", next_date: addDays(day, 3) } : {};
  return { their_move: waiting ? "them" : "us", ...step };
};
