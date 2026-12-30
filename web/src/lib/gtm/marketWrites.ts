import { type Json, writeJson } from "../brain/brainJson";
import type { Row } from "../tables/csv";
import { today } from "../text/dates";
import { type Definition, definitions, differs, type Fact, GUESS, joined, type Market, MARKET, moves, opposite, readMarket, rulesOf, same, type Segment, SURE, told, type Version, World, wrongMarket } from "./market";
import { Conflict, type Op } from "../github/saver";
import { newId } from "../brain/settings";
import { COMPANIES, FACTS, opAdd, opBatch, opEdit, opRemoveNew, PEOPLE, type RowChange, undoChanges } from "../tables/tables";

// What a person changes in who we sell to: the profile, the segments and the facts. Each one writes what scripts/market.py and
// scripts/facts.py write. tests/marketWrites.test.ts compares the files.

export type Plan = { ops: Op[]; undo: Op[] };
const copy = <T,>(x: T): T => structuredClone(x);
const upTo = (n: string) => n.slice(0, 1).toLowerCase() + n.slice(1);

// It works on the file as it is now. If somebody else has changed it in between, the change is made on theirs, or it says why not.
const opMarket = (label: string, change: (d: Market) => Market, columns: string[]): { op: Op; undo: Op } => {
  let [was, is] = [null as string | null, ""];
  return {
    op: {
      path: MARKET, label,
      apply: (text) => {
        const d = readMarket(text);
        if (!d) throw new Conflict(`${MARKET} cannot be read. There is a comma, a quote or a bracket out of place.`);
        const next = change(copy(d));
        const [bad] = wrongMarket(next, columns.concat("segments"));
        if (bad) throw new Conflict(bad.replace(`${MARKET}: `, ""));
        was = text;
        return (is = writeJson(text, next as unknown as Json));
      },
    },
    undo: {
      path: MARKET, label: `undo. ${label}`,
      apply: (text) => {
        if (text !== is) throw new Conflict("Somebody has changed the profile since, so this cannot be undone.");
        return was ?? "";
      },
    },
  };
};

// ---------- Segments ----------

const find = (d: Market, id: string): Segment => {
  const s = d.segments.find((x) => x.id === id);
  if (!s) throw new Conflict(`The segment ${id} is no longer there.`);
  return s;
};
// The companies that had the segment by hand, with the one that takes its place or with none.
const retag = (world: World, gone: string, to: string): RowChange[] =>
  world.companies.flatMap((c) => {
    const tags = (c.segments ?? "").split(";");
    if (!tags.includes(gone) && !tags.includes(`no-${gone}`)) return [];
    const next = tags.map((t) => (t === gone ? to : t === `no-${gone}` ? to && `no-${to}` : t)).filter(Boolean);
    return [{ before: c, changes: { segments: [...new Set(next)].join(";") } }];
  });
const together = (m: { op: Op; undo: Op }, rows: RowChange[] = []): Plan => ({
  ops: [m.op, ...(rows.length ? [opBatch(COMPANIES, rows, m.op.label)] : [])],
  undo: [m.undo, ...(rows.length ? [opBatch(COMPANIES, undoChanges(rows), m.undo.label)] : [])],
});

export type SegmentChange =
  | { act: "add"; name: string; by: string; rule: string; say?: string }
  | { act: "change"; id: string; name: string; rule: string; say: string; market?: Segment["market"] }
  | { act: "merge"; id: string; with: string; name?: string; rule?: string }
  | { act: "split"; id: string; name: string; rule: string; say?: string }
  | { act: "remove"; id: string };
