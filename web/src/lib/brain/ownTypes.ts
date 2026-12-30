import type { FieldType } from "./config";

// What a table that the company makes can have (lib/brain/ownTables.ts). scripts/common.py has the same names.

// A company, a person or somebody of the team have the column that every other table uses for them, so a row is tied to the
// customer by itself, and a company that is merged with another takes its rows along.
export type OwnType = FieldType | "company" | "person" | "who";
export type OwnColumn = { id: string; name: string; type: OwnType; options?: string[]; off?: boolean };
export type OwnView = { as: "table" | "board" | "calendar"; by?: string };
export type OwnTable = { id: string; name: string; about?: string; letters: string; columns: OwnColumn[]; view?: OwnView };

export const OWN_TYPES: { id: OwnType; t: string; d: string }[] = [
  { id: "text", t: "Text", d: "Words" },
  { id: "choice", t: "One of a list", d: "A state, a kind. A board can be made with it" },
  { id: "date", t: "Date", d: "A day" },
  { id: "number", t: "Number", d: "An amount, a quantity" },
  { id: "yesno", t: "Yes or no", d: "A tick" },
  { id: "who", t: "Somebody of the team", d: "Who looks after it" },
  { id: "company", t: "Company", d: "One of the CRM. The row shows on its page" },
  { id: "person", t: "Person", d: "A contact of the CRM" },
];
export const FIXED: Partial<Record<OwnType, string>> = { company: "company_id", person: "person_id", who: "owner" };
export const KEY = "row_id";
