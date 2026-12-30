import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ListChecks, Play, Plus } from "lucide-react";
import { ask } from "../components/base/Dialog";
import { NEW_FOLLOW_UP } from "../components/base/events";
import { FollowUpForm, FollowUpLine, KindChip, useFollowUpActions } from "../components/crm/FollowUps";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico, PageHead } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { memberName, team } from "../lib/brain/config";
import { type Row, useCrm } from "../lib/crm/crm";
import { today } from "../lib/text/dates";
import { noAccents } from "../lib/docs/docs";
import { isOpen, kindName, kindOf, KINDS, OLD_DAYS, opFollowUps, opUndoFollowUps } from "../lib/crm/followUps";
import { companyName } from "../lib/tables/lookup";
import { type Item, pendingOf, SLOTS } from "../lib/crm/pending";
import { setParams, useParam } from "../lib/screen/urlState";
import { go, useBrain, useRoute } from "../store";
import { PersonFilter } from "./PersonFilter";
import "./sales.css";

// Everything with a day and an owner, by kind and, inside each kind, by when it is due. What has been overdue for weeks is
// apart, to go through once and decide. The numbers are the ones of Today and the sidebar.

// The first ones, and the rest one click away.
const Short: React.FC<{ rows: Row[]; cls: string; onOpen: (f: Row) => void; n?: number; chip?: boolean; actions?: (f: Row) => React.ReactNode }> = ({ rows, cls, onOpen, n = 8, chip, actions }) => {
  const [all, setAll] = useState(false);
  return (
    <>
      {(all ? rows : rows.slice(0, n)).map((f) => <FollowUpLine key={f.followup_id} f={f} cls={cls} onOpen={onOpen} chip={chip} actions={actions?.(f)} />)}
      {rows.length > n && <button className="link small fu-see-more" onClick={() => setAll(!all)}>{all ? "show less" : `see all ${rows.length}`}</button>}
    </>
  );
};

const Old: React.FC<{ items: Item[]; onOpen: (f: Row) => void }> = ({ items, onOpen }) => {
  const a = useFollowUpActions();
  const run = useRun();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!items.length) return null;
  const groups = KINDS.map((k) => ({ kind: k.id, rows: items.filter((i) => i.kind === k.id).map((i) => i.row) })).filter((g) => g.rows.length);
  const dropAll = async (kind: string, rows: Row[]) => {
    const many = rows.length === 1 ? "the old one" : `the ${rows.length} old ones`;
    if (!(await ask(`Drop ${many} in ${kindName(kind)}? They move to Closed as dropped, and it can be undone right after.`, "Drop"))) return;
    setBusy(true);
    const changes = rows.map((before) => ({ before, changes: { status: "dropped" } }));
    await run(opFollowUps(changes, `drop ${rows.length} old follow-ups`), `${rows.length} dropped`, opUndoFollowUps(changes), true);
    setBusy(false);
  };
  return (
    <section className="fu-group old">
      <h3>
        <button className="link fold" onClick={() => setOpen(!open)} aria-expanded={open}><Ico i={open ? ChevronDown : ChevronRight} /> Old ones <span className="count">{items.length}</span> <span className="fold-d">to go through once</span></button>
      </h3>
      <div className="muted small">Overdue for more than {OLD_DAYS} days and not touched. They are not counted above. For each one, bring it back for today, mark it as done or drop it.</div>
      {open && groups.map(({ kind, rows }) => (
        <div key={kind} className="old-kind">
          <div className="old-kind-h">
            <KindChip kind={kind} /> <span className="count">{rows.length}</span>
            <button className="link small" disabled={busy} onClick={() => void dropAll(kind, rows)}>Drop all of this kind</button>
          </div>
          <Short rows={rows} cls="late" onOpen={onOpen} n={10} chip={false} actions={(f) => (
            <>
              <button className="small" onClick={() => void a.reopen(f)}>Bring it back</button>
              <button className="small" onClick={() => void a.done(f)}>Done</button>
              <button className="small" onClick={() => void a.drop(f)}>Drop</button>
            </>
          )} />
        </div>
      ))}
    </section>
  );
};

