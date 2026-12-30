import React from "react";
import { Section } from "../../components/base/ui";
import { type CampaignRules, DEFAULTS } from "../../lib/brain/config";
import { campaignsIn, ownCampaigns, putCampaign, stopsOf } from "../../lib/brain/settings";
import { type Editing, Field, SaveBar } from "./parts";

type Numbers = "daily_limit" | "second_after" | "spoken_days" | "silence_days" | "later_days";
export const CampaignsPart: React.FC<{ d: Editing }> = ({ d }) => {
  const { value, set } = d;
  const own = ownCampaigns(value.config);
  const now = campaignsIn(value.config);
  const usual = DEFAULTS.campaigns;
  const put = (key: keyof CampaignRules, v: string | number) => set(putCampaign(value, key, v));
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);
  const number = (key: Numbers, t: string, help: string) => (
    <Field t={t} help={help} className="set-number"><input inputMode="numeric" value={typeof own[key] === "number" ? String(own[key]) : ""} placeholder={String(usual[key])} onChange={(e) => put(key, digits(e.target.value) && Number(digits(e.target.value)))} /></Field>
  );
  const [from, to] = typeof own.hours === "string" ? own.hours.split("-") : now.hours.split("-");
  const stops = stopsOf(now.stop_if);
  // At least one rule stays, because a campaign that never stops cannot start.
  const stop = (key: "bounced" | "no", v: string) => {
    const next = { ...stops, [key]: digits(v) };
    put("stop_if", Object.entries(next).filter(([, n]) => Number(n)).map(([k, n]) => `${k} = ${Number(n)}`).join("; "));
  };
  return (
    <>
      <p className="muted set-lead">First messages to companies that do not know us. These numbers protect them, and our address.</p>
      <Section title="What a new campaign starts with">
        <div className="field-row">
          {number("daily_limit", "Messages a day, at most", "First and second messages together.")}
          {number("second_after", "Days until the second message", "It goes only if they have not answered.")}
        </div>
        <Field t="Hours, in the place of whoever reads it" group>
          <div className="set-hours"><input type="time" aria-label="From" value={from ?? ""} onChange={(e) => put("hours", `${e.target.value}-${to ?? ""}`)} /> to <input type="time" aria-label="To" value={to ?? ""} onChange={(e) => put("hours", `${from ?? ""}-${e.target.value}`)} /></div>
        </Field>
        <Field t="It stops by itself after" group help="Whichever comes first. There is always one, so that nothing goes on when it goes wrong.">
          <div className="set-hours"><input inputMode="numeric" aria-label="Messages that bounce" value={stops.bounced ?? ""} onChange={(e) => stop("bounced", e.target.value)} /> that bounce, or <input inputMode="numeric" aria-label="People who say no" value={stops.no ?? ""} onChange={(e) => stop("no", e.target.value)} /> who say no</div>
        </Field>
        <p className="muted small">The campaigns that exist keep what they have. Each one is changed in its own page.</p>
      </Section>
      <Section title="How long we wait, in all of them">
        {number("spoken_days", "Days since we last spoke with them", "With fewer than these, it is not a cold message, so it does not go in a campaign.")}
        {number("silence_days", "Days without an answer", "After the last message. Then it counts as no answer.")}
        {number("later_days", "Days until we come back to a \"not now\"", "Only when they gave no date.")}
      </Section>
      <SaveBar d={d} />
    </>
  );
};
