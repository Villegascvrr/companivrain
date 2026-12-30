import React, { useEffect, useRef, useState } from "react";
import { Check, CircleDashed, Clock, Copy, Minus, TriangleAlert, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "../../components/base/Toast";
import { Ico } from "../../components/base/ui";
import { team } from "../../lib/brain/config";
import { copyText } from "../../lib/screen/copy";
import type { Crm } from "../../lib/crm/crm";
import { readLocal, writeLocal } from "../../lib/screen/local";
import { useBrain } from "../../store";
import { idHref, idTitle, pathHref } from "./Refs";
import { isThere, leftOf, type Moment, type State, type There } from "./routines";

// The pieces that the page of the routines and its panels share.

export const STATES: Record<State, { t: string; i: LucideIcon; tone: string }> = {
  ok: { t: "Done", i: Check, tone: "ok" },
  nothing: { t: "Nothing to do", i: Minus, tone: "grey" },
  failed: { t: "Failed", i: X, tone: "bad" },
  empty: { t: "Said ok and left nothing", i: TriangleAlert, tone: "amber" },
  missing: { t: "Did not run", i: X, tone: "bad" },
  waiting: { t: "Should be running now", i: Clock, tone: "info" },
  coming: { t: "Still to come", i: CircleDashed, tone: "grey" },
};
export const seen = (m: Moment) => (m.late && m.state !== "failed" ? { t: `${STATES[m.state].t}, late`, i: Clock, tone: "amber" } : STATES[m.state]);
export const span = (minutes: number) =>
  minutes < 60 ? `${minutes} minutes` : minutes < 2880 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min` : `${Math.round(minutes / 1440)} days`;

// What a run left, as links, and in red what is not there.
export const LeftBehind: React.FC<{ left: string; crm: Crm; there: There }> = ({ left, crm, there }) => {
  const { titleFor } = useBrain();
  const items = leftOf(left);
  if (!items.length) return null;
  return (
    <span className="rt-left">
      {items.map((x) => {
        if (x.kind === "text") return <span key={x.text} className="tag">{x.text}</span>;
        if (!isThere(x, there)) return <span key={x.text} className="tag bad" title="It says that it left this, and it is not there">{x.text} is not there</span>;
        const href = x.kind === "id" ? idHref(crm, x.text) : /\.(md|csv)$/.test(x.text) ? pathHref(x.text) : null;
        const text = x.text.endsWith(".md") ? titleFor(x.text) : x.text;
        return href ? <a key={x.text} className="tag rt-ref" href={href} title={x.kind === "id" ? idTitle(crm, x.text) : x.text}>{text}</a> : <span key={x.text} className="tag">{x.text}</span>;
      })}
    </span>
  );
};

export const CopyButton: React.FC<{ text: string; children: React.ReactNode; done?: string; className?: string; onCopied?: () => void }> = ({ text, children, done, className, onCopied }) => (
  <button type="button" className={className} onClick={() => void copyText(text, done).then((ok) => ok && onCopied?.())}><Ico i={Copy} size={14} /> {children}</button>
);

export const PersonPick: React.FC<{ value: string; onChange: (id: string) => void; nobody?: boolean }> = ({ value, onChange, nobody }) => (
  <div className="quick-dates" role="group">
    {team().map((p) => <button key={p.id} type="button" className={value === p.id ? "on" : ""} aria-pressed={value === p.id} onClick={() => onChange(p.id)}>{p.name}</button>)}
    {nobody && <button type="button" className={!value ? "on" : ""} aria-pressed={!value} onClick={() => onChange("")}>Nobody yet</button>}
  </div>
);

// What is being written, kept in this browser until it is saved. Escape, Back or a click outside lose nothing.
type Kept<T> = { v: T; from: string };
export const useDraft = <T,>(key: string, initial: T) => {
  const from = JSON.stringify(initial);
  const name = `routine-draft-${key}`;
  const [kept] = useState(() => readLocal<Kept<T> | null>(name, null));
  const [v, setV] = useState<T>(kept?.v ?? initial);
  const [back, setBack] = useState(!!kept);
  const now = useRef({ v, saved: false });
  now.current.v = v;
  const changed = () => !now.current.saved && JSON.stringify(now.current.v) !== from;
  const set = (next: T) => {
    setV(next);
    now.current.v = next;
    writeLocal(name, JSON.stringify(next) === from ? null : { v: next, from: kept?.from ?? from });
  };
  // The screen can close by itself while it is being saved, and then there is nothing to say about a draft.
  const save = async (work: () => Promise<boolean>) => {
    now.current.saved = true;
    const done = await work();
    if (done) writeLocal(name, null);
    else now.current.saved = false;
    return done;
  };
  useEffect(() => () => {
    if (changed()) toast("What you wrote is kept in this browser. Open it again to go on.");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const startAgain = () => {
    writeLocal(name, null);
    setV(initial);
    setBack(false);
  };
  // Shown on top of the form when it opens with something from before.
  const notice = back ? (
    <div className="notice rt-back">
      <span>What you wrote before is back.{kept!.from !== from && " Since then this has changed, so read it again before you save."}</span>
      <button type="button" className="link" onClick={startAgain}>Start again</button>
    </div>
  ) : null;
  return { v, set, save, notice };
};
