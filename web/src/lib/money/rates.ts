import { isDate, readable } from "../text/dates";
import { readNumber } from "../tables/parse";

// The official rate of a day, to write an expense in the currency of the company. It is asked only when somebody clicks, to
// https://frankfurter.dev, a free service with the rates that the central banks publish. It gets two currencies and a day,
// and nothing else of the brain.

export const RATES = "https://api.frankfurter.dev";
export type Rate = { rate: number; day: string; who: string };
const WHO = [
  { id: "providers/ecb/", who: "European Central Bank" },
  { id: "", who: "average of several central banks" }, // for the currencies that the first one does not have
];

type Ask = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
const get: Ask = (url) => fetch(url, { signal: AbortSignal.timeout(12_000), credentials: "omit", referrerPolicy: "no-referrer" });
export const rateOf = async (from: string, to: string, day: string, ask: Ask = get): Promise<Rate> => {
  if (![from, to].every((c) => /^[A-Z]{3}$/.test(c)) || from === to) throw new Error("Write the currency first, with its three letters.");
  if (!isDate(day)) throw new Error("Write the day of the payment first.");
  // A day with no rate yet gets the last one there is, and the note says which day it is of.
  for (const when of [`?date=${day}`, ""]) {
    for (const { id, who } of WHO) {
      const r = await ask(`${RATES}/v2/${id}rate/${from.toLowerCase()}/${to.toLowerCase()}${when}`).catch(() => {
        throw new Error("The service of the rates does not answer. Write the amount by hand, or try again in a while.");
      });
      if (!r.ok) {
        if (r.status >= 500 || r.status === 429) throw new Error("The service of the rates has a problem now. Write the amount by hand, or try again in a while.");
        continue;
      }
      const x = (await r.json().catch(() => null)) as { rate?: unknown; date?: unknown } | null;
      if (typeof x?.rate === "number" && x.rate > 0 && typeof x.date === "string" && isDate(x.date)) return { rate: x.rate, day: x.date, who };
    }
  }
  throw new Error(`There is no official rate from ${from} to ${to}. Write the amount by hand, and in the notes where it comes from.`);
};

// The amount with that rate, or null if the first amount cannot be read yet.
export const converted = (amount: string, r: Rate): string | null => {
  const n = readNumber(amount);
  return n.ok && n.value > 0 ? (n.value * r.rate).toFixed(2) : null;
};
const NOTE = /\s*Rate: 1 [A-Z]{3} = [^\n]*? on \d{4}-\d{2}-\d{2}\./g;
export const rateNote = (from: string, to: string, r: Rate) => `Rate: 1 ${from} = ${r.rate} ${to}, ${r.who} on ${r.day}.`;
// The notes say which rate it was. Asking again changes that sentence and leaves the rest.
export const withRate = (notes: string, sentence: string) => [notes.replace(NOTE, "").trim(), sentence].filter(Boolean).join(" ");
export const rateSaid = (from: string, to: string, r: Rate, day: string) =>
  `1 ${from} = ${r.rate} ${to}, ${r.who}, ${readable(r.day, { day: "numeric", month: "long", year: "numeric" })}.${r.day.slice(0, 7) !== day.slice(0, 7) ? " It is the last one there is." : ""} If the bank charged another amount, write that one.`;
