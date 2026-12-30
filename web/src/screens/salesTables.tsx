import type { BatchField } from "../components/tables/BatchBar";
import { MoveTag, StageTag } from "../components/crm/Deals";
import { dateTone } from "../components/base/ui";
import { RelationTag } from "../components/crm/Relation";
import type { Derived, TableSpec } from "../components/tables/TableView";
import { fitName, fitPlace, FITS, optionsOf, wordsFor } from "../lib/tables/columns";
import { config, fieldsOf, type FieldTable } from "../lib/brain/config";
import type { Crm } from "../lib/crm/crm";
import type { Row } from "../lib/tables/csv";
import { isDate, shortDate, today } from "../lib/text/dates";
import { isOpenDeal, stageIndex, stageText } from "../lib/crm/deals";
import { companyById, companyName, ofCompany, once } from "../lib/tables/lookup";
import { sameName } from "../lib/crm/names";
import { COMPANIES, PEOPLE, type Table } from "../lib/tables/tables";
import { type Relation, relationsOf } from "../lib/crm/relation";
import { companyHref } from "../store";
import { dealFor, inPlay, lastContacts, nextStepOf } from "./salesLogic";

// What Companies, People and Contacts show besides the columns of their file: the stage of the deal, the next step, the last
// contact and how close we are. Without another order, what moves goes at the top.

const relations = (crm: Crm) => once(crm, `relations:${today()}`, () => relationsOf(crm.interactions, crm.deals, today(), crm.followUps));
const relationColumn = (of: (r: Row) => Relation): Derived => ({
  key: "_relation",
  label: "Relation",
  filter: true,
  get: (r) => `${of(r).customer ? 5 : of(r).level} ${of(r).label}`,
  render: (r) => {
    const x = of(r);
    return x.level || x.customer ? <RelationTag x={x} /> : <span className="muted" title="No contact on record">–</span>;
  },
});
const lastColumn = (crm: Crm, id: "company_id" | "person_id"): Derived => {
  const at = (r: Row) => lastContacts(crm).get(r[id])?.date ?? "";
  return { key: "_last", label: "Last contact", get: at, render: (r) => (at(r) ? shortDate(at(r)) : "") };
};
const emailsOf = (people: readonly Row[]) => people.map((p) => p.email?.trim()).filter(Boolean);

// How much a company moves: an open deal first, the further the better, then the last contact and how well it fits.
const weightOf = (crm: Crm, id: string) => {
  const d = dealFor(crm, id);
  const last = lastContacts(crm).get(id)?.date;
  const fit = fitPlace(companyById(crm, id)?.fit ?? "");
  return (d && isOpenDeal(d) ? 10_000 + stageIndex(d.stage) * 100 : 0) + (last ? 5_000 + Number(last.replace(/-/g, "")) / 1e5 : 0) + (fit < 0 ? 0 : (FITS.length - fit) * 100);
};

// The fields that this company added: all of them are columns, and the ones with a list are filters and can be changed on
// several rows at once.
const ownColumns = (id: FieldTable, table: Table) => {
  const own = fieldsOf(id);
  const listed = own.filter((f) => f.type === "choice" || f.type === "yesno");
  return { cols: own.map((f) => f.id), filters: listed.map((f) => f.id), batch: listed.map((f): BatchField => ({ col: f.id, t: f.name, options: optionsOf(table, f.id)! })) };
};

