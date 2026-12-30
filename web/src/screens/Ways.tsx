import React, { useMemo, useState } from "react";
import { CompanyPicker } from "../components/crm/CompanyPicker";
import { ask, askText } from "../components/base/Dialog";
import { Drawer, DrawerHead } from "../components/base/Drawer";
import { AskOne } from "../components/first/Guide";
import { Skeleton } from "../components/base/Skeleton";
import { useRun } from "../components/base/useRun";
import { KeptNotice, useKeptDraft } from "../components/base/useKeptDraft";
import { Blank, Owner, PageHead, RelDate } from "../components/base/ui";
import { memberName, team } from "../lib/brain/config";
import { copyText } from "../lib/screen/copy";
import { useCrm } from "../lib/crm/crm";
import type { Row } from "../lib/tables/csv";
import { splitRecords, nextId } from "../lib/tables/csvRows";
import { shortDate } from "../lib/text/dates";
import { DECISIONS_PATH } from "../lib/docs/learnings";
import { companyName } from "../lib/tables/lookup";
import { WAYS, WAYS_SEEN } from "../lib/tables/tables";
import { useParam } from "../lib/screen/urlState";
import { useFile, useTable } from "../lib/screen/useFile";
import { changeWay, decides, dropWay, holds, HOW_WE_WORK, isCustomer, isOne, metBy, newestFirst, type NewWay, NOT_YET, oldWay, reaches, restOfWay, scopeName, settleWay, split, subjectsOf, teams, waitsFor, wrongWay } from "../lib/brain/ways";
import { companyHref, fileHref, useBrain } from "../store";
import "./ways.css";

// How things are done here: what somebody changed, with their words, the reason, what it replaced and whom it has reached.
// The agent changes a way in every place at once (skill correct). Here a person reads it, answers it, or changes it by hand.

const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const EMPTY: NewWay = { rule: "", why: "", for: "all", when: "", page: "" };

const useWays = () => {
  const rows = useTable(WAYS.path);
  const seen = useTable(WAYS_SEEN);
  const how = useFile(HOW_WE_WORK);
  const decisions = useFile(DECISIONS_PATH);
  const crm = useCrm();
  const text = useFile(WAYS.path);
  const subjects = useMemo(() => subjectsOf(how ?? ""), [how]);
  if (!rows || !seen || !crm || how === undefined || decisions === undefined || text === undefined) return null;
  const nameOf = (id: string) => crm.people.find((p) => p.person_id === id)?.name ?? companyName(crm, id);
  return { rows, seen, crm, subjects, decisions, nameOf, nextRef: nextId(text ? splitRecords(text).records : [], WAYS.letter) };
};
type All = NonNullable<ReturnType<typeof useWays>>;

