import React, { useMemo, useRef, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { AskOne } from "../../components/first/Guide";
import { Blank, Ico } from "../../components/base/ui";
import { useRun } from "../../components/base/useRun";
import { today } from "../../lib/text/dates";
import { splitFront } from "../../lib/docs/docs";
import { Conflict, type Op } from "../../lib/github/saver";
import { useBrain } from "../../store";
import { altered, type Campaign, check, coming, fingerprint, front, render, sentBack, type World } from "./campaigns";
import { Field, Kept, Panel, plural, useDraft } from "./CampaignBits";
import { Checks } from "./CampaignRow";
import { newMessage, opNewFile, slug } from "./campaignLists";
import { header } from "./campaignWrites";

// The texts of a campaign: the list, and writing one with a real row beside it.

const HOLES = [["greeting", "How we greet them"], ["reason", "Why them, now"], ["company", "The company"], ["name", "Their whole name"]] as const;
const split = (name: string): [string, number] => [name.replace(/-\d+$/, ""), Number(name.match(/-(\d+)$/)?.[1] ?? 1)];
const quoted = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim().replace(/"([^"]*)"/g, "\u201c$1\u201d").replace(/"/g, "\u201d");
  return one && `"${one}"`;
};
const textWith = (was: string, v: { subject: string; language: string; body: string }) => {
  const f = splitFront(header(was, { subject: quoted(v.subject), language: v.language.trim(), updated: today() }));
  return `${f.raw.trimEnd()}\n\n${v.body.trim()}\n`;
};

export const TextEditor: React.FC<{ c: Campaign; world: World; name: string; row?: string; onClose: () => void }> = ({ c, world, name, row, onClose }) => {
  const run = useRun();
  const { blobOf } = useBrain();
  const [variant, step] = split(name);
  const path = `${c.folder}/messages/${name}.md`;
  const file = c.files[path];
  const was = c.messages.get(name);
  const first = c.messages.get(`${variant}-1`);
  const draft = useDraft(`text-${c.id}-${name}`, { subject: was?.meta.subject ?? "", language: was?.meta.language ?? first?.meta.language ?? "English", body: was?.body.trim() ?? "" });
  const v = draft.value;
  const area = useRef<HTMLTextAreaElement>(null);
  const [at, setAt] = useState(row ?? "");

  const next = useMemo(() => (file ? textWith(file, v) : newMessage({ title: `${variant}, message ${step}`, language: v.language, subject: quoted(v.subject).slice(1, -1), body: v.body, source: "written in the app" })), [file, v, variant, step]);
  const after: Campaign = useMemo(() => ({ ...c, messages: new Map(c.messages).set(name, front(next)) }), [c, name, next]);
  const mine = c.rows.filter((r) => r.variant === variant && coming(r) === step && ["proposed", "approved", "sent"].includes(r.status));
  const uses = mine.length ? mine : c.rows.filter((r) => r.variant === variant);
  const real = uses.find((r) => r.queue_id === at) ?? uses[0];
  const yes = c.rows.filter((r) => r.status === "approved" && r.variant === variant && !altered(c, r) && fingerprint(after, r) !== r.text_hash);
  const returned = c.rows.filter((r) => sentBack(c, r) && r.variant === variant && !sentBack(after, r));
  const sample = real ? { ...real, status: step > 1 && real.status === "proposed" ? "sent" : real.status } : undefined;
  const shown = real ? render(after, real, step) : { subject: v.subject, body: v.body };
  // Only what depends on the words. Who they are is for the queue.
  const problems = sample && v.body.trim() ? check({ ...after, rows: after.rows.map((r) => (r === real ? sample : r)) }, { ...sample, step: String(step), status: "approved" }, world).filter((p) => p.check === "text" || p.check === "words") : [];

  const insert = (hole: string) => {
    const el = area.current!;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    draft.put({ body: `${v.body.slice(0, a)}{${hole}}${v.body.slice(b)}` });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + hole.length + 2, a + hole.length + 2);
    });
  };
  const save = async () => {
    const label = `text ${name}`;
    const op: Op = file === undefined ? opNewFile(path, next, label) : { path, label, apply: (now) => {
      if (now !== file) throw new Conflict("Somebody else has changed this text. Yours stays here. Copy it, close and open it again.");
      return next;
    } };
    const back: Op | undefined = file === undefined ? undefined : { path, label: `undo. ${label}`, apply: (now) => {
      if (now !== next) throw new Conflict("Somebody has changed it since, so it cannot be undone from here.");
      return file;
    } };
    if (await run(op, yes.length ? `Saved. ${plural(yes.length, "row needs", "rows need")} a new yes` : "Text saved", back)) {
      draft.drop();
      onClose();
    }
  };
  return (
    <Panel title={`${file === undefined ? "New text" : "Text"} ${name}`} onClose={onClose} wide>
      <div className="cp-write">
        <form id="cp-text" className="cp-form cp-plain" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field t="Subject"><input value={v.subject} onChange={(e) => draft.put({ subject: e.target.value })} /></Field>
          <Field t="Message"><textarea ref={area} rows={14} value={v.body} onChange={(e) => draft.put({ body: e.target.value })} placeholder={"Hi {greeting},\n\n{reason}."} /></Field>
          <div className="cp-holes"><span className="muted small">Put in</span>{HOLES.map(([k, t]) => <button key={k} type="button" className="chip" title={t} onClick={() => insert(k)}>{`{${k}}`}</button>)}</div>
          <Field t="Language"><input list="cp-languages" value={v.language} onChange={(e) => draft.put({ language: e.target.value })} /><datalist id="cp-languages">{[...new Set([...c.messages.values()].map((m) => m.meta.language).filter(Boolean))].map((l) => <option key={l} value={l} />)}</datalist></Field>
        </form>
        <div className="cp-detail">
          <Field t="How somebody gets it">
            {uses.length ? <select value={real?.queue_id} onChange={(e) => setAt(e.target.value)}>{uses.map((r) => <option key={r.queue_id} value={r.queue_id}>{r.company}{r.name && `, ${r.name}`}</option>)}</select> : <span className="muted small">No row has this text yet, so the gaps stay as they are.</span>}
          </Field>
          <div className="queue-msg cp-msg">{shown.subject && <div className="cp-subject">{shown.subject}</div>}{shown.body || <span className="muted">Nothing written yet.</span>}</div>
          {sample && v.body.trim() && (problems.length ? <Checks problems={problems} world={world} has={(p) => !!blobOf(p)} only={["text", "words"]} /> : <div className="notice merged">The words pass the checks for this row.</div>)}
          <div className="muted small">{plural(v.body.trim().split(/\s+/).filter(Boolean).length, "word", "words")}. {plural(mine.length, "row waits", "rows wait")} for it.</div>
        </div>
      </div>
      {yes.length > 0 && <div className="notice review"><b>{plural(yes.length, "approved row", "approved rows")} will need a new yes.</b> {yes.map((r) => r.company).join(", ")}.</div>}
      {returned.length > 0 && <div className="notice">{plural(returned.length, "row that was sent back comes", "rows that were sent back come")} back to be read.</div>}
      <div className="drawer-foot cp-foot-bar"><Kept of={draft} /><button type="button" onClick={onClose}>Close</button><button form="cp-text" className="primary" disabled={!v.body.trim() || (file !== undefined && !draft.changed)}>Save</button></div>
    </Panel>
  );
};

