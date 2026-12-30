import React, { useEffect, useMemo, useState } from "react";
import { Building2, CalendarDays, ListPlus, Merge, PenLine, Pencil, Plus, Waypoints } from "lucide-react";
import { Buyers } from "../components/crm/Buyers";
import { Avatar } from "../components/base/Avatar";
import { CommentOn } from "../components/docs/CommentOn";
import { dayText } from "../components/base/DateText";
import { DealPanels, isStep } from "../components/crm/DealPanel";
import { NEW_FOLLOW_UP, openCapture, openMessage } from "../components/base/events";
import { FitTag } from "../components/crm/FitTag";
import { Check, DateChip, FollowUpForm } from "../components/crm/FollowUps";
import { MdLine } from "../components/docs/MdLine";
import { MergeBox } from "../components/tables/MergeBox";
import { ownData } from "../components/tables/OwnFields";
import { relationOfCompany, RelationTag } from "../components/crm/Relation";
import { RowForm } from "../components/tables/RowForm";
import { Skeleton } from "../components/base/Skeleton";
import { RecordedOf } from "../components/meetings/RecordedCalls";
import { Translated } from "../components/docs/Translation";
import { Blank, dateTone, Ico, Owner, PageHead } from "../components/base/ui";
import { mailHref, telHref, pageHref } from "../lib/text/address";
import { columnName, inWords } from "../lib/tables/columns";
import { type Company360, company360, type Crm, gapsOf, STANDINGS, type Row, standingOf, useCrm } from "../lib/crm/crm";
import { shortDate, today } from "../lib/text/dates";
import { isOpenDeal } from "../lib/crm/deals";
import { isOpen } from "../lib/crm/followUps";
import { useDealHistory } from "../lib/github/history";
import { mentions, useLibrary } from "../lib/docs/library";
import { aliasesOf, sameName } from "../lib/crm/names";
import { noteRecent } from "../lib/screen/recents";
import { colsOf, ownFields } from "../lib/brain/fields";
import { relationOf } from "../lib/crm/relation";
import { COMPANIES, FOLLOW_UPS, INTERACTIONS, PEOPLE } from "../lib/tables/tables";
import { setParams } from "../lib/screen/urlState";
import { companyHref, fileHref, go, useRoute } from "../store";
import { languageName, languageOf } from "../lib/docs/twins";
import { FitCard } from "./market/FitCard";
import { type Happening, timelineOf } from "./salesLogic";
import { OwnRows } from "./own/OwnRows";
import { DoNotWrite } from "./work/DoNotWrite";
import "./sales.css";

// Everything about one company in one page: its deal, what comes next, what happened, its people and its data.

