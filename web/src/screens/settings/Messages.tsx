import React, { useState } from "react";
import { Section } from "../../components/base/ui";
import { guard, toRegExp } from "../../lib/gtm/guard";
import { memberName } from "../../lib/brain/config";
import { shortDate } from "../../lib/text/dates";
import { noAccents } from "../../lib/docs/docs";
import { channelsOf, newId, patternOf, type Rule, ruleName } from "../../lib/brain/settings";
import { fileHref } from "../../store";
import { AddOne, type Editing, Field, Pills, Rows, SaveBar, useOpen } from "./parts";

const works = (pattern: string) => {
  try {
    return !!toRegExp(pattern);
  } catch {
    return false;
  }
};

// The numbers that a rule may have, with their names.
const NUMBERS: [keyof Rule, string, number][] = [
  ["max_words", "Words at most", 1], ["max_letters", "Letters at most", 1], ["max_questions", "Questions at most", 0], ["max_requests", "Things asked at most", 0],
  ["max_same_starts", "Sentences in a row that start the same, at most", 1], ["max", "Messages without an answer, at most", 1], ["days", "Days", 1],
];
const MOMENTS: [string, string][] = [["first", "The first message"], ["cold", "While they have not answered"], ["again", "When we write again"], ["reply", "When we answer"], ["known", "With somebody we know"]];
const moments = (r: Rule) => (r.when ?? []).map((w) => MOMENTS.find(([id]) => id === w)?.[1].toLowerCase() ?? w).join(", ");
const SHOW: [string, string][] = [["all", "All"], ["block", "Stop"], ["warn", "Warn"], ["ours", "Added by us"], ["off", "Off"]];