export const Texts: React.FC<{ c: Campaign; open: (what: string) => void }> = ({ c, open }) => {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  // The segments that have no text of their own come first.
  const without = [...c.places.keys()].filter((s) => !c.messages.has(`${s}-1`));
  const id = slug(name);
  const next = c.messages.has(`${id}-1`) ? 2 : 1;
  const taken = !!id && c.messages.has(`${id}-2`) && next === 2;
  const add = (
    <form className="cp-form cp-new-text" onSubmit={(e) => { e.preventDefault(); if (id && !taken) open(`text:${id}-${next}`); }}>
      <Field t="Who is it for" hint={taken ? "It has its two messages. Open the one you want" : id ? `It will be ${id}-${next}, the ${next === 1 ? "first" : "second"} message` : "A segment, or another version for the same people, like short and long"}><input autoFocus list="cp-variants" value={name} onChange={(e) => setName(e.target.value)} /><datalist id="cp-variants">{[...new Set([...without, ...c.places.keys()])].map((s) => <option key={s} value={s} />)}</datalist></Field>
      <div className="cp-actions"><button className="primary" disabled={!id || taken}>Write it</button><button type="button" onClick={() => setAdding(false)}>Close</button></div>
    </form>
  );
  return (
    <>
      <div className="cp-tools"><p className="muted small">A first message and a second one for each kind of reader. The second goes only to who has not answered, and brings something new.</p>{!adding && <button onClick={() => { setName(without[0] ?? ""); setAdding(true); }}><Ico i={Plus} size={14} /> Text</button>}</div>
      {adding && add}
      {c.messages.size === 0 ? !adding && <Blank i={FileText} title="No texts yet" action={<AskOne page="campaign" n={3} />}>Write the first one here, or write it with your agent.</Blank> : (
        <div className="table-wrap">
          <table className="grid cp-texts">
            <thead><tr><th>Text</th><th>Subject</th><th className="cp-lang">Language</th><th className="num">Rows</th></tr></thead>
            <tbody>
              {[...c.messages].map(([n, m]) => {
                const [variant] = split(n);
                return (
                  <tr key={n} onClick={() => open(`text:${n}`)}>
                    <td><button className="link" onClick={(e) => { e.stopPropagation(); open(`text:${n}`); }}>{m.meta.title || n}</button><div className="muted small">{n}</div></td>
                    <td className="cp-wrap">{m.body.trim() ? m.meta.subject : <span className="late">Not written yet</span>}</td><td className="cp-lang">{m.meta.language}</td>
                    <td className="num">{c.rows.filter((r) => r.variant === variant).length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};