export type Shown = "play" | "all";
export const companiesSpec = (crm: Crm, shown: Shown): TableSpec => {
  const play = shown === "play";
  const ids = inPlay(crm, today());
  const open = (r: Row) => {
    const d = dealFor(crm, r.company_id);
    return d && isOpenDeal(d) ? d : undefined;
  };
  const types = wordsFor(config().company_types, crm.companies, "type");
  const own = ownColumns("companies", COMPANIES);
  const fields: BatchField[] = [{ col: "fit", t: "Fit", options: FITS.map((v) => ({ v, t: fitName(v) })) }, ...(types.length ? [{ col: "type", t: "Type", options: types.map((v) => ({ v, t: v })) }] : []), ...own.batch];
  return {
    noun: ["company", "companies"],
    cols: play ? ["name", "_stage", "_move", "_next", "_last", "_relation"] : ["name", "fit", "type", "country", "_stage", "_relation", "_last", "_people", ...own.cols],
    filters: ["fit", "type", "country", ...own.filters],
    least: play ? ["_relation"] : ["country", "type", "_people"],
    include: play ? (r) => ids.has(r.company_id) : undefined,
    // Among the ones in play, the most urgent step at the top.
    rank: (r) => {
      const next = play ? nextStepOf(crm, r.company_id) : null;
      return play ? (next && isDate(next.date) ? 1e9 - Number(next.date.replace(/-/g, "")) : weightOf(crm, r.company_id) / 1e6) : weightOf(crm, r.company_id);
    },
    href: (r) => companyHref(r.company_id),
    peek: (r) => ({ company: r.company_id }),
    render: {
      name: (r) => (
        <span className="company-name" title={r.name}>
          <a href={companyHref(r.company_id)} onClick={(e) => e.stopPropagation()}><b>{r.name}</b></a>
          {play && <span className="muted small">{[r.type, r.region, r.country].filter(Boolean).join(" · ")}</span>}
        </span>
      ),
    },
    derived: [
      {
        key: "_stage",
        label: "Deal",
        get: (r) => {
          const d = dealFor(crm, r.company_id);
          return d ? `${String(stageIndex(d.stage) + 1).padStart(2, "0")} ${stageText(d.stage)}` : "";
        },
        render: (r) => {
          const d = dealFor(crm, r.company_id);
          return d ? <StageTag stage={d.stage} /> : null;
        },
      },
      {
        key: "_move",
        label: "Whose move",
        filter: true,
        get: (r) => {
          const d = open(r);
          return d ? (d.their_move === "them" ? "Theirs" : "Ours") : "";
        },
        render: (r) => {
          const d = open(r);
          return d ? <MoveTag d={d} /> : null;
        },
      },
      {
        key: "_next",
        label: "Next step",
        get: (r) => nextStepOf(crm, r.company_id)?.date ?? "",
        render: (r) => {
          const next = nextStepOf(crm, r.company_id);
          if (!next) return <span className="muted small">no next step</span>;
          return <span className="next-step" title={next.what}>{isDate(next.date) && <span className={`date-chip ${dateTone(next.date)}`}>{shortDate(next.date)}</span>} <span className="next-step-what">{next.what}</span></span>;
        },
      },
      relationColumn((r) => relations(crm).company(r.company_id)),
      lastColumn(crm, "company_id"),
      { key: "_people", label: "People", get: (r) => String(ofCompany(crm.people, r.company_id).length || "").padStart(3, "0"), render: (r) => ofCompany(crm.people, r.company_id).length || "" },
    ],
    batch: { fields, companyOf: (r) => r.company_id, emailsOf: (r) => emailsOf(ofCompany(crm.people, r.company_id)) },
  };
};

export const peopleSpec = (crm: Crm, own = ownColumns("people", PEOPLE)): TableSpec => ({
  noun: ["person", "people"],
  cols: ["name", "role", "company_id", "_relation", "_last", "prefers", "email", "phone", ...own.cols],
  filters: own.filters,
  least: ["prefers", "_relation"],
  // The ones we have talked to at the top, and then the ones that can be reached.
  rank: (r) => (lastContacts(crm).has(r.person_id) ? 5_000 : 0) + weightOf(crm, r.company_id) / 10 + (r.email || r.phone ? 10 : 0),
  peek: (r) => (companyById(crm, r.company_id) ? { company: r.company_id, person: r.person_id } : null),
  derived: [relationColumn((r) => relations(crm).person(r.person_id)), lastColumn(crm, "person_id")],
  addLabel: "New person",
  warn: (r, all) => {
    const same = sameName(all, r.name ?? "")[0];
    return same ? `There is already ${same.name}${same.company_id ? ` at ${companyName(crm, same.company_id)}` : ""} (${same.person_id}).` : null;
  },
  batch: { fields: own.batch, companyOf: (r) => r.company_id, emailsOf: (r) => emailsOf([r]) },
});

export const contactsSpec: TableSpec = {
  noun: ["contact", "contacts"],
  cols: ["date", "company_id", "person_id", "channel", "direction", "summary", "by"],
  filters: ["channel", "direction", "by"],
  least: ["channel"],
  // The newest first.
  rank: (r) => Number((r.date || "0").replace(/-/g, "")) + Number(r.interaction_id.slice(1)) / 1e5,
};
