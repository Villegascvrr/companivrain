import React from "react";
import { Section } from "../../components/base/ui";
import { same } from "../../lib/brain/brainJson";
import { gtmOf, type GtmRules, type Person } from "../../lib/brain/config";
import { put } from "../../lib/brain/settings";
import { type Editing, Field, SaveBar, Tick } from "./parts";

// Who answers whoever writes first, and what the numbers of go to market count. scripts/inbound.py and scripts/gtm.py read them.
export const GtmPart: React.FC<{ d: Editing }> = ({ d }) => {
  const { value, set } = d;
  const own = gtmOf(value.config.gtm);
  const was = d.base.config.gtm;
  const change = (next: Partial<GtmRules>) => set(put(value, "gtm", same({ ...own, ...next }, gtmOf(was)) ? was : { ...own, ...next }));
  const people = ((value.config.people ?? []) as unknown as Person[]).filter((p) => !p.left);
  const kinds = [...new Set([...((value.config.expense_categories ?? []) as string[]), ...own.cost_categories])];
  const digits = (t: string, top: number) => Math.min(top, Number(t.replace(/\D/g, "") || 0));
  return (
    <>
      <p className="muted set-lead">The page <a href="#/app/gtm">Go to market</a> counts with these, and the agent says who has kept a stranger waiting.</p>
      <Section title="When somebody writes to us first">
        <div className="field-row">
          <Field t="Who answers"><select value={own.answered_by} onChange={(e) => change({ answered_by: e.target.value })}><option value="">Nobody yet</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field t="In how many working days" help="From their first message to our first answer."><input inputMode="numeric" value={own.answer_days} onChange={(e) => change({ answer_days: digits(e.target.value, 30) || 1 })} /></Field>
        </div>
      </Section>
      <Section title="What it costs to win a customer">
        <Field t="Kinds of expense that count" group help="Only what is spent to find and to win customers. The hours of whoever sells are not in it.">
          {kinds.map((k) => <Tick key={k} on={own.cost_categories.includes(k)} set={(on) => change({ cost_categories: on ? [...own.cost_categories, k] : own.cost_categories.filter((x) => x !== k) })}>{k}</Tick>)}
        </Field>
        <Field t="What is left of 100 that they pay" className="set-short" help="Your margin, after what the product costs you. With it, the page says in how many months a customer gives back what it cost. Zero, and it says nothing."><input inputMode="numeric" value={own.margin} onChange={(e) => change({ margin: digits(e.target.value, 100) })} /></Field>
      </Section>
      <SaveBar d={d} />
    </>
  );
};