const Clamp: React.FC<{ long: boolean; children: React.ReactNode }> = ({ long, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="next-txt">
      <div className={open || !long ? "" : "clamp"}>{children}</div>
      {long && <button className="link small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "see less" : "see all of it"}</button>}
    </div>
  );
};

const Timeline: React.FC<{ crm: Crm; items: Happening[]; onEdit: (id: string) => void }> = ({ crm, items, onEdit }) => (
  <div className="timeline">
    {!items.length && <div className="muted">Nothing on record yet. The first call, message or meeting you note comes up here.</div>}
    {items.map((t) => (
      <div key={t.key} className={`tl ${t.kind}`}>
        <div className="tl-dot" />
        <div className="tl-date">{dayText(t.date)}</div>
        <div className="tl-body">
          <div className="tl-head"><b>{t.head}</b>{t.tail && ` · ${t.tail}`}</div>
          {t.body && <div className="tl-text">{t.body}</div>}
          {t.translation && <Translated text={t.body} saved={t.translation} />}
          {t.path && <a className="small" href={fileHref(t.path)}>Open</a>}
          {t.comment && <div className="tl-foot"><button className="link small muted" onClick={() => onEdit(t.comment!)}>Edit</button><CommentOn where={t.comment} about="this contact" compact comments={crm.comments} /></div>}
        </div>
      </div>
    ))}
  </div>
);

// Reads the documents only when somebody opens the tab.
const Mentioned: React.FC<{ f: Company360 }> = ({ f }) => {
  const lib = useLibrary();
  if (!lib) return <Skeleton title={false} lines={4} />;
  const own = new Set(f.meetings.map((m) => m.path));
  const docs = mentions(lib, f.names).filter((d) => !own.has(d.path)).sort((a, b) => Number(a.archived) - Number(b.archived) || b.updated.localeCompare(a.updated));
  if (!docs.length) return <div className="muted">No document names this company or its people.</div>;
  return (
    <>
      <div className="muted small">Documents that name this company or somebody there. </div>
      {docs.map((d) => (
        <a key={d.path} className="row-link" href={fileHref(d.path)}>
          <span className="row-link-t">{d.title}</span>{d.archived && <span className="tag grey">archived</span>}<span className="muted small">{d.path.split("/").slice(0, -1).join("/")}</span>
        </a>
      ))}
    </>
  );
};

const PeopleCard: React.FC<{ f: Company360; onAdd: () => void; onEdit: (p: Row) => void; onMerge: (p: Row) => void }> = ({ f, onAdd, onEdit, onMerge }) => (
  <section className="side-card side-people">
    <h3>People <span className="count">{f.people.length}</span></h3>
    {!f.people.length && <div className="muted small">Nobody yet.</div>}
    {f.people.map((p) => {
      const x = relationOf(f.interactions.filter((i) => i.person_id === p.person_id), today());
      return (
        <div key={p.person_id} className="person">
          <Avatar name={p.name} />
          <div>
            <div className="p-name">{p.name} {x.level > 0 && <RelationTag x={x} long />}</div>
            <div className="muted small">{p.role || "Role not known"}</div>
            <div className="p-links small">
              {p.email && <a href={mailHref(p.email)}>{p.email}</a>}
              {p.phone && <a href={telHref(p.phone)}>{p.phone}</a>}
            </div>
            {(p.prefers || p.written_in) && <div className="muted small">{[p.prefers && `Prefers ${p.prefers}`, p.written_in && `Write in ${languageName(languageOf(p))}`].filter(Boolean).join(". ")}</div>}
            {ownData(PEOPLE, p).map(([t, v]) => <div key={t} className="muted small">{pageHref(v) ? <a href={pageHref(v)} target="_blank" rel="noreferrer">{t}</a> : `${t}: ${v}`}</div>)}
            <div className="small p-acts">
              <button className="link small" onClick={() => openMessage({ company_id: p.company_id, person_id: p.person_id })}>Message</button>
              <button className="link small" onClick={() => onEdit(p)}>Edit</button>
              <button className="link small" onClick={() => onMerge(p)} title="The same person is there twice">Merge</button>
            </div>
          </div>
        </div>
      );
    })}
    <button className="link small" onClick={onAdd}><Ico i={Plus} size={14} /> Person</button>
  </section>
);

const TABS = [["activity", "Activity"], ["documents", "Documents"], ["data", "All the data"]] as const;

type Opened = null | { t: "todo" | "edit" | "merge" } | { t: "person" | "merge-person"; row?: Row } | { t: "contact"; row: Row };

export const Company: React.FC<{ id: string }> = ({ id }) => {
  const crm = useCrm();
  const f = useMemo(() => (crm ? company360(crm, id) : null), [crm, id]);
  // The changes of stage of its deals come from the history of the file, and go in the activity.
  const { events } = useDealHistory(useMemo(() => f?.deals.map((d) => d.deal_id) ?? [], [f]));
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("activity");
  const [shown, setOpen] = useState<Opened>(null);
  const setAdding = (v: boolean) => setOpen(v ? { t: "todo" } : null);
  const { params } = useRoute();
  const name = f?.company.name;
  useEffect(() => {
    if (name) noteRecent({ href: companyHref(id), title: name, kind: "Company" });
  }, [id, name]);
  // T opens the follow-up form with this company in it.
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setAdding(true);
    };
    window.addEventListener(NEW_FOLLOW_UP, on);
    return () => window.removeEventListener(NEW_FOLLOW_UP, on);
  }, []);

  // ?edit=1 opens the form of the company, for a link that asks to complete it.
  const asks = params.get("edit");
  useEffect(() => {
    if (!asks) return;
    setOpen({ t: "edit" });
    setParams({ edit: null }); // or it would open again with the page
  }, [asks]);

  if (!crm) return <Skeleton page lines={10} />;
  if (!f) return <div className="page"><Blank i={Building2} title={`There is no company ${id}`} action={<a className="btn" href="#/app/companies?show=all">See all the companies</a>}>It may have been removed from {COMPANIES.path}, or the link is wrong.</Blank></div>;
  const c = f.company;
  const day = today();
  const deals = f.deals.filter(isOpenDeal);
  // The next step of a deal is in the deal, with its check.
  const open = f.followUps.filter((s) => isOpen(s) && !deals.some((d) => isStep(d, s)));
  const at = standingOf(f, day);
  const gaps = gapsOf(c, f.people);
  const timeline = timelineOf(f, events, day);
  const x = relationOfCompany(f);
  const owner = deals[0]?.owner ?? (x.carries || open[0]?.owner);
  const data = [["Number", c.company_id], ["Size", c.size], ["Source", c.source], ["Type", c.type], ["Region", c.region], ["Country", c.country]].filter(([, v]) => v).concat(ownData(COMPANIES, c));
  const ownEmpty = ownFields(COMPANIES).filter((x) => !c[x.id]);
  const close = () => setOpen(null);

  return (
    <div className="page wide record">
      <PageHead
        before={<a href="#/app/companies">Companies</a>}
        title={c.name}
        keep
        className="ph-record"
        context={<>
          <span className="rec-tags"><RelationTag x={x} long />{!deals.length && !x.customer && <span className="tag" title="Worked out from its meetings and follow-ups">{STANDINGS.find((s) => s.id === at.id)!.t}</span>}<FitTag fit={c.fit} />{owner && <Owner who={owner} withName />}</span>
          <span>{[c.type, [c.region, c.country].filter(Boolean).join(", ")].filter(Boolean).join(", ").replace(/^./, (l) => l.toUpperCase())}</span>
          <span title={x.last ? `${x.sent} sent, ${x.answers} received, ${x.met} together, since ${dayText(x.first)}` : undefined}>{x.last ? `Last contact ${dayText(x.last)}` : "No contact on record"}</span>
          {!x.next && deals.length > 0 && <span className="late">No next step. Say what comes, or close the deal</span>}
        </>}
        more={[
          { t: "Follow-up", i: ListPlus, keys: "T", run: () => setAdding(true) },
          { t: "Prepare a meeting", i: CalendarDays, run: () => go(`#/app/create?t=prepare&company=${id}`) },
          { t: "Edit the company", i: Pencil, run: () => setOpen({ t: "edit" }) },
          "-",
          { t: "Join with another one", i: Merge, run: () => setOpen({ t: "merge" }) },
          { t: "See it in the graph", i: Waypoints, run: () => go(`#/app/graph?focus=${id}`) },
        ]}
        actions={<>
          <button onClick={() => openMessage({ company_id: id })} title="Write a message. Nothing goes out by itself"><Ico i={PenLine} /> Message</button>
          <button className="primary" onClick={() => openCapture({ company_id: id })} title="Note a message, a call, a meeting or a visit (C)"><Ico i={Plus} /> Note a call or message</button>
        </>}
      />

      <DoNotWrite people={f.people.map((p) => ({ name: p.name, email: p.email }))} />
      <div className="rec-grid">
        <div className="rec-main">
          <DealPanels crm={crm} company={id} events={events} />
          {open.length > 0 && (
            <section className="next">
              <div className="next-t">{deals.length ? "Also to do" : "What comes next"} <span className="count">{open.length}</span></div>
              {open.map((s) => (
                <div key={s.followup_id} className="next-row">
                  <Check f={s} />
                  <Clamp long={s.what.length > 260}><MdLine text={s.what} from={FOLLOW_UPS.path} /></Clamp>
                  <span className="next-right">
                    {s.status === "waiting" && <span className="tag grey">waiting</span>}
                    <DateChip f={s} cls={dateTone(s.due)} />
                    <Owner who={s.owner} />
                  </span>
                </div>
              ))}
            </section>
          )}
          <div className="tabs" role="tablist">
            {TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}{k === "activity" && ` (${timeline.length})`}</button>)}
          </div>
          {tab === "activity" && <Timeline crm={crm} items={timeline} onEdit={(i) => { const row = f.interactions.find((r) => r.interaction_id === i); if (row) setOpen({ t: "contact", row }); }} />}
          {tab === "documents" && <Mentioned f={f} />}
          {tab === "data" && (
            <dl className="numbers">
              {colsOf(COMPANIES).filter((k) => c[k]).map((k) => <React.Fragment key={k}><dt>{columnName(k)}</dt><dd>{inWords(COMPANIES, k, c[k])}</dd></React.Fragment>)}
            </dl>
          )}
        </div>

        <aside className="rec-side">
          <PeopleCard f={f} onAdd={() => setOpen({ t: "person" })} onEdit={(row) => setOpen({ t: "person", row })} onMerge={(row) => setOpen({ t: "merge-person", row })} />
          <FitCard id={id} />
          <Buyers deals={deals} people={crm.people} company={c.name} />
          <section className="side-card">
            <h3>About them</h3>
            {gaps.length > 0 && <div className="its-missing small">Missing: {gaps.join(", ")}. <button className="link small" onClick={() => setOpen({ t: "edit" })}>Complete it</button></div>}
            <dl className="mini">{data.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
            {ownEmpty.length > 0 && <div className="muted small">Empty: {ownEmpty.map((f) => f.name).join(", ")}. <button className="link small" onClick={() => setOpen({ t: "edit" })}>Fill it in</button></div>}
          </section>
          <OwnRows crm={crm} company={c.company_id} />
          {c.notes && <section className="side-card"><h3>Notes</h3><div className="small"><MdLine text={c.notes} from={COMPANIES.path} /></div></section>}
          <section className="side-card">
            <h3>Meetings <span className="count">{f.meetings.length}</span></h3>
            {!f.meetings.length && <div className="muted small">None so far. <a className="link small" href={`#/app/create?t=prepare&company=${id}`}>Prepare one</a></div>}
            {f.meetings.map((m) => <a key={m.path} className="row-link" href={fileHref(m.path)}><span className="date">{shortDate(m.date)}</span><span className="row-link-t">{m.title}</span></a>)}
            <RecordedOf id={id} />
          </section>
          <section className="side-card">
            <h3>Also known as</h3>
            <div className="muted small">{aliasesOf(c).slice(1).join(", ") || "No other name"}</div>
            <div className="side-acts">
              <CommentOn where={id} about="this company" compact comments={crm.comments} />
            </div>
          </section>
        </aside>
      </div>
      {shown?.t === "todo" && <FollowUpForm preset={{ company_id: id }} onClose={close} />}
      {shown?.t === "edit" && <RowForm table={COMPANIES} row={c} all={crm.companies} noun="company" onClose={close} onRemoved={() => go("#/app/companies")} />}
      {shown?.t === "person" && <RowForm key={shown.row?.person_id ?? "new"} table={PEOPLE} row={shown.row} preset={shown.row ? undefined : { company_id: id }} all={crm.people} noun="person" title={shown.row ? undefined : `Somebody at ${c.name}`} skip={shown.row ? [] : ["company_id"]} warn={(r, all) => { const same = sameName(all, r.name ?? "")[0]; return same ? `There is already ${same.name} (${same.person_id}).` : null; }} onClose={close} />}
      {shown?.t === "contact" && <RowForm key={shown.row.interaction_id} table={INTERACTIONS} row={shown.row} all={crm.interactions} noun="contact" title={`Contact of ${dayText(shown.row.date)}`} onClose={close} />}
      {shown?.t === "merge" && <MergeBox crm={crm} table={COMPANIES} row={c} onClose={close} />}
      {shown?.t === "merge-person" && shown.row && <MergeBox crm={crm} table={PEOPLE} row={shown.row} onClose={close} />}
    </div>
  );
};
