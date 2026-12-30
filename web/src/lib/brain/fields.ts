import { config, type Field, type FieldTable, fieldsOf } from "./config";
import { isDate } from "../text/dates";
import { ownFieldsAt } from "./ownTables";
import { COMPANIES, DEALS, PEOPLE, type Table } from "../tables/tables";

// The fields that a company adds to its companies, people and deals. Each one is a column at the end of the table, so a row
// written before keeps working and has nothing in it.

export const FIELD_TABLES: { id: FieldTable; t: string; table: Table }[] = [
  { id: "companies", t: "Companies", table: COMPANIES },
  { id: "people", t: "People", table: PEOPLE },
  { id: "deals", t: "Deals", table: DEALS },
];
export const FIELD_TYPES: { id: Field["type"]; t: string }[] = [
  { id: "text", t: "Text" },
  { id: "number", t: "Number" },
  { id: "date", t: "Date" },
  { id: "choice", t: "One of a list" },
  { id: "yesno", t: "Yes or no" },
];
export const ownFields = (table: Table): Field[] => {
  const known = FIELD_TABLES.find((x) => x.table.path === table.path);
  return known ? fieldsOf(known.id) : ownFieldsAt(table.path) ?? [];
};
// A field that was taken off the screens. What was written stays in the file.
export const isHidden = (table: Table, col: string) => {
  const known = FIELD_TABLES.find((x) => x.table.path === table.path);
  return !!known && !!config().fields?.[known.id]?.some((f) => f.id === col && f.off);
};
// The columns of a table that are shown: the ones every brain has, and the ones of this company.
export const colsOf = (table: Table): string[] => [...new Set([...table.cols, ...(table.later ?? []), ...ownFields(table).map((f) => f.id)])];

// What is wrong with a value, or null. scripts/validate.py says the same.
export const wrongType = (type: Field["type"], v: string | undefined): string | null => {
  if (!v) return null;
  if (type === "number" && !/^-?\d+(\.\d+)?$/.test(v)) return "a number";
  if (type === "date" && !isDate(v)) return "a day";
  return type === "yesno" && v !== "yes" && v !== "no" ? "yes or no" : null;
};
export const wrongValue = (f: Field, v: string | undefined): string | null => {
  const wrong = wrongType(f.type, v?.trim());
  return wrong && `${f.name} has to be ${wrong}.`;
};
export const shownValue = (f: Field, v: string | undefined) => (f.type === "yesno" ? ({ yes: "Yes", no: "No" })[v ?? ""] ?? v ?? "" : v ?? "");
