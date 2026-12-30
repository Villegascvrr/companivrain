import React, { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { openMessage } from "../../components/base/events";
import { useRun } from "../../components/base/useRun";
import { Ico } from "../../components/base/ui";
import { columnName } from "../../lib/tables/columns";
import { config, memberName } from "../../lib/brain/config";
import { type Crm, useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { shortDate, today } from "../../lib/text/dates";
import { conditions, type Criterion, type Definition, definitions, type Fact, type Judged, type Market, marketOf, SURE, type World } from "../../lib/gtm/market";
import { factPlan, HOW, type Plan } from "../../lib/gtm/marketWrites";
import { COMPANIES } from "../../lib/tables/tables";
import { companyHref, useBrain } from "../../store";
import "./market.css";

// What the pages of who we sell to share, and the card of a company.

export const lower = (s: string) => s.slice(0, 1).toLowerCase() + s.slice(1);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const sentence = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
// The scripts write days as 2027-03-08 and ids as C0019. A person reads 8 Mar and a name.
export const readable = (s: string, world?: World) => s.replace(/\b\d{4}-\d\d-\d\d\b/g, (d) => shortDate(d)).replace(/\bC\d{4,}\b/g, (id) => world?.rowOf.get(id)?.name ?? id);
export const useMarket = (): { crm: Crm; world: World } | null => {
  const crm = useCrm();
  return useMemo(() => (crm ? { crm, world: marketOf(crm, today()) } : null), [crm]);
};
export const useSave = () => {
  const run = useRun();
  return (plan: Plan, done: string) => run(plan.ops, done, plan.undo, true);
};
export const columnsOf = (crm: Crm) => (crm.companies.length ? Object.keys(crm.companies[0]) : COMPANIES.cols);

export const TierTag: React.FC<{ tier: string; world: World }> = ({ tier, world }) =>
  <span className={`mk-tier t${Math.max(0, world.levels.indexOf(tier))}`} title={world.market.tiers.find((t) => t.id === tier)?.does}>{tier || "–"}</span>;
export const CompanyLink: React.FC<{ c: Row }> = ({ c }) => <a href={companyHref(c.company_id)}><b>{c.name}</b></a>;

// What happened to each one, who acts, until when, and whether somebody did.
export const Happened: React.FC<{ rows: ReturnType<World["happened"]>; day: string }> = ({ rows, day }) => {
  return (
    <ul className="mk-list mk-why-now">
      {rows.map(({ company, signal, row, until, did }) => (
        <li key={row.fact_id} className={did ? "mk-did" : ""}>
          <div className="mk-why-t">
            <div><CompanyLink c={company} /> <span className="muted">{lower(signal.name)}, {shortDate(row.date)}</span></div>
            {row.quote && <div className="small">{row.quote} <span className="muted">({row.source})</span></div>}
            {!did && signal.say && <div className="small muted">What to say: {lower(signal.say)}</div>}
          </div>
          {did ? <span className="tag grey">spoken to on {shortDate(did)}</span> : <span className={`date-chip ${until < day ? "late" : ""}`} title={signal.who ? `For ${memberName(signal.who)}` : undefined}>{until < day ? `late since ${shortDate(until)}` : `before ${shortDate(until)}`}</span>}
          {!did && <button className="small" onClick={() => openMessage({ company_id: company.company_id })}>Write</button>}
        </li>
      ))}
    </ul>
  );
};

// ---------- Rules, in words and to be written ----------

const OPS: [string, string][] = [["=", "is"], ["!=", "is not"], [">=", "is at least"], ["<=", "is at most"], ["has", "says"], ["hasnt", "does not say"], ["known", "is known"], ["empty", "is not known"]];
const WORKED: Record<string, string> = { signal: "What happened to them", value: "What they buy, in money", customer: "Is a customer", stage: "Stage of a deal", touched: "We have written to them", answered: "They have answered", days: "Days since the last contact", tier: "Tier" };
export const fieldName = (m: Market, id: string) => m.criteria.find((c) => c.id === id)?.name ?? m.facts.find((f) => f.id === id)?.name ?? WORKED[id] ?? columnName(id);
const valueName = (m: Market, field: string, v: string) => (field === "signal" ? (v === "none" ? "nothing" : lower(m.signals.find((s) => s.id === v)?.name ?? v)) : v);
export const inWords = (m: Market, rule: string | undefined): string => {
  try {
    return conditions(rule).map(([f, op, vs]) => f === "signal" && op === "!=" && vs.join() === "none" ? "something happened to them lately" : `${lower(fieldName(m, f))} ${OPS.find(([o]) => o === op)![1]} ${vs.map((v) => valueName(m, f, v)).join(" or ")}`.trim()).join(", and ") || "only by hand";
  } catch {
    return rule ?? "";
  }
};
// What changed in a version, as the scripts write it, with names in place of ids and rules.
const KIND: Record<string, string> = { must: "has to be true", adds: "adds", out: "rules it out" };
export const changeInWords = (m: Market, text: string) =>
  text.split(/\. (?=[a-z][\w-]* (?:was|is) )/).map((line) => {
    const p = line.match(/^([a-z][\w-]*) (?:was (must|adds|out)(.*?) and is (must|adds|out)(.*)|is new, (must|adds|out)(.*)|is gone)$/);
    if (!p) return line;
    const rule = (r = "") => (r.trim() ? inWords(m, r) : "a person answers it");
    const name = m.criteria.find((c) => c.id === p[1])?.name ?? p[1];
    if (p[4]) return `${name}: ${p[2] === p[4] ? "" : `it ${KIND[p[4]]} now. `}${p[3] === p[5] ? "" : `${rule(p[5])}. It was: ${rule(p[3])}`}`;
    return p[6] ? `New: ${name}, ${KIND[p[6]]}` : `${name} is gone`;
  }).join(". ");
// A rule as rows to choose from, so that nobody has to know how it is written.
export const RuleBuilder: React.FC<{ m: Market; rows: Row[]; value: string; set: (v: string) => void; own?: string }> = ({ m, rows, value, set, own }) => {
  const parts = useMemo(() => value.split(";").map((piece) => {
    const p = piece.trim().match(/^([A-Za-z_][\w-]*)\s*(>=|<=|!=|=|hasnt|has|empty|known)?\s*(.*)$/);
    return p ? { f: p[1], op: p[2] ?? "=", v: p[3] } : null;
  }).filter((x) => x !== null), [value]);
  const write = (next: typeof parts) => set(next.map((p) => [p.f, p.op, /^(empty|known)$/.test(p.op) ? "" : p.v].filter(Boolean).join(" ")).join("; "));
  const change = (i: number, x: Partial<(typeof parts)[number]>) => write(parts.map((p, j) => (j === i ? { ...p, ...x } : p)));
  const fields = [...new Set([...COMPANIES.cols.filter((c) => !["company_id", "aliases", "fit", "notes"].includes(c)), ...m.facts.filter((f) => f.of === "company").map((f) => f.id), ...(own ? [] : m.criteria.map((c) => c.id)), ...Object.keys(WORKED).filter((k) => !own || k !== "tier")])];
  const known = (f: string) => (m.criteria.some((c) => c.id === f) || ["customer", "touched", "answered"].includes(f) ? ["yes", "no"] : f === "signal" ? [...m.signals.map((s) => s.id), "none"] : f === "stage" ? config().stages.map((s) => s.id) : f === "tier" ? m.tiers.map((t) => t.id) : [...new Set(rows.map((r) => r[f]).filter(Boolean))].sort().slice(0, 60));
  return (
    <div className="mk-rule">
      {parts.map((p, i) => (
        <div key={i} className="mk-rule-row">
          <span className="muted small">{i ? "and" : "where"}</span>
          <select aria-label="What" value={p.f} onChange={(e) => change(i, { f: e.target.value })}>{[...(fields.includes(p.f) ? [] : [p.f]), ...fields].map((f) => <option key={f} value={f}>{fieldName(m, f)}</option>)}</select>
          <select aria-label="How" value={p.op} onChange={(e) => change(i, { op: e.target.value })}>{OPS.map(([o, t]) => <option key={o} value={o}>{t}</option>)}</select>
          {!/^(empty|known)$/.test(p.op) && <>
            <input aria-label="Value" value={p.v.replace(/\|/g, ", ")} list={`mk-${p.f}`} placeholder="One, or several with commas" onChange={(e) => change(i, { v: e.target.value.replace(/;/g, "").replace(/,\s?/g, "|") })} />
            <datalist id={`mk-${p.f}`}>{known(p.f).map((v) => <option key={v} value={v} />)}</datalist>
          </>}
          <button type="button" className="link mk-x" aria-label="Remove this condition" onClick={() => write(parts.filter((_, j) => j !== i))}><Ico i={X} size={14} /></button>
        </div>
      ))}
      <button type="button" className="small" onClick={() => write([...parts, { f: parts.length ? "country" : "type", op: "=", v: "" }])}><Ico i={Plus} size={14} /> Condition</button>
    </div>
  );
};

// ---------- Evidence and answers ----------

const STATE = { yes: "Yes", no: "No", unknown: "Not known" };
export const State: React.FC<{ x: Judged }> = ({ x }) => {
  const good = x.state === "unknown" ? "unknown" : (x.state === "yes") !== (x.kind === "out") ? "good" : "bad";
  return <span className={`mk-state ${good}`}>{STATE[x.state]}</span>;
};
export const Proof: React.FC<{ f: Fact }> = ({ f }) => (
  <span className="small muted mk-proof">
    <b>{f.value}</b>, {SURE[f.sure]?.[1] ?? f.sure}{f.source && f.sure !== "written" && <>, {f.source}</>}{f.date && <>, {shortDate(f.date)}</>}{f.stale && <span className="late">, too old to believe</span>}
    {f.against.map((r) => <span key={r.fact_id || "cell"} className="late">. {r.source} says {r.value}</span>)}
  </span>
);
// What to write down when a condition is answered: the fact that it is read from, or the condition itself.
export const askedBy = (m: Market, c: Criterion): Definition => {
  const defs = definitions(m);
  let field = "";
  try {
    field = conditions(c.read)[0]?.[0] ?? "";
  } catch { /* a rule that cannot be read is said in the profile */ }
  return (m.facts.some((f) => f.id === field && f.of === "company") ? defs.get(field) : defs.get(c.id))!;
};
export const Answer: React.FC<{ world: World; who: Row; def: Definition; onClose: () => void; ask?: string }> = ({ world, who, def, onClose, ask }) => {
  const { me } = useBrain();
  const save = useSave();
  const [v, setV] = useState({ value: "", sure: "told", source: "", quote: "" });
  const [busy, setBusy] = useState(false);
  const put = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const done = async (nothing = false) => {
    setBusy(true);
    const ok = await save(factPlan(world, who, def.id, { value: nothing ? "" : v.value.trim(), sure: nothing ? "nothing" : v.sure, source: v.source.trim(), quote: v.quote.trim(), by: me }), nothing ? "Noted, so nobody looks there again" : `Noted for ${who.name}`);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <form className="mk-answer" onSubmit={(e) => { e.preventDefault(); if (v.value.trim() && v.source.trim()) void done(); }}>
      {ask && <div className="mk-ask">"{ask}"</div>}
      <div className="field-row">
        <div className="field"><span>{def.name}</span>
          {def.criterion ? <span className="seg small-seg nocap" role="group" aria-label={def.name}>{["yes", "no"].map((x) => <button key={x} type="button" className={v.value === x ? "on" : ""} aria-pressed={v.value === x} onClick={() => put({ value: x })}>{x === "yes" ? "Yes" : "No"}</button>)}</span>
            : def.signals ? <select aria-label={def.name} value={v.value} onChange={(e) => put({ value: e.target.value })}><option value="">Choose</option>{world.market.signals.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              : <input autoFocus aria-label={def.name} value={v.value} onChange={(e) => put({ value: e.target.value })} />}
        </div>
        <label className="field"><span>How we know</span><select value={v.sure} onChange={(e) => put({ sure: e.target.value })}>{HOW.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="field"><span>Where from</span><input value={v.source} placeholder="I0055, a page, or who said it" onChange={(e) => put({ source: e.target.value })} /></label>
      </div>
      <label className="field"><span>In their words, if they said more</span><input value={v.quote} onChange={(e) => put({ quote: e.target.value })} /></label>
      <div className="actions">
        <button className="primary" disabled={busy || !v.value.trim() || !v.source.trim()}>Save</button>
        <button type="button" disabled={busy || !v.source.trim()} title="Say where you looked, and nobody looks there again for six months" onClick={() => void done(true)}>I looked there, and nothing</button>
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
};
export const Bar: React.FC<{ parts: { n: number; t: string; cls: string }[]; label: string }> = ({ parts, label }) => {
  const total = parts.reduce((a, p) => a + p.n, 0);
  return <span className="mk-bar" role="img" aria-label={`${label}: ${parts.map((p) => `${p.n} ${p.t}`).join(", ")}`} title={parts.map((p) => `${p.n} ${p.t}`).join(", ")}>{parts.filter((p) => p.n).map((p) => <i key={p.t} className={p.cls} style={{ flexGrow: p.n / total }} />)}</span>;
};
