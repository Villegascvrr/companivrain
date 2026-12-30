import React, { useState } from "react";
import { Bot, ChevronRight, Pencil, Search, Sparkles } from "lucide-react";
import { DrawerHead } from "../../components/base/Drawer";
import { Markdown } from "../../components/docs/Markdown";
import { Blank, Ico, Section } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import { Diff } from "../../components/docs/Versions";
import { noAccents, plainText } from "../../lib/docs/docs";
import { useParam } from "../../lib/screen/urlState";
import { CopyButton, useDraft } from "./RoutineBits";
import { AREAS, byArea, type Helper, type HelperDraft, helperId, helperText, howToCall, opHelper, OTHERS, partOf, pathOfHelper, startOf, titled, usesOf, wrongHelper } from "./helpers";
import { alive, human, type Routine, runsOf, whenOf } from "./routines";
import { helperHref } from "./RoutineDrawer";
import type { Everything } from "./useRoutines";

// Agents and skills: the list, one of them, and the form to change it.

const lastRun = (by: Routine[], all: Everything) => by.flatMap((r) => runsOf(r, all.log).slice(-1)).sort((a, b) => whenOf(a) - whenOf(b)).at(-1);

export const Helpers: React.FC<{ list: Helper[]; every: Helper[]; skill: boolean; all: Everything; onOpen: (id: string) => void; onNew: () => void }> = ({ list, every, skill, all, onOpen, onNew }) => {
  const [q, setQ] = useParam("q", "");
  const what = skill ? "skills" : "agents";
  const routines = alive(all.routines);
  if (!list.length) return <Blank i={skill ? Sparkles : Bot} title={`No ${what} yet`} action={<button onClick={onNew}>New {skill ? "skill" : "agent"}</button>}>They live in .claude/{what} of the repository. Write one here, or copy the ones of the example.</Blank>;
  const needle = noAccents(q.trim());
  const found = needle ? list.filter((h) => noAccents(`${h.id} ${titled(h.id)} ${h.description} ${h.area}`).includes(needle)) : list;
  return (
    <>
      <p className="muted small rt-lead">{skill ? "A way of doing one thing, written down. Claude uses the one that fits what you ask, and you can also call it by its name with a slash." : "Each one has one job and starts from nothing, so it does not repeat your conclusion. The main session calls them, and you can ask for one by its name."}</p>
      <div className="toolbar rt-find"><Ico i={Search} size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search in the ${list.length} ${what}…`} aria-label={`Search in the ${what}`} /></div>
      {!found.length && <Blank compact i={Search} title={`No ${skill ? "skill" : "agent"} says that`} action={<button onClick={() => setQ("")}>See all of them</button>} />}
      {byArea(found).map(([area, some]) => (
        <Section key={area} title={area} n={some.length}>
          <div className="rt-rows">
            {some.map((h) => {
              const u = usesOf(h, every, routines);
              const last = lastRun(u.routines, all);
              return (
                <button key={h.id} className="rt-row" onClick={() => onOpen(h.id)}>
                  <span className="rt-row-n"><b>{titled(h.id)}</b>{skill && <span className="muted small rt-mono">/{h.id}</span>}</span>
                  <span className="rt-row-d">{plainText(h.description)}</span>
                  <span className="rt-row-u muted small">
                    {u.routines.length > 0 ? <>Runs by itself in {u.routines.length === 1 ? u.routines[0].name : `${u.routines.length} routines`}{last && <><br />Last on {human(whenOf(last))}</>}</> : skill ? "When you ask" : u.skills.length ? `Used by ${u.skills.slice(0, 2).map((x) => titled(x.id)).join(", ")}${u.skills.length > 2 ? ` and ${u.skills.length - 2} more` : ""}` : "When you ask"}
                  </span>
                  <Ico i={ChevronRight} size={14} />
                </button>
              );
            })}
          </div>
        </Section>
      ))}
    </>
  );
};

// What an agent may touch, in words. Without a line about tools it has all the ones of the session.
const reach = (h: Helper) => {
  const no = h.without;
  if (no.includes("Read")) return "It cannot open files, search the web or change anything. It only knows what the message says";
  if (h.tools.length) {
    const writes = h.tools.some((t) => /^(Write|Edit|NotebookEdit)/.test(t));
    return `${h.tools.join(", ")}. ${writes ? "It can change files" : h.tools.some((t) => t.startsWith("Bash")) ? "It does not write files directly, and it can run commands" : "It reads and changes nothing"}`;
  }
  return no.length ? `All except ${no.join(", ")}` : "All the tools of the session";
};
const Links: React.FC<{ list: Helper[] }> = ({ list }) => <>{list.map((h, i) => <React.Fragment key={h.path}>{i > 0 && ", "}<a href={helperHref(h)}>{titled(h.id)}</a></React.Fragment>)}</>;

export const HelperCard: React.FC<{ h: Helper; every: Helper[]; all: Everything; onEdit: () => void; onClose: () => void }> = ({ h, every, all, onEdit, onClose }) => {
  const u = usesOf(h, every, alive(all.routines));
  const receives = partOf(h.body, /receive/i);
  const gives = partOf(h.body, /hand back/i);
  const never = partOf(h.body, h.skill ? /^never/i : /must not/i);
  const md = (t: string) => <Markdown text={t} from={h.path} />;
  return (
    <>
      <DrawerHead onClose={onClose}>{titled(h.id)}</DrawerHead>
      <p className="rt-lead">{h.description}</p>
      <div className="actions rt-actions">
        <CopyButton className="primary" text={howToCall(h)} done={h.skill ? `Copied /${h.id}. Paste it in Claude Code` : "Copied. Paste it in Claude Code and finish the sentence"}>{h.skill ? `Copy /${h.id}` : "Copy how to call it"}</CopyButton>
        <button onClick={onEdit}><Ico i={Pencil} size={14} /> Edit</button>
        <span className="muted rt-code">{h.path}</span>
      </div>
      <dl className="mini cp-dl rt-helper-dl">
        {!h.skill && <><dt>Used by</dt><dd>{u.skills.length + u.routines.length === 0 ? <span className="muted">No skill and no routine. Only when somebody asks for it</span> : <Links list={u.skills} />}{u.skills.length > 0 && u.routines.length > 0 && ". "}{u.routines.length > 0 && <>Runs by itself in {u.routines.map((r, i) => <React.Fragment key={r.id}>{i > 0 && ", "}<a href={`#/app/routines?open=${r.id}`}>{r.name}</a></React.Fragment>)}</>}</dd></>}
        {h.skill && u.routines.length > 0 && <><dt>Runs by itself in</dt><dd>{u.routines.map((r, i) => <React.Fragment key={r.id}>{i > 0 && ", "}<a href={`#/app/routines?open=${r.id}`}>{r.name}</a></React.Fragment>)}</dd></>}
        {u.agents.length > 0 && <><dt>It calls the agents</dt><dd><Links list={u.agents} /></dd></>}
        {receives && <><dt>It receives</dt><dd>{md(receives)}</dd></>}
        {gives && <><dt>It gives back</dt><dd>{md(gives)}</dd></>}
        {never && <><dt>It may not</dt><dd>{md(never)}</dd></>}
        {!h.skill && <><dt>Tools</dt><dd>{reach(h)}.</dd></>}
      </dl>
      <details className="rt-prompt"><summary>The whole text</summary>{md(h.body)}</details>
    </>
  );
};

