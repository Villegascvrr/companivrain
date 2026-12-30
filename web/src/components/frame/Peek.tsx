import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ListPlus, UserPlus, X } from "lucide-react";
import { mailHref, telHref } from "../../lib/text/address";
import { company360, gapsOf, useCrm } from "../../lib/crm/crm";
import { today } from "../../lib/text/dates";
import { isOpenDeal } from "../../lib/crm/deals";
import { isOpen } from "../../lib/crm/followUps";
import { channelName, directionName, isDraft } from "../../lib/crm/interactions";
import { initials } from "../../lib/crm/names";
import { noteRecent } from "../../lib/screen/recents";
import { COMPANIES, FOLLOW_UPS } from "../../lib/tables/tables";
import { companyHref, go } from "../../store";
import { DoNotWrite } from "../../screens/work/DoNotWrite";
import { dayText } from "../base/DateText";
import { StageTag, stepTone } from "../crm/Deals";
import { NEW_FOLLOW_UP, openCapture } from "../base/events";
import { FitTag } from "../crm/FitTag";
import { Check, DateChip, FollowUpForm } from "../crm/FollowUps";
import { MdLine } from "../docs/MdLine";
import { ownData } from "../tables/OwnFields";
import { RelationLine } from "../crm/Relation";
import { isBusy } from "./Shortcuts";
import { Ico } from "../base/ui";

// A quick look at a company in a panel on the right, without leaving the list: "3 of 40", with the arrows (or J and K) to go
// to the next one of what is filtered. It lives in the address (?peek=C0007).