export const segmentPlan = (world: World, columns: string[], c: SegmentChange): Plan => {
  const taken = (d: Market) => [...d.segments, ...d.criteria, ...d.facts].map((x) => x.id);
  const names = (id: string) => world.segment.get(id)?.name ?? id;
  if (c.act === "add") return together(opMarket(`new segment ${c.name}`, (d) => ({ ...d, segments: [...d.segments, { id: newId(c.name, taken(d)), name: c.name, by: c.by, rule: c.rule, say: c.say ?? "" }] }), columns));
  if (c.act === "remove") return together(opMarket(`remove the segment ${names(c.id)}`, (d) => ({ ...d, segments: d.segments.filter((s) => s !== find(d, c.id)) }), columns), retag(world, c.id, ""));
  if (c.act === "change")
    return together(opMarket(`the segment ${c.name}`, (d) => {
      const s = find(d, c.id);
      Object.assign(s, { name: c.name, rule: c.rule, say: c.say });
      if ("market" in c) c.market ? (s.market = c.market) : delete s.market;
      return d;
    }, columns));
  if (c.act === "merge")
    return together(opMarket(`${names(c.id)} and ${names(c.with)} are one segment`, (d) => {
      const [first, second] = [find(d, c.id), find(d, c.with)];
      if (first.by !== second.by || first === second) throw new Conflict(`${first.name} and ${second.name} divide the market in different ways, so they cannot be one`);
      const rule = c.rule || joined(first.rule ?? "", second.rule ?? "");
      if (!rule) throw new Conflict("These two rules do not join by themselves. Write the new one.");
      Object.assign(first, { rule, name: c.name || `${first.name} and ${upTo(second.name)}` });
      const [x, y] = [first.market, second.market];
      delete first.market;
      if (x && y) first.market = { ...x, n: x.n + y.n, how: `${x.how.replace(/\.+$/, "")}. ${y.how}`, sure: [x.sure, y.sure].includes("estimate") ? "estimate" : "counted" };
      return { ...d, segments: d.segments.filter((s) => s !== second) };
    }, columns), retag(world, c.with, c.id));
  return together(opMarket(`${names(c.id)} is divided in two`, (d) => {
    const old = find(d, c.id);
    const rest = opposite(c.rule);
    if (!rest) throw new Conflict('Divide by one condition, like "size <= 6", so that the rest is clear.');
    const fresh = { id: newId(c.name, taken(d)), name: c.name, by: old.by, rule: [old.rule, c.rule].filter(Boolean).join("; "), say: c.say ?? "" };
    old.rule = [old.rule, rest].filter(Boolean).join("; ");
    delete old.market; // the count was of the two together
    d.segments.splice(d.segments.indexOf(old) + 1, 0, fresh);
    return d;
  }, columns));
};
// By hand, a company is in a segment or out of it, whatever the rule says. "auto" gives it back to the rule.
export const tagPlan = (world: World, c: Row, id: string, to: "in" | "out" | "auto"): Plan => {
  const s = world.segment.get(id)!;
  const near = new Set(world.market.segments.filter((x) => x.by === s.by).map((x) => x.id));
  const keep = world.tags(c).filter((t) => t !== id && t !== `no-${id}` && (to !== "in" || !near.has(t)));
  const rows = [{ before: { ...c, segments: c.segments ?? "" }, changes: { segments: [...keep, ...(to === "auto" ? [] : [`${to === "out" ? "no-" : ""}${id}`])].join(";") } }];
  const label = `${c.name}, ${to === "in" ? "in" : to === "out" ? "out of" : "by the rule in"} ${s.name}`;
  return { ops: [opBatch(COMPANIES, rows, label)], undo: [opBatch(COMPANIES, undoChanges(rows), `undo. ${label}`)] };
};

// ---------- The profile ----------

