import React, { useState } from "react";
import { ArrowLeft, ChevronDown, X } from "lucide-react";
import { config, member, memberName } from "../../lib/brain/config";
import { useLocal } from "../../lib/screen/local";
import { whatStays } from "../../lib/github/session";
import { hasSite } from "../../lib/brain/site";
import { useNarrow } from "../../lib/screen/useNarrow";
import { useBrain, useRoute } from "../../store";
import { startTour } from "../base/events";

// Whoever opens the example does not know what they are looking at. This says it in one line: whose brain it is, who they
// are in it, and that they can touch anything. On a computer it can be closed.
// On a phone it is one line that stays, and a tap opens the rest.

const FULL = ["graph", "meeting", "queue"]; // Screens that use the whole height.

export const ExampleBand: React.FC = () => {
  const { me, sha, session } = useBrain();
  const { view } = useRoute();
  const narrow = useNarrow();
  const [closed, setClosed] = useLocal("example-band-closed", false);
  const [open, setOpen] = useState(false);
  if (!sha || !config().example || (closed && !narrow) || FULL.includes(view)) return null;
  const role = member(me)?.role?.split(",")[0].toLowerCase();
  const who = <>You are looking as {memberName(me)}{role ? `, the ${role}` : ""}.</>;
  const free = whatStays(session);
  const tour = <button type="button" onClick={() => { setOpen(false); startTour(); }}>Show me around</button>;
  const yours = <a className="btn ex-yours" href={hasSite ? "#/yours" : "#/app/connect"}>Make yours</a>;
  if (narrow)
    return (
      <aside className="ex-band ex-phone" aria-label="Whose brain this is">
        {hasSite && <a className="ex-back" href="#/" aria-label="Back to the website"><ArrowLeft size={16} aria-hidden /></a>}
        <button type="button" className="ex-line" aria-expanded={open} onClick={() => setOpen(!open)}><b>{config().company}</b> <span>as {memberName(me)}</span> <ChevronDown size={16} aria-hidden style={open ? { transform: "rotate(180deg)" } : undefined} /></button>
        {open && <div className="ex-more"><p>{config().what.replace(/\.?$/, ".")} {config().example_note} {who} {free}</p><div className="ex-do">{yours}{tour}</div></div>}
      </aside>
    );
  return (
    <aside className="ex-band" aria-label="Whose brain this is">
      <p><b>{config().company}.</b> {who} {free}</p>
      <span className="ex-do">{tour}{yours}<button type="button" className="ex-x" aria-label="Close" onClick={() => setClosed(true)}><X size={16} aria-hidden /></button></span>
    </aside>
  );
};