type Props = { id: string; pos: number; total: number; label: string; person?: string; onPrevious: (() => void) | null; onNext: (() => void) | null; onClose: () => void; onEdit?: () => void; editLabel?: string };
export const Peek: React.FC<Props> = ({ id, pos, total, label, person, onPrevious, onNext, onClose, onEdit, editLabel }) => {
  const crm = useCrm();
  const f = useMemo(() => (crm ? company360(crm, id) : null), [crm, id]);
  const [form, setForm] = useState(false);
  const name = f?.company.name;
  useEffect(() => {
    if (name) noteRecent({ href: companyHref(id), title: name, kind: "Company" });
  }, [id, name]);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setForm(true);
    };
    window.addEventListener(NEW_FOLLOW_UP, on);
    return () => window.removeEventListener(NEW_FOLLOW_UP, on);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (isBusy(e)) return;
      const key = e.key.toLowerCase();
      if ((key === "arrowdown" || key === "j") && onNext) onNext();
      else if ((key === "arrowup" || key === "k") && onPrevious) onPrevious();
      else if (key === "escape") onClose();
      else if (key === "enter" && !/^(A|BUTTON)$/.test((e.target as HTMLElement).tagName)) go(companyHref(id));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [id, onPrevious, onNext, onClose]);

  if (!crm) return <aside className="peek"><div className="peek-body muted">Loading…</div></aside>;
  if (!f) return null;
  const c = f.company;
  const deal = f.deals.find(isOpenDeal);
  const open = f.followUps.filter(isOpen);
  const contacts = f.interactions.filter((i) => !isDraft(i));
  const gaps = gapsOf(c, f.people);
  return (
    <aside className="peek" role="dialog" aria-label={`Quick look at ${c.name}`}>
      <div className="peek-bar">
        <span className="muted small">{pos >= 0 ? `${pos + 1} of ${total}` : ""}{label ? ` · ${label}` : ""}</span>
        <span className="peek-nav">
          <button disabled={!onPrevious} onClick={() => onPrevious?.()} title="Previous (↑ or K)" aria-label="Previous"><Ico i={ChevronUp} /></button>
          <button disabled={!onNext} onClick={() => onNext?.()} title="Next (↓ or J)" aria-label="Next"><Ico i={ChevronDown} /></button>
          <a className="btn" href={companyHref(id)} title="Open the whole page (Enter)">Open the page</a>
          <button onClick={onClose} title="Close (Esc)" aria-label="Close"><Ico i={X} /></button>
        </span>
      </div>
      <div className="peek-body">
        <div className="peek-head">
          <div className="logo small">{initials(c.name)}</div>
          <div>
            <h2>{c.name}</h2>
            <div className="muted small">{[c.type, [c.region, c.country].filter(Boolean).join(", "), c.size].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
        <div className="chips"><FitTag fit={c.fit} />{deal && <StageTag stage={deal.stage} />}</div>
        <RelationLine f={f} />
        <DoNotWrite people={f.people.map((p) => ({ name: p.name, email: p.email }))} />
        <div className="actions peek-actions">
          <button className="primary" onClick={() => openCapture({ company_id: id, person_id: person })}><Ico i={UserPlus} /> Note a call or message</button>
          <button onClick={() => setForm(true)}><Ico i={ListPlus} /> Follow-up</button>
          {onEdit && <button onClick={onEdit}>{editLabel ?? "Edit the data"}</button>}
        </div>
        {deal && (
          <section>
            <h3>Deal</h3>
            <div className="small"><b>{deal.name}</b></div>
            <div className="small">
              {deal.next_date && <span className={stepTone(deal)}>{dayText(deal.next_date)}: </span>}
              {deal.next_step || <span className="late">no next step</span>}
              {deal.their_move === "them" && <span className="muted"> · their move</span>}
            </div>
          </section>
        )}
        {open.length > 0 && (
          <section>
            <h3>What comes next <span className="count">{open.length}</span></h3>
            {open.map((s) => (
              <div key={s.followup_id} className="peek-followup">
                <Check f={s} />
                <DateChip f={s} cls={s.due < today() ? "late" : ""} />
                <div className="small"><MdLine text={s.what} from={FOLLOW_UPS.path} /></div>
              </div>
            ))}
          </section>
        )}
        {f.people.length > 0 && (
          <section>
            <h3>People <span className="count">{f.people.length}</span></h3>
            {f.people.slice(0, 6).map((p) => (
              <div key={p.person_id} className={`peek-person ${person === p.person_id ? "on" : ""}`}>
                <b>{p.name}</b> {p.role && <span className="muted small">· {p.role}</span>}
                <div className="small">
                  {p.email && <a href={mailHref(p.email)}>{p.email}</a>}
                  {p.phone && <>{p.email ? " · " : ""}<a href={telHref(p.phone)}>{p.phone}</a></>}
                  {p.prefers && <span className="muted"> · prefers {p.prefers}</span>}
                </div>
              </div>
            ))}
            {f.people.length > 6 && <a className="small" href={companyHref(id)}>and {f.people.length - 6} more</a>}
          </section>
        )}
        <section>
          <h3>Latest contacts</h3>
          {contacts.slice(0, 5).map((i) => (
            <div key={i.interaction_id} className="small peek-int"><span className="muted">{dayText(i.date)} · {channelName(i.channel)} · {directionName(i.direction)}:</span> {i.summary.slice(0, 180)}</div>
          ))}
          {!contacts.length && <div className="muted small">None on record.</div>}
        </section>
        {(gaps.length > 0 || c.notes || c.source || ownData(COMPANIES, c).length > 0) && (
          <section>
            <h3>Data</h3>
            {gaps.length > 0 && <div className="its-missing small">Missing: {gaps.join(" · ")}</div>}
            {ownData(COMPANIES, c).map(([t, v]) => <div key={t} className="small muted">{t}: {v}</div>)}
            {c.source && <div className="small muted">Source: {c.source}</div>}
            {c.notes && <div className="small muted peek-notes">{c.notes.slice(0, 400)}{c.notes.length > 400 ? "…" : ""}</div>}
          </section>
        )}
      </div>
      {form && <FollowUpForm onClose={() => setForm(false)} preset={{ company_id: id }} />}
    </aside>
  );
};
