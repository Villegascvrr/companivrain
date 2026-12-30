import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check as Tick, ChevronRight, CircleHelp, Minus, Plug, Plus, TriangleAlert, Wrench } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Drawer, DrawerHead } from "../components/base/Drawer";
import { Skeleton } from "../components/base/Skeleton";
import { toast } from "../components/base/Toast";
import { Blank, Ico, PageHead, Section } from "../components/base/ui";
import { useRun } from "../components/base/useRun";
import { memberName } from "../lib/brain/config";
import { copyText } from "../lib/screen/copy";
import { readable } from "../lib/text/dates";
import { readLocal, writeLocal } from "../lib/screen/local";
import {
  backTo, CHECK, type Check, EXPLAINED, idFrom, inOrder, isOld, type Item, KINDS, type Manifest, MANIFEST, newTool, opAddTool, opEditTool, opRemoveTool, parseCheck, parseManifest, parseTools,
  serversOf, SERVERS, SETTINGS, settingsOf, type State, type Tool, TOOLS, wrongWithTool,
} from "../lib/brain/tools";
import { setParams, useParam } from "../lib/screen/urlState";
import { useFile } from "../lib/screen/useFile";
import { fileHref, useBrain, useRoute } from "../store";
import { parseRoutines, ROUTINES } from "./work/routines";
import { useTexts } from "./work/useTexts";
import "./work.css";
import "./tools.css";

const GUIDE = "context/tools.md";
const CHECK_IT = "python3 scripts/environment.py check --save";
const ASK_CHECK = `Run ${CHECK_IT}. Tell me in plain words what is missing, install or repair what you can after asking me, and then save.`;

// ---------- Something to copy ----------

// A command, or a sentence for the agent. This page runs nothing.
const Take: React.FC<{ text: string; what: string; plain?: boolean }> = ({ text, what, plain }) => (
  <div className="tl-take">
    {plain ? <span>{text}</span> : <code>{text}</code>}
    {/^https:\/\/\S+$/.test(text) ? <a className="btn" href={text} target="_blank" rel="noreferrer">Open</a> : <button onClick={() => void copyText(text, plain ? "Copied. Paste it in Claude Code" : "Command copied")} aria-label={`Copy ${what}`}>Copy</button>}
  </div>
);
const isCommand = (text: string) => /^(python3|bash|git|gh|claude|npx|npm|pip|curl|\/plugin) ?\S*/.test(text) && !/[a-z)], /.test(text);

// ---------- What the last check found ----------

const STATES: Record<State, { t: string; i: LucideIcon; tone: string }> = {
  missing: { t: "Missing", i: TriangleAlert, tone: "amber" },
  ask: { t: "Look at it yourself", i: CircleHelp, tone: "info" },
  off: { t: "Not in use", i: Minus, tone: "grey" },
  ready: { t: "Ready", i: Tick, tone: "ok" },
};
const whose = (c: Check) => `${c.person && c.person !== "unknown" ? `${memberName(c.person)}'s` : "Somebody's"} ${c.where === "cloud" ? "cloud session" : "computer"}`;
const when = (c: Check) => `${readable(c.date, { day: "numeric", month: "long" })}${c.time ? ` at ${c.time}` : ""}`;

