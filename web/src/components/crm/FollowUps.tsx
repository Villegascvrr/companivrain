import React, { useEffect, useRef, useState } from "react";
import { Check as CheckIcon, Pencil } from "lucide-react";
import { team } from "../../lib/brain/config";
import { useCrm } from "../../lib/crm/crm";
import type { Row } from "../../lib/tables/csv";
import { addDays, isDate, nextMonday, today } from "../../lib/text/dates";
import { firstSentence, plainText } from "../../lib/docs/docs";
import { clean, isOpen, kindName, kindsFor, KINDS, kindOf, opFollowUp, opNewFollowUp, opUndoFollowUps, opUndoNewFollowUp, STATUSES, wrongWith } from "../../lib/crm/followUps";
import { isOpenDeal } from "../../lib/crm/deals";
import { waitsToGo } from "../../lib/crm/interactions";
import { companyName, ofCompany, personById } from "../../lib/tables/lookup";
import { addWho, late } from "../../lib/crm/newcomers";
import { dayWarning } from "../../lib/tables/parse";
import { askedFor, sendingOf } from "../../lib/gtm/sending";
import { FOLLOW_UPS } from "../../lib/tables/tables";
import { opTickSource } from "../../lib/docs/tasks";
import { companyHref, useBrain } from "../../store";
import { CompanyPicker } from "./CompanyPicker";
import { DateText, dayText } from "../base/DateText";
import { choose } from "../base/Dialog";
import { Drawer, DrawerHead } from "../base/Drawer";
import { MdLine } from "../docs/MdLine";
import { Ico, Owner, relDate } from "../base/ui";
import { usualReminder } from "./Remind";
import { KeptNotice, useKeptDraft } from "../base/useKeptDraft";
import { useRun } from "../base/useRun";

// The pieces of a follow-up. To do, Today, the queue, the quick look and the page of a company use the same ones.

// What can be done with a row, with a message and undo.
export const useFollowUpActions = () => {
  const run = useRun();
  const crm = useCrm();
  const { me } = useBrain();
  // A follow-up that came from a box of a document ticks it too.
  const box = (f: Row, status?: string) => (status === "done" || (status === "open" && f.status === "done") ? opTickSource(f.source ?? "", status === "done", me) : []);
  const change = (f: Row, changes: Row, done: string) => run([opFollowUp(f, changes), ...box(f, changes.status)], done, [opUndoFollowUps([{ before: f, changes }]), ...(changes.status === "done" ? opTickSource(f.source ?? "", false, me) : [])]);
  return {
    // When it asked to send a message that is written, whether it went out decides what happens to the message and the deal.
    done: async (f: Row) => {
      const draft = crm && ofCompany(crm.interactions, f.company_id).find((i) => f.company_id && waitsToGo(i) && askedFor(crm, i, today()).some((x) => x.followup_id === f.followup_id));
      if (draft) {
        const how = await choose(`There is a message written for ${personById(crm, draft.person_id)?.name ?? companyName(crm, f.company_id)}. Did it go out?`, [{ id: "sent", t: "Yes, it went out" }, { id: "only", t: "No, only close this" }]);
        if (!how) return false;
        if (how === "sent") {
          const c = sendingOf(crm, draft, me, usualReminder(), askedFor(crm, draft, today()));
          return run(c.ops, c.says, c.undo);
        }
      }
      // The step of the deal that said the same is not done by this: it needs its next one.
      const deal = crm && f.company_id ? ofCompany(crm.deals, f.company_id).find((d) => isOpenDeal(d) && d.next_date === f.due) : undefined;
      return change(f, { status: "done" }, deal ? "Marked as done. Now say what comes next in the deal" : "Marked as done");
    },
    drop: (f: Row) => change(f, { status: "dropped" }, "Dropped"),
    move: (f: Row, due: string) => change(f, { due }, `Moved to ${dayText(due)}`),
    reopen: (f: Row) => change(f, { status: "open", due: today() }, "Back in To do, for today"),
  };
};

// The round button that marks it as done, as in a list of tasks.
export const Check: React.FC<{ f: Row }> = ({ f }) => {
  const a = useFollowUpActions();
  const closed = !isOpen(f);
  return (
    <button className={`check ${closed ? "on" : ""}`} title={closed ? f.status : "Mark as done"} aria-label={closed ? f.status : "Mark as done"} disabled={closed} onClick={(e) => { e.stopPropagation(); void a.done(f); }}>
      {closed && <Ico i={CheckIcon} size={12} />}
    </button>
  );
};

