import React, { useEffect, useMemo, useState } from "react";
import { answers, dealAfter, directionFor, directionsOf, IDEAS, isWritten, kindFor, type Next, proposalFor } from "../../lib/crm/capture";
import { type Crm, useCrm } from "../../lib/crm/crm";
import { addDays, shortDate, today } from "../../lib/text/dates";
import { firstSentence } from "../../lib/docs/docs";
import { buysAlready, firstStage, isOpenDeal, newDeal, opDeal, opNewDeal, proposedStage, stageText, wrongWithDeal } from "../../lib/crm/deals";
import { clean, isOpen, opFollowUp, opNewFollowUp, opUndoFollowUps, opUndoNewFollowUp } from "../../lib/crm/followUps";
import { channelName, CHANNELS, newInteraction, opNewInteraction, opUndoInteraction } from "../../lib/crm/interactions";
import { readLocal, writeLocal } from "../../lib/screen/local";
import { companyName, ofCompany, personById } from "../../lib/tables/lookup";
import { addWorkingDays } from "../../lib/text/naturalDate";
import { addWho, late } from "../../lib/crm/newcomers";
import { DEALS, FOLLOW_UPS, INTERACTIONS, opRemoveNew } from "../../lib/tables/tables";
import { useBrain, useRoute } from "../../store";
import { CompanyPicker, hasCompany, NOBODY, PersonPicker, type WhoFields, whoOf, withCompany } from "./CompanyPicker";
import { DateText } from "../base/DateText";
import { Drawer, DrawerHead } from "../base/Drawer";
import { CAPTURE, type CapturePreset, noteCaptured } from "../base/events";
import { toast } from "../base/Toast";
import { useRun } from "../base/useRun";

// Note a call or a message when it has just happened: a row in crm/interactions.csv and, from the same form, the company and
// the person if they are new, the next step, the deal moved and the follow-ups that it closes. Everything goes in one save.

type Written = { who: WhoFields; date: string; channel: string; direction: string; note: string; next: Next | null; closing: string[] | null; deal: string; t: number };
const KEY = "capture-drafts";
const NONE: Record<string, Written> = {};
const DAYS = 3;
// One draft for each place it was opened from, so that writing about one company does not lose what was left about another.
const readDrafts = () => Object.fromEntries(Object.entries(readLocal(KEY, NONE)).filter(([, d]) => Date.now() - d.t < DAYS * 86_400_000));
const keepDraft = (key: string, d: Written | null) => {
  const { [key]: _, ...rest } = readDrafts();
  writeLocal(KEY, d ? { ...rest, [key]: d } : rest);
};
const LIMIT = 280;

export const Capture: React.FC = () => {
  const crm = useCrm();
  const [open, setOpen] = useState<{ preset?: CapturePreset; n: number } | null>(null);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => setOpen({ preset: (e as CustomEvent<CapturePreset | undefined>).detail, n: ++n });
    window.addEventListener(CAPTURE, on);
    return () => window.removeEventListener(CAPTURE, on);
  }, []);
  return open && crm ? <Box key={open.n} crm={crm} preset={open.preset} onClose={() => setOpen(null)} /> : null;
};