const Items: React.FC<{ list: Item[]; label: string }> = ({ list, label }) => (
  <ul className="tl-items" aria-label={label}>
    {list.map((x) => {
      const s = STATES[x.state] ?? STATES.ask;
      return (
        <li key={`${x.area} ${x.name}`} className={s.tone}>
          <Ico i={s.i} size={15} title={s.t} />
          <div><b>{x.name}.</b> <span>{x.says}</span>{x.do && x.state !== "off" && (isCommand(x.do) ? <Take text={x.do} what={`what to do about ${x.name}`} /> : <div className="muted small">{x.do}</div>)}</div>
        </li>
      );
    })}
  </ul>
);
// The app is a web page, so it cannot look at a computer. It says so next to what it shows.
const Known: React.FC<{ checks: Check[] }> = ({ checks }) => {
  const c = checks[0];
  if (!c)
    return (
      <div className="card tl-known">
        <b>No machine has been checked yet</b>
        <p className="small">This page is a website: it cannot see what is installed on your computer. Run this in the folder of the brain, or ask your agent for it, and save. What it finds shows here.</p>
        <Take text={CHECK_IT} what="the command of the check" />
        <button className="link small" onClick={() => void copyText(ASK_CHECK, "Copied. Paste it in Claude Code")}>Copy it as a request to your agent</button>
      </div>
    );
  const missing = c.items.filter((x) => x.state === "missing");
  return (
    <div className="card tl-known">
      <div className="tl-known-h">
        <b>{missing.length ? `${missing.length} ${missing.length === 1 ? "thing is" : "things are"} missing on ${whose(c)}` : `Nothing is missing on ${whose(c)}`}</b>
        <span className={`small ${isOld(c) ? "tl-old" : "muted"}`}>Checked on {when(c)}{isOld(c) && ". That is a while ago"}</span>
      </div>
      {missing.length > 0 && <Items list={missing} label="What is missing" />}
      <p className="muted small">This page only knows what the last check found. To check again, <button className="link" onClick={() => void copyText(CHECK_IT, "Command copied")}>copy the command</button> or <button className="link" onClick={() => void copyText(ASK_CHECK, "Copied. Paste it in Claude Code")}>copy it as a request to your agent</button>.</p>
    </div>
  );
};

// ---------- The catalogue ----------

const stateOf = (t: Tool, checks: Check[]) => checks[0]?.items.find((x) => x.area === "Tools" && x.name === t.name)?.state;
const open = (id: string) => setParams({ open: id });
const Cards: React.FC<{ tools: Tool[]; checks: Check[] }> = ({ tools, checks }) => (
  <>
    {KINDS.map((k) => {
      const all = tools.filter((t) => t.kind === k.id).sort((a, b) => Number(!!b.in_use) - Number(!!a.in_use));
      return all.length > 0 && (
        <Section key={k.id} title={k.t} n={all.length}>
          <p className="muted small rt-lead">{k.d}</p>
          <div className="list tl-list">
            {all.map((t) => (
              <button key={t.id} className="line" onClick={() => open(t.id)}>
                <b>{t.name}</b>
                <span className="line-txt">{t.for}</span>
                <span className="tl-state">{t.cost === "paid" && <span className="muted">Paid</span>}{stateOf(t, checks) === "missing" ? <span className="tag amber">Missing here</span> : t.in_use && <span className="tag info">In use</span>}</span>
                <Ico i={ChevronRight} size={14} />
              </button>
            ))}
          </div>
        </Section>
      );
    })}
  </>
);

