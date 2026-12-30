import { config, type Fit, memberName, onConfig, team } from "../brain/config";
import type { Row } from "./csv";
import { DIRECTIONS, CHANNELS, channelName, directionName } from "../crm/interactions";
import { FIELDS, MOVES, pipelineName, pipelines, severalPipelines, stageName, stages, where, wrongWithDeal } from "../crm/deals";
import { kindName, kindsFor, STATUSES, wrongWith } from "../crm/followUps";
import { ownFields, shownValue, wrongValue } from "../brain/fields";
import { listOf, withLists } from "./listed";
import { isOwn, ownAt, ownColumn } from "../brain/ownTables";
import { type Check, COMPANIES, DEALS, FOLLOW_UPS, human, INTERACTIONS, PEOPLE, SOURCES, type Table } from "./tables";
import { LANGUAGES, languageName } from "../docs/twins";

// How the columns of the tables are shown: their name, the values they can have and what is checked before a row is saved.

const NAMES: Record<string, string> = { ...FIELDS, by: "Who", prefers: "Prefers", written_in: "Write to them in", looked_for: "What we looked for", found: "How many it showed", kept: "How many we kept", match: "Words that say a company came from here", minutes: "Minutes it took", verdict: "Is it worth it", again_on: "Look again from", due: "Due", what: "What", name: "Name" };
const ownName = (col: string) => (config().fields ? Object.values(config().fields!).flat().find((f) => f?.id === col)?.name : undefined);
export const columnName = (col: string, table?: Table) => (table && ownColumn(table.path, col)?.name) || (col === "company_id" ? "Company" : NAMES[col] ?? ownName(col) ?? human(col).replace(/^./, (x) => x.toUpperCase()));

export type Option = { v: string; t: string };
const plain = (vs: readonly string[]): Option[] => vs.map((v) => ({ v, t: v }));
const named = (xs: readonly { id: string; t: string }[]): Option[] => xs.map((x) => ({ v: x.id, t: x.t }));
// The levels of fit of this company, the best one first.
export let FITS: string[] = [];
let fits: Fit[] = [];
onConfig((c) => {
  fits = c.fits;
  FITS = fits.filter((f) => !f.off).map((f) => f.id);
});
export const fitName = (id: string) => fits.find((f) => f.id === id)?.name ?? id;
export const fitAbout = (id: string) => fits.find((f) => f.id === id)?.about;
// The place of a level, for its colour. -1 when it is not one of them.
export const fitPlace = (id: string) => fits.findIndex((f) => f.id === id);
// The words that were chosen for a column in Settings, and the ones that are already in the rows.
export const wordsFor = (chosen: string[] | undefined, rows: Row[], col: string): string[] => {
  const seen = new Map((chosen ?? []).map((w) => [w.trim().toLowerCase(), w]));
  for (const r of rows) {
    const w = r[col]?.trim();
    if (w && !seen.has(w.toLowerCase())) seen.set(w.toLowerCase(), w);
  }
  return [...seen.values()];
};
// The values of a column that has a closed list, or null.
export const optionsOf = (table: Table, col: string): Option[] | null => {
  const listed = listOf(table, col);
  if (listed) return listed;
  const own = ownFields(table).find((f) => f.id === col);
  if (own) return own.type === "choice" ? plain(own.options ?? []) : own.type === "yesno" ? [{ v: "yes", t: "Yes" }, { v: "no", t: "No" }] : null;
  if (table === COMPANIES && col === "fit") return FITS.map((v) => ({ v, t: fitName(v) }));
  if (table === COMPANIES && col === "type" && config().company_types?.length) return plain(config().company_types!);
  if (col === "owner" || col === "by" || col === "paid_by") return team().map((p) => ({ v: p.id, t: p.name }));
  if (col === "channel") return named(CHANNELS);
  if (col === "direction") return named(DIRECTIONS);
  if (table === DEALS && col === "lost_kind") return plain(config().lost_reasons);
  if (table === DEALS && col === "lost_from") return stages().filter((s) => !s.closed).map((s) => ({ v: s.id, t: where(s.id) }));
  if (table === PEOPLE && col === "written_in") return LANGUAGES.map((v) => ({ v, t: languageName(v) })).sort((a, b) => a.t.localeCompare(b.t));
  if (table === SOURCES && col === "verdict") return named([{ id: "again", t: "Yes, look again" }, { id: "once", t: "It gave what it had" }, { id: "never", t: "No, a dead end" }, { id: "not-tried", t: "Nobody has tried it" }]);
  if (col === "stage") return stages().map((s) => ({ v: s.id, t: where(s.id) }));
  if (table === DEALS && col === "pipeline" && severalPipelines()) return pipelines().map((p) => ({ v: p.id, t: p.name }));
  if (col === "their_move") return named(MOVES);
  if (table === FOLLOW_UPS && col === "kind") return named(kindsFor());
  if (table === FOLLOW_UPS && col === "status") return named(STATUSES);
  return null;
};
// A value in words. Ids of people and companies are turned into names by whoever has the CRM.
export const inWords = (table: Table | undefined, col: string, v: string): string => {
  if (!table || !v) return v;
  if (col === "owner" || col === "by" || col === "paid_by") return memberName(v);
  if (table === DEALS && (col === "stage" || col === "lost_from")) return stageName(v);
  if (table === DEALS && col === "pipeline") return pipelineName(v);
  if (table === INTERACTIONS && col === "channel") return channelName(v);
  if (table === INTERACTIONS && col === "direction") return directionName(v);
  if (table === FOLLOW_UPS && col === "kind") return kindName(v);
  if (table === COMPANIES && col === "fit") return fitName(v);
  if (table === PEOPLE && col === "written_in") return languageName(v);
  const own = ownFields(table).find((f) => f.id === col);
  return own ? shownValue(own, v) : v;
};
// What is wrong with the fields of the company in a row. A value that was already there does not stop another change.
const wrongOwn = (table: Table, r: Row, was?: Row) => ownFields(table).filter((f) => !was || (was[f.id] ?? "") !== (r[f.id] ?? "")).map((f) => wrongValue(f, r[f.id])).find(Boolean) ?? null;
// A place where we looked, as scripts/sources.py add wants it.
const wrongPlace = (r: Row) =>
  !r.name?.trim() ? "It needs a name." : !r.verdict ? "Say if it is worth it." : ["found", "kept", "minutes"].some((c) => r[c] && !/^\d+$/.test(r[c])) ? "How many it showed, how many we kept and the minutes are numbers. Leave them empty if nobody counted."
    : r.verdict !== "not-tried" && !r.found ? "How many did it show? 0 is an answer too." : Number(r.kept) > Number(r.found) ? `You cannot keep ${r.kept} of ${r.found}.` : null;
const checkFor = (table: Table): Check | undefined =>
  isOwn(table) ? (r: Row, was?: Row) => { const first = ownAt(table.path)!.columns[0]; return r[first.id]?.trim() ? wrongOwn(table, r, was) : `${first.name} cannot be empty.`; } :
  table === SOURCES ? wrongPlace : table === DEALS ? wrongWithDeal : table === FOLLOW_UPS ? wrongWith : table.cols.includes("name") ? (r: Row, was?: Row) => (r.name?.trim() ? wrongOwn(table, r, was) : "It needs a name.") : undefined;
export const checkOf = (table: Table): Check => withLists(table, checkFor(table), optionsOf);
