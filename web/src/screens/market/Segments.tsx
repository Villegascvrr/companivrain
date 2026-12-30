import React, { useMemo, useState } from "react";
import { Ellipsis, Pencil, Plus, Send } from "lucide-react";
import { Drawer, DrawerHead } from "../../components/base/Drawer";
import { ask } from "../../components/base/Dialog";
import { MenuButton } from "../../components/base/Menu";
import { Ico, Section } from "../../components/base/ui";
import type { Crm } from "../../lib/crm/crm";
import { today } from "../../lib/text/dates";
import { amount, type Coverage, joined, opposite, type Segment, type World, wrongMarket } from "../../lib/gtm/market";
import { preview, type SegmentChange, segmentPlan, tagPlan } from "../../lib/gtm/marketWrites";
import { useParam } from "../../lib/screen/urlState";
import { go } from "../../store";
import { columnsOf, CompanyLink, inWords, plural, RuleBuilder, TierTag, useSave } from "./parts";

// The market in parts. A segment is a rule, so it fills itself, and what a person says by hand goes before the rule.

const Reach: React.FC<{ r: Coverage }> = ({ r }) => {
  if (!r.market) return <span className="muted small">not counted yet</span>;
  const share = r.market.n ? r.companies.length / r.market.n : 0;
  if (r.companies.length > r.market.n) return <span className="late small">We have {r.companies.length} and only {r.market.n} were counted. Count again</span>;
  return <span className="mk-reach" title={`${r.market.how}${r.market.source ? ` (${r.market.source})` : ""}`}><span className="mk-bar"><i className="good" style={{ flexGrow: Math.min(1, share) }} /><i className="unknown" style={{ flexGrow: Math.max(0, 1 - share) }} /></span>{r.companies.length} of {r.market.sure === "estimate" ? "about " : ""}{r.market.n}</span>;
};