const Box: React.FC<{ crm: Crm; preset?: CapturePreset; onClose: () => void }> = ({ crm, preset, onClose }) => {
  const { me } = useBrain();
  const run = useRun();
  const { view, rest, params } = useRoute();
  const day = today();
  // What is filled in: what whoever opened it said, the company on the screen, or what was left half written.
  const start = useMemo(() => {
    const peek = params.get("peek") ?? "";
    const here = preset?.company_id || (view === "company" ? rest : "") || (peek.startsWith("P") ? personById(crm, peek)?.company_id ?? "" : peek);
    const drafts = readDrafts();
    const key = here || "none";
    const left = here ? drafts[here] : Object.values(drafts).sort((a, b) => b.t - a.t)[0];
    const from = here ? key : Object.keys(drafts).find((k) => drafts[k] === left) ?? key;
    const who = here ? withCompany(crm, here) : NOBODY;
    const asked = preset?.person_id || (peek.startsWith("P") ? peek : "");
    const channel = preset?.channel ?? "";
    return { key: from, left, who: asked ? { ...who, person_id: asked } : who, channel, direction: directionFor(channel) || (channel ? preset?.direction ?? "" : "") };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const left = start.left;
  const [who, setWho] = useState(left?.who ?? start.who);
  const [date, setDate] = useState(left?.date ?? day);
  const [channel, setChannel] = useState(left?.channel ?? start.channel);
  const [direction, setDirection] = useState(left?.direction ?? start.direction);
  const [note, setNote] = useState(left?.note ?? "");
  const [recovered, setRecovered] = useState(!!left);
  // Until somebody touches them, what comes next and what it closes are the ones that the form proposes.
  const [ownNext, setOwnNext] = useState<Next | null>(left?.next ?? null);
  const [ownClosing, setOwnClosing] = useState<string[] | null>(left?.closing ?? null);
  const [moveDeal, setMoveDeal] = useState(true);
  const [dealId, setDealId] = useState("");
  const [opening, setOpening] = useState(!!left?.deal);
  const [selling, setSelling] = useState(left?.deal ?? "");
  const [nextOne, setNextOne] = useState(false);
  const [busy, setBusy] = useState(false);

  const company = who.company_id;
  const isDraft = direction === "draft";
  const proposed = proposalFor(channel, direction, day);
  const next = ownNext ?? proposed;
  const change = (x: Partial<Next>) => setOwnNext({ ...next, ...x });
  const people = company ? ofCompany(crm.people, company) : [];
  const deals = company ? ofCompany(crm.deals, company).filter(isOpenDeal) : [];
  const deal = deals.find((d) => d.deal_id === dealId) ?? deals[0];
  const planned = !isDraft && next.what.trim() ? { ...next, what: next.what.trim() } : null;
  const noted = deal && channel && direction && !isDraft ? dealAfter(direction, planned, day) : null;
  // The next stage is proposed, and only somebody who ticks it moves the deal.
  const further = deal && noted && moveDeal && !buysAlready(crm.deals, deal.company_id) ? proposedStage({ ...deal, ...noted }, direction) : undefined;
  const after = noted && further && nextOne ? { ...noted, stage: further.id } : noted;
  const open = useMemo(() => (company ? ofCompany(crm.followUps, company).filter(isOpen).sort((a, b) => a.due.localeCompare(b.due)) : []), [crm, company]);
  const closing = isDraft ? [] : ownClosing ?? open.filter((f) => preset?.completes?.includes(f.followup_id) || answers(f, channel, direction, day)).map((f) => f.followup_id);
  const name = company ? companyName(crm, company) : who.company.trim();

  // What is written stays in this browser until it is saved, in case the form is closed or the network fails.
  const written = !!(note.trim() || who.company.trim() || who.person.trim() || ownNext?.what.trim() || selling.trim());
  useEffect(() => {
    keepDraft(start.key, !written ? null : { who, date, channel, direction, note, next: ownNext, closing: ownClosing, deal: opening ? selling : "", t: Date.now() });
  }, [written, who, date, channel, direction, note, ownNext, ownClosing, opening, selling]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => {
    if (written) toast("Not saved yet. What you wrote is kept. Open this again to go on with it");
    onClose();
  };
  const forget = () => {
    keepDraft(start.key, null);
    setWho(start.who);
    setDate(day);
    setChannel(start.channel);
    setDirection(start.direction);
    setNote("");
    setOwnNext(null);
    setOwnClosing(null);
    setOpening(false);
    setSelling("");
    setRecovered(false);
  };

  const pickChannel = (id: string) => {
    const same = isWritten(id) === isWritten(channel) && (isWritten(id) || channel === id);
    setChannel(id);
    if (!same || !direction) setDirection(directionFor(id) || (preset?.direction ?? ""));
  };
  const directions = directionsOf(channel);

  const missing = [!hasCompany(who) && "the company", !channel && "how it was", channel && !direction && "who wrote", !note.trim() && (isDraft ? "the message" : "what was said"), opening && !selling.trim() && "what they would buy"].filter(Boolean);

  const submit = async () => {
    if (missing.length || busy) return;
    setBusy(true);
    const by = `${channelName(channel).toLowerCase()} of ${date}`;
    const { ops, undo, ids } = addWho(whoOf(who, `${channelName(channel)}, ${date}`));
    const row = () => newInteraction({ ...ids, channel, direction, summary: note, date: isDraft ? day : date }, me);
    ops.push(late(INTERACTIONS.path, `${isDraft ? "draft for" : `${channelName(channel).toLowerCase()} with`} ${name}`, () => opNewInteraction(row())));
    undo.unshift(late(INTERACTIONS.path, `take back the contact with ${name}`, () => opUndoInteraction(row())));
    if (deal && after && moveDeal) {
      ops.push(opDeal(deal, after));
      undo.unshift(opDeal({ ...deal, ...after }, Object.fromEntries(Object.keys(after).map((k) => [k, deal[k] ?? ""]))));
    }
    if (!deal && opening && !isDraft) {
      const base = newDeal({ name: selling, owner: me, opened: date, stage: firstStage() });
      const later = { ...base, ...dealAfter(direction, planned, day) };
      const fresh = () => ({ ...later, company_id: ids.company_id });
      const wrong = wrongWithDeal(later);
      if (wrong) {
        setBusy(false);
        return toast(wrong, undefined, true);
      }
      ops.push(late(DEALS.path, `new deal with ${name}`, () => opNewDeal(fresh())));
      undo.unshift(late(DEALS.path, `take back the deal with ${name}`, () => opRemoveNew(DEALS, fresh(), "")));
    }
    const closed = open.filter((f) => closing.includes(f.followup_id)).map((f) => ({ before: f, changes: { status: "done" } }));
    ops.push(...closed.map((c) => opFollowUp(c.before, c.changes)));
    if (closed.length) undo.unshift(opUndoFollowUps(closed));
    if (planned) {
      const f = () => clean({ due: planned.due, owner: me, company_id: ids.company_id, what: planned.what, kind: kindFor(planned.what, channel), status: planned.waiting ? "waiting" : "open", source: by });
      ops.push(late(FOLLOW_UPS.path, `next step with ${name}`, () => opNewFollowUp(f())));
      undo.unshift(late(FOLLOW_UPS.path, `take back the next step with ${name}`, () => opUndoNewFollowUp(f())));
    }
    const said = [
      !company && `${name} is in your companies`,
      isDraft ? "Draft saved in Messages" : `${channelName(channel)} noted`,
      planned && `next step on ${shortDate(planned.due)}`,
      closed.length && (closed.length === 1 ? "one follow-up closed" : `${closed.length} follow-ups closed`),
    ].filter(Boolean).join(" · ");
    if (!(await run(ops, said, undo, true))) return setBusy(false);
    noteCaptured({ company_id: ids.company_id, completes: closing });
    keepDraft(start.key, null);
    onClose();
  };

  return (
    <Drawer onClose={leave} className="capture" label="Note a call or message">
      <DrawerHead onClose={leave}>Note a call or message</DrawerHead>
      {recovered && (
        <div className="notice small">This is what you wrote the last time and did not save. <button className="link small" onClick={forget}>Start again</button></div>
      )}
      <div className="field">
        <span>Company</span>
        <CompanyPicker autoFocus={!hasCompany(who)} value={company} onChange={(id) => { setWho(id ? withCompany(crm, id) : NOBODY); setOwnClosing(null); }} fresh={who.company} onFresh={(n) => setWho((w) => ({ ...w, company_id: n ? "" : w.company_id, company: n }))} />
      </div>
      {hasCompany(who) && (
        <PersonPicker key={company} people={people} value={who.person_id} onChange={(id) => setWho((w) => ({ ...w, person_id: id }))} name={who.person} role={who.role} onName={(person) => setWho((w) => ({ ...w, person }))} onRole={(role) => setWho((w) => ({ ...w, role }))} />
      )}
      <div className="field">
        <span>How</span>
        <div className="quick-dates">{CHANNELS.map((c) => <button key={c.id} type="button" aria-pressed={channel === c.id} className={channel === c.id ? "on" : ""} onClick={() => pickChannel(c.id)}>{c.t}</button>)}</div>
      </div>
      {directions.length > 0 && (
        <div className="field">
          <span>{isWritten(channel) ? "Who wrote" : "What happened"}</span>
          <div className="quick-dates">{directions.map((x) => <button key={x.id} type="button" aria-pressed={direction === x.id} className={direction === x.id ? "on" : ""} onClick={() => setDirection(x.id)}>{x.t}</button>)}</div>
        </div>
      )}
      {!isDraft && (
        <div className="field">
          <span>When</span>
          <div className="quick-dates">
            <button type="button" className={date === day ? "on" : ""} onClick={() => setDate(day)}>Today</button>
            <button type="button" className={date === addDays(day, -1) ? "on" : ""} onClick={() => setDate(addDays(day, -1))}>Yesterday</button>
            <input type="date" value={date} max={day} onChange={(e) => e.target.value && e.target.value <= day && setDate(e.target.value)} aria-label="Another day" />
          </div>
        </div>
      )}
      <label className="field">
        <span>{isDraft ? "The message" : "What was said, in a line or two"}</span>
        <textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} autoFocus={hasCompany(start.who)} placeholder={isDraft ? "Paste the message as it is going to go out." : "For example: Ana wants to see it working with her brother before Easter. You can dictate it."} />
        {!isDraft && note.length > LIMIT && <span className="muted small">It is long for one line of the record. Keep what was agreed here, and the rest in the notes of the meeting.</span>}
      </label>
      {open.length > 0 && !isDraft && (
        <div className="field close-followups">
          <span>Is any of this done now? The ticked ones are closed</span>
          {open.map((f) => (
            <label key={f.followup_id} className="check-line">
              <input type="checkbox" checked={closing.includes(f.followup_id)} onChange={(e) => setOwnClosing(e.target.checked ? [...closing, f.followup_id] : closing.filter((x) => x !== f.followup_id))} />
              <span><span className="muted small">{shortDate(f.due)}{f.status === "waiting" ? " · waiting for them" : ""} ·</span> {firstSentence(f.what, 120)}</span>
            </label>
          ))}
        </div>
      )}
      {!isDraft && (
        <div className="field next-one">
          <span>What comes next</span>
          <input value={next.what} onChange={(e) => change({ what: e.target.value })} placeholder="What has to be done now" aria-label="What comes next" />
          {!next.what.trim() && (IDEAS[direction] ?? []).length > 0 && (
            <div className="ideas">{IDEAS[direction].map((t) => <button key={t} type="button" className="chip" onClick={() => change({ what: t })}>{t}</button>)}</div>
          )}
          {next.what.trim() ? (
            <>
              <div className="quick-dates">
                {([["Today", day], ["Tomorrow", addDays(day, 1)], ["In 3 working days", addWorkingDays(day, 3)], ["In a week", addDays(day, 7)]] as const).map(([t, d]) => (
                  <button key={t} type="button" className={next.due === d ? "on" : ""} onClick={() => change({ due: d })}>{t}</button>
                ))}
                <DateText value={next.due} onDate={(d) => change({ due: d })} />
              </div>
              <div className="quick-dates">
                <button type="button" className={next.waiting ? "" : "on"} onClick={() => change({ waiting: false })}>We do it</button>
                <button type="button" className={next.waiting ? "on" : ""} onClick={() => change({ waiting: true })}>We wait for them</button>
                <button type="button" className="link small" onClick={() => change({ what: "" })}>Nothing comes next</button>
              </div>
            </>
          ) : (
            <span className="muted small">Left empty, nobody is reminded of anything.{deal?.next_step ? ` Their deal still says "${deal.next_step}".` : ""}</span>
          )}
        </div>
      )}
      {deal && after && (
        <div className="field">
          <span>Their deal</span>
          {deals.length > 1 && <select aria-label="Which deal" value={deal.deal_id} onChange={(e) => setDealId(e.target.value)}>{deals.map((d) => <option key={d.deal_id} value={d.deal_id}>{d.name} · {stageText(d.stage)}</option>)}</select>}
          <label className="check-line">
            <input type="checkbox" checked={moveDeal} onChange={(e) => setMoveDeal(e.target.checked)} />
            <span>Update it: {deals.length > 1 ? "" : `${deal.name}, `}{stageText(deal.stage)}{after.stage ? ` → ${stageText(after.stage)}` : ""} · {after.their_move === "them" ? "waiting for them" : "our move"}{!planned && after.next_step ? `, with a reminder on ${shortDate(after.next_date)}` : ""}</span>
          </label>
          {further && <label className="check-line"><input type="checkbox" checked={nextOne} onChange={(e) => setNextOne(e.target.checked)} /> <span>And move it to {further.name}</span></label>}
        </div>
      )}
      {!deal && hasCompany(who) && !!channel && !!direction && !isDraft && (
        <div className="field">
          <span>Could they buy from you?</span>
          <label className="check-line"><input type="checkbox" checked={opening} onChange={(e) => setOpening(e.target.checked)} /> Open a deal with them, so they are in the pipeline</label>
          {opening && <input value={selling} onChange={(e) => setSelling(e.target.value)} placeholder="What they would buy, in a few words" aria-label="What they would buy" autoFocus={!selling} />}
        </div>
      )}
      {isDraft && <p className="muted small">It is saved as a draft. When it goes out, say so in Messages.</p>}
      <div className="drawer-foot">
        <span className="foot-note muted small" role="status">{missing.length ? `Still missing: ${missing.join(", ")}` : ""}</span>
        <button onClick={leave}>Cancel</button>
        <button className="primary" disabled={!!missing.length || busy} onClick={() => void submit()}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Drawer>
  );
};
