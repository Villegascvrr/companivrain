import React, { useEffect, useMemo, useState } from "react";
import { type Crm, useCrm } from "../../lib/crm/crm";
import { shortDate, today } from "../../lib/text/dates";
import { blocks, withSubject } from "../../lib/gtm/guard";
import { NOT_YET, passes, useGuard } from "../../lib/gtm/guardRules";
import { channelName, CHANNELS, directionName, inOrder, messageOf, newInteraction, opNewInteraction, opUndoInteraction, waitsToGo, WRITTEN } from "../../lib/crm/interactions";
import { companyName, ofCompany, personById } from "../../lib/tables/lookup";
import { openIn } from "../../lib/gtm/messages";
import { happened } from "../../lib/crm/relation";
import { askedFor, sentOf } from "../../lib/gtm/sending";
import { useBrain, useRoute } from "../../store";
import { CompanyPicker } from "./CompanyPicker";
import { Drawer, DrawerHead } from "../base/Drawer";
import { MESSAGE, type MessagePreset } from "../base/events";
import { Remind, usualReminder } from "./Remind";
import { DoNotWrite } from "../../screens/work/DoNotWrite";
import { useDoNotWrite } from "../../screens/work/useQueue";
import { copyChecked, ProblemList, shown } from "./ToSend";
import { TheirLanguage, Translated, TranslatedRow } from "../docs/Translation";
import { KeptNotice, useKeptDraft } from "../base/useKeptDraft";
import { useRun } from "../base/useRun";
import "../../screens/sales.css";

// A message written here. It is saved as a draft and waits in Messages until somebody sends it from their own account and says
// so. Or it is noted as sent at once, when it went out while it was being written.

export const WriteMessage: React.FC = () => {
  const crm = useCrm();
  const [open, setOpen] = useState<{ preset: MessagePreset; n: number } | null>(null);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => setOpen({ preset: (e as CustomEvent<MessagePreset | undefined>).detail ?? {}, n: ++n });
    window.addEventListener(MESSAGE, on);
    return () => window.removeEventListener(MESSAGE, on);
  }, []);
  return open && crm ? <Box key={open.n} crm={crm} preset={open.preset} onClose={() => setOpen(null)} /> : null;
};

// How to write to somebody: what they prefer, or how we last spoke.
const channelFor = (crm: Crm, company: string, person: string) => {
  const prefers = personById(crm, person)?.prefers?.toLowerCase() ?? "";
  const last = [...ofCompany(crm.interactions, company)].reverse().find((i) => WRITTEN.includes(i.channel) && (!person || i.person_id === person));
  return WRITTEN.find((c) => prefers.includes(c)) ?? last?.channel ?? "email";
};

