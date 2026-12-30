import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Mic, MonitorSpeaker, Pause, Play, Square, Upload } from "lucide-react";
import { CompanyPicker, hasCompany, NOBODY, PersonPicker, type WhoFields, withCompany } from "../components/crm/CompanyPicker";
import { ask } from "../components/base/Dialog";
import { QuestionTicks, usePrepared } from "../components/meetings/QuestionTicks";
import { Skeleton } from "../components/base/Skeleton";
import { toastError } from "../components/base/Toast";
import { Ico, PageHead, Section } from "../components/base/ui";
import { canSample, SAMPLE, sampleHeard, sampleWho, type Work } from "../lib/meetings/calls";
import { useLive } from "../lib/meetings/callsHere";
import { teamLanguage } from "../lib/brain/config";
import { CONSENT } from "../lib/meetings/consent";
import { copyText } from "../lib/screen/copy";
import { type Crm, useCrm } from "../lib/crm/crm";
import { dayOf, readable, today } from "../lib/text/dates";
import { ofCompany, companyName } from "../lib/tables/lookup";
import { preparedFor } from "../lib/meetings/questions";
import { bring, canHearCall, canRecord, type Kind, keepWork, listTakes, mark, pause, readTake, readWork, resume, start, stop, type Take, throwAway } from "../lib/meetings/recorder";
import { clock, readHeard, whenOf } from "../lib/meetings/transcript";
import { LANGUAGES, languageName, languageWith } from "../lib/docs/twins";
import { fileHref, go, useBrain } from "../store";
import { Finish } from "./record/Finish";
import "./record/record.css";

// A call or a meeting, from the microphone to the notes: record it or bring it, turn it into text, say who is who, and save
// what it leaves. Each step is kept in this browser until it is saved or thrown away.

const recordHref = (id: string) => `#/app/record?take=${id}`;
const TITLE: Record<Kind, string> = { room: "Meeting in person", call: "Call", file: "Recording you brought", text: "Text you brought", sample: "Sample recording" };
export const nameOfTake = (t: Take) => t.about.company || t.name || TITLE[t.kind];
const freshWork = (t: Take, me: string): Work => {
  const said = whenOf(t.name ?? "");
  const day = t.kind === "room" || t.kind === "call" ? today() : said?.date ?? "";
  return { heard: null, names: {}, who: t.about.who ?? NOBODY, language: t.about.language ?? "", title: "", date: day, time: said?.time ?? "", summary: "", owner: me, due: today() };
};

