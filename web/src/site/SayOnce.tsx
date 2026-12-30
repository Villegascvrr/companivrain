import { useEffect, useState } from "react";
import { EXAMPLE } from "./example";
import type { Repo } from "./repo";
import { calm, useSeen } from "./seen";
import { sessions } from "./sessions";

const { call: CALL } = EXAMPLE;
const TOLD = sessions[0].steps.find((s) => s.k === "user")!, SAID = TOLD.text!;

/** What Manolo tells after a call, and the page of that customer while the agent writes it. */
export function SayOnce({ repo }: { repo: Repo }) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.35);
  const [letters, setLetters] = useState(calm() ? SAID.length : 0);
  const [step, setStep] = useState(calm() ? 99 : 0);
  const company = repo.companies.find((c) => c.company_id === CALL.company)!;
  const typed = letters >= SAID.length, reads = Math.min(step, CALL.reads.length), writes = step - CALL.reads.length;
  useEffect(() => {
    if (!seen || step > CALL.reads.length + CALL.page.length) return;
    const t = typed ? setTimeout(() => setStep(step + 1), step < CALL.reads.length ? 380 : 800) : setTimeout(() => setLetters(letters + 4), 24);
    return () => clearTimeout(t);
  }, [seen, letters, step, typed]);
  return (
    <section className="s-band">
      <div className="s-in">
        <div className="s-top">
          <h2>Say it once, <em>and it goes where it belongs</em></h2>
          <p className="s-lead">You tell it what happened, as you would tell a colleague. It reads what it needs and changes the page of the customer.</p>
        </div>
        <div className="once" ref={ref}>
          <div className="once-told">
            <blockquote><b>{TOLD.who}, in Claude Code</b><p>{SAID.slice(0, letters)}<span className="rest">{SAID.slice(letters)}</span></p></blockquote>
            <h3>It reads first</h3>
            <ul>{CALL.reads.map(([t], i) => <li key={t} data-on={i < reads || undefined}>{t}</li>)}</ul>
          </div>
          <div className="once-page">
            <h3>{company.name}<span>{[company.region, company.country].filter(Boolean).join(", ")}</span></h3>
            <dl>
              {CALL.page.map(([name, was, now], i) => (
                <div key={name} data-on={i < writes || undefined}>
                  <dt>{name}</dt>
                  <dd><span className="was">{was}</span><span className="now">{now}</span></dd>
                </div>
              ))}
            </dl>
            <p className="once-warn" data-on={writes > CALL.page.length || undefined}><b>It also says what he did not ask.</b> {CALL.warnings[0].name} {CALL.warnings[0].text} <a href="#/watch/call">See the whole conversation</a></p>
          </div>
        </div>
      </div>
    </section>
  );
}
