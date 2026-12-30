import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Play } from "lucide-react";
import { CompanyPicker, hasCompany, NOBODY, PersonPicker, type WhoFields, withCompany } from "../../components/crm/CompanyPicker";
import { ask } from "../../components/base/Dialog";
import { CopyAsk } from "../../components/first/Guide";
import { QuestionTicks, usePrepared } from "../../components/meetings/QuestionTicks";
import { WriteWell } from "../../components/docs/WriteWell";
import { toastError } from "../../components/base/Toast";
import { useRun } from "../../components/base/useRun";
import { Ico, PageHead, Section } from "../../components/base/ui";
import { defaultSummary, knownFor, leavesOf, SAMPLE, sampleNotes, type Work } from "../../lib/meetings/calls";
import { team, teamLanguage } from "../../lib/brain/config";
import type { Crm } from "../../lib/crm/crm";
import { isDate, readable, today } from "../../lib/text/dates";
import { companyName, ofCompany, personById } from "../../lib/tables/lookup";
import { audioOf, endingOf, keepWork, onlyInThisTab, setSeconds, type Take, throwAway } from "../../lib/meetings/recorder";
import { NO_TICKS, notesPrompt, preparedFor } from "../../lib/meetings/questions";
import { SPELLINGS, spellingsOf, spellTurns } from "../../lib/meetings/spellings";
import { useFile } from "../../lib/screen/useFile";
import { clock, guessNames, type Heard, turnsOf, voicesOf } from "../../lib/meetings/transcript";
import { LANGUAGES, languageName } from "../../lib/docs/twins";
import { companyHref, fileHref, go, useBrain } from "../../store";
import { slugify } from "../../lib/docs/docs";
import { ToText } from "./ToText";

const HEAD: Record<Take["kind"], string> = { room: "Your meeting", call: "Your call", file: "Your recording", text: "The text of your call", sample: "The sample recording" };

