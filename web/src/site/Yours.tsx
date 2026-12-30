import { useEffect, useRef, useState, type FormEvent } from "react";
import { folderOf, isZone, newBrain, stageSets, withPipelines, type Answers, type Person } from "./brain";
import type { Pipeline } from "../lib/brain/config";
import { engine } from "./engine";
import type { Repo } from "./repo";
import { Title } from "./Site";
import { NEED } from "./facts";
import { Steps } from "./Steps";
import { zip } from "./zip";

const nobody: Person = { name: "", email: "", role: "" };
const ALL = stageSets(engine);
const SETS = ALL.filter((s) => !s.also);
const MORE = ALL.filter((s) => s.also);
const zoneHere = () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isZone(zone) ? zone : "UTC";
};
const ZONES = Intl.supportedValuesOf("timeZone");

// The form and the steps stay in this browser, because the steps are done with other windows open.
export type Form = Omit<Answers, "pipelines"> & { sells: string; also?: string[] };
type Kept = { form: Form; made: boolean };
const KEY = "companivrain-made";
const kept = (): Kept | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
  } catch {
    return null;
  }
};
const keep = (k: Kept | null) => {
  try {
    if (k) localStorage.setItem(KEY, JSON.stringify(k));
    else Object.keys(localStorage).filter((x) => x.startsWith(KEY)).forEach((x) => localStorage.removeItem(x));
  } catch { /* a browser that keeps nothing still makes the zip */ }
};

export function download(repo: Repo, form: Form) {
  const day = new Date().toLocaleDateString("sv-SE");
  const files = newBrain(engine, repo.headers, { ...form, pipelines: withPipelines(ALL, [form.sells, ...MORE.filter((s) => form.also?.includes(s.id)).map((s) => s.id)]) }, day);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(zip(files, folderOf(form.company) + "/"));
  a.download = folderOf(form.company) + ".zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const Way = ({ p, named }: { p: Pipeline; named?: boolean }) => (
  <span className="s-stages">{named && <b>{p.name}</b>}{p.stages.map((x) => <i key={x.id} data-end={x.closed || undefined} title={x.proof}>{x.name}</i>)}</span>
);