const Level: React.FC<{ t: string; v: number }> = ({ t, v }) => {
  // The ear hears by doublings, so the bar does too.
  const part = v <= 0 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(v) + 60) / 50));
  return (
    <div className="rec-level">
      <span>{t}</span>
      <span className="rec-meter" role="meter" aria-label={`Level of ${t.toLowerCase()}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><span style={{ transform: `scaleX(${part})` }} /></span>
    </div>
  );
};

// ---- While it records
const Going: React.FC = () => {
  const live = useLive()!;
  const prepared = usePrepared(live.meeting);
  const [note, setNote] = useState("");
  const [marked, setMarked] = useState<string[]>([]);
  const [ending, setEnding] = useState(false);
  const finish = async () => {
    setEnding(true);
    const t = await stop().catch((e) => (toastError(e), null));
    if (t) go(recordHref(t.id));
  };
  const discard = async () => {
    if (!(await ask("Stop, and throw this recording away? It cannot be brought back.", "Throw it away"))) return;
    const t = await stop();
    if (t) await throwAway(t.id);
  };
  return (
    <div className="page rec-page">
      <PageHead title={live.about || "Recording"} context="You can go to other pages of the app. It goes on recording, and it is kept in this browser every five seconds." />
      <div className="rec-box">
        <div className="rec-clock" role="timer"><span className={`rec-dot ${live.paused ? "off" : ""}`} aria-hidden />{clock(live.seconds)} <span className="muted small">{live.paused ? "Paused" : "Recording"}</span></div>
        <div className="rec-levels">
          <Level t="Your microphone" v={live.mic} />
          {live.call !== null && <Level t="The call" v={live.call} />}
        </div>
        {live.warning && <div className="notice review" role="alert">{live.warning}</div>}
        <div className="rec-acts">
          {live.paused ? <button onClick={resume}><Ico i={Play} /> Go on</button> : <button onClick={pause}><Ico i={Pause} /> Pause</button>}
          <button className="primary" disabled={ending} onClick={() => void finish()}><Ico i={Square} /> {ending ? "Finishing…" : "Finish"}</button>
          <button className="link small danger rec-bin" onClick={() => void discard().catch(toastError)}>Throw away</button>
        </div>
        <form className="rec-mark" onSubmit={(e) => { e.preventDefault(); mark(note); setMarked((m) => [...m, `${clock(live.seconds)} ${note}`.trim()]); setNote(""); }}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="A word to find this moment later" aria-label="Mark this moment" />
          <button type="submit">Mark this moment</button>
        </form>
        {marked.length > 0 && <ul className="rec-marks small">{marked.map((m) => <li key={m}>{m}</li>)}</ul>}
      </div>
      {prepared.questions.length > 0 && (
        <div className="rec-box rec-asked">
          <QuestionTicks p={prepared} />
          <p className="small muted">Tick each one when they answer it. It keeps the minute, and what is left without a tick begins the next preparation. <a href={`#/app/meeting/${encodeURI(live.meeting)}`}>Open the whole page</a></p>
        </div>
      )}
    </div>
  );
};