// ---------- The form ----------
const WayForm: React.FC<{ was: Row | null; x: All; onClose: () => void }> = ({ was, x, onClose }) => {
  const { me, files, blobOf, titleFor } = useBrain();
  const run = useRun();
  const [v, setV, kept] = useKeptDraft<NewWay>(`way ${was?.way_id ?? "new"}`, was ? { rule: was.rule, why: was.why, for: split(was.for).join("; ") || "all", when: was.when, page: was.page } : EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (c: Partial<NewWay>) => (setV((o) => ({ ...o, ...c })), setError(""));
  const other = !!was && (v.rule.trim() !== was.rule || v.for !== (split(was.for).join("; ") || "all"));
  // The reason of the old way is not the reason of the new one.
  const why = other && v.why === was.why ? "" : v.why;
  const wait = v.rule.trim() && (!was || other) ? waitsFor({ ...v, by: me, decided_by: "", replaces: was?.way_id ?? "" }, x.rows, x.subjects) : [];
  const about = wait.length ? decides({ ...v }, x.subjects)?.what.toLowerCase() : undefined;
  const pages = files.map((f) => f.path).filter((p) => /^(playbooks|context)\/[^/]+\.md$/.test(p));
  const one = isOne(v.for) || v.for === "customer";
  const save = async () => {
    const bad = v.for === "customer" ? "Choose the company." : wrongWay(v, (p) => !!blobOf(p));
    if (bad) return setError(bad);
    setBusy(true);
    const c = changeWay({ ...v, why }, was, x.rows, me, x.subjects, x.decisions, x.nextRef);
    const done = c.status === "waiting" ? `Written. It waits for ${and(c.wait.map(memberName))}` : was && !other ? "Changes saved" : "It holds from now on";
    const ok = await run(c.ops, done, c.undo, true);
    setBusy(false);
    if (ok) {
      kept.clear();
      onClose();
    }
  };
  return (
    <Drawer label={was ? "Change how this is done" : "Say how something is done"} onClose={onClose} className="way-form">
      <DrawerHead onClose={onClose}>{was ? "Change how this is done" : "Say how something is done"}</DrawerHead>
      <KeptNotice kept={kept} />
      {was && other && <p className="way-was">Before: {was.rule}</p>}
      <label className="field"><span>From now on</span><textarea rows={3} value={v.rule} placeholder="Ask which hour is quiet before you propose a visit" onChange={(e) => set({ rule: e.target.value })} /></label>
      <label className="field"><span>{other ? "Why it changes" : "Why"}</span><textarea rows={2} value={why} placeholder="What happened, or what it gets right. In three months somebody will ask" onChange={(e) => set({ why: e.target.value })} /></label>
      <label className="field"><span>For whom</span>
        <select value={isOne(v.for) ? "customer" : v.for} onChange={(e) => set({ for: e.target.value })}>
          <option value="all">Everybody</option>
          {teams().map((t) => <option key={t} value={t}>The team {t}</option>)}
          <option value="customer">One customer</option>
          {team().map((p) => <option key={p.id} value={p.id}>{p.id === me ? "Only me" : `Only ${memberName(p.id)}`}</option>)}
          {/;/.test(v.for) && <option value={v.for}>{v.for}</option>}
        </select>
      </label>
      {one && <div className="field"><span>Which one</span><CompanyPicker value={isOne(v.for) ? v.for : ""} onChange={(id) => set({ for: id || "customer" })} /></div>}
      {!one && <label className="field"><span>It comes out when somebody mentions</span><input value={v.when} placeholder="visit; trip" onChange={(e) => set({ when: e.target.value })} /><span className="muted small">The plain words of whoever is about to do it, separated by semicolons.</span></label>}
      <label className="field"><span>Written in</span>
        <select value={v.page} onChange={(e) => set({ page: e.target.value })}>
          <option value="">No page</option>
          {[...new Set([...pages, v.page].filter(Boolean))].map((p) => <option key={p} value={p}>{titleFor(p)}</option>)}
        </select>
      </label>
      {wait.length > 0 && <p className="way-note">{and(wait.map(memberName))} {wait.length > 1 ? "decide" : "decides"} {about ?? "this, because they said the opposite"}. It waits for {wait.length > 1 ? "their" : "that"} yes, and until then nothing changes.</p>}
      {was && other && !wait.length && <p className="way-note">The old one stays in the history. The skills, checks and drafts that still say it in the old way are changed by the agent, and this page gives you the text to ask for it.</p>}
      {error && <p className="small late" role="alert">{error}</p>}
      <div className="drawer-foot">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy} onClick={() => void save()}>{wait.length ? `Ask ${and(wait.map(memberName))}` : "Save"}</button>
      </div>
    </Drawer>
  );
};

