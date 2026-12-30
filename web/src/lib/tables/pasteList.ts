import Papa from "papaparse";
import type { Crm } from "../crm/crm";
import { FITS } from "./columns";
import { noAccents } from "../docs/docs";
import { sameName, tokens } from "../crm/names";
import { addWho } from "../crm/newcomers";
import type { Op } from "../github/saver";
import { COMPANIES, PEOPLE } from "./tables";

// A list of customers pasted from a spreadsheet, or a CSV. It guesses what each column is, says which rows are new and
// which ones are here already, and gives the change that adds them, all in one save.

export const TARGETS = [
  { id: "", t: "Leave it out", as: [] as string[] },
  { id: "name", t: "Company", as: ["company", "name", "company name", "customer", "client", "account", "organisation", "organization", "business", "empresa", "nombre"] },
  { id: "type", t: "Type", as: ["type", "kind", "category", "sector", "industry"] },
  { id: "country", t: "Country", as: ["country", "pais"] },
  { id: "region", t: "Region or city", as: ["region", "city", "town", "state", "province", "area", "ciudad", "location"] },
  { id: "size", t: "Size", as: ["size", "employees", "people"] },
  { id: "fit", t: "Fit (A, B or C)", as: ["fit", "tier", "priority", "score"] },
  { id: "source", t: "Where it comes from", as: ["source", "origin", "lead source"] },
  { id: "notes", t: "Notes", as: ["notes", "note", "comments", "comment", "description", "remarks"] },
  { id: "person", t: "Person", as: ["person", "contact", "contact name", "contact person", "full name", "first name", "contacto"] },
  { id: "role", t: "What the person does", as: ["role", "position", "job title", "title", "job"] },
  { id: "email", t: "Email", as: ["email", "e mail", "mail", "email address", "correo"] },
  { id: "phone", t: "Phone", as: ["phone", "telephone", "mobile", "tel", "phone number", "telefono"] },
] as const;
export type Target = (typeof TARGETS)[number]["id"];
const EMAIL = /^\S+@\S+\.\S+$/;
const PHONE = /^\+?[\d\s().-]{7,}$/;
const bare = (s: string) => noAccents(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const targetOf = (heading: string): Target => TARGETS.find((t) => t.id && (t.as as readonly string[]).includes(bare(heading)))?.id ?? "";

export type Sheet = { header: string[] | null; rows: string[][]; map: Target[] };
export const readSheet = (text: string): Sheet | null => {
  // Cells copied from a spreadsheet come with tabs.
  const { data } = Papa.parse<string[]>(text.trim(), { skipEmptyLines: "greedy", delimiter: text.includes("\t") ? "\t" : "", delimitersToGuess: [",", ";", "|"] });
  const all = data.map((r) => r.map((c) => c.trim()));
  const wide = all.reduce((m, r) => Math.max(m, r.length), 0);
  if (!all.length) return null;
  const known = all[0].filter((c) => targetOf(c)).length;
  const header = all.length > 1 && known > 0 && known >= all[0].filter(Boolean).length / 3 && !all[0].some((c) => EMAIL.test(c)) ? all[0] : null;
  const rows = (header ? all.slice(1) : all).map((r) => Array.from({ length: wide }, (_, i) => r[i] ?? ""));
  const used = new Set<Target>();
  const map = Array.from({ length: wide }, (_, i): Target => {
    const cells = rows.map((r) => r[i]).filter(Boolean);
    const most = (re: RegExp) => cells.length > 0 && cells.filter((c) => re.test(c)).length > cells.length / 2;
    const guess = (header && targetOf(header[i] ?? "")) || (most(EMAIL) ? "email" : most(PHONE) ? "phone" : "");
    if (!guess || used.has(guess)) return "";
    used.add(guess);
    return guess;
  });
  // Without a column for the company, the first one that nobody has claimed is the name.
  if (!used.has("name")) {
    const at = map.findIndex((t, i) => !t && rows.some((r) => r[i]));
    if (at >= 0) map[at] = "name";
  }
  return { header, rows, map };
};

export type State = "new" | "person" | "repeated" | "here" | "empty";
export type Planned = { state: State; name: string; person: string; id: string; company: Record<string, string>; who: Record<string, string> };
export const planOf = (sheet: Sheet, crm: Crm, day: string): Planned[] => {
  const seen = new Map<string, Set<string>>(); // the companies of the list itself, with their people
  return sheet.rows.map((r) => {
    const v: Record<string, string> = {};
    sheet.map.forEach((t, i) => t && (v[t] = r[i].replace(/\s+/g, " ").trim()));
    const name = v.name ?? "";
    const fit = (v.fit ?? "").toUpperCase();
    const notes = [v.notes, v.fit && !FITS.includes(fit) ? `Fit in the list: ${v.fit}` : ""].filter(Boolean).join(". ");
    const company = { name, type: v.type ?? "", country: v.country ?? "", region: v.region ?? "", size: v.size ?? "", fit: FITS.includes(fit) ? fit : "", source: v.source || `Pasted list, ${day}`, notes };
    // Somebody with an address and no name is called by the address.
    const person = v.person || (v.email ? v.email.split("@")[0] : v.phone && v.role ? v.role : "");
    const who = { name: person, role: v.role ?? "", email: v.email ?? "", phone: v.phone ?? "" };
    if (!name) return { state: "empty", name, person, id: "", company, who };
    const key = tokens(name).join("");
    const same = sameName(crm.companies, name)[0];
    const id = same?.company_id ?? "";
    const mark = tokens(person).join("");
    const before = seen.get(key);
    const known = !person || before?.has(mark) || (!!id && crm.people.some((p) => p.company_id === id && (tokens(p.name).join("") === mark || (!!v.email && p.email.toLowerCase() === v.email.toLowerCase()))));
    seen.set(key, (before ?? new Set()).add(mark));
    const state: State = !known ? (id || before ? "person" : "new") : id ? "here" : before ? "repeated" : "new";
    return { state, name, person, id, company, who };
  });
};

export const opsOfList = (plan: Planned[]): { ops: Op[]; undo: Op[]; companies: number; people: number } => {
  const rows = plan.filter((p) => p.state === "new" || p.state === "person").map((p) => addWho({ company_id: p.id, person_id: "", company: p.id ? undefined : p.company, person: p.person ? { ...p.who, name: p.person } : undefined }));
  // One change for each file, whatever the number of rows.
  const fold = (ops: Op[], label: string): Op[] => [COMPANIES.path, PEOPLE.path].flatMap((path) => {
    const own = ops.filter((o) => o.path === path);
    return own.length ? [{ path, label, apply: (text: string | null) => own.reduce<string | null>((t, o) => o.apply(t), text)! }] : [];
  });
  const companies = new Set(plan.filter((p) => p.state === "new").map((p) => tokens(p.name).join(""))).size;
  const people = plan.filter((p) => (p.state === "new" || p.state === "person") && p.person).length;
  const label = `${companies} companies from a list`;
  return { ops: fold(rows.flatMap((r) => r.ops), label), undo: fold(rows.flatMap((r) => r.undo).reverse(), `take back ${label}`).reverse(), companies, people };
};
