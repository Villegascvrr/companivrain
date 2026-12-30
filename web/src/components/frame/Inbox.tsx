import React, { useEffect, useMemo, useState } from "react";
import { Ellipsis } from "lucide-react";
import type { Crm } from "../../lib/crm/crm";
import { addDays, nextMonday, today } from "../../lib/text/dates";
import { type Aside, isShown, pruneAside, type Suggestion, suggestionsOf, useAside } from "../../lib/crm/suggestions";
import { companyHref, go } from "../../store";
import { CommentForm } from "../docs/CommentOn";
import { dayText } from "../base/DateText";
import { openCapture } from "../base/events";
import { MenuButton } from "../base/Menu";
import { toast } from "../base/Toast";
import { Ico } from "../base/ui";
import { useRun } from "../base/useRun";

// What asks for something, with its reason. It empties by solving things, because a suggestion goes away on its own when
// what caused it does, or by leaving them for later, or discarding them.

const FEW = 5;

export const Inbox: React.FC<{ crm: Crm; person: string }> = ({ crm, person }) => {
  const day = today();
  const run = useRun();
  const all = useMemo(() => suggestionsOf(crm, person, day), [crm, person, day]);
  const [aside, setAside] = useAside(person);
  const [every, setEvery] = useState(false);
  const [wrong, setWrong] = useState("");
  const [showAside, setShowAside] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => pruneAside(person, all.map((s) => s.key)), [person, all]);
  if (!all.length) return null;
  const shown = all.filter((s) => isShown(s, aside, day));
  const away = all.filter((s) => !isShown(s, aside, day));

  const put = (key: string, v: Aside[string] | null, msg: string) => {
    const { [key]: _, ...rest } = aside;
    setAside(v ? { ...rest, [key]: v } : rest);
    toast(msg, v ? () => setAside(aside) : undefined);
  };
  const fix = (s: Suggestion, f: NonNullable<Suggestion["fixes"]>[number]) => {
    setBusy(s.key);
    void run(f.ops, "Corrected in the brain", f.undo, true).then(() => setBusy(null));
  };
  const act = (s: Suggestion) => (s.action.capture ? openCapture(s.action.capture) : s.action.href && go(s.action.href));

  return (
    <section className="card inbox">
      <h2>To resolve <span className="count">{shown.length}</span></h2>
      <div className="muted small">Each one goes away by itself when it is done.</div>
      {shown.length === 0 && <div className="muted inbox-empty">Nothing to resolve.</div>}
      {(every ? shown : shown.slice(0, FEW)).map((s) => {
        const [first, ...others] = [...(s.fixes ?? []).map((f) => ({ t: f.t, run: () => fix(s, f) })), { t: s.action.t, run: () => act(s) }];
        const put2 = (v: Aside[string], msg: string) => () => put(s.key, v, msg);
        const later = (t: string, d: string) => ({ t, run: put2({ until: d }, `Back on ${dayText(d)}`) });
        return (
          <div key={s.key} className={`sug sug-${s.kind}`}>
            <div className="sug-body">
              <div className="sug-t">{s.company_id ? <a href={companyHref(s.company_id)}>{s.title}</a> : s.title}</div>
              <div className="muted small sug-m">{s.why}</div>
            </div>
            <div className="sug-do">
              <button className="small" disabled={busy === s.key} onClick={first.run}>{first.t}</button>
              <MenuButton label={`More for: ${s.title}`} className="page-more small" side="right" items={() => [
                ...others,
                ...(others.length ? ["-" as const] : []),
                later("Tomorrow", addDays(day, 1)), later("On Monday", nextMonday(day)), later("In a week", addDays(day, 7)),
                "-",
                ...(s.about ? [{ t: "Something here is wrong", run: () => setWrong(s.key) }] : []),
                { t: "Leave it, I know", run: put2({ discarded: true }, "It comes back only if something new happens") },
              ]}><Ico i={Ellipsis} /></MenuButton>
            </div>
            {wrong === s.key && s.about && <CommentForm where={s.about} placeholder="What is wrong, and how it should be" onClose={() => setWrong("")} />}
          </div>
        );
      })}
      {shown.length > FEW && <button className="link small" onClick={() => setEvery(!every)}>{every ? "Show fewer" : `See all ${shown.length}`}</button>}
      {away.length > 0 && <button className="link small" onClick={() => setShowAside(!showAside)}>{showAside ? "Hide the ones you left" : `${away.length} left for later`}</button>}
      {showAside && away.map((s) => (
        <div key={s.key} className="sug set-aside">
          <div className="sug-body">
            <div className="sug-t muted">{s.title}</div>
            <div className="muted small">{aside[s.key]?.discarded ? "You left it" : `Back on ${dayText(aside[s.key]?.until ?? "")}`} · <button className="link small" onClick={() => put(s.key, null, "Back in the list")}>Bring it back</button></div>
          </div>
        </div>
      ))}
    </section>
  );
};
