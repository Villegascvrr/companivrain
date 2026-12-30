import React, { useMemo, useState } from "react";
import { useLocal } from "../../lib/screen/local";
import { Section } from "../../components/base/ui";
import { memberName } from "../../lib/brain/config";
import type { Crm } from "../../lib/crm/crm";
import { shortDate } from "../../lib/text/dates";
import { ABOUT, type AboutWhat, amount, type Criterion, isAgainst, type Kind, KINDS, type Market, moves, rulesOf, type World, wrongMarket } from "../../lib/gtm/market";
import { backTo, preview, profilePlan } from "../../lib/gtm/marketWrites";
import { ENOUGH, median } from "../../lib/gtm/metrics";
import { newId } from "../../lib/brain/settings";
import { useBrain } from "../../store";
import { AddOne, Field, Pills, Rows, useOpen } from "../settings/parts";
import "../settings/settings.css";
import { Bar, changeInWords, columnsOf, CompanyLink, inWords, lower, readable, RuleBuilder, TierTag, useSave } from "./parts";

// The profile of a good customer: its conditions, the people, who proves it and the versions it has had.

type Kept = { base: Market; draft: Market };
const GROUPS: [Kind, string][] = [["must", "All of these have to be true"], ["adds", "These put a company before others"], ["out", "Any of these rules a company out"]];

const useProfile = (world: World) => {
  const [kept, keep] = useLocal<Kept | null>("market-profile", null);
  const base = kept?.base ?? world.market;
  const draft = kept?.draft ?? world.market;
  return { base, draft, changed: !!kept, set: (next: Market) => keep(JSON.stringify(next) === JSON.stringify(base) ? null : { base, draft: next }), drop: () => keep(null) };
};

const SaveVersion: React.FC<{ world: World; crm: Crm; p: ReturnType<typeof useProfile> }> = ({ world, crm, p }) => {
  const { me } = useBrain();
  const save = useSave();
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const was = useMemo(() => preview(world, p.base), [world, p.base]);
  const changes = useMemo(() => moves(was, preview(world, p.draft)), [was, world, p.draft]);
  const wrong = useMemo(() => wrongMarket(p.draft, columnsOf(crm).concat("segments"), false).map((w) => w.replace(/^[^:]+: /, "")), [p.draft, crm]);
  if (!p.changed) return null;
  const rules = JSON.stringify(rulesOf(p.base)) !== JSON.stringify(rulesOf(p.draft));
  const go = async () => {
    setBusy(true);
    if (await save(profilePlan(was, columnsOf(crm), p.draft, me, why.trim()), rules ? `Version ${(p.base.history.at(-1)?.version ?? 0) + 1} saved` : "Saved")) {
      p.drop();
      setWhy("");
    }
    setBusy(false);
  };
  return (
    <div className="set-bar mk-save" role="region" aria-label="Changes to save">
      <div className="set-bar-txt">
        {rules ? <>
          <b>{changes.length ? `${changes.length} ${changes.length === 1 ? "company changes" : "companies change"} tier.` : "Nobody changes tier."}</b>{" "}
          {changes.slice(0, 6).map((x, i) => <span key={x.company.company_id}>{i ? ", " : ""}{x.company.name} {x.was || "none"} to {x.now || "none"}</span>)}{changes.length > 6 && ` and ${changes.length - 6} more`}
          <input className="mk-why" value={why} aria-label="Why it changes" placeholder="Why. Which customer proved it?" onChange={(e) => setWhy(e.target.value)} />
        </> : <b>Only the words change.</b>}
        {wrong.map((w) => <div key={w} className="small late" role="alert">{w}</div>)}
      </div>
      <button onClick={p.drop} disabled={busy}>Discard</button>
      <button className="primary" disabled={busy || wrong.length > 0 || (rules && !why.trim())} onClick={() => void go()}>{busy ? "Saving…" : rules ? "Save the new version" : "Save"}</button>
    </div>
  );
};