export const Finish: React.FC<{ take: Take; start: Work; crm: Crm }> = ({ take, start, crm }) => {
  const [w, setW] = useState(start);
  const [audio, setAudio] = useState<File | null>(null);
  const [seconds, setLength] = useState(take.seconds);
  const player = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState("");
  // Everything that is chosen is kept as it is chosen, so closing the tab loses nothing.
  const put = (change: Partial<Work>) =>
    setW((was) => {
      const next = { ...was, ...change };
      void keepWork(take.id, next).catch(() => undefined);
      return next;
    });
  useEffect(() => {
    let url = "";
    let alive = true;
    void audioOf(take).then((b) => {
      if (!b || !alive) return;
      const name = take.kind === "file" && take.name ? take.name : `call-${w.date}-${slugify(take.about.company || "recording")}.${endingOf(b.type)}`;
      setAudio(new File([b], name, { type: b.type }));
      setSrc((url = URL.createObjectURL(b)));
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [take.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // How long a file is, when the browser can read it.
  const length = () => {
    const p = player.current;
    const n = p?.duration ?? 0;
    // What a browser records does not say how long it is until somebody goes to its end.
    if (p && n === Infinity) {
      p.ontimeupdate = () => {
        p.ontimeupdate = null;
        p.currentTime = 0;
      };
      p.currentTime = 1e9;
      return;
    }
    if (!seconds && Number.isFinite(n) && n > 0) {
      setLength(n);
      void setSeconds(take, n);
    }
  };
  const playAt = (at: number) => {
    const p = player.current;
    if (!p) return;
    p.currentTime = at;
    void p.play().catch(() => undefined);
  };
  const heard = (h: Heard) => put({ heard: { ...h, levels: h.levels ?? (take.kind === "call" && take.levels.mic.length ? take.levels : undefined), seconds: h.seconds || seconds }, language: h.language || w.language, names: {} });
  const away = async () => {
    if (!(await ask(w.saved ? "Delete the recording from this browser? The text is already saved." : "Throw this recording away? It is only in this browser, so it cannot be brought back.", w.saved ? "Delete it" : "Throw it away"))) return;
    await throwAway(take.id);
    go("#/app/record");
  };
  const step = w.saved ? 3 : w.heard ? 2 : 1;
  return (
    <div className="page rec-page">
      <PageHead
        before={<a href="#/app/record" className="back"><Ico i={ArrowLeft} size={14} /> Record a call</a>}
        title={HEAD[take.kind]}
        context={take.kind === "sample" ? "The sample call of the example. Nothing was sent anywhere." : [take.about.company, w.date && readable(w.date, { day: "numeric", month: "long", year: "numeric" }), seconds > 0 && clock(seconds)].filter(Boolean).join(" · ")}
        actions={step < 3 ? <button className="link small danger" onClick={() => void away().catch(toastError)}>Throw away</button> : undefined}
      />
      <ol className="rec-steps" aria-label="Steps">{["Turn it into text", "Who is who", "Saved"].map((t, i) => <li key={t} className={i + 1 === step ? "on" : i + 1 < step ? "done" : ""} aria-current={i + 1 === step ? "step" : undefined}>{i + 1 < step && <Ico i={Check} size={14} />}{t}</li>)}</ol>
      {onlyInThisTab(take.id) && <div className="notice review small">This file is too big to keep in the browser, so it goes away if you close this tab.</div>}
      {src && <audio ref={player} controls src={src} preload="metadata" onLoadedMetadata={length} onDurationChange={(e) => e.currentTarget.duration !== Infinity && length()} />}
      {!w.heard && audio && <ToText crm={crm} work={w} audio={audio} seconds={seconds} onHeard={heard} />}
      {!w.heard && !audio && <p className="muted">Reading the recording…</p>}
      {w.heard && !w.saved && <WhoIsWho crm={crm} take={take} w={w} heard={w.heard} put={put} playAt={src ? playAt : null} />}
      {w.saved && <Done crm={crm} take={take} w={w} put={put} away={src ? away : null} />}
    </div>
  );
};

const pageOf = (crm: Crm, take: Take, w: Work) =>
  take.kind === "sample" ? null : crm.meetings.find((m) => m.path === take.about.meeting && m.ids.includes(w.who.company_id)) ?? preparedFor(crm, w.who.company_id, w.date || today());

const WhoIsWho: React.FC<{ crm: Crm; take: Take; w: Work; heard: Heard; put: (c: Partial<Work>) => void; playAt: ((at: number) => void) | null }> = ({ crm, take, w, heard, put, playAt }) => {
  const { me, blobOf } = useBrain();
  const run = useRun();
  const kept = useFile(SPELLINGS);
  const spellings = useMemo(() => spellingsOf(kept), [kept]);
  const { turns, used } = useMemo(() => spellTurns(turnsOf(heard.words), [...spellings, ...(w.spellings ?? [])]), [heard, spellings, w.spellings]);
  // The page that was prepared for it, unless the call turned out to be with somebody else.
  const page = pageOf(crm, take, w);
  const prepared = usePrepared(page?.path ?? "");
  const voices = useMemo(() => voicesOf(turns), [turns]);
  const known = useMemo(() => knownFor(crm, w.who, me), [crm, w.who, me]);
  const guess = useMemo(() => guessNames(turns, known, heard), [turns, known, heard]);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const names = Object.fromEntries(voices.map((v) => [v.voice, w.names[v.voice] ?? guess[v.voice]?.name ?? ""]));
  const nameOf = (v: string) => names[v] || `Voice ${voices.findIndex((x) => x.voice === v) + 1}`;
  const setWho = (who: WhoFields) => put({ who });
  const person = personById(crm, w.who.person_id)?.name || w.who.person.trim();
  const summary = w.summary || defaultSummary(take.kind, heard.seconds, person);
  const missing = [!hasCompany(w.who) && "the company", !isDate(w.date) && "the day"].filter(Boolean);
  const save = async () => {
    setBusy(true);
    // Nobody was chosen, and one of the voices is somebody of that company: the contact is with them.
    const spoke = w.who.company_id && !w.who.person_id && !w.who.person.trim() ? ofCompany(crm.people, w.who.company_id).filter((p) => Object.values(names).includes(p.name)) : [];
    const done: Work = { ...w, names, summary, who: spoke.length === 1 ? { ...w.who, person_id: spoke[0].person_id } : w.who };
    const { path, ops, undo } = leavesOf(done, take.kind, take.marks, crm, me, (p) => !!blobOf(p), { spellings, prepared: page && prepared });
    if (await run(ops, "The transcript is saved, with its contact and a follow-up to make the notes", undo, true)) {
      if (page) prepared.set(NO_TICKS);
      put({ ...done, meeting: page?.path, saved: path });
    }
    setBusy(false);
  };
  return (
    <>
      <Section title="Who is who" n={voices.length}>
        <p className="muted small">The app proposes a name when something says it. Look at each one, because only you know their voices.</p>
        <datalist id="rec-people">{known.map((k) => <option key={k.name} value={k.name} />)}</datalist>
        {voices.map(({ voice, seconds }, i) => {
          const mine = turns.filter((t) => t.voice === voice);
          const best = [...mine].sort((a, b) => b.text.length - a.text.length)[0];
          const g = guess[voice];
          return (
            <div key={voice} className="rec-voice">
              <label className="field"><span>Voice {i + 1} · {clock(seconds)}</span><input list="rec-people" value={names[voice]} onChange={(e) => put({ names: { ...w.names, [voice]: e.target.value } })} placeholder="Who is it?" autoComplete="off" /></label>
              <div className="rec-voice-says">
                <blockquote lang={w.language || undefined}>{best.text}</blockquote>
                <span className="muted small">{playAt && <button className="link small" onClick={() => playAt(best.start)}><Ico i={Play} size={14} /> Listen</button>} {g && names[voice] === g.name ? `${g.why}.` : names[voice] ? "" : "Nothing says who it is. You can leave it empty."}</span>
              </div>
            </div>
          );
        })}
      </Section>
      <Section title="The text" n={turns.length}>
        <div className="rec-text" lang={w.language || undefined}>
          {(all ? turns : turns.slice(0, 5)).map((t, i) => <p key={i}><span className="muted small">{clock(t.start)}</span> <b>{nameOf(t.voice)}</b> {t.text}</p>)}
        </div>
        {turns.length > 5 && <button className="link small" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "See less" : `See all ${turns.length} turns`}</button>}
        {used.length > 0 && <p className="muted small">Written right: {used.map((s) => `${s.heard} is ${s.right}`).join(", ")}.</p>}
        <div><WriteWell onAdd={(s) => put({ spellings: [...(w.spellings ?? []).filter((x) => x.heard !== s.heard), s] })} note="It is corrected in the whole text, and the next calls come out right." /></div>
      </Section>
      {page && prepared.questions.length > 0 && (
        <Section title="What you wanted to know">
          <p className="muted small">From <a href={fileHref(page.path)}>{page.title}</a>. Tick what they answered. What stays without a tick begins the next preparation.</p>
          <QuestionTicks p={prepared} />
        </Section>
      )}
      <Section title="What it was">
        <div className="field"><span>Company</span><CompanyPicker value={w.who.company_id} onChange={(c) => setWho(c ? withCompany(crm, c) : NOBODY)} fresh={w.who.company} onFresh={(company) => setWho({ ...w.who, company_id: company ? "" : w.who.company_id, company })} /></div>
        {hasCompany(w.who) && <PersonPicker key={w.who.company_id} people={w.who.company_id ? ofCompany(crm.people, w.who.company_id) : []} value={w.who.person_id} onChange={(person_id) => setWho({ ...w.who, person_id })} name={w.who.person} role={w.who.role} onName={(x) => setWho({ ...w.who, person: x })} onRole={(role) => setWho({ ...w.who, role })} />}
        <div className="field-row">
          <label className="field"><span>What about</span><input value={w.title} onChange={(e) => put({ title: e.target.value })} placeholder="First call, prices, the trial…" /></label>
          <label className="field"><span>Day of the call</span><input type="date" value={w.date} max={today()} onChange={(e) => put({ date: e.target.value })} />{!w.date && <span className="muted small">The name of the file does not say it.</span>}</label>
          <label className="field"><span>Language</span><select value={w.language} onChange={(e) => put({ language: e.target.value })}><option value="">Not said</option>{[...new Set([w.language, ...LANGUAGES])].filter(Boolean).map((l) => <option key={l} value={l}>{languageName(l)}</option>)}</select></label>
        </div>
        <label className="field"><span>In one line, for the contacts</span><input value={summary} onChange={(e) => put({ summary: e.target.value })} /></label>
        <div className="field-row">
          <label className="field"><span>Who sees that the notes are made</span><select value={w.owner} onChange={(e) => put({ owner: e.target.value })}>{team().map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="field"><span>By</span><input type="date" value={w.due} onChange={(e) => put({ due: e.target.value })} /></label>
        </div>
      </Section>
      <div className="actions form-end">
        <button className="primary" disabled={busy || missing.length > 0} onClick={() => void save()}>{busy ? "Saving…" : "Save the transcript"}</button>
        <span className="muted small" role="status">{missing.length > 0 ? `Still missing: ${missing.join(", ")}` : "It leaves the text in the archive, a contact and a follow-up. The sound stays out of the brain."}</span>
      </div>
    </>
  );
};

const Done: React.FC<{ crm: Crm; take: Take; w: Work; put: (c: Partial<Work>) => void; away: (() => Promise<void>) | null }> = ({ crm, take, w, put, away }) => {
  const { read, blobOf } = useBrain();
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const path = w.saved!;
  const company = w.who.company_id || crm.companies.find((c) => c.name === w.who.company.trim())?.company_id;
  const other = !!w.language && w.language !== teamLanguage();
  const notesIn = !!w.notes && !!blobOf(SAMPLE.notes_path);
  const sampleDone = async () => {
    setBusy(true);
    const { ops, undo } = sampleNotes(path, await read(path), crm);
    if (await run(ops, "The notes, the translation, the deal and the follow-ups are in", undo, true)) put({ notes: true });
    setBusy(false);
  };
  if (!blobOf(path)) return <Section title="It was taken back"><p>The transcript is no longer in the brain. <button className="link" onClick={() => put({ saved: undefined, notes: false })}>Go back to who is who</button></p></Section>;
  return (
    <Section title="Saved">
      <ul className="rec-left">
        <li><a href={fileHref(path)}>The transcript</a> <span className="muted small">{path}</span></li>
        <li>Its contact{company && <> with <a href={companyHref(company)}>{companyName(crm, company)}</a></>}</li>
        <li>{notesIn ? "The follow-up to make the notes, done" : <>A <a href="#/app/todo">follow-up</a> to make the notes</>}</li>
        {notesIn && <li><a href={fileHref(SAMPLE.notes_path)}>The notes, in {languageName(teamLanguage())}</a>, with two follow-ups and the deal one step further</li>}
      </ul>
      {take.kind === "sample" ? !notesIn && (
        <div className="notice rec-sample">
          <span><b>In your brain, the agent makes the notes now,</b> with the skill meeting. In the example they come already written, so you can see what it leaves: the translation next to the original, the notes in English with her exact words, the deal and two follow-ups.</span>
          <button className="primary" disabled={busy} onClick={() => void sampleDone().catch(toastError)}>{busy ? "Saving…" : "See the notes"}</button>
        </div>
      ) : (
        <div className="notice rec-sample">
          <span><b>Now the notes.</b> The agent reads all of it{other ? `, translates it into ${languageName(teamLanguage())} next to the original` : ""}, and writes what was said, what was agreed and what changes. If nobody asks, the routine that tidies up the brain finds it.</span>
          <CopyAsk primary t="Copy what to ask the agent" p={notesPrompt(path, w.language, w.meeting)} />
        </div>
      )}
      {company && (notesIn || take.kind !== "sample") && <p className="small">What was not answered is where the next one begins. <a href={`#/app/create?t=prepare&company=${company}`}>Prepare the next one</a></p>}
      {away && <p className="small">The recording is still in this browser, and only here. <button className="link small danger" onClick={() => void away().catch(toastError)}>Delete it</button> when you do not need it.</p>}
      <div className="actions"><a className="btn" href="#/app/record">Record another one</a><a className="btn" href="#/app/meetings">Meetings</a></div>
    </Section>
  );
};