export function Yours({ repo, name }: { repo: Repo; name: string }) {
  const empty = (): Form => ({ company: name, what: "", currency: repo.config.currency, timezone: zoneHere(), sells: SETS[0].id, crew: [nobody] });
  const [{ form, made }, setKept] = useState<Kept>(() => {
    const k = kept();
    // another name in the address is another company
    return k && (!name || k.form.company === name) && SETS.some((s) => s.id === k.form.sells) ? k : { form: empty(), made: false };
  });
  const top = useRef<HTMLDivElement>(null);
  const change = (part: Partial<Form>) => setKept({ form: { ...form, ...part }, made: false });
  const person = (i: number, part: Partial<Person>) => change({ crew: form.crew.map((p, j) => (i === j ? { ...p, ...part } : p)) });
  // What the form still needs, said next to the button from the first time that it could not go on.
  const [tried, setTried] = useState(false);
  const missing = [
    ...(form.company.trim() ? [] : ["the name of the company"]),
    ...(form.what.trim() ? [] : ["what it does"]),
    ...form.crew.flatMap((p, i) => {
      const who = p.name.trim() || (form.crew.length === 1 ? "the person" : `person ${i + 1}`);
      return [...(p.name.trim() ? [] : [`the name of ${who}`]), ...(p.email.trim() ? [] : [`the email of ${who}`]), ...(p.role.trim() ? [] : [`what ${who} does`])];
    }),
  ];
  const show = (k: Kept) => {
    setKept(k);
    keep(k);
    scrollTo(0, 0);
    requestAnimationFrame(() => top.current?.focus({ preventScroll: true }));
  };
  const tidy = (): Form => ({ ...form, company: form.company.trim(), what: form.what.trim(), currency: form.currency.trim().toUpperCase(), timezone: form.timezone.trim(), crew: form.crew.map((p) => ({ name: p.name.trim(), email: p.email.trim(), role: p.role.trim() })) });

  const zone = useRef<HTMLInputElement>(null);
  useEffect(() => zone.current?.setCustomValidity(isZone(form.timezone.trim()) ? "" : "Choose one of the list, such as Europe/Madrid"), [form.timezone, made]);
  const make = (e: FormEvent) => {
    e.preventDefault();
    const done = tidy();
    keep(null); // the marks of another try do not belong to this one
    download(repo, done);
    show({ form: done, made: true });
  };

  if (made)
    return (
      <div ref={top} tabIndex={-1} className="s-focus">
        <Title a={form.company} b="has a brain">{`${folderOf(form.company)}.zip is in your downloads. It is empty and it lives only there until you follow these steps.`}</Title>
        <Steps key={form.company} form={form} again={() => download(repo, form)} change={() => show({ form, made: false })} forget={() => (keep(null), setKept({ form: empty(), made: false }), scrollTo(0, 0))} store={KEY + "-steps"} />
      </div>
    );
  return (
    <div ref={top} tabIndex={-1} className="s-focus">
      <Title a="Make one for" b={form.company.trim() || "your company"}>It is made in this page. Nothing you type leaves your browser.</Title>
      <div className="s-in s-page">
        <div className="s-two s-make">
          <form className="s-form" onSubmit={make}>
            <label>Company<input value={form.company} onChange={(e) => change({ company: e.target.value })} required pattern=".*\S.*" maxLength={60} autoComplete="organization" placeholder="Its name" /></label>
            <label>What it does, in one sentence<input value={form.what} onChange={(e) => change({ what: e.target.value })} required pattern=".*\S.*" placeholder="What you sell, and to whom" /></label>
            <fieldset>
              <legend>How you sell<small>These are the stages a sale goes through. Each one says what the buyer did to get there. You can rename, add and remove them later.</small></legend>
              {SETS.map((s) => (
                <label key={s.id} className="s-choice">
                  <input type="radio" name="sells" checked={form.sells === s.id} onChange={() => change({ sells: s.id })} />
                  <span><b>{s.name}</b> <span>{s.about}</span>
                    {s.pipelines.map((p) => <Way key={p.id} p={p} named={s.pipelines.length > 1} />)}
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>What else goes step by step<small>Each one is a pipeline of its own, and its deals are never mixed with the sales. Leave them empty if you do not need them yet.</small></legend>
              {MORE.map((s) => (
                <label key={s.id} className="s-choice">
                  <input type="checkbox" checked={!!form.also?.includes(s.id)} onChange={(e) => change({ also: e.target.checked ? [...(form.also ?? []), s.id] : form.also?.filter((x) => x !== s.id) })} />
                  <span><b>{s.name}</b> <span>{s.about}</span>{s.pipelines.map((p) => <Way key={p.id} p={p} />)}</span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Who works in it<small>The three boxes are needed for each person. Use the email that each person has, or will have, in git. That is how Claude Code knows who is talking.</small></legend>
              {form.crew.map((p, i) => (
                <div key={i} className="s-person" data-alone={form.crew.length === 1 || undefined}>
                  <label>Name<input required pattern=".*\S.*" aria-label={`Name of person ${i + 1}`} autoComplete="off" value={p.name} onChange={(e) => person(i, { name: e.target.value })} /></label>
                  <label>Email<input required type="email" aria-label={`Email of person ${i + 1}`} autoComplete="off" value={p.email} onChange={(e) => person(i, { email: e.target.value })} /></label>
                  <label>What they do<input required pattern=".*\S.*" aria-label={`What person ${i + 1} does`} placeholder="Sales, for example" autoComplete="off" value={p.role} onChange={(e) => person(i, { role: e.target.value })} /></label>
                  {form.crew.length > 1 && <button type="button" className="s-minus" aria-label={`Remove ${p.name || `person ${i + 1}`}`} onClick={() => change({ crew: form.crew.filter((_, j) => j !== i) })}>×</button>}
                </div>
              ))}
              <button type="button" onClick={() => change({ crew: [...form.crew, nobody] })}>Add a person</button>
            </fieldset>
            <div className="s-pair">
              <label>Currency<input value={form.currency} onChange={(e) => change({ currency: e.target.value })} pattern="\s*[A-Za-z]{3}\s*" title="Three letters, such as EUR or USD" maxLength={3} required /></label>
              <label>Time zone<input ref={zone} value={form.timezone} onChange={(e) => change({ timezone: e.target.value })} list="zones" required autoComplete="off" /></label>
              <datalist id="zones">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
            </div>
            <div>
              <button className="go" onClick={() => setTried(true)}>Download the folder</button>
              <p className="s-soft" role="status">{tried && missing.length > 0 ? `Still needed: ${missing.join(", ")}.` : ""}</p>
            </div>
          </form>
          <aside className="s-aside">
            <h2>What you need</h2>
            <dl>{NEED.map(([what, text]) => <div key={what}><dt>{what}</dt><dd>{text}</dd></div>)}</dl>
            <p>After the download, this page gives you the steps one by one. Claude Code can do most of them for you.</p>
          </aside>
        </div>
      </div>
    </div>
  );
}