export const Profile: React.FC<{ world: World; crm: Crm }> = ({ world, crm }) => {
  const p = useProfile(world);
  const d = p.draft;
  const [open, setOpen] = useOpen("");
  const now = useMemo(() => (p.changed ? preview(world, d) : world), [world, d, p.changed]);
  const buyers = now.companies.filter(now.buyer);
  const states = (id: string) => {
    const n = { yes: 0, no: 0, unknown: 0 };
    for (const c of buyers) n[now.judge(c).find((x) => x.id === id)!.state]++;
    return n;
  };
  const change = (id: string, x: Partial<Criterion>) => p.set({ ...d, criteria: d.criteria.map((c) => (c.id === id ? Object.fromEntries(Object.entries({ ...c, ...x }).filter(([k, v]) => k === "name" || (v !== "" && v !== undefined))) as Criterion : c)) });
  const role = (id: string, x: object) => p.set({ ...d, roles: d.roles.map((r) => (r.id === id ? { ...r, ...x } : r)) });
  return (
    <div className="settings">
      {GROUPS.map(([kind, title]) => {
        const here = d.criteria.filter((c) => c.kind === kind);
        return (
          <Section key={kind} title={title} n={here.length}>
            {!here.length && <p className="muted small">{kind === "must" ? "Nothing yet. Start with one that you can ask on a call." : kind === "adds" ? "Nothing yet. What makes you call one company before another?" : "Nothing yet. What did the customers who left have in common?"}</p>}
            <Rows
              ids={here.map((c) => c.id)}
              name={(id) => d.criteria.find((c) => c.id === id)!.name}
              open={open}
              setOpen={setOpen}
              head={(id) => {
                const c = d.criteria.find((x) => x.id === id)!;
                const n = states(id);
                return (
                  <>
                    <span className="set-who"><b>{c.name || "No name"}</b><span className="muted small">{c.means}</span></span>
                    <span className="mk-count"><Bar label={c.name} parts={[{ n: n.yes, t: "yes", cls: kind === "out" ? "bad" : "good" }, { n: n.no, t: "no", cls: kind === "out" ? "good" : "bad" }, { n: n.unknown, t: "not known", cls: "unknown" }]} /><span className="small muted">{n.yes} yes, {n.no} no, {n.unknown} not known</span></span>
                  </>
                );
              }}
              body={(id) => {
                const c = d.criteria.find((x) => x.id === id)!;
                return (
                  <>
                    <Field t="Name"><input value={c.name} onChange={(e) => change(id, { name: e.target.value })} /></Field>
                    <Field t="What it means"><textarea rows={2} value={c.means ?? ""} onChange={(e) => change(id, { means: e.target.value })} /></Field>
                    <Field t="What proves it"><input value={c.counts ?? ""} onChange={(e) => change(id, { counts: e.target.value })} /></Field>
                    <Field t="What looks like a proof and is not"><input value={c.not ?? ""} onChange={(e) => change(id, { not: e.target.value })} /></Field>
                    <Field t="The question to ask them"><input value={c.ask ?? ""} onChange={(e) => change(id, { ask: e.target.value })} /></Field>
                    <Field t="What it does" group><Pills label="What it does" of={Object.entries(KINDS)} value={c.kind} set={(v) => change(id, { kind: v as Kind })} /></Field>
                    <Field t="What it is about" group><Pills label="What it is about" of={Object.entries(ABOUT)} value={c.about} set={(v) => change(id, { about: v as AboutWhat })} /></Field>
                    <Field t="Worked out from what we have" group help="Without a rule, somebody answers yes or no for each company, and says where it comes from. An answer goes before the rule."><RuleBuilder m={d} rows={crm.companies} own={id} value={c.read ?? ""} set={(v) => change(id, { read: v })} /></Field>
                    <Field t="Days until an answer is too old" className="set-short"><input type="number" min={1} value={c.days ?? ""} onChange={(e) => change(id, { days: e.target.value ? Number(e.target.value) : undefined })} /></Field>
                    <div className="actions"><button className="link danger" onClick={() => { p.set({ ...d, criteria: d.criteria.filter((x) => x.id !== id) }); setOpen(null); }}>Remove this condition</button></div>
                  </>
                );
              }}
            />
            <AddOne what="Condition" hint={kind === "must" ? "It has a budget for this" : kind === "adds" ? "They came to us" : "They want something else"} onAdd={(name) => {
              const id = newId(name, [...d.criteria, ...d.facts, ...d.segments].map((x) => x.id));
              p.set({ ...d, criteria: [...d.criteria, { id, name, about: "company", kind }] });
              setOpen(id);
            }} />
          </Section>
        );
      })}
      <SaveVersion world={world} crm={crm} p={p} />

      <Section title="What the ones who bought and the ones who did not say about it"><Learn world={now} /></Section>

      <Section title="The people" n={d.roles.length}>
        <p className="muted small set-lead">What somebody does there says which of these they are. {d.contacts.map((x, i) => `${x.upto ? `Up to ${x.upto} people` : i ? "With more" : "Always"}, we want to know ${x.people}`).join(". ")}.</p>
        <div className="mk-roles">
          {d.roles.map((r) => {
            const without = buyers.filter((c) => now.tier(c) !== now.levels.at(-1) && now.missing(c).gone.some((x) => x.id === r.id)).length;
            return (
              <div key={r.id} className="mk-role">
                <b>{r.name}</b>
                <span className="small muted">{r.why}</span>
                <label className="field"><span>Words in what they do there</span><input value={(r.words ?? []).join(", ")} onChange={(e) => role(r.id, { words: e.target.value.split(/,\s?/) })} /></label>
                <label className="field"><span>We need to know them</span><select value={r.need ?? ""} onChange={(e) => role(r.id, { need: e.target.value })}><option value="first">Before the first message</option><option value="deal">When a deal is going</option><option value="">When we can</option></select></label>
                <span className="small muted">{without ? `Not known at ${without} of the companies worth some work` : "Known everywhere it matters"}</span>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Versions" n={world.market.history.length}>
        {!world.market.history.length && <p className="muted small">The first one is written when you save.</p>}
        <ul className="mk-list">
          {[...world.market.history].reverse().map((v, i) => (
            <li key={v.version}>
              <b>{v.version}. {changeInWords(world.market, v.changed)}</b> <span className="small muted">{shortDate(v.date)}, {memberName(v.by)}</span>
              <div className="small">{v.why}{v.moved && <span className="muted">. Changed tier: {readable(v.moved, world)}</span>}</div>
              {i > 0 && !p.changed && <button className="link small" onClick={() => p.set(backTo(world.market, v))}>See who would change tier with this one</button>}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
};

// Who bought, who left and who said no, by each condition. With few cases it is a list to read, and not a conclusion.
const Learn: React.FC<{ world: World }> = ({ world }) => {
  const who = world.groups();
  const others = [...who.left, ...who.lost];
  const few = Math.min(who.bought.length, others.length) < ENOUGH;
  const count = (rows: typeof others, id: string) => {
    const n = { yes: 0, no: 0, unknown: 0 };
    for (const c of rows) n[world.judge(c).find((x) => x.id === id)!.state]++;
    return n;
  };
  if (!who.bought.length && !others.length) return <p className="muted">Nobody has bought and nobody has said no. Ask three people who have the problem, and write the profile as something to prove.</p>;
  const odd = who.bought.filter((c) => world.judge(c).some(isAgainst));
  const paid = who.bought.map((c) => world.value(c) ?? 0).filter(Boolean);
  const cell = (n: ReturnType<typeof count>, out: boolean) => <td><Bar label="answers" parts={[{ n: n.yes, t: "yes", cls: out ? "bad" : "good" }, { n: n.no, t: "no", cls: out ? "good" : "bad" }, { n: n.unknown, t: "not known", cls: "unknown" }]} /> <span className="small muted">{n.yes} yes, {n.no} no, {n.unknown} not known</span></td>;
  return (
    <>
      {few && <div className="notice review">Too few to conclude: {who.bought.length} bought, {who.left.length} left and {who.lost.length} said no. It takes {ENOUGH} on each side. Until then, read them one by one.</div>}
      {odd.map((c) => <div key={c.company_id} className="notice bad"><CompanyLink c={c} /> pays us and the profile rules it out ({lower(world.because(c))}). One of the two is wrong. Read that case first.</div>)}
      <div className="table-scroll"><table className="grid fun-table mk-learn">
        <thead><tr><th>Condition</th><th>The {who.bought.length} who bought</th><th>The {others.length} who left or said no</th></tr></thead>
        <tbody>{world.market.criteria.map((k) => <tr key={k.id}><td title={inWords(world.market, k.read)}>{k.name}</td>{cell(count(who.bought, k.id), k.kind === "out")}{cell(count(others, k.id), k.kind === "out")}</tr>)}</tbody>
      </table></div>
      {paid.length > 0 && <p className="small muted">A customer pays {amount(median(paid) ?? 0)} in the middle, from {amount(Math.min(...paid))} to {amount(Math.max(...paid))}.</p>}
      <details><summary className="small">Each case</summary><ul className="mk-list">
        {(["bought", "left", "lost"] as const).flatMap((k) => who[k].map((c) => <li key={c.company_id}><span className={`tag ${k === "bought" ? "ok" : "grey"}`}>{k === "lost" ? "said no" : k}</span> <CompanyLink c={c} /> <TierTag tier={world.tier(c)} world={world} /> <span className="small muted">{k === "bought" ? amount(world.value(c) ?? 0) : k === "left" ? world.facts.now(c.company_id, "left")?.value : world.dealsOf(c).map((x) => x.lost_reason).filter(Boolean).join("; ")}</span></li>))}
      </ul></details>
    </>
  );
};
