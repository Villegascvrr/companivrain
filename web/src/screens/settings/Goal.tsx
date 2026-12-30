import React from "react";
import { Section } from "../../components/base/ui";
import { type Goal, GOALS, goalSentence, put, pipesOf, resultOf } from "../../lib/brain/settings";
import { fileHref } from "../../store";
import { goalOf } from "../rhythm";
import { type Editing, Field, Pills, SaveBar } from "./parts";

export const GoalPart: React.FC<{ d: Editing }> = ({ d }) => {
  const { value, set, x } = d;
  const g = value.goal!;
  const change = (c: Partial<Goal>) => set({ ...value, goal: { ...g, ...c } });
  const count = (counts: boolean) => set({ ...put(value, "goal_counts", counts ? "won" : undefined), goal: { ...g, counts } });
  const won = (pipesOf(value.config)[0]?.stages ?? []).filter((s) => resultOf(s) === "won");
  const n = x.rows.deals.filter((r) => won.some((s) => s.id === r.stage)).length;
  const said = goalSentence(g);
  const shown = said ? goalOf(`## The goal\n\n**${said}**\n`, g.counts ? n : undefined) : null;
  const free = !!g.free;
  return (
    <>
      <p className="muted set-lead">One number and one date. Numbers shows how far you are, and the agent chooses what comes first with it in mind.</p>
      <Section title="The goal">
        {free ? (
          <Field t="In one sentence" help={<>Start with the number, so that the app can count. <button type="button" className="link small" onClick={() => change({ free: "" })}>Write it in three parts</button></>}><input value={g.free} onChange={(e) => change({ free: e.target.value })} /></Field>
        ) : (
          <div className="field-row">
            <Field t="How many"><input inputMode="numeric" value={g.many} placeholder="10" onChange={(e) => change({ many: e.target.value.replace(/[^\d,]/g, "") })} /></Field>
            <Field t="Of what"><input value={g.what} placeholder="paying customers" onChange={(e) => change({ what: e.target.value })} /></Field>
            <Field t="By when"><input value={g.by} placeholder="30 June 2027" onChange={(e) => change({ by: e.target.value })} /></Field>
          </div>
        )}
        <Field t="How far you are" group help={g.counts ? `It counts the deals in ${won.map((s) => s.name).join(" and ")}.` : "Somebody writes the number here, or tells the agent."}>
          <Pills label="How far you are" of={[["won", "Count the deals won"], ["said", "I write it"]]} value={g.counts ? "won" : "said"} set={(v) => count(v === "won")} />
        </Field>
        {!g.counts && <Field t="Today" className="set-short"><input inputMode="numeric" value={g.now} placeholder="0" onChange={(e) => change({ now: e.target.value.replace(/[^\d,]/g, "") })} /></Field>}
      </Section>
      <Section title="In Numbers it looks like this">
        <div className="panel-goal set-preview">
          <span className="g-tile-l">The goal</span>
          {shown?.target ? (
            <>
              <span className="panel-hero">{shown.now} <span>of {shown.target.toLocaleString("en-GB")}</span></span>
              <span className="g-meter" aria-hidden><span style={{ width: `${Math.min(100, (100 * shown.now!) / shown.target)}%` }} /></span>
            </>
          ) : <span className="panel-hero">{n} <span>won</span></span>}
          <span className="small">{shown?.text ?? "No goal yet."}</span>
        </div>
        <p className="muted small">It is the first sentence of <a href={fileHref(GOALS)}>the document of the goal</a>, where the bets of each week are too. The rest of the document stays as it is.</p>
      </Section>
      <SaveBar d={d} />
    </>
  );
};
