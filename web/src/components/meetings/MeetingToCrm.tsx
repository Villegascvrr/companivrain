import React, { useMemo, useState } from "react";
import { agreedIn, type Agreed, companyOfMeeting, followUpOf, gistOf, notedIn } from "../../lib/meetings/agreed";
import { type Crm, useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { isDate, today } from "../../lib/text/dates";
import { dealChange } from "../../lib/crm/closing";
import { isOpenDeal } from "../../lib/crm/deals";
import { opNewFollowUp, opUndoNewFollowUp } from "../../lib/crm/followUps";
import { CHANNELS, newInteraction, opNewInteraction, opUndoInteraction } from "../../lib/crm/interactions";
import { companyName, ofCompany } from "../../lib/tables/lookup";
import type { Meeting } from "../../lib/meetings/meetings";
import { spaced } from "../../lib/crm/names";
import type { Op } from "../../lib/github/saver";
import { useFile } from "../../lib/screen/useFile";
import { fileHref, useBrain } from "../../store";
import { CompanyPicker } from "../crm/CompanyPicker";
import { DateText, dayText } from "../base/DateText";
import { Drawer, DrawerHead } from "../base/Drawer";
import { KeptNotice, useKeptDraft } from "../base/useKeptDraft";
import { useRun } from "../base/useRun";

// A meeting that has been written down, taken to the CRM in one save: its row in the contacts, a follow-up for each thing
// that was agreed, and the next step of the deal.

export const meetingInCrm = (crm: Crm, m: Meeting) => {
  const c = companyOfMeeting(m, crm.companies, crm.people);
  return c ? { company: c, contact: notedIn(ofCompany(crm.interactions, c.company_id), m.date) } : null;
};

export const MeetingToCrm: React.FC<{ m: Meeting; onClose: () => void }> = ({ m, onClose }) => {
  const crm = useCrm();
  const text = useFile(m.path);
  return crm && typeof text === "string" ? <Form crm={crm} m={m} text={text} onClose={onClose} /> : null;
};

const Form: React.FC<{ crm: Crm; m: Meeting; text: string; onClose: () => void }> = ({ crm, m, text, onClose }) => {
  const { me } = useBrain();
  const run = useRun();
  const found = useMemo(() => meetingInCrm(crm, m), [crm, m]);
  const start = useMemo(() => {
    const company = found?.company.company_id ?? "";
    const named = ofCompany(crm.people, company).filter((p) => m.ids.includes(p.person_id) || spaced(text).includes(spaced(p.name)));
    return { company, person: (named[0] ?? ofCompany(crm.people, company)[0])?.person_id ?? "", channel: /\bvisit\b/i.test(m.title + m.slug) ? "visit" : /\bcall\b/i.test(m.title + m.slug) ? "call" : "meeting", summary: gistOf(text) };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV, kept] = useKeptDraft(`meeting ${m.path}`, start);
  const [rows, setRows] = useState<(Agreed & { on: boolean })[]>(() => agreedIn(text, m.date, me).map((a) => ({ ...a, on: !a.done && !crm.followUps.some((f) => f.source === m.path && f.what.includes(a.what)) })));
  const [contact, setContact] = useState(!found?.contact);
  const [step, setStep] = useState(() => rows.findIndex((r) => r.on && !r.theirs));
  const [busy, setBusy] = useState(false);
  const change = (i: number, c: Partial<Agreed & { on: boolean }>) => setRows((x) => x.map((r, k) => (k === i ? { ...r, ...c } : r)));
  const deal = v.company ? ofCompany(crm.deals, v.company).find(isOpenDeal) : undefined;
  const going = rows.filter((r) => r.on);
  const next = step >= 0 && rows[step]?.on ? rows[step] : null;

  const save = async () => {
    setBusy(true);
    const ops: Op[] = [];
    const undo: Op[] = [];
    if (contact) {
      const row = newInteraction({ company_id: v.company, person_id: v.person, channel: v.channel, direction: "both", summary: v.summary, date: m.date }, me);
      ops.push(opNewInteraction(row, companyName(crm, v.company)));
      undo.push(opUndoInteraction(row));
    }
    const fresh: Row[] = going.map((a) => followUpOf(a, v.company, m.path));
    ops.push(...fresh.map(opNewFollowUp));
    undo.push(...fresh.map(opUndoNewFollowUp));
    if (deal && next) {
      const f = followUpOf(next, v.company, m.path);
      const c = dealChange(deal, { their_move: next.theirs ? "them" : "us", next_step: f.what, next_date: f.due });
      ops.push(...c.ops);
      undo.push(...c.undo);
    }
    const said = [contact && "the contact", fresh.length && `${fresh.length} ${fresh.length === 1 ? "follow-up" : "follow-ups"}`, deal && next && "the next step of the deal"].filter(Boolean).join(", ");
    const ok = await run(ops, `In the CRM: ${said}`, undo, true);
    setBusy(false);
    if (!ok) return;
    kept.clear();
    onClose();
  };
  return (
    <Drawer onClose={onClose} className="meeting-to-crm" label="Add the meeting to the CRM">
      <DrawerHead onClose={onClose}>Add the meeting to the CRM</DrawerHead>
      <KeptNotice kept={kept} />
      <p className="muted small">{m.title}, {dayText(m.date)}. Look at what the app has read and correct it. Nothing is saved until you press the button.</p>
      <div className="field"><span>Company *</span><CompanyPicker value={v.company} onChange={(id) => setV({ ...v, company: id, person: ofCompany(crm.people, id)[0]?.person_id ?? "" })} /></div>
      {found?.contact && !contact ? (
        <div className="notice small">This meeting is already in the contacts ({found.contact.interaction_id}). <button className="link small" onClick={() => setContact(true)}>Add another one</button></div>
      ) : (
        <>
          <div className="field-row">
            <label className="field"><span>Who with</span><select value={v.person} onChange={(e) => setV({ ...v, person: e.target.value })}><option value="">Nobody in particular</option>{ofCompany(crm.people, v.company).map((p) => <option key={p.person_id} value={p.person_id}>{p.name}</option>)}</select></label>
            <div className="field"><span>What it was</span><div className="quick-dates">{CHANNELS.filter((c) => ["meeting", "visit", "call", "event"].includes(c.id)).map((c) => <button key={c.id} type="button" className={v.channel === c.id ? "on" : ""} aria-pressed={v.channel === c.id} onClick={() => setV({ ...v, channel: c.id })}>{c.t}</button>)}</div></div>
          </div>
          <label className="field"><span>In a line or two *</span><textarea rows={4} value={v.summary} onChange={(e) => setV({ ...v, summary: e.target.value })} placeholder="What it changes. The rest is in the notes of the meeting." /></label>
        </>
      )}
      <div className="field">
        <span>What was agreed. Each one that is ticked becomes a follow-up</span>
        {!rows.length && <span className="muted small">The document has no table of what was agreed. Add rows under "Agreed" (what, who, by when) and they show up here. <a href={fileHref(m.path)}>Open it</a></span>}
        {rows.map((r, i) => (
          <div key={i} className={`agreed ${r.on ? "" : "off"}`}>
            <input type="checkbox" aria-label={`Follow-up: ${r.what}`} checked={r.on} onChange={(e) => change(i, { on: e.target.checked })} />
            <div className="agreed-body">
              <input value={r.what} aria-label="What" onChange={(e) => change(i, { what: e.target.value })} />
              <div className="small muted agreed-who">
                <span>{r.theirs ? `${r.who} does it, we wait` : `We do it (${r.owner})`}{r.done ? " · it says it is done" : ""}</span>
                {r.on && <><span className={isDate(r.due) ? "" : "late"}>{isDate(r.due) ? `${dayText(r.due)}${r.due < today() ? ", that day has passed" : ""}` : `"${r.by || "no day"}" is not a day. Without one it goes in a week`}</span><DateText onDate={(d) => change(i, { due: d })} /></>}
              </div>
              {r.on && deal && <label className="check-line small"><input type="radio" name="step" checked={step === i} onChange={() => setStep(i)} /> It is the next step of the deal</label>}
            </div>
          </div>
        ))}
        {deal && step >= 0 && rows.length > 0 && <button type="button" className="link small" onClick={() => setStep(-1)}>Leave the deal as it is</button>}
      </div>
      <div className="drawer-foot">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy || !v.company || (contact ? !v.summary.trim() : !going.length)} onClick={() => void save()}>{busy ? "Saving…" : "Add to the CRM"}</button>
      </div>
    </Drawer>
  );
};