const ToolCard: React.FC<{ t: Tool; check?: Check; onEdit: () => void }> = ({ t, check, onEdit }) => {
  const run = useRun();
  const seen = check?.items.find((x) => x.area === "Tools" && x.name === t.name);
  const use = (in_use: boolean) => run(opEditTool(t, { in_use }, `${in_use ? "use" : "stop using"} ${t.name}`), in_use ? `${t.name} is in use` : `${t.name} is not in use any more`, opEditTool({ ...t, in_use }, backTo(t, { in_use }), `undo a change in ${t.name}`));
  const gate = t.gate;
  return (
    <>
      <p className="rt-lead">{t.for}</p>
      <dl className="mini cp-dl">
        {t.use_when && <><dt>Use it when</dt><dd>{t.use_when}</dd></>}
        {t.not_when && <><dt>Not when</dt><dd>{t.not_when}</dd></>}
        <dt>It costs</dt><dd>{[t.cost === "paid" ? "Paid." : "Free.", t.cost_note].filter(Boolean).join(" ")}</dd>
        {t.needs && <><dt>It needs</dt><dd>{t.needs}</dd></>}
        {t.key && <><dt>Its key</dt><dd><code>{t.key}</code>. Only the name is here. The value goes in the environment.</dd></>}
        {!!t.hosts?.length && <><dt>Addresses</dt><dd>{t.hosts.join(", ")}</dd></>}
        <dt>Never</dt><dd>{t.never}</dd>
        {t.notes && <><dt>For us</dt><dd>{t.notes}</dd></>}
        {seen && check && <><dt>Last check</dt><dd>{STATES[seen.state]?.t}. {seen.says} <span className="muted">{whose(check)}, {when(check)}.</span></dd></>}
      </dl>
      {t.ask && <><div className="sub">What to ask your agent</div><Take text={t.ask} what="what to ask" plain /></>}
      {t.install && <><div className="sub">Install it</div><Take text={t.install} what="how to install it" plain={!isCommand(t.install)} /></>}
      {t.check && <><div className="sub">See if it works</div><Take text={t.check} what="how to check it" plain={!isCommand(t.check)} /></>}
      {gate && (
        <div className="notice">
          {gate.on
            ? <>There is a gate in front of it. The agent cannot use it until {gate.first ? <code>{gate.first}</code> : "the free tool"} has failed on that site, or a person has asked for it.</>
            : <>Its gate is open: the agent can use it whenever it is connected. To close it until the free tool fails or you ask for it, ask your agent to turn on the gate of {t.name} in {TOOLS}.</>}
        </div>
      )}
      {t.link && <p className="small"><a href={t.link} target="_blank" rel="noreferrer">The page of {t.name}</a></p>}
      <div className="drawer-foot">
        <button onClick={() => void use(!t.in_use)}>{t.in_use ? "We do not use it" : "We use it"}</button>
        <button className="primary" onClick={onEdit}>Edit</button>
      </div>
    </>
  );
};

// ---------- Adding and editing an entry ----------

type Fields = Omit<Tool, "hosts" | "programs"> & { hosts: string; programs: string };
const fieldsOf = (t: Tool): Fields => ({ ...t, hosts: (t.hosts ?? []).join(", "), programs: (t.programs ?? []).join(", ") });
const words = (v: string) => v.split(/[\s,]+/).filter(Boolean);
const SHOWN = ["name", "kind", "area", "for", "use_when", "not_when", "cost", "cost_note", "needs", "key", "hosts", "programs", "install", "check", "ask", "never", "link", "notes"] as const;
const draftKey = (id: string) => `tool-draft-${id || "new"}`;
const readDraft = (id: string) => readLocal<Fields | null>(draftKey(id), null);
const keepDraft = (id: string, f: Fields | null) => writeLocal(draftKey(id), f);

