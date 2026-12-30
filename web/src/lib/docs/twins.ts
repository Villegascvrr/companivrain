import type { Crm } from "../crm/crm";
import { slugify } from "./docs";
import type { Row } from "../tables/csv";
import { readLocal, writeLocal } from "../screen/local";

// A document and the same document in another language: x.md and x.fr.md. The one without a language is the original, and
// the only one that is counted and listed. scripts/recordings.py says the same.

const TWIN = /^(.+)\.([a-z]{2})\.md$/;
export const twinOf = (path: string, has: (path: string) => boolean): { original: string; language: string } | null => {
  const m = path.match(TWIN);
  return m && has(`${m[1]}.md`) ? { original: `${m[1]}.md`, language: m[2] } : null;
};
export const twinPath = (path: string, language: string) => path.replace(/\.md$/, `.${language}.md`);
// The original and its translations, seen from any of them.
export const familyOf = (path: string, paths: string[]): { original: string; twins: { path: string; language: string }[] } => {
  const all = new Set(paths);
  const original = twinOf(path, (p) => all.has(p))?.original ?? path;
  const twins = paths.flatMap((p) => {
    const t = twinOf(p, (x) => all.has(x));
    return t?.original === original ? [{ path: p, language: t.language }] : [];
  });
  return { original, twins };
};

export const languageName = (code: string) => {
  if (!/^[a-z]{2,3}$/i.test(code)) return code;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};
export const LANGUAGES = ["en", "es", "fr", "de", "it", "pt", "nl", "pl", "gl", "ca", "eu", "sv", "da", "zh", "ja", "ar"];
// What somebody writes in a cell or a header, "French" or "fr", as the two letters.
export const languageCode = (text: string): string => {
  const t = text.trim().toLowerCase();
  if (/^[a-z]{2}$/.test(t)) return t;
  const long: Record<string, string> = { eng: "en", spa: "es", fra: "fr", fre: "fr", deu: "de", ger: "de", ita: "it", por: "pt", nld: "nl", dut: "nl", pol: "pl", zho: "zh", chi: "zh", cmn: "zh", jpn: "ja", ara: "ar", cat: "ca", eus: "eu", glg: "gl", swe: "sv", dan: "da", nor: "no", fin: "fi", ell: "el", tur: "tr", kor: "ko", rus: "ru", ukr: "uk", ron: "ro", ces: "cs", hun: "hu", hin: "hi" };
  if (long[t]) return long[t];
  return [...LANGUAGES, ...Object.values(long)].find((c) => languageName(c).toLowerCase() === t) ?? (/^[a-z]{3}$/.test(t) ? t : "");
};
// The language somebody wants to be written in: the column `written_in`, a field of the company called language, or what
// `prefers` says, "email, in French".
export const languageOf = (person?: Row): string => {
  const code = languageCode(person?.written_in || person?.language || "");
  if (code) return code;
  const said = person?.prefers?.match(/\bin ([A-Z][a-z]+)\b/)?.[1];
  return said ? languageCode(said) : "";
};
// The same for a call or a meeting: the person, or the first one of that company who has a language.
export const languageWith = (crm: Crm, person_id: string, company_id: string): string =>
  languageOf(crm.people.find((p) => p.person_id === person_id && !!person_id)) || (company_id ? crm.people.filter((p) => p.company_id === company_id).map(languageOf).find(Boolean) ?? "" : "");

// The last language that was read, for every document that has it.
const KEY = "doc-language";
export const readingIn = () => readLocal<string>(KEY, "");
export const readIn = (language: string) => writeLocal(KEY, language);

// Recorded calls: archive/YYYY-MM-DD-transcript-<company>.md
export const TRANSCRIPT = /^archive\/(\d{4}-\d{2}-\d{2})-transcript-(.+)\.md$/;
export type Recorded = { path: string; date: string; company: Row | undefined; name: string; notes: string[]; twins: { path: string; language: string }[] };
// `cites` are the transcripts that each page names. The page of the next meeting names them too, and it is not their notes.
export const recordedCalls = (paths: string[], crm: Crm): Recorded[] => {
  const all = new Set(paths);
  return paths
    .filter((p) => TRANSCRIPT.test(p) && !twinOf(p, (x) => all.has(x)))
    .map((path) => {
      const [, date, slug] = path.match(TRANSCRIPT)!;
      const contact = crm.interactions.find((i) => i.summary.includes(path));
      const company = crm.companies.find((c) => c.company_id === contact?.company_id) ?? crm.companies.find((c) => [c.name, ...c.aliases.split(";")].some((n) => n.trim() && slug.replace(/-\d$/, "") === slugify(n)));
      const said = slug.replace(/-/g, " ");
      return { path, date, company, name: company?.name ?? said.charAt(0).toUpperCase() + said.slice(1), notes: crm.meetings.filter((m) => m.noted && m.cites.includes(path)).map((m) => m.path), twins: familyOf(path, paths).twins };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path));
};
// Every transcript a text names, by its original.
export const citedIn = (text: string) => [...new Set([...text.matchAll(/(\d{4}-\d{2}-\d{2}-transcript-[a-z0-9-]+)(?:\.[a-z]{2})?\.md/g)].map((m) => `archive/${m[1]}.md`))];
