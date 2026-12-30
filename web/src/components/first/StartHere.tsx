import React, { useState } from "react";
import { CircleCheck, Circle } from "lucide-react";
import { config, team } from "../../lib/brain/config";
import type { Crm } from "../../lib/crm/crm";
import { GOALS_PATH } from "../../lib/docs/learnings";
import { useLocal } from "../../lib/screen/local";
import { stepsOf } from "../../lib/brain/startHere";
import { useFile } from "../../lib/screen/useFile";
import { useBrain } from "../../store";
import { openCapture, startTour } from "../base/events";
import { CopyAsk, WhereToPaste } from "./Guide";

// "Start here", on Today, while the brain is young. It goes away when everything is done, or when somebody hides it. Help
// brings it back.

export type StartState = { hidden: boolean; skipped: string[] };
export const START: StartState = { hidden: false, skipped: [] };
export const useStart = () => useLocal<StartState>("start-here", START);

export const StartHere: React.FC<{ crm: Crm }> = ({ crm }) => {
  const { files } = useBrain();
  const goals = useFile(GOALS_PATH);
  const company = useFile("context/company.md");
  const [state, setState] = useStart();
  const [open, setOpen] = useState<string | null>(null);
  if (config().example || state.hidden || goals === undefined || company === undefined) return null;
  const steps = stepsOf({ goals: goals ?? "", company: company ?? "", crm, people: team().length, paths: files.map((f) => f.path) });
  const settled = (id: string, done: boolean) => done || state.skipped.includes(id);
  const left = steps.filter((s) => !settled(s.id, s.done));
  if (!left.length) return null;
  const now = open ?? left[0].id;
  return (
    <section className="start-here" aria-labelledby="start-here-t">
      <div className="sh-head">
        <h2 id="start-here-t">Start here</h2>
        <span className="muted small">{steps.length - left.length} of {steps.length} done</span>
        <span className="sh-more"><button type="button" className="link small" onClick={() => startTour()}>Show me around</button> <button type="button" className="link small" onClick={() => setState({ ...state, hidden: true })} title="Help brings it back">Hide this</button></span>
      </div>
      <ol>
        {steps.map((s) => {
          const done = settled(s.id, s.done);
          const on = s.id === now;
          return (
            <li key={s.id} className={`${done ? "done" : ""} ${on ? "on" : ""}`}>
              {done ? <CircleCheck size={20} strokeWidth={1.75} aria-label="Done" /> : <Circle size={20} strokeWidth={1.75} aria-label="Not done yet" />}
              <div className="sh-body">
                <button type="button" className="sh-t" aria-expanded={on} onClick={() => setOpen(s.id)}>{s.t}</button>
                {on && (
                  <>
                    <p>{s.d}</p>
                    {s.ask && <WhereToPaste />}
                    <div className="sh-do">
                      {s.go?.map((g, i) => {
                        const cls = i === 0 && !done ? "primary" : "";
                        return g.run ? <button key={g.t} type="button" className={cls} onClick={() => openCapture()}>{g.t}</button> : <a key={g.t} className={`btn ${cls}`} href={g.href}>{g.t}</a>;
                      })}
                      {s.ask && <CopyAsk t={s.ask.t} p={s.ask.p} primary={!done} />}
                      {!done && <button type="button" className="link small" onClick={() => { setState({ ...state, skipped: [...state.skipped, s.id] }); setOpen(null); }}>{s.id === "stages" ? "They are fine" : "Skip it"}</button>}
                    </div>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