const ToolForm: React.FC<{ tool?: Tool; tools: Tool[]; onDone: (id: string | null) => void }> = ({ tool, tools, onDone }) => {
  const run = useRun();
  const [base] = useState(() => tool ?? newTool());
  const [kept] = useState(() => readDraft(base.id));
  const [back, setBack] = useState(!!kept);
  const [f, setF] = useState<Fields>(() => kept ?? fieldsOf(base));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Escape, Back or a click outside lose nothing: what is written stays in this browser until it is saved.
  const pending = useRef(!!kept);
  useEffect(() => () => {
    if (pending.current) toast("What you wrote is kept in this browser. Open it again to go on.");
  }, []);
  const put = (changes: Partial<Fields>) => {
    const next = { ...f, ...changes };
    pending.current = JSON.stringify(next) !== JSON.stringify(fieldsOf(base));
    keepDraft(base.id, pending.current ? next : null);
    setF(next);
    setError(null);
  };
  const startAgain = () => {
    pending.current = false;
    keepDraft(base.id, null);
    setF(fieldsOf(base));
    setBack(false);
  };
  const typed = (k: (typeof SHOWN)[number]) => ({ value: String(f[k] ?? ""), onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => put({ [k]: e.target.value }) });
  const submit = async () => {
    const all = { ...f, hosts: words(f.hosts), programs: words(f.programs) } as Tool;
    const clean = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, typeof v === "string" ? v.replace(/\s+/g, " ").trim() : v])) as Tool;
    const next = tool ? clean : { ...clean, id: idFrom(clean.name) };
    const wrong = wrongWithTool(next, tools.filter((x) => x.id !== tool?.id));
    if (wrong) return setError(wrong);
    // An optional field that was not there and is empty is not written.
    const changed = SHOWN.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(base[k]) && (!tool || k in base || (Array.isArray(next[k]) ? (next[k] as string[]).length : next[k])));
    if (tool && !changed.length) {
      startAgain();
      return onDone(tool.id);
    }
    setBusy(true);
    pending.current = false;
    const changes = Object.fromEntries(changed.map((k) => [k, next[k]])) as Partial<Tool>;
    const done = tool
      ? await run(opEditTool(tool, changes), "Changes saved", opEditTool({ ...tool, ...changes }, backTo(tool, changes), `undo a change in ${tool.name}`), true)
      : await run(opAddTool(next), `${next.name} is in the list`, opRemoveTool(next, `take back the tool ${next.name}`), true);
    if (done) {
      keepDraft(base.id, null);
      onDone(next.id);
    } else {
      pending.current = true;
      setBusy(false);
    }
  };
  return (
    <>
      {back && <div className="notice">This is what you were writing. <button className="link" onClick={startAgain}>Start again</button></div>}
      <label className="field"><span>Name</span><input {...typed("name")} autoFocus={!tool} placeholder="For example: Our scanner" /></label>
      <label className="field"><span>What it is for</span><textarea rows={2} {...typed("for")} placeholder="Turning the delivery notes on paper into PDF" /></label>
      <div className="field">
        <span>Where it comes from</span>
        <div className="seg nocap">{KINDS.map((k) => <button key={k.id} type="button" aria-pressed={f.kind === k.id} className={f.kind === k.id ? "on" : ""} onClick={() => put({ kind: k.id })}>{k.t}</button>)}</div>
        <span className="muted small">{KINDS.find((k) => k.id === f.kind)?.d}</span>
      </div>
      <label className="field"><span>Use it when</span><textarea rows={2} {...typed("use_when")} placeholder="A paper arrives that somebody will look for later" /></label>
      <label className="field"><span>Not when</span><textarea rows={2} {...typed("not_when")} placeholder="The supplier sends the same thing by email" /></label>
      <label className="field"><span>What it may never do</span><textarea rows={2} {...typed("never")} placeholder="Send, buy or delete anything without a yes" /></label>
      <div className="field">
        <span>What it costs</span>
        <div className="seg nocap">{["free", "paid"].map((c) => <button key={c} type="button" aria-pressed={f.cost === c} className={f.cost === c ? "on" : ""} onClick={() => put({ cost: c })}>{c === "free" ? "Free" : "Paid"}</button>)}</div>
        <textarea rows={2} {...typed("cost_note")} aria-label="A note about the cost" placeholder="What it charges for, and who pays" />
      </div>
      <label className="field"><span>What to ask your agent</span><textarea rows={2} {...typed("ask")} placeholder="Read the delivery note in the folder scans and tell me what is missing" /></label>
      <label className="field"><span>How to install it</span><input {...typed("install")} spellCheck={false} /></label>
      <label className="field"><span>How to see if it works</span><input {...typed("check")} /></label>
      <label className="field"><span>What it needs</span><input {...typed("needs")} placeholder="An account, a program, a kind of computer" /></label>
      <div className="field-row">
        <label className="field"><span>Name of its key</span><input {...typed("key")} spellCheck={false} placeholder="SOME_API_KEY" /><span className="muted small">Never the value.</span></label>
        <label className="field"><span>Programs it uses</span><input {...typed("programs")} spellCheck={false} placeholder="node, ffmpeg" /></label>
      </div>
      <label className="field"><span>Addresses it talks to</span><input {...typed("hosts")} spellCheck={false} placeholder="api.example.com" /></label>
      <label className="field"><span>Its page</span><input {...typed("link")} spellCheck={false} placeholder="https://" /></label>
      <label className="field"><span>For us</span><textarea rows={2} {...typed("notes")} placeholder="Who uses it, and for what" /></label>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="drawer-foot">
        <button onClick={() => onDone(tool?.id ?? null)}>Close</button>
        <button className="primary" disabled={busy} onClick={() => void submit()}>{tool ? "Save" : "Add"}</button>
      </div>
    </>
  );
};

