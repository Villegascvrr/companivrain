import type { Row } from "./csv";
import { noAccents } from "../docs/docs";

// What is worked out from a table is kept next to that table and shared by every screen. It expires by itself: another
// version of the CRM brings other arrays. Nobody changes an array in place.
let kept = new WeakMap<object, Map<string, unknown>>();
export const forgetLookups = () => void (kept = new WeakMap());
export const once = <T,>(of: object, key: string, compute: () => T): T => {
  let m = kept.get(of);
  if (!m) kept.set(of, (m = new Map()));
  if (!m.has(key)) m.set(key, compute());
  return m.get(key) as T;
};

const byKey = (rows: Row[], col: string) => once(rows, `by:${col}`, () => new Map(rows.map((r) => [r[col], r])));
type Has<K extends string> = Record<K, Row[]>;
export const companyById = (crm: Has<"companies">, id: string) => byKey(crm.companies, "company_id").get(id);
export const personById = (crm: Has<"people">, id: string) => byKey(crm.people, "person_id").get(id);
export const dealById = (crm: Has<"deals">, id: string) => byKey(crm.deals, "deal_id").get(id);
export const companyName = (crm: Has<"companies">, id: string) => companyById(crm, id)?.name ?? id;

const NONE: readonly Row[] = [];
const groups = (rows: Row[], col: string) =>
  once(rows, `group:${col}`, () => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const list = m.get(r[col]);
      if (list) list.push(r);
      else m.set(r[col], [r]);
    }
    return m;
  });
export const ofCompany = (rows: Row[], id: string): readonly Row[] => groups(rows, "company_id").get(id) ?? NONE;
export const ofPerson = (rows: Row[], id: string): readonly Row[] => groups(rows, "person_id").get(id) ?? NONE;

// Name and aliases of every row, lower case and without accents, for the search boxes.
export const searchable = (rows: Row[]) => once(rows, "searchable", () => rows.map((r) => noAccents(`${r.name ?? ""} ${r.aliases ?? ""}`)));
