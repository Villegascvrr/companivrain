import React, { useEffect, useRef, useState } from "react";
import { Check, CircleHelp, Copy, X } from "lucide-react";
import { config } from "../../lib/brain/config";
import { copyText } from "../../lib/screen/copy";
import { useCrm } from "../../lib/crm/crm";
import { type Ask, type Here, pageText, PASTE } from "../../lib/screen/help";
import { companyName } from "../../lib/tables/lookup";
import { hasSite } from "../../lib/brain/site";
import { useRoute } from "../../store";
import { startTour } from "../base/events";

// "?" and "Copy a question", at the top of every page. The texts are in lib/screen/help.ts, by the address of the page.

// What the screen is about, from its address.
const useHere = (): { view: string; here: Here } => {
  const { view, rest } = useRoute();
  const crm = useCrm();
  if (view === "company") return { view, here: { name: crm ? companyName(crm, rest) : undefined } };
  if (view === "campaign") return { view, here: { path: `campaigns/${rest}` } };
  return { view, here: { path: rest || undefined } };
};

// With `held` it has no button of its own: a menu opens it.
type Held = { open: boolean; set: (on: boolean) => void };
const Pop: React.FC<{ label: string; button?: React.ReactNode; className?: string; title?: string; held?: Held; children: (close: () => void) => React.ReactNode }> = ({ label, button, className, title, held, children }) => {
  const [mine, setMine] = useState(false);
  const [open, setOpen] = held ? [held.open, held.set] : [mine, setMine];
  const box = useRef<HTMLSpanElement>(null);
  const { view, rest } = useRoute();
  useEffect(() => setOpen(false), [view, rest]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", out);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", out);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="guide" ref={box}>
      {!held && <button type="button" className={className} aria-expanded={open} aria-haspopup="dialog" aria-label={label} title={title} onClick={() => setOpen(!open)}>{button}</button>}
      {open && (
        <div className="guide-pop" role="dialog" aria-label={label}>
          {children(() => setOpen(false))}
          <button type="button" className="guide-x" aria-label="Close" onClick={() => setOpen(false)}><X size={16} aria-hidden /></button>
        </div>
      )}
    </span>
  );
};

// One question for the agent, with its whole text in sight, because nobody should paste what they have not read.
const AskRow: React.FC<{ a: Ask }> = ({ a }) => {
  const [done, setDone] = useState(false);
  const copy = async () => setDone(await copyText(a.p, `Copied. ${PASTE}`));
  return (
    <div className="ask-row">
      <div className="ask-row-h">
        <b>{a.t}</b>
        <button type="button" className="small" onClick={() => void copy()}>{done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {done ? "Copied" : "Copy"}</button>
      </div>
      <p>{a.p}</p>
    </div>
  );
};
export const WhereToPaste: React.FC = () => (
  <p className="ask-where">
    {PASTE}{" "}
    {config().example ? <>This is the example, so <a href={hasSite ? "#/yours" : "#/app/connect"}>make your own brain</a> first.</> : <a href="#/app/help?s=agent">What is that?</a>}
  </p>
);

// Whether there is something to ask about this page, for the menu that offers it.
export const useAsks = (): Ask[] => {
  const { view, here } = useHere();
  return pageText(view)?.ask?.(here) ?? [];
};

export const AskAgent: React.FC<{ asks?: Ask[]; held?: Held }> = ({ asks, held }) => {
  const own = useAsks();
  const list = asks ?? own;
  if (!list.length) return null;
  return (
    <Pop held={held} label="Copy a question" title="Copy a question about this page, to paste in Claude Code" className="ask-btn" button={<><Copy size={15} strokeWidth={1.75} aria-hidden /> <span className="ask-btn-t">Copy a question</span></>}>
      {() => (
        <>
          <h2>Copy a question for the agent</h2>
          <p className="ask-where">The agent is not in this page. Copy one of these, or say it in your own words.</p>
          <WhereToPaste />
          {list.map((a) => <AskRow key={a.t} a={a} />)}
        </>
      )}
    </Pop>
  );
};

// The same, for one thing: a button that copies it at once. For the places where there is nothing yet.
export const CopyAsk: React.FC<{ t: string; p: string; primary?: boolean }> = ({ t, p, primary }) => (
  <button type="button" className={primary ? "primary" : ""} title={p} onClick={() => void copyText(p, `Copied. ${PASTE}`)}><Copy size={14} aria-hidden /> {t}</button>
);

// One of the questions of a page, for the place that has nothing yet.
export const AskOne: React.FC<{ page: string; n?: number }> = ({ page, n = 0 }) => {
  const { here } = useHere();
  const a = pageText(page)?.ask?.(here)[n];
  return a ? <CopyAsk t="Copy what to ask the agent" p={a.p} /> : null;
};

// On a phone the line under the title is here too, because the head of the page has no room for it.
export const hasHelp = (view: string) => !!pageText(view);
export const PageHelp: React.FC<{ context?: React.ReactNode }> = ({ context }) => {
  const { view } = useRoute();
  const x = pageText(view);
  if (!x) return null;
  return (
    <Pop label={`What is this page? ${x.t}`} title="What is this page?" className="help-btn" button={<CircleHelp size={17} strokeWidth={1.75} aria-hidden />}>
      {(close) => (
        <>
          <h2>{x.t}</h2>
          {context && <p className="help-ctx">{context}</p>}
          <dl className="help-lines">
            <dt>What it is</dt><dd>{x.what}</dd>
            <dt>What you do here</dt><dd>{x.do}</dd>
            <dt>Where it is written</dt><dd>{x.file}</dd>
          </dl>
          <p className="help-more"><a href="#/app/help">What the words mean</a> <button type="button" className="link" onClick={() => { close(); startTour(); }}>Take the tour</button></p>
        </>
      )}
    </Pop>
  );
};
