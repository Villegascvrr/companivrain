import React, { useState } from "react";
import { Ban, Plus, Search } from "lucide-react";
import { askText } from "../../components/base/Dialog";
import { toast } from "../../components/base/Toast";
import { Blank, Ico } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import type { Row } from "../../lib/tables/csv";
import { addDays, shortDate, today } from "../../lib/text/dates";
import { noAccents } from "../../lib/docs/docs";
import { useParam } from "../../lib/screen/urlState";
import { useBrain } from "../../store";
import { DO_NOT_CONTACT, isOver, stoppedBy, type World } from "./campaigns";
import { Field, Kept, plural, useDraft } from "./CampaignBits";
import { allowPlan, cleanAddress, isAddress, neverPlan } from "./campaignWrites";
import { Refs } from "./Refs";

// Who we do not write to, for good or until a day.

const Add: React.FC<{ world: World; onClose: () => void }> = ({ world, onClose }) => {
  const run = useRun();
  const draft = useDraft("never", { address: "", why: "", source: "", until: "" });
  const v = draft.value;
  const address = cleanAddress(v.address);
  const there = world.never.get(address);
  const already = there && !there.until;
  const put = (k: keyof typeof v) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => draft.put({ [k]: e.target.value }) });
  const waiting = isAddress(address) ? world.queued.filter(([, r]) => ["proposed", "approved", "sent"].includes(r.status) && (r.email.toLowerCase() === address || r.email.toLowerCase().endsWith(`@${address}`))) : [];
  const save = async () => {
    const plan = neverPlan(address, v.why.trim(), v.source.trim(), v.until, world.never);
    if (await run(plan.ops, plan.says[0].text, plan.undo)) {
      draft.drop();
      onClose();
    }
  };
  return (
    <form className="card cp-form cp-plain" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="field-row">
        <Field t="Address or domain" hint="With a domain, like example.com, everybody there"><input autoFocus {...put("address")} placeholder="ana@example.com" /></Field>
        <Field t="Until" hint="Empty is for good"><input type="date" min={addDays(today(), 1)} {...put("until")} /></Field>
      </div>
      <div className="field-row">
        <Field t="Why, with their words"><input {...put("why")} placeholder="Asked us not to write again" /></Field>
        <Field t="Where it comes from" hint="An id, like I0012, or who told you"><input {...put("source")} /></Field>
      </div>
      {already && <div className="error">{address} is there since {shortDate(there.date)}. {there.reason}</div>}
      {waiting.length > 0 && <div className="notice review">{plural(waiting.length, "row of a campaign has", "rows of campaigns have")} it: {waiting.map(([, r]) => r.company).join(", ")}. Nothing more goes out to them.</div>}
      <div className="cp-actions"><button className="primary" disabled={!isAddress(address) || !v.why.trim() || !!already}>Add</button><button type="button" onClick={onClose}>Close</button><Kept of={draft} /></div>
    </form>
  );
};

export const Never: React.FC<{ rows: Row[]; world: World }> = ({ rows, world }) => {
  const { me, blobOf } = useBrain();
  const run = useRun();
  const [adding, setAdding] = useParam("add");
  const [q, setQ] = useState("");
  const has = (p: string) => !!blobOf(p);
  const words = noAccents(q).split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => words.every((w) => noAccents(Object.values(r).join(" ")).includes(w))).sort((a, b) => Number(isOver(a)) - Number(isOver(b)) || (b.date ?? "").localeCompare(a.date ?? ""));
  // Somebody pastes a whole address, and it can be stopped by its domain.
  const asked = isAddress(cleanAddress(q)) ? stoppedBy(world.never, cleanAddress(q)) : [];
  const remove = async (r: Row) => {
    const why = await askText(`Why can we write to ${r.address} again?`);
    if (why === null) return;
    if (!why.trim()) return toast("It needs a reason, in one sentence. Nothing has changed.", undefined, true);
    const plan = allowPlan(r, why.trim(), me);
    void run(plan.ops, `${r.address} is off the list. Its row stays, with the reason`, plan.undo);
  };
  return (
    <>
      <div className="filters cp-filters">
        <label className="cp-find cp-left"><Ico i={Search} size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Address, domain or reason" aria-label="Find in the list" /></label>
        {!adding && <button className="cp-right" onClick={() => setAdding("1")}><Ico i={Plus} size={14} /> Add somebody</button>}
      </div>
      {adding && <Add world={world} onClose={() => setAdding("")} />}
      {isAddress(cleanAddress(q)) && q.includes("@") && <div className={`notice ${asked.some((s) => s.level === "block") ? "bad" : "merged"}`}>{asked.length ? `${cleanAddress(q)}: ${asked[0].text}` : `${cleanAddress(q)} is not on the list.`}</div>}
      {!rows.length ? !adding && <Blank i={Ban} title="Nobody yet" action={<button onClick={() => setAdding("1")}>Add somebody</button>}>Whoever says no goes to {DO_NOT_CONTACT} that same day, and no campaign can write to them again.</Blank> : (
        <>
          <p className="muted small">An address, or everybody at a domain. No campaign can write to them, and the page of their company says it.</p>
          {!list.length && <p className="muted">Nothing here with those words.</p>}
          <ul className="cp-never">
            {list.map((r) => {
              const over = isOver(r);
              return (
                <li key={r.address} className={over ? "off" : ""}>
                  <div><b>{r.address}</b>{!r.address.includes("@") && <span className="tag grey">Everybody there</span>}{over ? <span className="tag ok">We can write again</span> : r.until && <span className="tag amber">Until {shortDate(r.until)}</span>}</div>
                  <div>{r.reason}</div>
                  <div className="muted small">Since {shortDate(r.date ?? "")}{r.source && <> · <Refs text={r.source} crm={world.crm} has={has} /></>}</div>
                  {!over && <button className="small" onClick={() => void remove(r)}>Remove</button>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
};