export const HelperForm: React.FC<{ h: Helper | null; skill: boolean; every: Helper[]; all: Everything; onDone: (id: string) => void; onBack: () => void; onClose: () => void }> = ({ h, skill, every, all, onDone, onBack, onClose }) => {
  const run = useRun();
  const what = skill ? "skill" : "agent";
  const d = useDraft<HelperDraft & { name: string }>(h ? `helper-${h.path}` : `new-${what}`, h ? { id: h.id, name: titled(h.id), description: h.description, area: h.area, body: h.body } : { id: "", name: "", description: "", area: OTHERS, body: startOf(skill) });
  const [seeing, setSeeing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const draft: HelperDraft = { ...d.v, id: h?.id ?? helperId(d.v.name) };
  const next = helperText(h, draft);
  const same = !!h && next === h.text;
  const u = h ? usesOf(h, every, alive(all.routines)) : null;
  const users = u ? [...u.skills.map((x) => titled(x.id)), ...u.routines.map((r) => `the routine ${r.name}`)] : [];
  const areas = [...new Set([...AREAS, ...every.map((x) => x.area), OTHERS])];
  const look = () => {
    const wrong = wrongHelper(draft, !h, every, skill);
    setError(wrong);
    if (!wrong) setSeeing(true);
  };
  const save = async () => {
    const path = h?.path ?? pathOfHelper(skill, draft.id);
    const label = `${h ? "edit" : "new"} ${what} ${draft.id}`;
    setBusy(true);
    const undo = h ? opHelper(path, next, h.text, `undo: ${label}`) : undefined;
    if (await d.save(() => run(opHelper(path, h?.text ?? null, next, label), h ? `${titled(draft.id)} saved. The next session uses it` : `${titled(draft.id)} created. The next session has it`, undo))) {
      onDone(draft.id);
    } else setBusy(false);
  };
  const put = (k: keyof typeof d.v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => d.set({ ...d.v, [k]: e.target.value });
  return (
    <>
      <DrawerHead onClose={onClose}>{h ? `Edit ${titled(h.id)}` : `New ${what}`}</DrawerHead>
      {d.notice}
      <div className="notice review">
        This changes how Claude works for everybody in the team, from their next session.{users.length > 0 && ` It is used by ${users.join(", ")}.`}{skill ? "" : " What it may touch, its tools, is changed in the repository."}
      </div>
      {seeing ? (
        <>
          <div className="sub">{h ? "What changes" : "The new file"}</div>
          <Diff before={h?.text ?? ""} after={next} />
          {error && <div className="error" role="alert">{error}</div>}
          <div className="drawer-foot"><button onClick={() => setSeeing(false)}>Go on writing</button><button className="primary" disabled={busy} onClick={() => void save()}>{h ? "Save the change" : "Create it"}</button></div>
        </>
      ) : (
        <>
          {!h && <label className="field"><span>Name</span><input value={d.v.name} onChange={put("name")} placeholder={skill ? "For example: Unpaid invoices" : "For example: Contract reader"} autoFocus />{draft.id && <span className="muted small rt-mono">{skill ? `/${draft.id}` : draft.id}</span>}</label>}
          <label className="field"><span>When to use it</span><textarea rows={4} value={d.v.description} onChange={put("description")} placeholder={skill ? "Go through the invoices that are late and leave a reminder for each one. Use it when somebody asks who owes us money." : "Reads a contract and says what is unusual in it. Use it before anybody signs."} /><span className="muted small">Claude reads this sentence to decide if it needs it. {d.v.description.length} of 1,500 characters.</span></label>
          <label className="field"><span>Group in this page</span><select value={d.v.area} onChange={put("area")}>{areas.map((a) => <option key={a}>{a}</option>)}</select></label>
          <label className="field"><span>What it has to do</span><textarea rows={18} value={d.v.body} onChange={put("body")} className="rt-mono" /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="drawer-foot"><button onClick={onBack}>Back</button><button className="primary" disabled={same} title={same ? "Nothing has changed yet" : undefined} onClick={look}>See the change</button></div>
        </>
      )}
    </>
  );
};