// A date with a menu to move it: today, tomorrow, in 3 days, on Monday, in a week or any other.
export const DatePop: React.FC<{ date: string; onPick: (d: string) => void; cls?: string }> = ({ date, onPick, cls }) => {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const day = today();
  const pick = (d: string) => {
    setOpen(false);
    if (d !== date) onPick(d);
  };
  return (
    <span ref={wrap} className="date-chip-wrap" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}>
      <button className={`date-chip ${cls ?? ""}`} onClick={() => setOpen(!open)} aria-expanded={open} title={`${dayText(date)} · change the date`}>{relDate(date)}</button>
      {open && (
        <div className="pop">
          <button onClick={() => pick(day)}>Today</button>
          <button onClick={() => pick(addDays(day, 1))}>Tomorrow</button>
          <button onClick={() => pick(addDays(day, 3))}>In 3 days</button>
          <button onClick={() => pick(nextMonday(day))}>On Monday</button>
          <button onClick={() => pick(addDays(day, 7))}>In a week</button>
          <DateText autoFocus onDate={pick} />
          <input type="date" defaultValue={isDate(date) ? date : ""} onChange={(e) => e.target.value && pick(e.target.value)} aria-label="Pick it in the calendar" />
        </div>
      )}
    </span>
  );
};
export const DateChip: React.FC<{ f: Row; cls?: string }> = ({ f, cls }) => {
  const a = useFollowUpActions();
  return <DatePop date={f.due} cls={cls} onPick={(d) => void a.move(f, d)} />;
};

export const KindChip: React.FC<{ kind: string }> = ({ kind }) => <span className={`tag kind t-${kind}`} title={KINDS.find((k) => k.id === kind)?.d}>{kindName(kind)}</span>;