// ---- What is only in this browser
const Kept: React.FC<{ list: Take[]; again: () => void }> = ({ list, again }) => {
  if (!list.length) return null;
  const drop = async (t: Take) => {
    if (!(await ask(`Throw away ${nameOfTake(t)}, of ${readable(dayOf(new Date(t.started).toISOString()))}? It is only in this browser, so it cannot be brought back.`, "Throw it away"))) return;
    await throwAway(t.id);
    again();
  };
  return (
    <Section title="Only in this browser" n={list.length}>
      {list.map((t) => (
        <div key={t.id} className="rec-kept">
          <span><b>{nameOfTake(t)}</b> <span className="muted small">{new Date(t.started).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{t.seconds > 0 && ` · ${clock(t.seconds)}`}</span>{t.state === "recording" && !t.going && <> <span className="tag amber">cut short</span></>}</span>
          {t.going ? <span className="muted small">Being recorded in another tab</span> : <span className="rec-kept-acts"><a href={recordHref(t.id)}>Go on with it</a><button className="link small danger" onClick={() => void drop(t).catch(toastError)}>Throw away</button></span>}
        </div>
      ))}
    </Section>
  );
};

// ---- Before it
const Begin: React.FC<{ crm: Crm; asked: string; meeting: string }> = ({ crm, asked, meeting }) => {
  const { me } = useBrain();
  const [who, setWho] = useState<WhoFields>(() => {
    const ids = crm.meetings.find((m) => m.path === meeting)?.ids ?? [];
    const company = asked || (ids.find((i) => i.startsWith("C")) ?? "");
    const person = crm.people.find((p) => p.company_id === company && ids.includes(p.person_id))?.person_id;
    return crm.companies.some((c) => c.company_id === company) ? { ...withCompany(crm, company), ...(person ? { person_id: person } : {}) } : NOBODY;
  });
  const page = crm.meetings.find((m) => m.path === meeting && m.ids.includes(who.company_id)) ?? preparedFor(crm, who.company_id);
  const wants = page?.spokenIn || languageWith(crm, who.person_id, who.company_id);
  const [chosen, setLanguage] = useState("");
  const language = chosen || wants || teamLanguage();
  const [kind, setKind] = useState<"room" | "call">(canHearCall() ? "call" : "room");
  const [told, setTold] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [list, setList] = useState<Take[]>([]);
  const again = useCallback(() => void listTakes().then(setList, () => undefined), []);
  useEffect(again, [again]);
  const others = list.some((t) => t.going);
  useEffect(() => {
    if (!others) return;
    const id = setInterval(again, 5000);
    return () => clearInterval(id);
  }, [others, again]);
  const file = useRef<HTMLInputElement>(null);
  const cannot = canRecord();
  const about = { who, company: who.company_id ? companyName(crm, who.company_id) : who.company.trim(), language, meeting: page?.path };
  const say = CONSENT[language] ? language : "en";

  const record = async () => {
    setBusy(true);
    setWrong(null);
    await start(kind, about).catch((e: Error) => setWrong(e.message));
    setBusy(false);
  };
  const take = async (f: File | undefined) => {
    if (!f) return;
    setWrong(null);
    if (/\.(json|vtt|srt)$/i.test(f.name)) {
      const heard = readHeard(f.name, await f.text());
      if (typeof heard === "string") return setWrong(heard);
      const t = await bring("text", about, f.name);
      await keepWork(t.id, { ...freshWork(t, me), heard, language: heard.language || about.language });
      return go(recordHref(t.id));
    }
    if (!/^(audio|video)\//.test(f.type) && !/\.(m4a|mp3|wav|ogg|opus|oga|webm|mp4|mkv|mov|aac|flac|amr|3gp|wma|avi)$/i.test(f.name)) return setWrong("That is not a recording. Bring sound or video, or the text of a call in .vtt, .srt or .transcript.json.");
    go(recordHref((await bring("file", about, f.name, f)).id));
  };
  const useSample = async () => {
    const t = await bring("sample", { who: sampleWho(crm), company: companyName(crm, SAMPLE.company_id), language: SAMPLE.language }, SAMPLE.file);
    await keepWork(t.id, { ...freshWork(t, me), heard: sampleHeard(), title: SAMPLE.title, summary: SAMPLE.summary });
    go(recordHref(t.id));
  };
  return (
    <div className="page rec-page">
      <PageHead before={<a href="#/app/meetings" className="back"><Ico i={ArrowLeft} size={14} /> Meetings</a>} title="Record a call" context="Record it here, or bring a recording. It becomes text with who said what, and the agent makes the notes from it." />
      {canSample(crm) && (
        <div className="notice rec-sample">
          <span><b>Try it with nothing.</b> A short call in French with a restaurant of the example. You go the whole way, from who is who to the notes.</span>
          <button className="primary" onClick={() => void useSample().catch(toastError)}>Use the sample recording</button>
        </div>
      )}
      <Kept list={list} again={again} />
      <Section title="Who it is with">
        <div className="field"><span>Company</span><CompanyPicker value={who.company_id} onChange={(c) => setWho(c ? withCompany(crm, c) : NOBODY)} fresh={who.company} onFresh={(company) => setWho((w) => ({ ...w, company_id: company ? "" : w.company_id, company }))} /></div>
        {hasCompany(who) && <PersonPicker key={who.company_id} people={who.company_id ? ofCompany(crm.people, who.company_id) : []} value={who.person_id} onChange={(person_id) => setWho((w) => ({ ...w, person_id }))} name={who.person} role={who.role} onName={(person) => setWho((w) => ({ ...w, person }))} onRole={(role) => setWho((w) => ({ ...w, role }))} />}
        <label className="field"><span>In which language</span>
          <select value={language} onChange={(e) => setLanguage(e.target.value)}>{[...new Set([language, ...LANGUAGES])].map((l) => <option key={l} value={l}>{languageName(l)}</option>)}</select>
        </label>
        {page ? (
          <p className="small rec-page-of"><b>It is prepared.</b> <a href={fileHref(page.path)}>{page.title}</a>, {readable(page.date, { weekday: "long", day: "numeric", month: "long" })}. Its questions stay in sight while you record.</p>
        ) : who.company_id ? <p className="small muted rec-page-of">Nothing is prepared for this one. <a href={`#/app/create?t=prepare&company=${who.company_id}`}>Prepare it</a>, and its questions stay in sight while you record.</p> : null}
      </Section>
      <div className="rec-two-ways">
        <Section title="Record it here">
          <div className="dest-grid" role="group" aria-label="What to record">
            <button type="button" className={kind === "room" ? "on" : ""} aria-pressed={kind === "room"} onClick={() => setKind("room")}><Ico i={Mic} /> In person</button>
            <button type="button" className={kind === "call" ? "on" : ""} aria-pressed={kind === "call"} disabled={!canHearCall()} onClick={() => setKind("call")}><Ico i={MonitorSpeaker} /> A call on this computer</button>
          </div>
          <p className="muted small">
            {kind === "room" ? "It records your microphone. Put the phone or the computer in the middle of the table." : "It records your microphone and the sound of the call. The browser asks what to share: choose the tab of the call and turn on \"Also share tab audio\". Only the sound is kept. Wear headphones, or your microphone hears them too."}
            {!canHearCall() && " This browser cannot hear a call. Chrome and Edge on a computer can."}
          </p>
          <p className="small"><b>Where the sound goes.</b> Nowhere. It stays in this browser until you save the text or throw it away.</p>
          <div className="rec-tell">
            <b className="small">Tell them first. You can say this in {languageName(say)}:</b>
            <blockquote lang={say}>{CONSENT[say]}</blockquote>
            <button className="link small" onClick={() => void copyText(CONSENT[say])}>Copy</button>
            <label className="check-line"><input type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} /> <span>Everybody has been told, and agrees</span></label>
            <p className="muted small">Each country has its own rule on recording. Look at yours, and at theirs.</p>
          </div>
          {cannot && <div className="notice review" role="alert">{cannot} You can bring a recording made with something else.</div>}
          <button className="primary rec-go" disabled={!told || busy || !!cannot} onClick={() => void record()}><Ico i={Mic} /> {busy ? "Waiting for the browser…" : "Record"}</button>
          {!told && !cannot && <span className="muted small rec-why">Say first that everybody has been told.</span>}
        </Section>
        <Section title="Bring a recording">
          <p className="muted small">A voice memo of your phone, a file of OBS or Zoom, a voice note of WhatsApp. If the name of the file has the day, it is read from there.</p>
          <p className="muted small">Zoom, Teams and Meet can also give you the text of the call, in .vtt or .srt. Bring that and there is nothing to turn into text.</p>
          <button onClick={() => file.current?.click()}><Ico i={Upload} /> Choose a file</button>
          <input ref={file} type="file" hidden aria-label="A recording, or its text" accept="audio/*,video/*,.m4a,.opus,.mkv,.vtt,.srt,.json" onChange={(e) => { void take(e.target.files?.[0]).catch(toastError); e.target.value = ""; }} />
        </Section>
      </div>
      {wrong && <div className="notice bad" role="alert">{wrong}</div>}
    </div>
  );
};

const Opened: React.FC<{ id: string; crm: Crm }> = ({ id, crm }) => {
  const { me } = useBrain();
  const [found, setFound] = useState<{ take: Take; work: Work } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const take = await readTake(id);
      const work = take && (await readWork(id));
      if (alive) setFound(take ? { take, work: work ?? freshWork(take, me) } : null);
    })().catch(() => alive && setFound(null));
    return () => void (alive = false);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (found === undefined) return <Skeleton page lines={6} />;
  if (!found) return <div className="page"><PageHead title="That recording is not in this browser" context="It may have been saved or thrown away, or it was made in another browser." actions={<a className="btn" href="#/app/record">Record a call</a>} /></div>;
  return <Finish take={found.take} start={found.work} crm={crm} />;
};

export const Record: React.FC<{ params: URLSearchParams }> = ({ params }) => {
  const crm = useCrm();
  const live = useLive();
  if (!crm) return <Skeleton page lines={8} />;
  if (live) return <Going />;
  const id = params.get("take");
  return id ? <Opened key={id} id={id} crm={crm} /> : <Begin crm={crm} asked={params.get("company") ?? ""} meeting={params.get("meeting") ?? ""} />;
};
