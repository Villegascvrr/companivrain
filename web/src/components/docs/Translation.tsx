import React, { useEffect, useMemo, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { teamLanguage } from "../../lib/brain/config";
import type { Row } from "../../lib/crm/crm";
import { splitFront } from "../../lib/docs/docs";
import { isDraft, messageOf, translationOf } from "../../lib/crm/interactions";
import { MEETING, readMeeting } from "../../lib/meetings/meetings";
import { hasTranslator, languageSeen, NO_TRANSLATOR, translateDoc, translateHere } from "../../lib/meetings/translate";
import { useLocal } from "../../lib/screen/local";
import { beforeTurns, linesOf, sideBySide } from "../../lib/meetings/transcript";
import { familyOf, languageCode, languageName, languageOf, readIn, readingIn, TRANSCRIPT, twinPath } from "../../lib/docs/twins";
import { opBack, opNoSpelling, opRewrite, opSpelling, type Spelling } from "../../lib/meetings/spellings";
import { useFile } from "../../lib/screen/useFile";
import { fileHref, useBrain, useRoute } from "../../store";
import { CopyAsk } from "../first/Guide";
import { Markdown } from "./Markdown";
import { Ico } from "../base/ui";
import { useRun } from "../base/useRun";
import { WriteWell } from "./WriteWell";

// The same thing in another language: a message, a document or a call. What the agent wrote is in the brain. What the browser
// translates is only on the screen, and it says so.

const AUTOMATIC = "Automatic translation, made by this browser. It can be wrong, and it is not saved.";

// Runs the translator of the browser, and says what happens meanwhile.
const useAutomatic = (from: string) => {
  const [text, setText] = useState<string[] | null>(null);
  const [busy, setBusy] = useState("");
  const [wrong, setWrong] = useState("");
  const work = async (f: (progress: (n: number) => void) => Promise<string[]>) => {
    if (!hasTranslator()) return setWrong(NO_TRANSLATOR);
    setWrong("");
    setBusy("Translating…");
    try {
      setText(await f((n) => setBusy(n < 1 ? `The browser downloads ${languageName(from)} once, ${Math.round(n * 100)}%` : "Translating…")));
    } catch (e) {
      setWrong((e as Error).message);
    }
    setBusy("");
  };
  return { text, setText, busy, wrong, work };
};

// Under a message: its translation, if the agent left one, or the button that makes one now.
export const Translated: React.FC<{ text: string; saved?: string; ours?: boolean; stale?: boolean }> = ({ text, saved, ours, stale }) => {
  const team = teamLanguage();
  const from = useMemo(() => languageSeen(text), [text]);
  const auto = useAutomatic(from);
  const { setText } = auto;
  useEffect(() => setText(null), [text, setText]);
  if (!text.trim()) return null;
  if (saved && !stale)
    return (
      <div className="tr-box">
        <span className="tr-t">In {languageName(team)}{ours && ", for whoever sends it. It is not copied"}</span>
        <div className="tr-txt" lang={team}>{saved}</div>
      </div>
    );
  if (!from || from === team) return null;
  return auto.text ? (
    <div className="tr-box">
      <span className="tr-t">{AUTOMATIC}</span>
      <div className="tr-txt" lang={team}>{auto.text[0]}</div>
    </div>
  ) : (
    <div className="tr-ask small">
      {stale && saved && <span className="muted">The translation was of the text before your changes. </span>}
      <button type="button" className="link small" disabled={!!auto.busy} onClick={() => void auto.work((p) => translateHere([text], from, team, p))}><Ico i={Languages} size={14} /> {auto.busy || `See it in ${languageName(team)}`}</button>
      {auto.wrong && <span className="muted" role="status"> {auto.wrong}</span>}
    </div>
  );
};
export const TranslatedRow: React.FC<{ i: Row }> = ({ i }) => <Translated text={messageOf(i)} saved={translationOf(i)} ours={isDraft(i) || i.direction === "out"} />;

// While somebody writes: the language of the person, when the text is not in it.
export const TheirLanguage: React.FC<{ person?: Row; text: string }> = ({ person, text }) => {
  const theirs = languageOf(person);
  const seen = useMemo(() => languageSeen(text), [text]);
  if (!person || !theirs || theirs === teamLanguage() || !seen || seen === theirs) return null;
  const name = person.name;
  const p = `Put this message to ${name} (${person.person_id}, ${person.company_id}) in ${languageName(theirs)}, with the skill outreach: "${text.trim()}". Do not translate word by word: write it as somebody of there would. Leave it as a draft with scripts/crm.py draft, with its translation into ${languageName(teamLanguage())} in --translation. Send nothing.`;
  return <div className="notice small tr-notice"><span>{name} is written to in {languageName(theirs)}, and this looks like {languageName(seen)}.</span><CopyAsk t={`Ask the agent for it in ${languageName(theirs)}`} p={p} /></div>;
};

export const twinAsk = (path: string, to: string, from: string, preparation: boolean) =>
  TRANSCRIPT.test(path)
    ? `Write ${twinPath(path, to)}: the translation into ${languageName(to)} of the call in ${path}, turn by turn, with the same names and the same minutes, and a header with language: ${to}. Do not correct what they said and do not leave anything out.`
    : `Write ${twinPath(path, to)}: the same document as ${path}, in ${languageName(to)}${from ? ` instead of ${languageName(from)}` : ""}, with a header with language: ${to}. The same headings, the same order and the same tables. Do not translate names, ids or file paths.${preparation ? ` It is for a meeting in ${languageName(to)}, so write the questions as one would say them there.` : ""} If ${path} changes later, change this one too.`;

// At the top of a document: in which languages it is, and how to have it in one more.
export const useFamily = (path: string) => {
  const { files } = useBrain();
  return useMemo(() => familyOf(path, files.map((f) => f.path)), [files, path]);
};
export const TwinBar: React.FC<{ path: string; text: string; onAutomatic: (text: string | null) => void }> = ({ path, text, onAutomatic }) => {
  const team = teamLanguage();
  const { original, twins } = useFamily(path);
  const first = useFile(original);
  const { fields, body } = useMemo(() => splitFront(first ?? text), [first, text]);
  const from = languageCode(fields.language ?? "") || languageSeen(body.slice(0, 3000)) || team;
  const spoken = useMemo(() => (MEETING.test(original) && first ? readMeeting(original, first).spokenIn ?? "" : ""), [original, first]);
  const auto = useAutomatic(from);
  const isTwin = path !== original;
  const mine = splitFront(text).fields;
  const old = isTwin && !!fields.updated && !!mine.updated && fields.updated > mine.updated;
  const wants = spoken && spoken !== from && !twins.some((t) => t.language === spoken) ? spoken : from !== team && !twins.some((t) => t.language === team) ? team : "";
  const here = isTwin ? twins.find((t) => t.path === path)?.language ?? "" : from;
  useEffect(() => onAutomatic(auto.text?.[0] ?? null), [auto.text, onAutomatic]);
  if (!twins.length && !wants) return null;
  return (
    <>
      {twins.length > 0 && (
        <div className="seg small-seg nocap tr-seg no-print" role="group" aria-label="Language">
          {[{ path: original, language: from }, ...twins].map((t) => (
            <a key={t.path} href={fileHref(t.path)} className={t.path === path ? "on" : ""} aria-current={t.path === path ? "page" : undefined} onClick={() => readIn(t.language)}>{languageName(t.language)}{t.path === original && <span className="muted small"> original</span>}</a>
          ))}
        </div>
      )}
      {old && <div className="notice small tr-notice"><span>The {languageName(from)} one changed after this translation.</span><CopyAsk t="Ask the agent to bring it up to date" p={`${original} changed after ${path}, its translation. Compare both, and change in ${path} only what is different. Leave the same day in "updated".`} /></div>}
      {wants && (
        <div className="notice small tr-notice no-print">
          <span>{wants === spoken ? <><b>This meeting will be in {languageName(spoken)}.</b> The agent can write this page in {languageName(spoken)} too, so you have both.</> : <>This page is in {languageName(from)}. {auto.text ? AUTOMATIC : auto.wrong || auto.busy}</>}</span>
          <span className="tr-acts">
            {wants === team && (auto.text ? <button className="link small" onClick={() => auto.setText(null)}>See the original</button> : <button className="link small" disabled={!!auto.busy} onClick={() => void auto.work(async (p) => [await translateDoc(splitFront(text).body, here || from, team, p)])}>See it in {languageName(team)} now</button>)}
            <CopyAsk t={`Ask the agent for it in ${languageName(wants)}`} p={twinAsk(original, wants, from, !!spoken)} />
          </span>
        </div>
      )}
    </>
  );
};
// A document opens in the last language that was read. A call does not, because both are read at once.
export const twinToOpen = (path: string, paths: string[]): string | null => {
  const { original, twins } = familyOf(path, paths);
  if (path !== original || !twins.length || TRANSCRIPT.test(path)) return null;
  return twins.find((t) => t.language === (readingIn() || teamLanguage()))?.path ?? null;
};

// A recorded call: each turn, with its translation next to it.
type Show = "both" | "original" | "translation";
export const TranscriptView: React.FC<{ path: string; text: string }> = ({ path, text }) => {
  const team = teamLanguage();
  const { original, twins } = useFamily(path);
  const first = useFile(original);
  const twin = twins.find((t) => t.language === (path === original ? team : twins.find((x) => x.path === path)?.language)) ?? twins[0];
  const other = useFile(twin?.path ?? original);
  const [show, setShow] = useLocal<Show>("call-reading", "both");
  const source = first ?? text;
  const { fields } = useMemo(() => splitFront(source), [source]);
  const lines = useMemo(() => linesOf(source), [source]);
  const from = languageCode(fields.language ?? "") || languageSeen(lines.map((l) => l.text).join(" "));
  const auto = useAutomatic(from);
  const saved = useMemo(() => (twin && other ? sideBySide(lines, linesOf(other)) : null), [lines, twin, other]);
  const rows = saved ?? lines.map((line, i) => ({ line, twin: auto.text ? { ...line, text: auto.text[i] } : null }));
  const to = twin?.language ?? team;
  const has = !!saved || !!auto.text;
  const now = has ? show : "original";
  const missing = saved?.filter((r) => !r.twin).length ?? 0;
  const names = [...new Set(lines.map((l) => l.name))];
  // A link to a minute, from a search or from the notes.
  const minute = useRoute().params.get("at");
  const there = useRef<HTMLDivElement>(null);
  useEffect(() => void there.current?.scrollIntoView({ block: "center" }), [minute, lines.length]);
  const { me } = useBrain();
  const run = useRun();
  const correct = async (s: Spelling) => {
    const words = `"${s.right}"`;
    const mine = [opRewrite(original, s, words), ...(twin ? [opRewrite(twin.path, s, words)] : [])];
    const was = [source, ...(twin ? [other ?? ""] : [])];
    await run([...mine, opSpelling(s, me)], `Written ${words} here, and in the next calls`, [opNoSpelling(s.heard), ...mine.map((op, i) => opBack(op, was[i]))]);
  };
  return (
    <div className="call">
      <Markdown text={beforeTurns(source)} from={original} />
      {!!from && from !== to && (
        <div className="call-bar no-print">
          {has ? (
            <div className="seg small-seg nocap" role="group" aria-label="What to read">
              {([["both", "Both"], ["original", languageName(from)], ["translation", languageName(to)]] as [Show, string][]).map(([id, t]) => <button key={id} className={now === id ? "on" : ""} aria-pressed={now === id} onClick={() => setShow(id)}>{t}</button>)}
            </div>
          ) : (
            <>
              <span className="small">This call is in {languageName(from)}.</span>
              <button className="small" disabled={!!auto.busy} onClick={() => void auto.work((p) => translateHere(lines.map((l) => l.text), from, team, p))}><Ico i={Languages} size={14} /> {auto.busy || `See it in ${languageName(team)} now`}</button>
            </>
          )}
          {!saved && <CopyAsk t="Ask the agent for a translation that stays" p={twinAsk(original, team, from, false)} />}
          <span className="muted small" role="status">{auto.wrong || (saved ? <>Translated by the agent. <a href={fileHref(twin.path)}>{twin.path.split("/").pop()}</a>{missing > 0 && `. ${missing} turns have no translation`}</> : auto.text ? AUTOMATIC : "")}</span>
        </div>
      )}
      <div className={`call-turns ${now}`}>
        {rows.map(({ line, twin: t }, i) => (
          <div key={i} ref={line.at === minute ? there : undefined} className={`call-turn ${names.indexOf(line.name) === 0 ? "one" : ""} ${line.at === minute ? "at" : ""}`}>
            <div className="call-who"><b>{line.name}</b> <span className="muted small">{line.at}</span></div>
            {now !== "translation" && <p lang={from || undefined}>{line.text}</p>}
            {now !== "original" && <p lang={to} className="call-tr">{t?.text ?? "Not translated"}</p>}
          </div>
        ))}
      </div>
      <WriteWell onAdd={correct} note="It is corrected here, in its translation and in the next calls." />
    </div>
  );
};
