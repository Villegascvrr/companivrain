import { noAccents } from "../docs/docs";

// What somebody means when they type in a search: the words that matter, in any of their forms. "What did we decide about
// discounts" looks for "decide" and "discount", and finds "decision" and "discounts" too.

const FILLER = new Set(
  "a an the of to for in on at by as is are was were be been do does did we i you he she they it us me my our your his her their them what which who whom when where why how can could should would will with and or from that this these those there have has had about any some please show find open tell give want need get let see look go say said into than then so if not no".split(" "),
);
// Words that people use for the same thing here.
const SAME = [
  ["decide", "decided", "decision", "agreed on"],
  ["note", "log", "record", "register", "write down"],
  ["call", "ring", "rang", "phone"],
  ["customer", "client", "company"],
  ["email", "mail"],
  ["price", "pricing"],
  ["expense", "receipt", "cost"],
  ["task", "to do", "todo", "reminder", "follow-up", "followup"],
];

const stem = (w: string) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);

// Each term with the forms that count as it.
export type Term = string[];
export const termsOf = (q: string): Term[] => {
  const all = noAccents(q).split(/[^\p{L}\p{N}@.%€-]+/u).map((w) => w.replace(/^[.-]+|[.-]+$/g, "")).filter(Boolean);
  const long = all.filter((w) => w.length > 1);
  const kept = long.filter((w) => !FILLER.has(w));
  return [...new Set((kept.length ? kept : long).map(stem))].map((w) => [...new Set([w, ...(SAME.find((g) => g.includes(w)) ?? [])])].flatMap((x) => (/[^aeiou]y$/.test(x) ? [x, `${x.slice(0, -1)}ies`] : [x])));
};
// What it is about, without the words that only ask for a decision.
export const topicOf = (terms: Term[]) => {
  const topic = terms.filter((t) => !t.includes("decision"));
  return topic.length ? topic : terms;
};
export const has = (text: string, t: Term) => t.some((w) => text.includes(w));
export const matched = (text: string, terms: Term[]) => terms.filter((t) => has(text, t)).length;

// The ones with every word, or the closest there is. "Uxia discounts" with nothing that has both gives what has one.
export const closest = <T extends { hits: number }>(rows: T[]): T[] => {
  const best = rows.reduce((m, r) => Math.max(m, r.hits), 0);
  return best ? rows.filter((r) => r.hits === best) : [];
};

// The pieces of a text, to mark the words that were found.
export const pieces = (text: string, terms: Term[]): { t: string; on: boolean }[] => {
  const plain = noAccents(text);
  // An accent that takes a letter of its own would move the marks, so such a text goes without them.
  if (plain.length !== text.length || !terms.length) return [{ t: text, on: false }];
  const out: { t: string; on: boolean }[] = [];
  let at = 0;
  while (at < text.length) {
    let next = -1;
    let len = 0;
    for (const w of terms.flat()) {
      const i = plain.indexOf(w, at);
      if (i >= 0 && (next < 0 || i < next || (i === next && w.length > len))) [next, len] = [i, w.length];
    }
    if (next < 0) break;
    if (next > at) out.push({ t: text.slice(at, next), on: false });
    // Up to the end of the word, so that "discounts" is not marked in half.
    while (/\p{L}/u.test(text[next + len] ?? "")) len++;
    out.push({ t: text.slice(next, next + len), on: true });
    at = next + len;
  }
  if (at < text.length) out.push({ t: text.slice(at), on: false });
  return out;
};
// A piece of a long text around the first word that was found, cut at spaces.
export const around = (text: string, terms: Term[], max = 240): string => {
  const plain = noAccents(text);
  const found = terms.flat().map((w) => plain.indexOf(w)).filter((i) => i >= 0);
  const first = found.length ? Math.min(...found) : 0;
  const from = first > 80 ? text.indexOf(" ", first - 80) + 1 : 0;
  const cut = from + max < text.length ? text.lastIndexOf(" ", from + max) : text.length;
  return `${from ? "…" : ""}${text.slice(from, cut > from ? cut : from + max).trim()}${cut < text.length ? "…" : ""}`;
};