type Draft = { name: string; rule: string; say: string; n: string; how: string; source: string; sure: "counted" | "estimate" };
const SegmentForm: React.FC<{ world: World; crm: Crm; s?: Segment; by: string; onClose: () => void }> = ({ world, crm, s, by, onClose }) => {
  const save = useSave();
  const m = s?.market;
  const [v, setV] = useState<Draft>({ name: s?.name ?? "", rule: s?.rule ?? "", say: s?.say ?? "", n: m ? String(m.n) : "", how: m?.how ?? "", source: m?.source ?? "", sure: m?.sure ?? "counted" });
  const [part, setPart] = useState<"" | "divide" | "join">("");
  const [cut, setCut] = useState({ name: "", rule: "" });
  const [other, setOther] = useState({ id: "", name: "", rule: "" });
  const put = (x: Partial<Draft>) => setV({ ...v, ...x });
  const near = world.market.segments.filter((x) => x.by === by && x.id !== s?.id);
  // What it would hold with this rule, before it is saved.
  const seen = useMemo(() => {
    const id = s?.id ?? "a-new-one";
    const next = { ...(s ?? { id, by }), name: v.name || "New", rule: v.rule };
    const market = { ...world.market, segments: s ? world.market.segments.map((x) => (x.id === id ? next : x)) : [...world.market.segments, next] };
    const bad = wrongMarket(market, columnsOf(crm).concat("segments"), false).map((w) => w.replace(/^[^:]+: /, "").replace("a-new-one", "It"));
    const w = preview(world, market);
    return { bad, rows: bad.length ? [] : w.companies.filter((c) => w.buyer(c) && w.segmentsOf(c).includes(id)), two: bad.length ? 0 : w.coverage().two.filter(([, ids]) => ids.includes(id)).length };
  }, [world, crm, s, by, v.name, v.rule]);
  const run = async (c: SegmentChange, done: string) => (await save(segmentPlan(world, columnsOf(crm), c), done)) && onClose();
  const counted = v.n.trim() ? { n: Math.round(Number(v.n)), sure: v.sure, how: v.how.trim(), source: v.source.trim(), on: m && m.n === Number(v.n) && m.how === v.how ? m.on ?? today() : today() } : undefined;
  const ready = v.name.trim() && !seen.bad.length && (!v.n.trim() || (Number(v.n) >= 0 && v.how.trim()));
  const submit = () => run(s ? { act: "change", id: s.id, name: v.name.trim(), rule: v.rule, say: v.say.trim(), market: counted } : { act: "add", name: v.name.trim(), by, rule: v.rule, say: v.say.trim() }, s ? "Saved" : `${v.name} is a segment now`);
  const auto = other.id && s ? (() => { try { return joined(s.rule ?? "", world.segment.get(other.id)?.rule ?? ""); } catch { return ""; } })() : "";
  const rest = (() => { try { return opposite(cut.rule); } catch { return ""; } })();
  return (
    <Drawer onClose={onClose} className="wide" label={s?.name ?? "New segment"}>
      <DrawerHead onClose={onClose}>{s?.name ?? "New segment"}</DrawerHead>
      {s && !part && <div className="actions">
        <button className="small" onClick={() => setPart("divide")}>Divide in two</button>
        {near.length > 0 && <button className="small" onClick={() => setPart("join")}>Join with another</button>}
        <button className="link small danger" onClick={() => void ask(`Remove the segment ${s.name}? The companies stay.`).then((yes) => yes && run({ act: "remove", id: s.id }, `${s.name} is gone`))}>Remove</button>
      </div>}
      <label className="field"><span>Name</span><input value={v.name} onChange={(e) => put({ name: e.target.value })} /></label>
      <div className="field" role="group" aria-label="Who is in it"><span>Who is in it</span><RuleBuilder m={world.market} rows={crm.companies} value={v.rule} set={(rule) => put({ rule })} /></div>
      {seen.bad.length > 0 ? <div className="small late" role="alert">{seen.bad.join(". ")}</div> : (
        <div className="mk-inside small"><b>{!v.rule && !seen.rows.length ? "With no condition, only who you put in by hand." : `${plural(seen.rows.length, "company", "companies")} today.`}</b> {seen.rows.slice(0, 12).map((c) => c.name).join(", ")}{seen.rows.length > 12 && ` and ${seen.rows.length - 12} more`}{seen.two > 0 && <span className="late"> {seen.two} of them would be in two segments, and only one can be true.</span>}</div>
      )}
      <label className="field"><span>What we say to them</span><input value={v.say} placeholder="The first thing they would want to know" onChange={(e) => put({ say: e.target.value })} /></label>
      {s && <div className="field-row">
        <label className="field"><span>How many there are</span><input inputMode="numeric" value={v.n} onChange={(e) => put({ n: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="field"><span>How sure</span><select value={v.sure} onChange={(e) => put({ sure: e.target.value as "counted" })}><option value="counted">Counted by name</option><option value="estimate">Worked out from a part</option></select></label>
        <label className="field"><span>Where from</span><input value={v.source} placeholder="A register, a list, I0055" onChange={(e) => put({ source: e.target.value })} /></label>
      </div>}
      {s && v.n && <label className="field"><span>How it was counted</span><textarea rows={2} value={v.how} placeholder="Without this, nobody can count it again" onChange={(e) => put({ how: e.target.value })} /></label>}
      {s && part === "divide" && <div className="mk-box">
        <b>Divide it in two</b>
        <label className="field"><span>Name of the new one</span><input value={cut.name} onChange={(e) => setCut({ ...cut, name: e.target.value })} /></label>
        <div className="field" role="group" aria-label="Who goes to the new one"><span>Who goes to the new one, by one condition</span><RuleBuilder m={world.market} rows={crm.companies} value={cut.rule} set={(rule) => setCut({ ...cut, rule })} /></div>
        {rest && <p className="small muted">In {s.name} stay the ones where {inWords(world.market, rest)}.</p>}
        <div className="actions"><button disabled={!cut.name.trim() || !rest} onClick={() => void run({ act: "split", id: s.id, name: cut.name.trim(), rule: cut.rule }, "Two segments now")}>Divide</button><button className="link" onClick={() => setPart("")}>Cancel</button></div>
      </div>}
      {s && part === "join" && <div className="mk-box">
        <b>Join it with another one</b>
        <label className="field"><span>Which one</span><select value={other.id} onChange={(e) => setOther({ ...other, id: e.target.value })}><option value="">Choose</option>{near.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        {other.id && (auto ? <p className="small muted">In it, the ones where {inWords(world.market, auto)}.</p> : <div className="field" role="group" aria-label="The rule for both"><span>These two rules do not join by themselves. The rule for both is</span><RuleBuilder m={world.market} rows={crm.companies} value={other.rule} set={(rule) => setOther({ ...other, rule })} /></div>)}
        <label className="field"><span>Name</span><input value={other.name} placeholder={other.id ? `${s.name} and ${world.segment.get(other.id)?.name.toLowerCase()}` : ""} onChange={(e) => setOther({ ...other, name: e.target.value })} /></label>
        <div className="actions"><button disabled={!other.id || !(auto || other.rule)} onClick={() => void run({ act: "merge", id: s.id, with: other.id, name: other.name.trim(), rule: auto ? "" : other.rule }, "One segment now")}>Join</button><button className="link" onClick={() => setPart("")}>Cancel</button></div>
      </div>}
      <div className="drawer-foot">
        <button onClick={onClose}>Cancel</button><button className="primary" disabled={!ready} onClick={() => void submit()}>{s ? "Save" : "Add"}</button>
      </div>
    </Drawer>
  );
};

// What is counted of each segment. A zero is left empty, so that what there is stands out.
const COUNTS: [string, string, (r: Coverage) => number][] = [
  ["Companies", "How many we have in it", (r) => r.companies.length],
  ["Best", "Those of the first tier", (r) => r.best],
  ["Written to", "We have been in touch", (r) => r.touched],
  ["Answered", "They have answered", (r) => r.answered],
  ["Open deals", "Companies with an open deal", (r) => r.open],
  ["Won", "They have bought", (r) => r.won],
];
export const Segments: React.FC<{ world: World; crm: Crm }> = ({ world, crm }) => {
  const save = useSave();
  const [open, setOpen] = useState<{ s?: Segment; by: string } | null>(null);
  const [inside, setInside] = useParam("in");
  const { rows, none, two } = world.coverage();
  const main = world.market.divisions.find((d) => d.main);
  return (
    <>
      {(two.length > 0 || none.length > 0) && <Section title="Companies to place by hand" n={two.length + none.length}>
        <ul className="mk-list">
          {two.map(([c, ids]) => <li key={c.company_id + ids.join()}><CompanyLink c={c} /> fits {ids.length === 2 ? "two segments" : `${ids.length} segments`}, and only one can be true. Which one? {ids.map((i) => <button key={i} className="small" onClick={() => void save(tagPlan(world, c, i, "in"), `${c.name} is in ${world.segment.get(i)!.name}`)}>{world.segment.get(i)!.name}</button>)}</li>)}
          {none.slice(0, 12).map((c) => {
            const maybe = world.placed(c).get(main?.id ?? "")?.[1] ?? [];
            return <li key={c.company_id}><CompanyLink c={c} /> has no segment in "{main?.name}". <span className="muted small">{maybe.length ? "We do not know enough about it yet. " : ""}Put it in </span>{rows.filter((r) => r.by === main?.id).map((r) => <button key={r.id} className="small" onClick={() => void save(tagPlan(world, c, r.id, "in"), `${c.name} is in ${r.name}`)}>{r.name}</button>)}</li>;
          })}
          {none.length > 12 && <li className="muted small">And {none.length - 12} more with no segment.</li>}
        </ul>
      </Section>}
      {world.market.divisions.map((d) => {
        const here = rows.filter((r) => r.by === d.id);
        return (
          <Section key={d.id} title={d.name} n={here.length} extra={<button onClick={() => setOpen({ by: d.id })}><Ico i={Plus} size={14} /> Segment</button>}>
            {!here.length ? <p className="muted small">Not divided this way. It is worth it when you would say something different to each part.</p> : (
              <div className="table-wrap">
                <table className="grid mk-segs">
                  <thead><tr><th>Segment</th>{COUNTS.map(([t, d]) => <th key={t} className="num" title={d}>{t === "Best" && world.levels[0] ? `Tier ${world.levels[0]}` : t}</th>)}<th>Of all there are</th><th className="num">Money</th><th><span className="cp-sr">Actions</span></th></tr></thead>
                  <tbody>
                    {here.map((r) => (
                      <React.Fragment key={r.id}>
                        <tr className={inside === r.id ? "on" : ""}>
                          <td className="mk-seg-n"><button className="link mk-seg-t" aria-expanded={inside === r.id} onClick={() => setInside(inside === r.id ? "" : r.id)}>{r.name}</button><div className="small muted">{inWords(world.market, r.rule)}</div></td>
                          {COUNTS.map(([t, d, of]) => <td key={t} className="num" data-t={t === "Best" && world.levels[0] ? `Tier ${world.levels[0]}` : t} title={d}>{of(r) || ""}</td>)}
                          <td className="mk-seg-m"><Reach r={r} />{r.maybe > 0 && <div className="small muted">{r.maybe} more that we do not know enough about</div>}</td>
                          <td className="num" data-t="Money">{r.money ? amount(r.money) : ""}</td>
                          <td className="mk-seg-a"><MenuButton label={`More for ${r.name}`} className="page-more small" side="right" items={() => [
                            { t: "Change it", i: Pencil, run: () => setOpen({ s: world.segment.get(r.id), by: d.id }) },
                            ...(r.companies.length ? [{ t: "Start a campaign with them", i: Send, run: () => go(`#/app/campaigns?new=1&market=${r.id}`) }] : []),
                          ]}><Ico i={Ellipsis} /></MenuButton></td>
                        </tr>
                        {inside === r.id && <tr className="mk-seg-in"><td colSpan={COUNTS.length + 4}>
                          {r.say && <div className="small">What we say to them: {r.say}</div>}
                          <ul className="mk-list">
                            {r.companies.map((i) => world.rowOf.get(i)!).map((c) => <li key={c.company_id}><CompanyLink c={c} /> <TierTag tier={world.tier(c)} world={world} /> {world.tags(c).includes(r.id) ? <button className="link small" onClick={() => void save(tagPlan(world, c, r.id, "auto"), `${c.name} goes where the rule says`)}>Put here by hand. Go back to the rule</button> : <button className="link small" onClick={() => void save(tagPlan(world, c, r.id, "out"), `${c.name} is out of ${r.name}`)}>Not one of these</button>}</li>)}
                            {!r.companies.length && <li className="muted">Nobody yet.</li>}
                          </ul>
                        </td></tr>}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        );
      })}
      {open && <SegmentForm key={open.s?.id ?? "new"} world={world} crm={crm} s={open.s} by={open.by} onClose={() => setOpen(null)} />}
    </>
  );
};