export const MessagesPart: React.FC<{ d: Editing; item: string }> = ({ d, item }) => {
  const { value, set } = d;
  const [open, setOpen] = useOpen(item);
  const [text, setText] = useState("");
  const written = channelsOf(value.config).filter((c) => c.written && !c.off);
  const [channel, setChannel] = useState("email");
  const [moment, setMoment] = useState("first");
  const [show, setShow] = useState("all");
  const [q, setQ] = useState("");
  const rules = value.rules ?? [];
  const write = (next: Rule[]) => set({ ...value, rules: next });
  const rule = (id: string) => rules.find((r) => r.id === id)!;
  const change = (id: string, c: Partial<Rule>) =>
    write(rules.map((r) => {
      if (r.id !== id) return r;
      const next = { ...r, ...c };
      if (!next.off) delete next.off;
      if (!next.channels?.length) delete next.channels;
      if (!next.do) delete next.do;
      if (!next.allow) delete next.allow;
      return next;
    }));
  const usable = rules.filter((r) => [r.pattern, ...Object.values(r.also ?? {})].every((p) => p === undefined || works(p)));
  const found = text.trim() ? guard(text, channel, usable, { when: moment, cold: moment === "first" }) : null;
  const words = rules.filter((r) => r.words);
  const asked = noAccents(q).split(/\s+/).filter(Boolean);
  const listed = rules.filter((r) => r.id === open || ((show === "all" || (show === "off" ? r.off : show === "ours" ? r.by || r.words : !r.off && r.level === show)) && asked.every((w) => noAccents(`${ruleName(r)} ${r.why} ${r.do ?? ""} ${r.said ?? ""} ${(r.words ?? []).join(" ")}`).includes(w))));
  return (
    <>
      <p className="muted set-lead">Before a message goes out, it is checked against these. One that stops the message has to be corrected first. One that only warns lets a person decide. The app, the agent and the campaigns use the same list. <a href={fileHref("playbooks/messages.md")}>How we write, with the reasons</a>.</p>
      <Section title="Rules" n={rules.filter((r) => !r.off).length}>
        {!rules.length && <p className="muted">There are no rules yet. Start with the words you never want to see.</p>}
        {rules.length > 12 && (
          <div className="set-filter">
            <Pills label="Which rules" of={SHOW} value={show} set={setShow} />
            <input type="search" value={q} aria-label="Search the rules" placeholder="Search the rules" onChange={(e) => setQ(e.target.value)} />
          </div>
        )}
        {rules.length > 0 && !listed.length && <p className="muted small">No rule is like that. <button className="link" onClick={() => { setShow("all"); setQ(""); }}>See all of them</button></p>}
        <Rows
          ids={listed.map((r) => r.id)}
          name={(id) => ruleName(rule(id))}
          open={open}
          setOpen={setOpen}
          head={(id) => {
            const r = rule(id);
            return (
              <>
                <label className="set-on"><input type="checkbox" checked={!r.off} aria-label={`${ruleName(r)}, on or off`} onChange={(e) => change(id, { off: !e.target.checked })} /></label>
                <span className={`set-who ${r.off ? "off" : ""}`}><b>{ruleName(r)}</b><span className="muted small">{r.why}</span></span>
                {!r.off && <span className={`tag ${r.level === "block" ? "bad" : "amber"}`}>{r.level === "block" ? "stops" : "warns"}</span>}
              </>
            );
          }}
          body={(id) => {
            const r = rule(id);
            return (
              <>
                <Field t="When it finds something" group><Pills label="When it finds something" of={[["block", "Stops the message"], ["warn", "Only warns"]]} value={r.level} set={(v) => change(id, { level: v as "warn" })} /></Field>
                {r.words && <Field t="The words, one in each line"><textarea rows={Math.max(3, r.words.length + 1)} value={r.words.join("\n")} onChange={(e) => { const next = e.target.value.split("\n"); change(id, { words: next, pattern: patternOf(next) }); }} /></Field>}
                {(r.said || r.by) && <p className="small muted">{r.by ? memberName(r.by) : "Somebody"} said it{r.date && ` on ${shortDate(r.date)}`}{r.said && <>. "{r.said}"</>}{r.replaces?.length ? ` It replaces ${r.replaces.map((x) => `"${ruleName({ id: x } as Rule)}"`).join(", ")}.` : ""}</p>}
                {r.replaced_by && <p className="small muted">"{ruleName({ id: r.replaced_by } as Rule)}" took its place.</p>}
                {NUMBERS.filter(([k]) => typeof r[k] === "number").map(([k, t, min]) => <Field key={k} t={t} className="set-short"><input type="number" min={min} value={(r[k] as number) || (min ? "" : 0)} onChange={(e) => change(id, { [k]: Number(e.target.value) })} /></Field>)}
                <Field t="Why" help="Whoever writes reads this, a person or the agent."><input value={r.why} onChange={(e) => change(id, { why: e.target.value })} /></Field>
                <Field t="What to do instead"><input value={r.do ?? ""} onChange={(e) => change(id, { do: e.target.value })} /></Field>
                {(r.bad || r.good) && <dl className="set-pair small">{r.bad && <><dt>Instead of</dt><dd>{r.bad}</dd></>}{r.good && <><dt>Write</dt><dd>{r.good}</dd></>}</dl>}
                {r.link && <p className="small muted"><a href={r.link} target="_blank" rel="noreferrer">Where it comes from</a></p>}
                {!!r.when?.length && <p className="small muted">It looks at {moments(r)}.</p>}
                {(r.pattern !== undefined || r.also) && !r.words && <Field t="Fine for us" help="What this rule may find and we want to say anyway, one in each line."><textarea rows={2} value={(r.allow ?? []).join("\n")} onChange={(e) => change(id, { allow: e.target.value ? e.target.value.split("\n") : undefined })} /></Field>}
                <Field t="Where" group help="None chosen: in all of them.">
                  <div className="quick-dates">{written.map((c) => <button key={c.id} type="button" className={r.channels?.includes(c.id) ? "on" : ""} aria-pressed={!!r.channels?.includes(c.id)} onClick={() => change(id, { channels: r.channels?.includes(c.id) ? r.channels.filter((y) => y !== c.id) : [...(r.channels ?? []), c.id] })}>{c.name}</button>)}</div>
                </Field>
                {r.pattern !== undefined && !r.words && (
                  <details><summary className="small">Pattern</summary>
                    <Field t="A regular expression, for whoever knows them" help={works(r.pattern) ? undefined : "It does not work like this, so the rule finds nothing."}><textarea rows={3} className="set-code" value={r.pattern} onChange={(e) => change(id, { pattern: e.target.value.replace(/\n/g, "") })} /></Field>
                    {Object.entries(r.also ?? {}).map(([language, p]) => <Field key={language} t={`The same in ${language}`} help={works(p) ? undefined : "It does not work like this, so the rule finds nothing."}><textarea rows={3} className="set-code" value={p} onChange={(e) => change(id, { also: { ...r.also, [language]: e.target.value.replace(/\n/g, "") } })} /></Field>)}
                  </details>
                )}
                <div className="actions"><button className="link danger" onClick={() => { write(rules.filter((y) => y.id !== id)); setOpen(null); }}>Remove this rule</button></div>
              </>
            );
          }}
        />
        <AddOne
          what="Do not write it"
          hint="A word or a sentence we never write"
          onAdd={(w) => {
            // They go together in one rule, and the first one makes it.
            const mine = words.find((r) => r.id === "words-we-do-not-write");
            const all = [...(mine?.words ?? []).filter((y) => y.trim()), w];
            if (mine) change(mine.id, { words: all, pattern: patternOf(all) });
            else write([...rules, { id: rules.some((r) => r.id === "words-we-do-not-write") ? newId("words we do not write", rules.map((r) => r.id)) : "words-we-do-not-write", level: "warn", words: all, pattern: patternOf(all), why: "We do not talk like that.", do: "Say it another way.", by: d.x.me, date: d.x.day }]);
            setOpen("words-we-do-not-write");
          }}
        />
      </Section>
      <Section title="Try it on a text">
        <Pills label="Channel" of={written.map((c) => [c.id, c.name])} value={channel} set={setChannel} />
        <Pills label="Moment" of={[["first", "To a stranger"], ["known", "To somebody we know"]]} value={moment} set={setMoment} />
        <Field t="A message"><textarea rows={4} value={text} placeholder="Paste a message. It is not saved or sent." onChange={(e) => setText(e.target.value)} /></Field>
        {found && (found.length ? found.map((f) => <div key={f.id} className="small set-found"><span className={`tag ${f.level === "block" ? "bad" : "amber"}`}>{f.level === "block" ? "stops" : "warns"}</span> <b>{f.found}</b> <span className="muted">{f.why} {f.do}</span></div>) : <div className="small">Nothing to correct.</div>)}
      </Section>
      <SaveBar d={d} />
    </>
  );
};