// ---------- Connections ----------

const Connections: React.FC<{ m: Manifest; servers: string[] | null; routines: Map<string, string>; checks: Check[] }> = ({ m, servers, routines, checks }) => {
  const seen = (name: string) => checks[0]?.items.find((x) => x.area === "Connections" && x.name === name);
  const mcp = [...new Set([...m.mcp.map((x) => x.name), ...(servers ?? [])])];
  return (
    <>
      <Section title="Accounts" n={m.connectors.length || undefined}>
        <p className="muted small rt-lead">Each person connects these in their own Claude account, so the repository cannot do it for them. This page cannot see if they still answer. The sentence in "To check it" can.</p>
        {!m.connectors.length ? <Blank compact i={Plug} title="No account is connected" action={<button onClick={() => void copyText("Help me connect one account, only to read. Ask me which one hurts more: the mailbox, the calendar or the files. Then write it down in settings/environment.json, with who owns it, what stays blocked and how to check it.", "Copied. Paste it in Claude Code")}>Copy what to ask your agent</button>}>Start with your mailbox, only to read. Connect a second one when the first has been useful for a week.</Blank> : (
          <div className="table-wrap">
            <table className="grid cp-flat">
              <thead><tr><th>What</th><th>For</th><th>Who uses it</th><th>It may not</th><th>To check it</th></tr></thead>
              <tbody>
                {m.connectors.map((c) => (
                  <tr key={c.name}>
                    <td className="cp-wrap"><b>{c.name}</b><div className="muted small">{c.account}</div>{c.connected === false && <span className="tag">Not connected</span>}</td>
                    <td className="cp-wrap">{c.for}</td>
                    <td className="cp-wrap">{c.used_by?.length ? c.used_by.map((r, i) => <React.Fragment key={r}>{i > 0 && ", "}{routines.has(r) ? <a href={`#/app/routines?open=${r}`}>{routines.get(r)}</a> : r}</React.Fragment>) : <span className="muted">Only when you ask</span>}</td>
                    <td className="cp-wrap">{c.blocked || <span className="muted">Nothing is written</span>}</td>
                    <td className="cp-wrap">{c.check}{c.check && <> <button className="link small" onClick={() => void copyText(c.check!, "Copied. Paste it in Claude Code")} aria-label={`Copy how to check ${c.name}`}>Copy</button></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <Section title="Servers for everybody" n={mcp.length || undefined}>
        {servers === null ? <div className="notice bad">{SERVERS} is broken and cannot be read. Ask your agent to repair it.</div> : !mcp.length ? <p className="muted small rt-lead">None. A tool that speaks MCP can be shared with the team in a file called {SERVERS}. <Guide>How it is done</Guide></p> : (
          <ul className="tl-items">{mcp.map((name) => { const s = servers.includes(name); return <li key={name} className={s ? "ok" : "amber"}><Ico i={s ? Tick : TriangleAlert} size={15} /><div><b>{name}.</b> <span>{s ? `It is in ${SERVERS}. Type /mcp in Claude Code to see if it answers.` : `${MANIFEST} names it and ${SERVERS} does not have it.`}</span></div></li>; })}</ul>
        )}
      </Section>
      <Section title="Plugins" n={m.plugins.length || undefined}>
        {!m.plugins.length ? <p className="muted small rt-lead">None. A plugin brings skills, agents, hooks and servers of somebody else. Read what it has inside before you install it.</p> : (
          <ul className="tl-items">{m.plugins.map((p) => { const s = STATES[seen(p.name)?.state ?? "ask"]; return <li key={p.name} className={s.tone}><Ico i={s.i} size={15} title={s.t} /><div><b>{p.name}.</b> <span>{p.for}</span><Take text={`/plugin install ${p.name}`} what="how to install it" /></div></li>; })}</ul>
        )}
      </Section>
    </>
  );
};

// ---------- Environment ----------

const Guide: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { blobOf } = useBrain();
  return blobOf(GUIDE) ? <a href={fileHref(GUIDE)}>{children}</a> : null;
};
const REBUILD = "I have a new account, or a new computer. Use the skill rebuild. Read settings/environment.json and routines/routines.json, tell me what is missing here, and go with me one thing at a time. I press what only a person can press. Write down no key.";
const Names: React.FC<{ rows: [string, React.ReactNode][]; none: string }> = ({ rows, none }) => (rows.length ? <dl className="mini tl-names">{rows.map(([k, v]) => <React.Fragment key={k}><dt><code>{k}</code></dt><dd>{v}</dd></React.Fragment>)}</dl> : <p className="muted small">{none}</p>);
const Environment: React.FC<{ m: Manifest; checks: Check[]; tasks: number }> = ({ m, checks, tasks }) => {
  const linked = m.connectors.filter((c) => c.connected !== false).length;
  const [asked, setAsked] = useState(0);
  const c = checks[Math.min(asked, checks.length - 1)];
  return (
    <>
      <Section title="What the check found" extra={checks.length > 1 && <span className="seg nocap">{checks.map((x, i) => <button key={i} aria-pressed={x === c} className={x === c ? "on" : ""} onClick={() => setAsked(i)}>{whose(x)}</button>)}</span>}>
        {!c ? <Known checks={[]} /> : (
          <>
            <p className="muted small rt-lead">{whose(c)}, {when(c)}. This page is a website and cannot look at a computer: it only knows what the check wrote.</p>
            <div className="tl-found tl-flow">
              {(["missing", "ask", "ready", "off"] as const).map((s) => {
                const list = c.items.filter((x) => x.state === s);
                return list.length > 0 && <div key={s} className="card"><div className="sub">{STATES[s].t}<span className="count"> {list.length}</span></div><Items list={list} label={STATES[s].t} /></div>;
              })}
            </div>
          </>
        )}
      </Section>
      <Section title="Prepare a machine">
        <p className="muted small rt-lead">On a computer, run it once in the folder of the brain. In a cloud environment, load that file as its setup script. It prepares git, installs the optional tools that you chose and checks the rest.</p>
        <Take text={m.setup || "bash scripts/setup.sh"} what="the command that prepares a machine" />
      </Section>
      <Section title="What is not in the repository">
        <p className="muted small rt-lead">If an account is blocked or a laptop is lost, the files survive and this does not. {MANIFEST} has the names, and the values stay where you keep your passwords. <Guide>More about it</Guide></p>
        <div className="tl-found">
          <div className="card"><div className="sub">Keys, by name</div><Names none="None yet." rows={m.secrets.map((s) => [s.name, <>{s.for}.{s.value_is_in && <span className="muted"> Its value is in: {s.value_is_in}.</span>}</>])} /></div>
          <div className="card"><div className="sub">Variables that are not secret</div><Names none="None." rows={m.variables.map((s) => [s.name, `${s.for ?? ""}.`])} /></div>
          <div className="card"><div className="sub">Addresses that a cloud session has to reach</div><Names none="Only the ones that Claude Code allows by itself." rows={m.hosts.map((h) => [h.host, h.for])} /></div>
          <div className="card"><div className="sub">Also lost with an account</div><ul className="tl-lost">
            <li><a href="#/app/routines">{tasks ? `${tasks} tasks` : "The tasks"} that run by themselves</a></li>
            {linked > 0 && <li><a href="#/app/tools?tab=connections">{linked} connected {linked === 1 ? "account" : "accounts"}</a></li>}
            {m.mcp.length > 0 && <li>The servers {m.mcp.map((x) => x.name).join(", ")}</li>}
            {m.plugins.length > 0 && <li>The plugins {m.plugins.map((x) => x.name).join(", ")}</li>}
            <li>The optional tools of that computer</li>
          </ul><button onClick={() => void copyText(REBUILD, "Copied. Paste it in Claude Code")}>Copy the request to rebuild it all</button></div>
        </div>
      </Section>
    </>
  );
};

// ---------- Settings ----------

const EVENTS: Record<string, string> = { SessionStart: "A session opens", UserPromptSubmit: "You send a message", PreToolUse: "Before the agent acts", PostToolUse: "After the agent acts", Stop: "The agent is about to finish" };
const LISTS: Record<string, string> = { allow: "It runs without asking", ask: "It always asks", deny: "It never runs" };
const Settings: React.FC<{ text: string | null; why: string | null }> = ({ text, why }) => {
  const s = useMemo(() => settingsOf(text, why), [text, why]);
  if (text === null) return <Blank i={Wrench} title="There are no shared settings">{SETTINGS} is not in the repository, so no hook runs. Ask your agent to bring it back from the history.</Blank>;
  if (!s) return <div className="notice bad">{SETTINGS} is broken and cannot be read, so no hook runs. Ask your agent to repair it.</div>;
  const nobody = <span className="tl-old">Nobody has explained it. Add it to {EXPLAINED}.</span>;
  return (
    <>
      <div className="notice">You can read the settings here and not change them. A mistake in this file stops every hook, so your agent changes it, you read what it did, and it is saved like the rest. <button className="link" onClick={() => void copyText("I want to change .claude/settings.json. Read context/tools.md first. Then ask me what should happen by itself, or which command should stop asking. Show me the lines before you write them, explain them in .claude/settings-explained.json, and try it once.", "Copied. Paste it in Claude Code")}>Copy what to ask your agent</button></div>
      <Section title="Hooks" n={s.hooks.length}>
        <p className="muted small rt-lead">Programs that Claude Code runs at a fixed moment. The agent does not decide if they run, and that is their point.</p>
        <ol className="tl-hooks">
          {s.hooks.map((h, i) => (
            <li key={i} className="card">
              <div className="tl-hook-h"><b>{h.when ?? EVENTS[h.event] ?? h.event}</b><code>{h.event}{h.on && ` on ${h.on}`}</code></div>
              <p>{h.does ?? nobody}</p>
              {h.why && <dl className="mini cp-dl"><dt>Why</dt><dd>{h.why}</dd><dt>Without it</dt><dd>{h.without}</dd></dl>}
              <span className="muted small"><code>{h.file}</code>{h.seconds && `, ${h.seconds} seconds at most`}</span>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Permissions" n={s.rules.length}>
        <p className="muted small rt-lead">On a computer, what is not on this list asks you first. What never runs is forbidden to Claude and not to you, and it matches the text of the command: the same thing written in another way passes. To take a line out, ask your agent to delete it here and in {EXPLAINED}. In the cloud of Anthropic, <a href="https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup" target="_blank" rel="noreferrer">what runs without asking is not read</a>: only what always asks and what never runs.</p>
        <div className="table-wrap">
          <table className="grid cp-flat tl-rules">
            <thead><tr><th>Command</th><th>What it does</th><th>Why it is here</th></tr></thead>
            <tbody>{s.rules.map((r) => <tr key={r.list + r.rule}><td><code title={r.rule}>{r.short}</code>{r.list !== "allow" && <span className="tag">{LISTS[r.list]}</span>}</td><td className="cp-wrap">{r.does ?? nobody}</td><td className="cp-wrap">{r.why}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>
      <Section title="Which file is whose">
        <dl className="mini tl-names">
          <dt><code>.claude/settings.json</code></dt><dd>Everybody's. It is in the repository, and it is the one on this page.</dd>
          <dt><code>.claude/settings.local.json</code></dt><dd>Only yours, on one computer. It is not in the repository, so this page cannot see it. When you answer "Yes, and don't ask again", the rule goes there. It wins over the shared one.</dd>
          <dt><code>~/.claude/settings.json</code></dt><dd>Yours, in all your projects. The theme and the model.</dd>
        </dl>
        <p className="small"><Guide>How to add a hook, a permission or a server</Guide></p>
      </Section>
    </>
  );
};

// ---------- The page ----------

const TABS = [["tools", "Tools"], ["connections", "Connections"], ["environment", "Environment"], ["settings", "Settings"]] as const;
export const Tools: React.FC = () => {
  const { tree, me } = useBrain();
  const { params } = useRoute();
  const [tab] = useParam("tab", "tools");
  const text = useFile(TOOLS), manifest = useFile(MANIFEST), servers = useFile(SERVERS), settings = useFile(SETTINGS), why = useFile(EXPLAINED), tasks = useFile(ROUTINES);
  const paths = useMemo(() => tree.map((f) => f.path).filter((p) => CHECK.test(p)), [tree]);
  const found = useTexts(paths);
  const checks = useMemo(() => inOrder(Object.values(found ?? {}).map(parseCheck).filter((c) => c !== null), me), [found, me]);
  const tools = useMemo(() => (text === undefined ? undefined : parseTools(text)), [text]);
  const routines = useMemo(() => new Map((parseRoutines(tasks ?? "") ?? []).map((r) => [r.id, r.name])), [tasks]);
  const m = useMemo(() => parseManifest(manifest ?? null), [manifest]);
  const ready = tools !== undefined && found && [manifest, servers, settings, why, tasks].every((x) => x !== undefined);
  const asked = params.get("open"), adding = params.has("new"), editing = params.has("edit");
  const tool = tools?.find((t) => t.id === asked);
  const close = () => setParams({ open: null, edit: null, new: null });
  const title = adding ? "New tool" : tool ? (editing ? `Edit ${tool.name}` : tool.name) : "";
  return (
    <div className="page wide">
      <PageHead
        title="Tools"
        context="What helps your agent, where it runs and what each setting does. Nothing is installed or run from here: you copy it and paste it where you work."
        actions={tab === "tools" && tools && <button className="primary" onClick={() => setParams({ new: "1", open: null })}><Ico i={Plus} /> Add a tool</button>}
      />
      <div className="tabs" role="tablist">
        {TABS.map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setParams({ tab: id === "tools" ? null : id, open: null, edit: null, new: null })}>{t}</button>)}
      </div>
      {!ready ? <Skeleton title={false} lines={12} /> : tab === "settings" ? <Settings text={settings ?? null} why={why ?? null} /> : tab !== "tools" && !m ? (
        <div className="notice bad">{MANIFEST} is broken and cannot be read. Ask your agent to repair it.</div>
      ) : tab === "connections" ? <Connections m={m!} servers={serversOf(servers ?? null)} routines={routines} checks={checks} /> : tab === "environment" ? <Environment m={m!} checks={checks} tasks={routines.size} /> : tools === null ? (
        <div className="notice bad">{TOOLS} is broken and cannot be read. Ask your agent to repair it.</div>
      ) : (
        <>
          <Known checks={checks} />
          {tools.length ? <Cards tools={tools} checks={checks} /> : <Blank i={Wrench} title="The list of tools is empty">Add the first one, or copy {TOOLS} from the repository of compani vrain.</Blank>}
        </>
      )}
      {ready && tools && tab === "tools" && (adding || tool) && (
        <Drawer key={`${asked} ${editing} ${adding}`} className="wide" label={title} onClose={close}>
          <DrawerHead onClose={close}>{title}</DrawerHead>
          {adding || editing ? <ToolForm tool={adding ? undefined : tool} tools={tools} onDone={(id) => setParams({ new: null, edit: null, open: id })} /> : <ToolCard t={tool!} check={checks[0]} onEdit={() => setParams({ edit: "1" })} />}
        </Drawer>
      )}
    </div>
  );
};
