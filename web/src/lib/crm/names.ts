import type { Row } from "../tables/csv";

// How a company or a person is shown and recognised in a text.

const letters = (n: string) => n.replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
export const initials = (n: string) => letters(n.replace(/\([^)]*\)?/g, " ")) || letters(n) || "·";

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
// The letters of any alphabet, or every name in Greek would be the same one. As tokens() in scripts/common.py.
export const tokens = (s: string): string[] => plain(s).match(/[\p{L}\p{N}]+/gu) ?? [];
export const aliasesOf = (r: Row) => [r.name, ...(r.aliases ?? "").split(";")].map((a) => a.trim()).filter(Boolean);
// Does a text name one of these? By whole words, with neither accents nor capitals.
export const spaced = (text: string) => ` ${tokens(text).join(" ")} `;
export const namesAny = (text: string, names: string[]) => {
  const t = spaced(text);
  return names.some((n) => tokens(n).length > 0 && t.includes(spaced(n)));
};

// Companies that could be the same one: the same name without accents, spaces or signs.
export const sameName = (companies: Row[], name: string) => {
  const key = tokens(name).join("");
  return key ? companies.filter((c) => aliasesOf(c).some((a) => tokens(a).join("") === key)) : [];
};
// Whoever types the whole name of one company has said which one it is. If two are called the same, they have to choose.
export const exactly = (companies: Row[], name: string): Row | undefined => {
  const same = sameName(companies, name);
  return same.length === 1 ? same[0] : undefined;
};
