import React, { useEffect, useState } from "react";
import { startTour } from "../components/base/events";
import { CopyAsk } from "../components/first/Guide";
import { SECTIONS } from "../components/frame/Shortcuts";
import { START, useStart } from "../components/first/StartHere";
import { tourKept } from "../components/first/Tour";
import { PageHead, Section } from "../components/base/ui";
import { config } from "../lib/brain/config";
import { noAccents } from "../lib/docs/docs";
import { GUIDE_ME, PAGES, PASTE, wordsOf } from "../lib/screen/help";
import { hasSite } from "../lib/brain/site";
import { Info } from "lucide-react";
import { go, useRoute } from "../store";

// What each word and each page means, the shortcuts, and where the agent is. The texts are in lib/screen/help.ts.

const JUMPS = [["words", "Words"], ["pages", "Pages"], ["agent", "The agent"], ["phone", "On your phone"], ["keys", "Shortcuts"]] as const;
// The pages in the order of the sidebar. The ones that open from another page explain themselves there.
const LISTED = ["", "todo", "pipeline", "campaigns", "companies", "people", "contacts", "messages", "routines", "gtm", "numbers", "learnings", "ways", "money", "documents", "meetings", "graph", "changes", "comments", "settings"];

export const Help: React.FC = () => {
  const { params } = useRoute();
  const at = params.get("s");
  const [q, setQ] = useState("");
  const [start, setStart] = useStart();
  const kept = tourKept();
  useEffect(() => {
    if (at) document.getElementById(`help-${at}`)?.scrollIntoView({ block: "start" });
  }, [at]);
  const n = noAccents(q.trim());
  const has = (...texts: string[]) => !n || noAccents(texts.join(" ")).includes(n);
  const words = wordsOf().filter((x) => has(x.w, x.means));
  const pages = LISTED.map((id) => ({ id, ...PAGES[id] })).filter((p) => has(p.t, p.what, p.do));
  return (
    <div className="page wide help-page">
      <PageHead
        title="Help"
        context="What this is, what the words mean and where each thing goes."
        more={[hasSite && { t: "About this project", i: Info, run: () => go("#/") }]}
        actions={<button className="primary" onClick={() => startTour(kept ?? undefined)}>{kept ? "Go on with the tour" : "Take the tour"}</button>}
      />
      <div className="help-idea">
        <p><b>The idea.</b> Your company has a memory made of plain files. You work in Claude Code and the app is where you look. Tell it what happened, or give it a screenshot, an email or a photo, and the CRM moves by itself. You can also change anything here.</p>
        <p><b>The team.</b> What one of you saves reaches the agent of the others with their next message. This page looks every 45 seconds, and when you come back to it.</p>
        <p><b>The habit.</b> When a call ends, tell Claude Code in a sentence, or press <b>Note a call or message</b>. In the morning, open Today. That is enough to begin.</p>
        {config().example && <p><b>What you are looking at.</b> The brain of {config().company}, as an example of one in use. Your own brain starts empty, with your name.</p>}
        {!config().example && (start.hidden || start.skipped.length > 0) && <button className="link small" onClick={() => setStart(START)}>Bring "Start here" back to Today</button>}
      </div>
      <div className="toolbar">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Look for a word" aria-label="Look for a word in the help" />
        <div className="chips">{JUMPS.map(([id, t]) => <button key={id} className="chip" onClick={() => document.getElementById(`help-${id}`)?.scrollIntoView({ block: "start" })}>{t}</button>)}</div>
      </div>
      <Section id="help-words" title="What the words mean">
        <dl className="help-words">{words.map((x) => <div key={x.w}><dt>{x.w}</dt><dd>{x.means}</dd></div>)}</dl>
        {!words.length && <p className="muted small">No word with that.</p>}
      </Section>
      <Section id="help-pages" title="What each page is for">
        <div className="help-pages">{pages.map((p) => <a key={p.id} href={`#/app${p.id ? `/${p.id}` : ""}`}><b>{p.t}</b><span>{p.what}</span></a>)}</div>
        {!pages.length && <p className="muted small">No page with that.</p>}
      </Section>
      <Section id="help-agent" title="Where the agent is">
        <div className="help-agent">
          <p>The agent is <a href="https://claude.com/claude-code" target="_blank" rel="noreferrer">Claude Code</a>, a program that works on a folder of your computer. It is not inside this page. You talk to it there, and what it writes appears here.</p>
          <ol>
            <li>Install Claude Code and sign in.</li>
            <li>Open it on the folder of your brain. If the folder is not on this computer, clone your repository from GitHub first.</li>
            <li>Say what you want in your own words. Or copy a question about a page, in the menu with three dots at its top, and paste it there.</li>
          </ol>
          {config().example ? <p>This is the example, so there is no folder yet. <a href={hasSite ? "#/yours" : "#/app/connect"}>Make your own brain</a> first.</p>
            : <><p>To begin with something, copy this first question. {PASTE}</p><CopyAsk t="Copy the first question" p={GUIDE_ME} /></>}
        </div>
      </Section>
      <Section id="help-phone" title="On your phone">
        <div className="help-agent">
          <p>Add this page to the home screen of your phone. It opens like an app, also with no signal, and what you write waits there until there is.</p>
          <ul>
            <li><b>iPhone.</b> Open this address in Safari, press the button to share and choose <b>Add to Home Screen</b>.</li>
            <li><b>Android.</b> Open it in Chrome, press the three dots and choose <b>Add to Home screen</b> or <b>Install app</b>.</li>
          </ul>
          <p>{config().example ? "With your own brain, the" : "The"} first time you open it from there, connect again and tick <b>Remember it in this browser</b>. If not, it forgets the brain each time you close it, and with no signal there would be nothing to see.</p>
        </div>
      </Section>
      <Section id="help-keys" title="Shortcuts">
        <div className="help-keys">
          {SECTIONS.map((s) => (
            <div key={s.t}>
              <h3>{s.t}</h3>
              {s.rows.map(([k, t]) => <div key={k + t} className="shortcut-row"><span>{t}</span><span className="shortcut-keys">{k.split("  ").map((x, i) => <React.Fragment key={i}>{x === "or" || x === "·" ? <span className="muted"> {x} </span> : <kbd>{x}</kbd>}</React.Fragment>)}</span></div>)}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
};