// ---------- The form, for a new one or to edit ----------
export const FollowUpForm: React.FC<{ row?: Row; onClose: () => void; preset?: Row }> = ({ row, onClose, preset }) => {
  const { me } = useBrain();
  const run = useRun();
  const [d, setD, kept] = useKeptDraft<Row>(`follow-up ${row?.followup_id ?? preset?.source ?? preset?.company_id ?? ""}`.trim(), row ?? { due: addDays(today(), 1), owner: me, company_id: "", what: "", kind: "call", status: "open", source: "", ...preset });
  const [newCompany, setNewCompany] = useState("");
  const close = () => {
    kept.clear();
    onClose();
  };
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setD((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    const wrong = wrongWith(d);
    if (wrong) return setError(wrong);
    if (row) {
      const changes = Object.fromEntries(FOLLOW_UPS.cols.filter((c) => (d[c] ?? "") !== (row[c] ?? "")).map((c) => [c, d[c] ?? ""]));
      if (!Object.keys(changes).length) return close();
      setBusy(true);
      if (await run(opFollowUp(row, changes, "edit a follow-up"), "Changes saved", opUndoFollowUps([{ before: row, changes }]))) close();
      else setBusy(false);
      return;
    }
    setBusy(true);
    const { ops, undo, ids } = addWho({ company_id: d.company_id, person_id: "", company: { name: newCompany, source: `A follow-up, ${today()}` } });
    const fresh = () => clean({ ...d, company_id: ids.company_id });
    const op = opNewFollowUp(clean(d));
    if (await run([...ops, late(op.path, op.label, () => opNewFollowUp(fresh()))], newCompany ? `Follow-up created, and ${newCompany} is in your companies` : "Follow-up created", [late(op.path, "take back a follow-up", () => opUndoNewFollowUp(fresh())), ...undo])) close();
    else setBusy(false);
  };

  return (
    <Drawer onClose={onClose} label="Follow-up">
      <DrawerHead onClose={onClose}>{row ? <span title={row.followup_id}>Follow-up</span> : "New follow-up"}</DrawerHead>
      <KeptNotice kept={kept} />
      <label className="field">
        <span>What has to be done</span>
        <textarea rows={4} value={d.what} onChange={(e) => set("what", e.target.value)} placeholder="For example: ring Ana to agree the day of the demo" autoFocus={!row} />
      </label>
      <div className="field">
        <span>Kind</span>
        <div className="quick-dates">
          {kindsFor(d.kind).map((k) => <button key={k.id} type="button" className={d.kind === k.id ? "on" : ""} title={k.d} onClick={() => set("kind", k.id)}>{k.t}</button>)}
        </div>
      </div>
      <div className="field">
        <span>When</span>
        <div className="quick-dates">
          {([["Today", today()], ["Tomorrow", addDays(today(), 1)], ["In a week", addDays(today(), 7)]] as const).map(([t, day]) => (
            <button key={t} type="button" className={d.due === day ? "on" : ""} onClick={() => set("due", day)}>{t}</button>
          ))}
          <DateText value={d.due} onDate={(day) => set("due", day)} />
        </div>
        {isOpen(d) && d.due !== row?.due && dayWarning(d.due, "step") && <span className="small field-warn">{dayWarning(d.due, "step")}</span>}
      </div>
      <div className="field">
        <span>Owner</span>
        <div className="quick-dates">
          {team().map((p) => <button key={p.id} type="button" className={d.owner === p.id ? "on" : ""} onClick={() => set("owner", p.id)}>{p.name}</button>)}
        </div>
      </div>
      <div className="field">
        <span>Status</span>
        <div className="seg nocap">
          {STATUSES.map((s) => <button key={s.id} type="button" className={d.status === s.id ? "on" : ""} onClick={() => set("status", s.id)}>{s.t}</button>)}
        </div>
        <span className="muted small">Waiting is for when the message has gone out and the next step is theirs.</span>
      </div>
      <div className="field">
        <span>Company</span>
        <CompanyPicker value={d.company_id} onChange={(id) => set("company_id", id)} fresh={newCompany} onFresh={row ? undefined : setNewCompany} />
      </div>
      <label className="field">
        <span>Where it comes from (optional)</span>
        <input value={d.source ?? ""} onChange={(e) => set("source", e.target.value)} placeholder="A call, a meeting or the path of a document" />
      </label>
      {error && <div className="error">{error}</div>}
      <div className="drawer-foot">
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={busy} onClick={() => void submit()}>{row ? "Save" : "Create"}</button>
      </div>
    </Drawer>
  );
};

// ---------- One line ----------
// The tick, the first sentence and the company. On the right the kind, the status, the date and the owner. A click shows
// the whole text. `actions` replaces the tick, for the lists where there is something to decide.
export const FollowUpLine: React.FC<{ f: Row; cls: string; onOpen: (f: Row) => void; chip?: boolean; actions?: React.ReactNode }> = ({ f, cls, onOpen, chip = true, actions }) => {
  const crm = useCrm();
  const [full, setFull] = useState(false);
  const short = firstSentence(f.what);
  const long = plainText(f.what).length > short.length + 2;
  return (
    <div className={`fu-row ${cls} ${full ? "full-text" : ""}`} onClick={() => (long ? setFull(!full) : onOpen(f))}>
      {!actions && <Check f={f} />}
      <div className="fu-main">
        <div className="fu-what">
          {full ? <MdLine text={f.what} from={FOLLOW_UPS.path} /> : short}
          {long && <button className="link small fu-more" onClick={(e) => { e.stopPropagation(); setFull(!full); }}>{full ? "less" : "more"}</button>}
        </div>
        {f.company_id && (
          <div className="fu-meta">
            <a href={companyHref(f.company_id)} onClick={(e) => e.stopPropagation()}><b>{crm ? companyName(crm, f.company_id) : f.company_id}</b></a>
            {full && f.source && <span>{f.source}</span>}
          </div>
        )}
        {actions && <div className="fu-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>}
      </div>
      <div className="fu-right">
        {chip && <KindChip kind={kindOf(f)} />}
        {f.status !== "open" && <span className={`tag ${f.status === "waiting" ? "grey" : "ok"}`}>{f.status}</span>}
        <button className="fu-edit" onClick={(e) => { e.stopPropagation(); onOpen(f); }} title="Edit the follow-up" aria-label="Edit"><Ico i={Pencil} size={14} /></button>
        <DateChip f={f} cls={cls} />
        <Owner who={f.owner} />
      </div>
    </div>
  );
};
