import React, { useEffect, useMemo, useRef, useState } from "react";
import { Archive, Check, FileText, Pause, Search, Send, SlidersHorizontal, UserPlus } from "lucide-react";
import { ask, askText } from "../components/base/Dialog";
import { Drawer, DrawerHead } from "../components/base/Drawer";
import { isBusy } from "../components/frame/Shortcuts";
import { MdLine } from "../components/docs/MdLine";
import { Skeleton } from "../components/base/Skeleton";
import { toast, toastError } from "../components/base/Toast";
import { AskOne } from "../components/first/Guide";
import { Blank, Ico, Owner, PageHead } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { memberName } from "../lib/brain/config";
import type { Row } from "../lib/tables/csv";
import { today as todayIs } from "../lib/text/dates";
import { noAccents } from "../lib/docs/docs";
import { money, stageText } from "../lib/crm/deals";
import { opBatch, undoChanges } from "../lib/tables/tables";
import { setParams, useParam } from "../lib/screen/urlState";
import { useNarrow } from "../lib/screen/useNarrow";
import { fileHref, go, useBrain, useRoute } from "../store";
import {
  afterwards, altered, approval, askOf, type Campaign as Data, check, coming, finished, goingOf, leaving, type Line, opensAt, opRow, resultsOf, section, sentBack, silence,
  STATUSES, statesOf, tableOf, type Today, undoRow, whyStopped, type World,
} from "./work/campaigns";
import { Panel, plural, readableDays } from "./work/CampaignBits";
import { Funnel, PhaseTag, StateTag, whenText } from "./work/CampaignParts";
import { AddPeople } from "./work/CampaignPeople";
import { type Act, Desk, Detail, levelOf, MARK } from "./work/CampaignRow";
import { Before, Close, Settings, usePhase } from "./work/CampaignSettings";
import { TextEditor, Texts } from "./work/CampaignTexts";
import { sentPlan } from "./work/campaignWrites";
import { useCampaigns } from "./work/useCampaigns";
import "./work.css";

type Show = "ask" | "first" | "second" | "changed" | "back" | "today" | "held" | "end" | "approved" | "sent" | "answered" | "all";
type View = { id: Show; t: string; of: (c: Data, r: Row, t: Today) => boolean };
const goes = (t: Today, r: Row) => [...t.now, ...t.later].some((g) => g.row === r);
const VIEWS: View[] = [
  { id: "ask", t: "To decide", of: (c, r) => askOf(c, r) !== null },
  { id: "approved", t: "Approved, not sent", of: (c, r) => r.status === "approved" && !altered(c, r) },
  { id: "sent", t: "Sent", of: (_, r) => r.status === "sent" },
  { id: "answered", t: "Answered", of: (_, r) => r.status === "replied" },
  { id: "all", t: "All", of: () => true },
];
// One line of numbers, each one a filter. The ones at zero are not there, except what somebody comes to see.
const NUMBERS: (View & { one?: string; tone?: string; always?: boolean })[] = [
  { id: "first", t: "to approve", tone: "today", always: true, of: (c, r) => askOf(c, r) === "first" },
  { id: "second", t: "second messages", one: "second message", tone: "today", of: (c, r) => askOf(c, r) === "second" },
  { id: "changed", t: "changed since approved", tone: "late", of: (c, r) => askOf(c, r) === "again" },
  { id: "back", t: "sent back", of: (c, r) => sentBack(c, r) },
  { id: "today", t: "can go today", always: true, of: (_, r, t) => goes(t, r) },
  { id: "held", t: "held back", tone: "late", of: (_, r, t) => t.held.some((h) => h.row === r) },
  { id: "end", t: "with no answer after every message", of: (c, r) => finished(c).includes(r) },
];
const viewOf = (id: string) => [...VIEWS, ...NUMBERS].find((v) => v.id === id) ?? VIEWS[4];

// ---------- The queue ----------

// The campaigns where this person has already said that somebody else signs.
const signed = new Set<string>();