const Box: React.FC<{ crm: Crm; preset: MessagePreset; onClose: () => void }> = ({ crm, preset, onClose }) => {
  const { me } = useBrain();
  const { view, rest } = useRoute();
  const run = useRun();
  const check = useGuard();
  const theirs = preset.answers ? crm.interactions.find((i) => i.interaction_id === preset.answers) : undefined;
  const company = preset.company_id ?? theirs?.company_id ?? (view === "company" ? rest : "");
  // The one we last spoke to, or the only one there is.
  const only = (id: string) => [...ofCompany(crm.interactions, id)].filter((i) => happened(i) && personById(crm, i.person_id)?.company_id === id).sort((a, b) => b.date.localeCompare(a.date))[0]?.person_id ?? (ofCompany(crm.people, id).length === 1 ? ofCompany(crm.people, id)[0].person_id : "");
  const person = preset.person_id ?? theirs?.person_id ?? only(company);
  const [v, setV, kept] = useKeptDraft(`message ${preset.answers ?? company}`.trim(), { company, person, channel: preset.channel && WRITTEN.includes(preset.channel) ? preset.channel : channelFor(crm, company, person), subject: "", text: "" });
  const [remind, setRemind] = useState<string | null>(usualReminder());
  const [busy, setBusy] = useState(false);
  const people = v.company ? ofCompany(crm.people, v.company) : [];
  const who = personById(crm, v.person);
  const text = v.channel === "email" ? withSubject(v.subject ?? "", v.text) : v.text; // what is kept, what is copied and what is checked
  const problems = useMemo(() => (v.text.trim() ? (check ?? NOT_YET)(text, v.channel, { person: v.person, company: v.company }) : []), [text, v.channel, v.person, v.company, check]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = useMemo(() => (v.company ? [...ofCompany(crm.interactions, v.company)].filter((i) => happened(i) && i !== theirs).sort((a, b) => inOrder(b, a)).slice(0, 3) : []), [crm, v.company, theirs]);
  const waiting = v.company ? ofCompany(crm.interactions, v.company).filter(waitsToGo) : [];
  const stopped = !!useDoNotWrite()(who?.email); // they asked us not to write
  const to = stopped ? null : openIn(v.channel, text, who);
  const name = who?.name ?? companyName(crm, v.company);
  const pickPerson = (id: string) => setV({ ...v, person: id, channel: id ? channelFor(crm, v.company, id) : v.channel });

  const end = (ok: boolean) => {
    setBusy(false);
    if (!ok) return;
    kept.clear();
    onClose();
  };
  const cells = { company_id: v.company, person_id: v.person, channel: v.channel, summary: text };
  const save = async () => {
    setBusy(true);
    const row = newInteraction({ ...cells, direction: "draft" }, me);
    end(await run(opNewInteraction(row, companyName(crm, v.company)), `Written for ${name}. It waits in Messages until you say that it went out`, opUndoInteraction(row), true));
  };
  const sent = async () => {
    setBusy(true);
    const c = sentOf(crm, { ...cells, direction: "out" }, me, remind, askedFor(crm, { company_id: v.company }, today()));
    end(await run(c.ops, c.says, c.undo, true));
  };
  const ready = !!v.company && !!v.text.trim() && !busy;
  return (
    <Drawer onClose={onClose} className="write-message" label={theirs ? "Write the answer" : "Write a message"}>
      <DrawerHead onClose={onClose}>{theirs ? `Answer to ${name}` : "Write a message"}</DrawerHead>
      <KeptNotice kept={kept} />
      {theirs && <div className="ms-msg wm-theirs"><div className="small muted">{shortDate(theirs.date)} · {channelName(theirs.channel)}, {directionName(theirs.direction)}</div><div className="ms-msg-txt">{messageOf(theirs)}</div><TranslatedRow i={theirs} /></div>}
      {!theirs && (
        <div className="field">
          <span>Company</span>
          <CompanyPicker autoFocus={!v.company} value={v.company} onChange={(id) => setV({ ...v, company: id, person: only(id), channel: channelFor(crm, id, only(id)) })} />
        </div>
      )}
      <div className="field-row">
        <label className="field">
          <span>Who to</span>
          <select value={v.person} onChange={(e) => pickPerson(e.target.value)} disabled={!people.length}>
            <option value="">{people.length ? "Nobody in particular" : "Nobody of this company is in the CRM"}</option>
            {people.map((p) => <option key={p.person_id} value={p.person_id}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}
          </select>
          {who?.prefers && <span className="muted small">Prefers {who.prefers}</span>}
        </label>
        <div className="field">
          <span>By</span>
          <div className="quick-dates">{CHANNELS.filter((c) => WRITTEN.includes(c.id)).map((c) => <button key={c.id} type="button" className={v.channel === c.id ? "on" : ""} aria-pressed={v.channel === c.id} onClick={() => setV({ ...v, channel: c.id })}>{c.t}</button>)}</div>
        </div>
      </div>
      {v.channel === "email" && (
        <label className="field">
          <span>Subject</span>
          <input value={v.subject ?? ""} onChange={(e) => setV({ ...v, subject: e.target.value })} placeholder={theirs ? "Nothing, if you answer in the same thread" : "Two to four words"} />
        </label>
      )}
      <label className="field">
        <span>The message</span>
        <textarea rows={8} autoFocus={!!v.company} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} placeholder="As it is going to go out" />
      </label>
      <Translated text={v.text} ours />
      <TheirLanguage person={who} text={v.text} />
      {who && <DoNotWrite people={[{ name: who.name, email: who.email }]} />}
      <ProblemList problems={shown(problems, who).filter((p) => p.id !== "already-written")} />
      {passes(v.text, check, problems) && <div className="small muted">It passes the rules for messages.</div>}
      {waiting.length > 0 && <div className="notice small">There is already {waiting.length === 1 ? "a message" : `${waiting.length} messages`} written for them and not sent. <a href="#/app/messages" onClick={onClose}>Look at it</a></div>}
      {last.length > 0 && (
        <div className="wm-last">
          <div className="sub">The last contacts</div>
          {last.map((i) => <div key={i.interaction_id} className="small"><span className="muted">{shortDate(i.date)} · {channelName(i.channel)}, {directionName(i.direction)}.</span> {i.summary.slice(0, 180)}{i.summary.length > 180 ? "…" : ""}</div>)}
        </div>
      )}
      {v.text.trim() && <Remind value={remind} onChange={setRemind} />}
      <div className="drawer-foot">
        <button disabled={!v.text.trim() || stopped} onClick={() => void copyChecked(text, v.channel, problems)}>Copy</button>
        {to && v.text.trim() && !blocks(problems) && <a className="btn" href={to.href} target="_blank" rel="noreferrer">{to.t}</a>}
        <button disabled={!ready} onClick={() => void sent()} title="You have sent it already from your own account">It went out</button>
        <button className="primary" disabled={!ready} onClick={() => void save()}>{busy ? "Saving…" : "Save it to send"}</button>
      </div>
    </Drawer>
  );
};
