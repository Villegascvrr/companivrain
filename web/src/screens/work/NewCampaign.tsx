import React from "react";
import { useRun } from "../../components/base/useRun";
import { config } from "../../lib/brain/config";
import { go, useBrain } from "../../store";
import type { Campaign } from "./campaigns";
import { Field, Kept, Panel, useDraft } from "./CampaignBits";
import { newFiles, newId, opNewFile, slug } from "./campaignLists";
import { useMarket } from "../market/parts";
import { isZone, Zones } from "./CampaignSettings";

// A campaign that starts, empty or with the settings and the texts of another one.
export const NewCampaign: React.FC<{ campaigns: Campaign[]; from: string; market?: string; onClose: () => void }> = ({ campaigns, from, market = "", onClose }) => {
  const { me } = useBrain();
  const run = useRun();
  const world = useMarket()?.world;
  const draft = useDraft(market ? `new-${market}` : "new", { name: "", sender: me, from, market, segment: "", country: "", zone: config().timezone ?? "UTC", language: "English" });
  // The first segment of the campaign is called like the one of the market until somebody writes another name.
  const named = world?.segment.get(draft.value.market)?.name ?? "";
  const v = { ...draft.value, segment: draft.value.segment || slug(named) };
  const put = (k: keyof typeof v) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => draft.put({ [k]: e.target.value }) });
  const old = campaigns.find((c) => c.id === v.from);
  const every = campaigns.map((c) => c.id);
  const id = newId(v.name, every);
  const taken = every.includes(id);
  const ready = !!v.name.trim() && !taken && !!v.sender && (!!old || (!!slug(v.segment) && isZone(v.zone)));
  const save = async () => {
    const files = newFiles({ ...v, segment: slug(v.segment), country: v.country.replace(/[;,=]/g, " ").trim(), from: old, taken: every });
    const label = `new campaign "${v.name.trim()}"`;
    if (!(await run(Object.entries(files).map(([path, text]) => opNewFile(path, text, label)), "It is there, as a draft", undefined, true))) return;
    draft.drop();
    go(`#/app/campaign/${id}`);
  };
  return (
    <Panel title="New campaign" onClose={onClose}>
      <form className="cp-form cp-plain" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field t="Name" hint={taken ? <span className="late">There is one with that name today.</span> : "What you would say in a meeting: spring visits, after the fair"}><input autoFocus {...put("name")} /></Field>
        <Field t="Who signs and sends"><select {...put("sender")}>{!v.sender && <option value="">Choose somebody</option>}{config().people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field t="Start from" hint={old ? "Its settings and its texts, and none of its people. The texts are new ones, so changing them does not touch the old" : "One segment and two messages to write"}><select {...put("from")}><option value="">Nothing</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field>
        {!!world?.market.segments.length && <Field t="Who it is for" hint="A segment of who we sell to. Each person is checked against it, and one who is not in it says so"><select {...put("market")}><option value="">Not one of them</option>{world.market.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
        {!old && (
          <>
            <h3>The first segment</h3>
            <Field t="Who they are, in two words" missing={!!v.segment.trim() && !slug(v.segment)} hint={v.segment.trim() && !slug(v.segment) ? "It needs a name with Latin letters or numbers, like chair-shops" : v.segment && slug(v.segment) !== v.segment ? `It will be called ${slug(v.segment)}` : "Like chair-shops. You can add others later"}><input {...put("segment")} /></Field>
            <div className="field-row"><Field t="Country"><input {...put("country")} /></Field><Field t="Their time zone" missing={!isZone(v.zone)}><input list="cp-new-zones" {...put("zone")} /><Zones id="cp-new-zones" /></Field></div>
            <Field t="Language of the messages"><input {...put("language")} /></Field>
          </>
        )}
        <div className="drawer-foot cp-foot-bar"><Kept of={draft} /><button type="button" onClick={onClose}>Close</button><button className="primary" disabled={!ready}>Create it</button></div>
      </form>
      <p className="muted small">It starts as a draft. Nothing can go out until somebody starts it, and each text needs its own yes.</p>
    </Panel>
  );
};