const Queue: React.FC<{ c: Data; world: World; today: Today }> = ({ c, world, today }) => {
  const { me } = useBrain();
  const run = useRun();
  const narrow = useNarrow();
  const { params } = useRoute();
  const asked = params.get("row") ?? "";
  // What waits for a decision comes first, unless the link asks for a row that is somewhere else.
  const [first] = useState<Show>(() => {
    const row = c.rows.find((r) => r.queue_id === asked);
    return (row ? askOf(c, row) !== null : c.rows.some((r) => askOf(c, r) !== null)) ? "ask" : "all";
  });
  const [show, setShow] = useParam("show", first);
  const [segment, setSegment] = useParam("segment");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(!!asked);
  const body = useRef<HTMLTableSectionElement>(null);

  const problems = useMemo(() => new Map(c.rows.map((r) => [r.queue_id, askOf(c, r) !== null || sentBack(c, r) || r.status === "approved" ? check(c, r, world) : []])), [c, world]);
  const view = viewOf(show);
  const rows = useMemo(() => {
    const words = noAccents(q).split(/\s+/).filter(Boolean);
    return c.rows.filter((r) => view.of(c, r, today) && (!segment || r.segment === segment) && words.every((w) => noAccents(`${r.queue_id} ${r.company} ${r.name} ${r.email} ${r.reason}`).includes(w)));
  }, [c, view, segment, q, today]);
  const at = Math.max(0, rows.findIndex((r) => r.queue_id === asked));
  const row: Row | undefined = rows[at];
  const pick = (r: Row | undefined) => setParams({ row: r?.queue_id ?? null });

  const move = (n: number) => pick(rows[Math.min(rows.length - 1, Math.max(0, at + n))]);
  // The row leaves this list when it is marked, so the next one is chosen before.
  const mark = async (r: Row, save: () => Promise<boolean>) => {
    if (show !== "all" && show !== "sent") pick(rows[at + 1] ?? rows[at - 1]);
    if (!(await save())) pick(r);
  };
  const cells = (r: Row, changes: Row, label: string, done: string) => mark(r, () => run(opRow(c, r, changes, label), done, undoRow(c, r, changes, `Undo. ${label}`)));
  const count = useRef(0);
  const approve = async (r: Row) => {
    try {
      const changes = approval(c, r, world, me);
      // Whoever says yes to something that somebody else signs says it once for each campaign.
      if (c.sender && c.sender !== me && !signed.has(c.id)) {
        if (!(await ask(`This goes out signed by ${memberName(c.sender)}, and you are ${memberName(me)}. Approve it anyway?`))) return;
        signed.add(c.id);
      }
      if (count.current && count.current % 10 === 0 && !(await ask(`You have approved ${count.current} in a row. Are you still reading each one?`))) return;
      count.current++;
      void cells(r, changes, `Approve message ${coming(r)} to ${r.company}`, `${r.company} approved. Nothing has been sent`);
    } catch (e) {
      toastError(e);
    }
  };
  const leave = async (r: Row) => {
    const why = await askText(r.sent_at ? `${r.company} has had a message already. If you skip this one they get no more. Why?` : `Why do we skip ${r.company}?`);
    if (why === null) return;
    if (!why.trim()) return toast("It needs a reason, in one sentence. Nothing has changed.", undefined, true);
    void cells(r, leaving(r, why), `${r.sent_at ? "Stop" : "Skip"} ${r.company}`, `${r.company} ${r.sent_at ? "gets no more messages" : "skipped"}`);
  };
  const went = (r: Row, date: string) => {
    try {
      const plan = sentPlan(c, r, date);
      void mark(r, () => run(plan.ops, `${r.company} noted as sent, with the text as it went`, plan.undo));
    } catch (e) {
      toastError(e);
    }
  };
  const ended = finished(c);
  const letGo = async () => {
    if (!(await ask(`${plural(ended.length, "person has", "people have")} had every message and said nothing. Let them go?`))) return;
    const changes = ended.map((r) => ({ before: r, changes: leaving(r, "No answer") }));
    if (await run(opBatch(tableOf(c), changes, "let go who did not answer"), `${plural(ended.length, "row", "rows")} closed without an answer`, opBatch(tableOf(c), undoChanges(changes), "undo. Let go who did not answer"))) setShow("all");
  };
  const act: Act = { approve: (r) => void approve(r), leave: (r) => void leave(r), move, went };

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    // On a phone the message is in a panel, and its keys go on working.
    if (isBusy(e, ".pal-back, .sheet-back, .shortcuts-back, .dlg-back, .cp-panel")) return;
    const k = e.key.toLowerCase();
    if (k === "j" || k === "arrowdown") move(1);
    else if (k === "k" || k === "arrowup") move(-1);
    else if (k === "a" && row && askOf(c, row) && !e.repeat) void approve(row);
    else if (k === "s" && row && (askOf(c, row) || sentBack(c, row)) && !e.repeat) void leave(row);
    else if (k === "e" && row && row.status === "approved" && c.phase === "running" && !whyStopped(c) && !e.repeat) went(row, todayIs());
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  // It follows J and K. The first one is there already, and following it hides the title on a small phone.
  const seen = useRef("");
  useEffect(() => {
    const before = seen.current;
    seen.current = row?.queue_id ?? "";
    if (before && before !== seen.current) body.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [row?.queue_id]);

  const segments = [...new Set(c.rows.map((r) => r.segment))];
  const detail = row && <Detail c={c} r={row} world={world} today={today} act={act} at={`${at + 1} of ${rows.length}`} />;
  const approved = c.rows.filter((r) => VIEWS[1].of(c, r, today)).length;
  const size = (v: View) => c.rows.filter((r) => v.of(c, r, today)).length;
  return (
    <>
      <div className="filters cp-filters">
        <div className="seg nocap" role="group" aria-label="Which rows">
          {VIEWS.map((v) => <button key={v.id} className={v.id === view.id ? "on" : ""} aria-pressed={v.id === view.id} onClick={() => setShow(v.id)}>{v.t} <span className="count">{size(v)}</span></button>)}
        </div>
        {segments.length > 1 && (
          <select className={segment ? "on" : ""} value={segment} onChange={(e) => setSegment(e.target.value)} aria-label="Segment">
            <option value="">All segments</option>
            {segments.map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
        <label className="cp-find"><Ico i={Search} size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Company, person or id" aria-label="Find a row" /></label>
      </div>
      {view.id === "end" && ended.length > 0 && <div className="notice cp-end"><span>They had every message and the {silence()} days have passed.</span><button onClick={() => void letGo()}>Close {ended.length === 1 ? "it" : `all ${ended.length}`} without an answer</button></div>}
      {!rows.length ? (
        <Blank i={Check} title={view.id === "ask" && !q && !segment ? "Nothing to decide" : "No rows here"} action={view.id === "ask" && !q && !segment && approved > 0 ? <button className="primary" onClick={() => setShow("approved")}>See the {approved} approved</button> : view.id !== "all" && <button onClick={() => { setShow("all"); setSegment(""); setQ(""); }}>See all the rows</button>}>{view.id === "ask" && !q && !segment ? "Every text has had its yes or its no." : "Nothing in this queue is like that now."}</Blank>
      ) : (
        <div className="cp-cols">
          <div className="table-wrap cp-queue">
            <table className="grid" aria-label="The queue. J and K move, A approves, S skips, E notes that it went out">
              <thead><tr><th className="cp-mark"><span className="cp-sr">Checks</span></th><th>Company</th><th className="cp-seg">Segment</th><th>State</th><th className="cp-date">When</th></tr></thead>
              <tbody ref={body}>
                {rows.map((r) => {
                  const p = problems.get(r.queue_id)!;
                  const live = askOf(c, r) !== null || sentBack(c, r) || r.status === "approved";
                  const level = levelOf(p);
                  const go = () => {
                    pick(r);
                    setOpen(true);
                  };
                  return (
                    <tr key={r.queue_id} className={r === row ? "open" : ""} aria-selected={r === row} tabIndex={r === row ? 0 : -1} onClick={go} onKeyDown={(e) => e.key === "Enter" && go()}>
                      <td className={`cp-mark ${level}`}>{live && <Ico i={MARK[level]} size={14} title={{ no: "Something stops it", warn: "Check it", ok: "Passes the checks" }[level]} />}</td>
                      <td><span className="company-name"><b>{r.company}</b><span className="muted small">{r.queue_id}{r.name && ` · ${r.name}`}</span></span></td>
                      <td className="cp-seg">{r.segment}</td>
                      <td><StateTag c={c} r={r} /><div className="cp-under muted small">{whenText(r)}</div></td>
                      <td className="cp-date muted">{whenText(r)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!narrow && <div className="card cp-side">{detail}</div>}
        </div>
      )}
      {narrow && open && row && <Drawer label={row.company} onClose={() => setOpen(false)}><DrawerHead onClose={() => setOpen(false)}>{row.queue_id}</DrawerHead>{detail}</Drawer>}
      <div className="muted small queue-keys"><kbd>J</kbd> <kbd>K</kbd> next and previous · <kbd>A</kbd> approve · <kbd>S</kbd> skip, with its reason · <kbd>E</kbd> it went out · Approving marks the row and nothing else. The app sends nothing.</div>
    </>
  );
};

// ---------- Results ----------

const Lines: React.FC<{ title: string; lines: Line[]; all: Line }> = ({ title, lines, all }) => (
  <section className="card">
    <h2>{title}</h2>
    <div className="table-scroll">
      <table className="grid cp-flat">
        <thead><tr><th>Name</th><th className="num">Arrived</th><th className="num">Answered</th><th className="num">Interested</th><th>How many would answer</th></tr></thead>
        <tbody>
          {[...lines, all].map((l) => (
            <tr key={l.name} className={l === all ? "cp-all" : ""}>
              <td>{l.name}</td><td className="num">{l.arrived}</td><td className="num">{l.answered}</td><td className="num">{l.interested}</td>
              <td>{/^\d/.test(l.trust) ? <span title="95% interval">{l.trust}</span> : <span className="tag grey">{l.trust[0].toUpperCase() + l.trust.slice(1)}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);

const Outcome: React.FC<{ c: Data; world: World }> = ({ c, world }) => {
  const r = useMemo(() => resultsOf(c), [c]);
  const deals = useMemo(() => afterwards(c, world), [c, world]);
  const states = statesOf(c);
  const used = STATUSES.map((_, i) => i).filter((i) => states.at(-1)!.n[i] > 0);
  const NAMES: Record<string, string> = { proposed: "Proposed", approved: "Approved", sent: "Sent", replied: "Answered", stopped: "Stopped", bounced: "Bounced", skipped: "Skipped" };
  const expected = section(c.page, "What we expect");
  const learned = section(c.page, "What we learned");
  // With one text for each segment, two tables would say the same.
  const pairs = new Set(c.rows.filter((x) => x.sent_at).map((x) => `${x.segment}|${x.variant}`));
  const alike = pairs.size === r.segments.length && pairs.size === r.variants.length;
  const sum = (end: string) => deals.filter((d) => d.end === end).reduce((s, d) => s + d.value, 0);
  const page = fileHref(`${c.folder}/README.md`);
  return (
    <div className="cp-results">
      <section className="card">
        <h2>From the list to an answer</h2>
        <Funnel r={r} />
        <p className="muted small">
          {r.early > 0 && <>{r.early} of them got our last message less than {silence()} days ago. It is too early to call that a silence. </>}
          {r.byStep.length > 0 && <>They answered to {r.byStep.map(([s, n]) => `message ${s} (${n})`).join(" and ")}.</>}
        </p>
      </section>
      <section className="card">
        <h2>What we expected</h2>
        <p>{readableDays(expected) || <span className="muted">Nobody has written it. It goes in <a href={page}>its page</a>, before the first message.</span>}</p>
        <h3>What happened{c.phase !== "finished" && " so far"}</h3>
        <p>{r.wrote} written to, {r.arrived} arrived, <b>{r.answered} answered</b> and <b>{r.outcomes.find(([o]) => o === "interested")?.[1] ?? 0} interested</b>.</p>
        <p className="small"><a href={page}>Its page</a> says why it was made.</p>
      </section>
      <section className="card">
        <h2>What came afterwards</h2>
        {deals.length ? (
          <>
            <p><b>{plural(deals.length, "deal", "deals")}</b> with people who answered. {(["won", "open", "lost"] as const).filter((e) => deals.some((d) => d.end === e)).map((e) => `${money(sum(e))} ${e}`).join(", ")}.</p>
            {deals.map((d) => <a key={d.deal.deal_id} className="row-link" href={`#/app/pipeline?d=${d.deal.deal_id}`}><span className="row-link-t">{d.row.company}, {d.deal.name}</span><span className={`tag ${d.end === "won" ? "ok" : d.end === "lost" ? "grey" : "info"}`}>{stageText(d.deal.stage)}</span><span>{money(d.value)}</span></a>)}
          </>
        ) : <p className="muted">No deal yet with anybody who answered. When one opens, it shows here by itself.</p>}
      </section>
      <section className="card">
        <h2>Where each row is</h2>
        <div className="table-scroll">
          <table className="grid cp-flat">
            <thead><tr><th>Segment</th>{used.map((i) => <th key={i} className="num">{NAMES[STATUSES[i]]}</th>)}</tr></thead>
            <tbody>{states.map((s) => <tr key={s.name} className={s.name === "All" ? "cp-all" : ""}><td>{s.name}</td>{used.map((i) => <td key={i} className={`num ${s.n[i] ? "" : "muted"}`}>{s.n[i] || "·"}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>
      {r.arrived > 0 && <Lines title={alike ? "By segment and text" : "By segment"} lines={r.segments} all={r.all} />}
      {r.arrived > 0 && !alike && <Lines title="By text" lines={r.variants} all={r.all} />}
      {learned && <section className="card cp-learned"><h2>What we learned</h2><MdLine text={learned} from={`${c.folder}/README.md`} /></section>}
    </div>
  );
};

// ---------- The page ----------

const TABS = [["queue", "Queue"], ["results", "Results"], ["texts", "Texts"]] as const;
const Loaded: React.FC<{ c: Data; world: World }> = ({ c, world }) => {
  const { params } = useRoute();
  const [tab, setTab] = useParam("tab", "queue");
  const [open, setOpen] = useParam("open");
  const { pause } = usePhase(c);
  const today = useMemo(() => goingOf(c, world), [c, world]);
  const stop = whyStopped(c);
  const show = params.get("show") ?? "";
  const next = today.later[0];
  const going = today.now.length + today.later.length;
  const ended = c.phase === "finished";
  const close = () => setParams({ open: null, with: null, from: null, companies: null });
  const stops = c.stopIf.map(([k, n]) => `${n} ${k === "no" ? "who say no" : k}`).join(" or ");
  const seen = NUMBERS.map((v) => ({ ...v, n: c.rows.filter((r) => v.of(c, r, today)).length })).filter((v) => v.n > 0 || (v.always && c.rows.length > 0 && c.phase !== "finished" && (v.id !== "today" || c.phase === "running")));
  return (
    <div className="page wide cp-page">
      <PageHead
        before={<a href="#/app/campaigns">Campaigns</a>}
        title={c.title}
        className="ph-record"
        more={[going > 0 && !ended && { t: "Add people", i: UserPlus, run: () => setOpen("add") }, { t: "Why and for whom", i: FileText, run: () => go(fileHref(`${c.folder}/README.md`)) }, { t: "Settings of this campaign", i: SlidersHorizontal, run: () => setOpen("settings") }, c.phase === "running" && { t: "Pause it", i: Pause, run: () => void pause() }, (c.phase === "running" || c.phase === "paused") && { t: "Close it", i: Archive, run: () => setOpen("close") }]}
        actions={
          <>
            {going > 0 && <button className="primary" onClick={() => setOpen("send")}><Ico i={Send} size={14} /> Send today's {going}</button>}
            {!going && !ended && <button className="primary" onClick={() => setOpen("add")}><Ico i={UserPlus} size={14} /> Add people</button>}
          </>
        }
      />
      <div className="cp-meta">
        <PhaseTag phase={c.phase} />
        {c.sender && <Owner who={c.sender} withName />}
        <span className="cp-rules">{[c.channel.replace(/^./, (l) => l.toUpperCase()), `${c.limit} a day`, `from ${c.hours.join(" to ")} their time`, `a second message after ${c.wait} days`].join(", ")}. {stops ? `It stops at ${stops}` : <b className="late">No rule says when it stops</b>}</span>
      </div>
      {stop && <div className="notice bad"><b>Stopped by its own rule.</b> {stop}. Read when it stops, and why, in <a href={fileHref(`${c.folder}/README.md`)}>its page</a>.</div>}
      {(c.phase === "draft" || c.phase === "paused") && <Before c={c} open={setOpen} />}
      {seen.length > 0 && (
        <div className="cp-line" role="group" aria-label="What waits">
          {seen.map((v) => <button key={v.id} className={tab === "queue" && show === v.id ? "on" : ""} aria-pressed={tab === "queue" && show === v.id} onClick={() => setParams({ tab: null, show: show === v.id && tab === "queue" ? null : v.id, row: null })}><b className={v.n ? v.tone ?? "" : ""}>{v.n}</b> {v.n === 1 && v.one ? v.one : v.t}{v.id === "today" && v.n > 0 && (today.now.length ? `, ${today.now.length === v.n ? "" : `${today.now.length} `}now` : next ? `, from ${opensAt(next.hour)}` : "")}</button>)}
        </div>
      )}
      <div className="tabs" role="tablist">{TABS.map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}</button>)}</div>
      {tab === "results" ? <Outcome c={c} world={world} /> : tab === "texts" ? <Texts c={c} open={setOpen} /> : c.rows.length ? <Queue c={c} world={world} today={today} /> : <Blank i={Send} title="The queue is empty" action={<><button className="primary" onClick={() => setOpen("add")}>Add people</button><AskOne page="campaign" n={2} /></>}>From the CRM, or from a list. Or ask your agent to look for them, and each company comes with its reason and its evidence.</Blank>}
      {open === "settings" && <Settings c={c} onClose={close} onEnd={() => setOpen("close")} />}
      {open === "close" && <Close c={c} onClose={close} />}
      {open === "add" && <AddPeople c={c} world={world} from={params.get("from") ?? "crm"} only={(params.get("companies") ?? "").split(",").filter(Boolean)} onFrom={(v) => setParams({ from: v })} onClose={close} />}
      {open === "send" && <Panel title="The messages of today" onClose={close}><Desk c={c} today={today} world={world} onClose={close} /></Panel>}
      {open.startsWith("text:") && <TextEditor key={open} c={c} world={world} name={open.slice(5)} row={params.get("with") ?? undefined} onClose={close} />}
    </div>
  );
};

export const Campaign: React.FC<{ id: string }> = ({ id }) => {
  const data = useCampaigns();
  if (!data) return <Skeleton page lines={12} />;
  const c = data.campaigns.find((x) => x.id === id);
  if (!c) return <div className="page wide"><PageHead title="Campaign" /><Blank i={Send} title="It is not here" action={<a className="btn" href="#/app/campaigns">See all campaigns</a>}>No folder in campaigns/ is called {id || "that"}.</Blank></div>;
  return <Loaded c={c} world={data.world} />;
};
