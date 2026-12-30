import type { Row } from "../tables/csv";
import { idOf, parseRecord, splitRecords } from "../tables/csvRows";
import { sameName, tokens } from "./names";
import type { Op } from "../github/saver";
import { COMPANIES, oneLine, opAdd, opRemoveNew, PEOPLE, type Table } from "../tables/tables";

// A company or a person that somebody types in a form and is not in the CRM yet. They go in with the rest of the form, in
// one save, and what the form writes gets the ids that they were given.

export type Who = {
  company_id: string; // empty when the company is new
  person_id: string;
  company?: Row; // what is known of the new one, its name at least
  person?: Row;
};
export type Ids = { company_id: string; person_id: string };

// An operation that is worked out when its turn comes, because it needs the id that another one has just given.
export const late = (path: string, label: string, make: () => Op): Op => ({ path, label, apply: (text) => make().apply(text) });

const samePerson = (rows: Row[], company_id: string, name: string) => {
  const key = tokens(name).join("");
  return rows.find((p) => p.company_id === company_id && tokens(p.name).join("") === key);
};

// Adds a row and says which id it got. If somebody has added the same one in the meantime, it uses theirs.
const adding = (t: Table, row: () => Row, label: string, same: (rows: Row[]) => Row | undefined, keep: (id: string) => void, id: () => string) => {
  let added = false;
  const add: Op = {
    path: t.path,
    label,
    apply: (text) => {
      const r = splitRecords(text ?? "");
      const there = same(r.records.filter((x) => x.trim()).map((x) => parseRecord(r.header, x)));
      added = !there;
      if (there) {
        keep(there[t.cols[0]]);
        return text!;
      }
      const out = opAdd(t, row(), label).apply(text);
      keep(idOf(splitRecords(out).records.at(-1)!));
      return out;
    },
    made: id,
  };
  const remove: Op = { path: t.path, label: `undo the ${label}`, apply: (text) => (added ? opRemoveNew(t, row(), "").apply(text) : text ?? "") };
  return { add, remove };
};

const tidy = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, oneLine(v ?? "")]));
export const addWho = (who: Who): { ops: Op[]; undo: Op[]; ids: Ids } => {
  const ids: Ids = { company_id: who.company_id, person_id: who.person_id };
  const ops: Op[] = [];
  const undo: Op[] = [];
  const put = (x: { add: Op; remove: Op }) => {
    ops.push(x.add);
    undo.unshift(x.remove);
  };
  if (!who.company_id && who.company?.name.trim()) {
    const row = tidy(who.company);
    put(adding(COMPANIES, () => row, `new company "${row.name}"`, (rows) => sameName(rows, row.name)[0], (id) => (ids.company_id = id), () => ids.company_id));
  }
  if (!who.person_id && who.person?.name.trim()) {
    const row = tidy(who.person);
    put(adding(PEOPLE, () => ({ ...row, company_id: ids.company_id }), `new person "${row.name}"`, (rows) => samePerson(rows, ids.company_id, row.name), (id) => (ids.person_id = id), () => ids.person_id));
  }
  return { ops, undo, ids };
};
