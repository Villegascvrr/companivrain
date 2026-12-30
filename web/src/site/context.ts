// What the hook .claude/hooks/context.py would find for a message. Same rules, so that the page does not promise more than
// the hook gives. web/tests compares both.
import { stop_words } from "../../../scripts/data/phrases.json";
import type { Row } from "./repo";

export const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
/** The letters that do not come apart into a letter and an accent, for a name of a file. */
const WHOLE: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", đ: "d", ð: "d", þ: "th", ł: "l", ħ: "h", ı: "i" };
export const ascii = (s: string) => plain(s).replace(/[øæœßđðþłħı]/g, (x) => WHOLE[x]);
const tokens = (s: string): string[] => plain(s).match(/[\p{L}\p{N}]+/gu) ?? [];
// The little words of every language, the same as in scripts/phrases.py.
const COMMON = new Set(Object.values(stop_words).flatMap(tokens));
const words = (s: string) =>
  tokens(s)
    .filter((w) => w.length > 2 && !COMMON.has(w))
    .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));

const phrase = (s: string) => ` ${tokens(s).join(" ")} `;
const names = (r: Row) => [r.name, ...r.aliases.split(";").filter(Boolean)];

export type Named = { companies: Row[]; people: Row[]; doubts: [string, Row[]][] };

export function named(message: string, companyRows: Row[], peopleRows: Row[]): Named {
  const text = phrase(message);
  const has = (s: string) => tokens(s).length > 0 && text.includes(phrase(s));
  const companies = companyRows.filter((c) => names(c).some(has) || has(c.company_id));
  const exact = peopleRows.filter((p) => has(p.name) || has(p.person_id));
  const loose = new Map<string, Row[]>();
  for (const p of peopleRows)
    for (const key of new Set([...names(p).slice(1).map(plain), tokens(p.name)[0]])) if (key && has(key)) loose.set(key, [...(loose.get(key) ?? []), p]);
  const people = [...exact];
  const doubts: Named["doubts"] = [];
  for (const [key, who] of loose) {
    if (who.some((p) => exact.includes(p))) continue;
    const near = who.filter((p) => companies.some((c) => c.company_id === p.company_id));
    if (who.length === 1 || near.length === 1) people.push(...(near.length ? near : who).filter((p) => !people.includes(p)));
    else doubts.push([key, who]);
  }
  for (const p of people) {
    const c = companyRows.find((x) => x.company_id === p.company_id);
    if (c && !companies.includes(c)) companies.push(c);
  }
  return { companies, people, doubts };
}

export type Doc = { path: string; title: string; status: string; body: string };
export type Hit = Doc & { score: number; words: string[] };
type Counted = { doc: Doc; count: Map<string, number>; size: number };
let shelf: { docs: Doc[]; counted: Counted[] } | null = null;

// BM25, the title counted three times.
export function ranked(message: string, docs: Doc[]): Hit[] {
  if (shelf?.docs !== docs) {
    // the texts of a campaign and the page of the morning are not things we know
    const counted = docs.filter((d) => !d.path.includes("/messages/") && d.path !== "notes/morning.md").map((doc) => {
      const all = words(doc.title.repeat(3) + " " + doc.body);
      const count = new Map<string, number>();
      for (const w of all) count.set(w, (count.get(w) ?? 0) + 1);
      return { doc, count, size: all.length };
    });
    shelf = { docs, counted };
  }
  const { counted } = shelf;
  const average = counted.reduce((n, x) => n + x.size, 0) / Math.max(1, counted.length);
  const query = [...new Set(words(message))];
  const hits = counted.flatMap(({ doc, count, size }) => {
    const found = query
      .filter((w) => count.has(w))
      .map((w): [number, string] => {
        const having = counted.filter((x) => x.count.has(w)).length;
        const rare = Math.log(1 + (counted.length - having + 0.5) / (having + 0.5));
        const n = count.get(w)!;
        return [(rare * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * size) / average)), w];
      })
      .sort((a, b) => b[0] - a[0]);
    return found.length ? [{ ...doc, score: found.reduce((n, f) => n + f[0], 0), words: found.slice(0, 5).map((f) => f[1]) }] : [];
  });
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, 6).filter((h) => h.score > hits[0].score * 0.35);
}