// ---------- One of them ----------
const Reached: React.FC<{ w: Row; seen: Row[] }> = ({ w, seen }) => {
  const met = metBy(w, seen);
  const mine = new Set([w.by, ...split(w.decided_by)]);
  const rest = reaches(w).filter((p) => !mine.has(p.id));
  if (!rest.length) return null;
  const has = rest.flatMap((p) => { const m = met.find((x) => x.who === p.id); return m ? [`${memberName(p.id)} on ${shortDate(m.first)}`] : []; });
  const not = rest.filter((p) => !met.some((m) => m.who === p.id)).map((p) => memberName(p.id));
  return <><dt>Reached</dt><dd>{has.length > 0 && `${and(has)}. `}{not.length > 0 && `${and(not)} ${not.length > 1 ? "have" : "has"} not needed it yet.`}</dd></>;
};

const Way: React.FC<{ w: Row; x: All; onChange: () => void }> = ({ w, x, onChange }) => {
  const { me, titleFor, blobOf } = useBrain();
  const run = useRun();
  const before = oldWay(w, x.rows);
  const scope = scopeName(w, x.nameOf);
  const wait = w.status === "waiting" ? waitsFor(w, x.rows, x.subjects) : [];
  const subject = decides(w, x.subjects);
  const places = split(w.changed).filter((p) => p !== NOT_YET);
  const undone = split(w.changed).includes(NOT_YET);
  const answer = async (yes: boolean) => {
    const why = yes ? "" : await askText(`Why not? ${memberName(w.by)} will read it.`, "Say no");
    if (why === null) return;
    const c = settleWay(w, yes, why, me, x.rows, x.crm.followUps, x.subjects, x.decisions);
    await run(c.ops, !yes ? "It does not go on. What was true still holds" : c.status === "live" ? "It holds from now on" : `Your yes is noted. It still waits for ${and(c.wait.map(memberName))}`, c.undo, true);
  };
  const drop = async () => {
    if (subject && !subject.who.includes(me)) return void (await ask(`${and(subject.who.map(memberName))} ${subject.who.length > 1 ? "decide" : "decides"} ${subject.what.toLowerCase()}. Ask for it there.`, "Close"));
    const why = await askText("Why does it not hold any more?", "Stop doing it");
    if (why === null) return;
    const c = dropWay(w, why, me);
    await run(c.ops, "It does not hold any more", c.undo, true);
  };
  return (
    <article className={`way ${w.status}`} id={w.way_id}>
      <div className="way-top">
        <h3>{w.rule}</h3>
        <div className="way-by"><Owner who={w.by} withName /> <RelDate d={w.date} />{scope && <span className="tag">{scope}</span>}{w.status === "replaced" && <span className="tag grey">replaced</span>}{w.status === "dropped" && <span className="tag grey">stopped</span>}</div>
        {before && <p className="way-was">Before: {before}</p>}
      </div>
      {wait.length > 0 && (
        <div className="way-ask">
          <span>{wait.includes(me) ? `${memberName(w.by)} needs your yes. Until then nothing changes.` : `It waits for ${and(wait.map(memberName))}. Until then nothing changes.`}</span>
          {wait.includes(me) && <span className="actions"><button className="primary" onClick={() => void answer(true)}>Yes, from now on</button><button onClick={() => void answer(false)}>No</button></span>}
        </div>
      )}
      {undone && holds(w) && (
        <div className="way-ask">
          <span>It was changed here. The skills, checks and drafts may still say it in the old way.</span>
          <span className="actions"><button onClick={() => void copyText(restOfWay(w, x.rows), "Copied. Paste it in Claude Code")}>Copy the text for the agent</button></span>
        </div>
      )}
      <details>
        <summary>{holds(w) || w.status === "waiting" ? "Why, and where it is written" : "Why"}</summary>
        <dl>
          {w.words && w.words !== w.rule && <><dt>In {memberName(w.by)}'s words</dt><dd className="way-words">"{w.words}"</dd></>}
          {w.why && <><dt>Why</dt><dd>{w.why}</dd></>}
          {w.decided_by && w.status !== "dropped" && <><dt>With the yes of</dt><dd>{and(split(w.decided_by).map(memberName))}</dd></>}
          {holds(w) && <><dt>Comes out when</dt><dd>{split(w.when).length ? `somebody mentions ${split(w.when).join(", ").replace(/, ([^,]*)$/, " or $1")}` : "somebody mentions them"}</dd></>}
          {w.page && <><dt>Written in</dt><dd><a href={fileHref(w.page.split("#")[0])}>{titleFor(w.page.split("#")[0])}</a></dd></>}
          {places.length > 0 && <><dt>Also changed in</dt><dd>{places.map((p, i) => { const path = p.split(":")[0]; return <React.Fragment key={p}>{i > 0 && ", "}{/\.md$/.test(path) && blobOf(path) ? <a href={fileHref(path)}>{titleFor(path)}</a> : p}</React.Fragment>; })}</dd></>}
          {isCustomer(w) && <><dt>Customer</dt><dd>{split(w.for).filter((f) => /^C/.test(f)).map((f) => <a key={f} href={companyHref(f)}>{x.nameOf(f)}</a>)}</dd></>}
          {holds(w) && <Reached w={w} seen={x.seen} />}
        </dl>
        {holds(w) && <div className="actions way-do"><button onClick={onChange}>Change it</button><button className="link small" onClick={() => void drop()}>We do not do this any more</button></div>}
      </details>
    </article>
  );
};

export const Ways: React.FC = () => {
  const x = useWays();
  const [q, setQ] = useParam("q");
  const [form, setForm] = useState<Row | "new" | null>(null);
  const [past, setPast] = useState(false);
  if (!x) return <div className="page"><Skeleton /></div>;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = newestFirst(x.rows).filter((w) => words.every((t) => `${w.rule} ${w.words} ${w.why} ${w.when} ${w.way_id} ${memberName(w.by)} ${scopeName(w, x.nameOf)}`.toLowerCase().includes(t)));
  const live = rows.filter(holds);
  const groups: [string, Row[]][] = [
    ["Waiting for a yes", rows.filter((w) => w.status === "waiting")],
    ["For everybody", live.filter((w) => !split(w.for).length || w.for === "all")],
    ...teams().map((t): [string, Row[]] => [`Only for ${t}`, live.filter((w) => w.for === t)]),
    ["With one customer", live.filter(isCustomer)],
  ];
  const shown = new Set(groups.flatMap(([, g]) => g));
  groups.push(["For one person", live.filter((w) => !shown.has(w))]);
  const old = rows.filter((w) => w.status === "replaced" || w.status === "dropped");
  const one = (w: Row) => <Way key={w.way_id} w={w} x={x} onChange={() => setForm(w)} />;
  return (
    <div className="page ways">
      <PageHead
        title="Ways of working"
        context="What somebody changed in how things are done, and why. The agent of each person says it when they are about to do that thing."
        actions={<button className="primary" onClick={() => setForm("new")}>Say how something is done</button>}
      />
      {x.rows.length > 5 && <input className="way-find" type="search" value={q} placeholder="Find one: quote, visit, a name" aria-label="Find a way of working" onChange={(e) => setQ(e.target.value)} />}
      {!x.rows.length && <Blank title="Nobody has changed anything yet" action={<AskOne page="ways" />}>Say "from now on" to the agent, in the middle of anything, and it will be here with your words and the reason. It reaches the others when they are about to do that thing.</Blank>}
      {x.rows.length > 0 && !rows.length && <Blank compact title="Nothing with those words">Try a shorter one. The rest of how you work is in the playbooks.</Blank>}
      {groups.map(([t, g]) => g.length > 0 && <section key={t} className="way-group"><h2>{t} <span className="count">{g.length}</span></h2>{g.map(one)}</section>)}
      {old.length > 0 && <section className="way-group"><h2>Not any more <span className="count">{old.length}</span></h2>{(past || q) ? old.map(one) : <button className="link small" onClick={() => setPast(true)}>See how it was done before</button>}</section>}
      {form && <WayForm key={form === "new" ? "new" : form.way_id} was={form === "new" ? null : form} x={x} onClose={() => setForm(null)} />}
    </div>
  );
};