// The draft with its version: who changed it, why, and which companies change tier with what we know today.
export const newVersion = (world: World, draft: Market, by: string, why: string): Market => {
  const last = draft.history.at(-1) ?? { version: 0, criteria: {} };
  const rules = rulesOf(draft);
  const version: Version = { version: last.version + 1, date: today(), by, changed: differs(last.criteria, rules) || "Only the words", why, moved: told(moves(world, preview(world, draft))), criteria: rules };
  return { ...draft, history: [...draft.history, version] };
};
export const preview = (world: World, draft: Market) => new World(draft, world.tables, world.day);
export const PROFILE = ["criteria", "roles", "tiers", "contacts", "facts", "signals"] as const;
export const profilePlan = (world: World, columns: string[], draft: Market, by: string, why: string): Plan => {
  const rules = JSON.stringify(rulesOf(draft)) !== JSON.stringify(rulesOf(world.market));
  return together(opMarket(rules ? "a new version of who we sell to" : "who we sell to, in other words", (d) => {
    for (const k of PROFILE) if (JSON.stringify(d[k]) !== JSON.stringify(world.market[k]) && JSON.stringify(draft[k]) !== JSON.stringify(world.market[k])) throw new Conflict("Somebody else has changed the profile while you were editing. Discard this and look at theirs.");
    const next = { ...d, ...Object.fromEntries(PROFILE.filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(world.market[k])).map((k) => [k, draft[k]])) } as Market;
    return rules ? newVersion(world, next, by, why) : next;
  }, columns));
};
// The conditions as they were in a version, with the words of today.
export const backTo = (d: Market, v: Version): Market => {
  const known = new Map(d.criteria.map((c) => [c.id, c]));
  return { ...d, criteria: Object.entries(v.criteria).map(([id, rule]) => {
    const [kind, read] = [rule.split(" ")[0], rule.split(" ").slice(1).join(" ")];
    const { read: _, ...words } = known.get(id) ?? { id, name: id, about: "company" as const, kind: "must" as const };
    return { ...words, kind: kind as "must", ...(read && { read }) };
  }) };
};
// The table takes the tier of the evidence. The ones that buy stay as they are.
export const fitPlan = (world: World, only?: Row[]): Plan => {
  const rows = (only ?? world.off()).filter((c) => !world.bought(c)).map((c) => ({ before: c, changes: { fit: world.tier(c) } }));
  const label = rows.length === 1 ? `the fit of ${rows[0].before.name}` : `the fit of ${rows.length} companies`;
  return { ops: [opBatch(COMPANIES, rows, label)], undo: [opBatch(COMPANIES, undoChanges(rows), `undo. ${label}`)] };
};

// ---------- Facts ----------

export type Said = { value: string; sure: string; source: string; by: string; quote?: string; over?: string; date?: string };
const UNKNOWN_CELL = /^\W*(size |role )?(unknown|pending|not known)\b|^\?*$/i;
// One fact, and its cell in the CRM if that is empty or if this one takes the place of the others.
export const factPlan = (world: World, who: Row, field: string, said: Said): Plan => {
  const person = !!who.person_id;
  const def = definitions(world.market).get(field) as Definition;
  const row = { date: said.date || today(), company_id: who.company_id, person_id: who.person_id ?? "", field, value: said.value, sure: said.sure, source: said.source, quote: said.quote ?? "", by: said.by, over: said.over ?? "" };
  const label = `${who.name}, ${upTo(def.name)}`;
  const table = person ? PEOPLE : COMPANIES;
  const column = (def.column ?? "").split(".")[1];
  const cell = column ? who[column] ?? "" : "";
  const fill = column && said.sure !== "nothing" && !GUESS.includes(said.sure) && (!cell || UNKNOWN_CELL.test(cell) || (!!said.over && !same(cell, said.value)));
  return {
    ops: [opAdd(FACTS, row, label), ...(fill ? [opEdit(table, who, { [column]: said.value }, label)] : [])],
    undo: [opRemoveNew(FACTS, row, `undo. ${label}`), ...(fill ? [opEdit(table, { ...who, [column]: said.value }, { [column]: cell }, `undo. ${label}`)] : [])],
  };
};
// A person chooses one of the values that do not agree. The others keep their row, and stop counting.
export const settlePlan = (world: World, who: Row, field: string, chosen: Fact, by: string, why: string): Plan => {
  const id = who.person_id || who.company_id;
  const over = world.facts.at(id, field).filter((r) => r.sure !== "nothing").map((r) => r.fact_id).join(";");
  return factPlan(world, who, field, { value: chosen.value, sure: GUESS.includes(chosen.sure) || !chosen.id ? "told" : chosen.sure, source: `${chosen.source}, settled by ${by}`, by, quote: why, over });
};
// Somebody knows that it is a guess and says that it can be used. It goes on being one.
export const acceptPlan = (who: Row, f: Fact, field: string, by: string): Plan => {
  const row = { date: today(), company_id: who.company_id, person_id: who.person_id ?? "", field, value: f.value, sure: "accepted", source: f.source, quote: `${by} knows that it is a guess`, by, over: f.id };
  return { ops: [opAdd(FACTS, row, `${who.name}, a guess that ${by} accepts`)], undo: [opRemoveNew(FACTS, row, `undo. ${who.name}, a guess`)] };
};
export const HOW: [string, string][] = ["told", "seen", "published", "reported"].map((k) => [k, SURE[k][1].replace(/^./, (x) => x.toUpperCase())]);
