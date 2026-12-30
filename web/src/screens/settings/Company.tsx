import React, { useMemo, useState } from "react";
import { Section } from "../../components/base/ui";
import { isZone } from "../../lib/brain/brainJson";
import { DEFAULTS } from "../../lib/brain/config";
import { asImage, LOGO_MAX, LOGO_PATH, readLogo, useLogo } from "../../lib/brain/logo";
import { plural, put } from "../../lib/brain/settings";
import { LANGUAGES, languageName } from "../../lib/docs/twins";
import { type Editing, Field, Pills, SaveBar } from "./parts";

const USUAL = ["EUR", "USD", "GBP", "CHF"];
const known = (what: "currency" | "timeZone"): string[] => {
  try {
    return Intl.supportedValuesOf(what);
  } catch {
    return what === "currency" ? USUAL : [];
  }
};
const nameOf = (code: string) => {
  try {
    return new Intl.DisplayNames("en-GB", { type: "currency" }).of(code) ?? code;
  } catch {
    return code;
  }
};

export const CompanyPart: React.FC<{ d: Editing }> = ({ d }) => {
  const { base, value, set, x } = d;
  const c = value.config;
  const currency = String(c.currency ?? DEFAULTS.currency);
  const was = String(base.config.currency ?? DEFAULTS.currency);
  const codes = useMemo(() => [...new Set([...USUAL, currency, ...known("currency")])], [currency]);
  const zones = useMemo(() => known("timeZone"), []);
  const zone = String(c.timezone ?? "");
  const amounts = x.rows.deals.filter((r) => r.value_eur).length + x.rows.expenses.filter((r) => r.amount_eur).length;
  const written = `${plural(amounts, "amount is", "amounts are")} written in ${was}. ${amounts === 1 ? "It" : "They"} will read as ${currency}, with the same number.`;
  const [logoWrong, setLogoWrong] = useState<string | null>(null);
  const saved = useLogo(typeof c.logo === "string" ? c.logo : "");
  const logo = c.logo ? (value.logo ? asImage(value.logo) : saved) : null;
  const choose = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > LOGO_MAX * 4) return setLogoWrong(`It is ${Math.ceil(file.size / 1000)} KB, and a logo can have ${LOGO_MAX / 1000} at most.`);
    const r = readLogo(await file.text());
    if ("wrong" in r) return setLogoWrong(r.wrong);
    setLogoWrong(null);
    set({ ...put(value, "logo", LOGO_PATH), logo: r.svg });
  };
  return (
    <>
      <Section title="Company">
        <Field t="Name"><input value={String(c.company ?? "")} onChange={(e) => set(put(value, "company", e.target.value))} /></Field>
        <Field t="What you do, in one sentence" help="The agent reads this at the start of every session."><textarea rows={2} value={String(c.what ?? "")} onChange={(e) => set(put(value, "what", e.target.value.replace(/\n/g, " ")))} /></Field>
        <Field t="Logo" group help={`An SVG file of ${LOGO_MAX / 1000} KB at most. It has to be SVG, because the app saves text and a PNG or a JPG is not text.`}>
          <div className="set-logo">
            <span className="set-logo-box">{logo ? <img src={logo} alt="The logo" /> : <span className="muted small">None</span>}</span>
            <label className="btn">{logo ? "Choose another" : "Choose a file"}<input type="file" accept=".svg,image/svg+xml" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {logo && <button className="link" onClick={() => { const { logo: _, ...rest } = put(value, "logo", undefined); set(rest); }}>Remove</button>}
          </div>
          {logoWrong && <span className="small late" role="alert">{logoWrong}</span>}
        </Field>
      </Section>
      <Section title="Money and time">
        <Field t="Currency" help="This changes the symbol. It does not convert the amounts you already have.">
          <select value={currency} onChange={(e) => set(put(value, "currency", e.target.value))}>{codes.map((k) => <option key={k} value={k}>{k} · {nameOf(k)}</option>)}</select>
        </Field>
        {currency !== was && amounts > 0 && <div className="notice small">{written}</div>}
        <Field t="Time zone" help={isZone(zone) ? `It is ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: zone })} there now. It says which day is today, and the hours of campaigns. Routines keep their own.` : zone ? "Write it like Europe/Madrid, or choose it from the list." : "Empty: each computer uses its own, so two people can be on different days."}>
          <input list="set-zones" value={zone} placeholder="Europe/Madrid" onChange={(e) => set(put(value, "timezone", e.target.value.trim()))} />
        </Field>
        <datalist id="set-zones">{zones.map((z) => <option key={z} value={z} />)}</datalist>
      </Section>
      <Section title="Calls and languages">
        <Field t="Language of the team" help="Notes come out in this language, and what customers say in another one gets a translation to it.">
          <select value={String(c.language ?? "en")} onChange={(e) => set(put(value, "language", e.target.value === "en" && !base.config.language ? undefined : e.target.value))}>{[...new Set([...LANGUAGES, String(c.language ?? "en")])].map((k) => <option key={k} value={k}>{languageName(k)}</option>)}</select>
        </Field>
        <Field t="How a recording becomes text" group help={c.transcribe === "computer" ? "Free, and the recording never leaves the computer of whoever does it." : c.transcribe === "elevenlabs" ? "With the key of each person. The recording is sent to ElevenLabs, and to nobody else." : "Record a call explains both ways, with what each one costs and where the recording goes."}>
          <Pills label="How a recording becomes text" of={[["", "Each person chooses"], ["computer", "On your computer"], ["elevenlabs", "ElevenLabs"]]} value={String(c.transcribe ?? "")} set={(v) => set(put(value, "transcribe", v))} />
        </Field>
      </Section>
      <SaveBar d={d} confirm={currency !== was && amounts > 0 ? `${written} Change it?` : null} />
    </>
  );
};