export const Todo: React.FC = () => {
  const { me } = useBrain();
  const { params } = useRoute();
  const crm = useCrm();
  const [of, setOf] = useParam("of", me);
  const [kind, setKind] = useParam("kind", "all");
  const [show, setShow] = useParam("show", "open");
  const [q, setQ] = useState("");
  const [opened, setOpened] = useState<Row | null>(null);
  const fresh = params.has("new");
  // T opens the form here, without losing the filters.
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setParams({ new: "1" });
    };
    window.addEventListener(NEW_FOLLOW_UP, on);
    return () => window.removeEventListener(NEW_FOLLOW_UP, on);
  }, []);
  // A link to one follow-up opens it.
  const one = params.get("f");
  useEffect(() => {
    const row = one && crm?.followUps.find((f) => f.followup_id === one);
    if (!row) return;
    setOpened(row);
    setParams({ f: null, ...(isOpen(row) ? {} : { show: "closed" }) });
  }, [one, crm]);
  const day = today();
  const closedToo = show === "closed";

  const data = useMemo(() => {
    if (!crm) return null;
    const ids = team().map((p) => p.id);
    const needle = noAccents(q.trim());
    const rows = needle ? crm.followUps.filter((f) => noAccents(`${f.what} ${f.source} ${f.company_id && companyName(crm, f.company_id)}`).includes(needle)) : crm.followUps;
    const whose = (f: Row) => of === "all" || (of === "nobody" ? !ids.includes(f.owner) : f.owner === of);
    return {
      p: pendingOf(rows, of === "all" ? null : of, day, ids),
      closed: rows.filter((f) => !isOpen(f) && whose(f)).sort((a, b) => b.due.localeCompare(a.due)),
    };
  }, [crm, q, of, day]);

  const mine = (k: string) => kind === "all" || k === kind;
  const groups = data?.p.byKind.filter((g) => mine(g.kind)) ?? [];
  const old = data?.p.old.filter((i) => mine(i.kind)) ?? [];
  const closed = data?.closed.filter((f) => mine(kindOf(f))) ?? [];
  const people: [string, string][] = [[me, "Mine"], ...team().filter((p) => p.id !== me).map((p): [string, string] => [p.id, memberName(p.id)]), ["nobody", "No owner"], ["all", "Everybody"]];

  return (
    <div className="page wide followups">
      <PageHead
        title="To do"
        context={!data ? "What has to be done, with a day and an owner." : closedToo ? <><b>{data.closed.length}</b> closed, done or dropped.</>
          : !data.p.n.total ? "Nothing to do. By kind, and by when it is due." : <><b>{data.p.n.total}</b> to do{data.p.n.overdue > 0 && <>, <span className="late">{data.p.n.overdue} overdue</span></>}{data.p.n.today > 0 && `, ${data.p.n.today} for today`}. By kind, and by when they are due.</>}
        more={[!!data && !closedToo && of === me && data.p.n.overdue > 1 && { t: "Go through the late ones, one by one", i: Play, run: () => go("#/app/queue?of=overdue") }]}
        actions={<button className="primary" onClick={() => setParams({ new: "1" })}><Ico i={Plus} /> New follow-up</button>}
      />
      {(!crm || crm.followUps.length > 0) && <div className="toolbar fu-toolbar">
        <PersonFilter options={people} value={of} onChange={setOf} className="small" />
        <div className="seg small" role="group" aria-label="Open or closed">
          {[["open", "Open"], ["closed", "Closed"]].map(([k, t]) => <button key={k} className={show === k ? "on" : ""} aria-pressed={show === k} onClick={() => setShow(k)}>{t}</button>)}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search in the follow-ups" />
      </div>}
      {!data && <Skeleton title={false} lines={10} />}
      {data && (closedToo ? data.closed.length : data.p.n.total) > 0 && (
        <div className="cat-chips" role="group" aria-label="Kinds">
          <button className={`cat-chip ${kind === "all" ? "on" : ""}`} aria-pressed={kind === "all"} onClick={() => setKind("all")}>All <b>{closedToo ? data.closed.length : data.p.n.total}</b></button>
          {KINDS.map((k) => {
            const g = data.p.byKind.find((x) => x.kind === k.id);
            const n = closedToo ? data.closed.filter((f) => kindOf(f) === k.id).length : g?.items.length ?? 0;
            const late = closedToo ? 0 : g?.bySlot.overdue.length ?? 0;
            if (!n && kind !== k.id) return null;
            return (
              <button key={k.id} className={`cat-chip t-${k.id} ${kind === k.id ? "on" : ""}`} aria-pressed={kind === k.id} title={`${k.d}${late ? `. ${late} overdue` : ""}`} onClick={() => setKind(kind === k.id ? "all" : k.id)}>
                {k.t} <b>{n}</b>{late > 0 && <span className="late"> · {late}</span>}
              </button>
            );
          })}
        </div>
      )}
      {data && !closedToo && (
        <>
          {groups.length === 0 && (
            <Blank i={ListChecks} title={q.trim() ? "Nothing to do with that text" : "Nothing to do here"} action={q.trim() ? undefined : <button onClick={() => setParams({ new: "1" })}>New follow-up</button>}>
              {q.trim() ? "Try another word, or look in Everybody." : "Whatever has a day and an owner comes up here."}
            </Blank>
          )}
          {groups.map((g) => (
            <section key={g.kind} className="fu-cat">
              <h2 className={`fu-cat-h t-${g.kind}`}>
                <span className="fu-cat-t">{g.t}</span> <span className="count">{g.items.length}</span>
                {g.bySlot.overdue.length > 0 && <span className="late small">{g.bySlot.overdue.length} overdue</span>}
                {g.bySlot.today.length > 0 && <span className="today small">{g.bySlot.today.length} today</span>}
              </h2>
              {SLOTS.map((s) => {
                const rows = g.bySlot[s.id].map((i) => i.row);
                return rows.length > 0 && (
                  <div key={s.id} className="fu-group">
                    <h3 className={s.cls}>{s.t} <span className="count">{rows.length}</span></h3>
                    <Short rows={rows} cls={s.cls} onOpen={setOpened} n={s.id === "later" || s.id === "none" ? 3 : 8} chip={false} />
                  </div>
                );
              })}
            </section>
          ))}
          <Old items={old} onOpen={setOpened} />
        </>
      )}
      {data && closedToo && (closed.length ? (
        <section className="fu-group">
          <h3 className="done">Closed <span className="count">{closed.length}</span></h3>
          <Short rows={closed} cls="done" onOpen={setOpened} n={40} />
        </section>
      ) : <Blank i={ListChecks} title="Nothing closed here">What is done or dropped stays here, with its day.</Blank>)}
      {opened && <FollowUpForm row={opened} onClose={() => setOpened(null)} />}
      {fresh && <FollowUpForm onClose={() => setParams({ new: null })} />}
    </div>
  );
};
