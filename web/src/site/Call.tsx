import { useState } from "react";
import sample from "../lib/brain/sampleCall.json";
import { clock } from "../lib/meetings/callsHere";
import type { Repo } from "./repo";
import { Title } from "./Site";
import "./call.css";

const VOICE = ["Solenn, the customer", "Manolo"];
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
// What the call leaves, and the turn that proves each thing.
const FROM = { said: [2, 4, 6], deal: 6, who: 6, ours: 7, theirs: 8 };

// The round that a call makes, with the coop of the example.
const NEXT = "meetings/2027-03-19-coop-de-penfoul-after-the-board.md";
const ROUND = [
  { t: "Before", d: "The agent reads every earlier call with them. The page for the next one has what they said in their words, what we promised, and the questions that stayed open.", see: "A page for Friday", href: `#/app/doc/${NEXT}` },
  { t: "During", d: "The questions stay next to the recording. Tick each one when they answer it, and it keeps the minute.", see: "Record with its questions", href: `#/app/record?meeting=${NEXT}` },
  { t: "After", d: "The notes say what was answered and what was not. Each promise is a follow-up with a day, ours and theirs.", see: "The notes of the last call", href: "#/app/doc/meetings/2027-03-05-coop-de-penfoul-shared-tasting.md" },
  { t: "All together", d: "When did she say that January was put off? Search, and go to the minute. What several customers repeat is proposed for your answers.", see: "Look in what was said", href: "#/app/said?company=C0003&q=january" },
];

/** A call in another language, turn by turn, and what the notes make of it. The same sample that the app has. */
export function Call({ repo }: { repo: Repo }) {
  const [at, setAt] = useState<number | null>(null);
  const stage = (id: string) => repo.config.stages.find((s) => s.id === id)?.name ?? id;
  const named = (t: string) => t.replace("{company}", repo.config.company);
  const { lines, deal, follow_ups } = sample;
  const Proof = ({ n }: { n: number }) => (
    <button type="button" className="call-proof" aria-pressed={at === n} onClick={() => { setAt(at === n ? null : n); document.getElementById(`call-${n}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }}>{clock(lines[n].start)}</button>
  );
  return (
    <>
    <Title a="They speak French." b="Your notes do not have to">Record a call in the app, or bring the recording you have. It becomes text with who said what, on your own computer if you want. The agent puts the translation next to each turn and makes the notes.</Title>
    <section className="s-band s-deep">
      <div className="s-in">
        <div className="s-call">
          <div className="s-call-said" role="region" aria-label="The call, turn by turn" tabIndex={0}>
            {lines.map((l, i) => (
              <div key={l.start} id={`call-${i}`} className={`${l.voice ? "us" : ""} ${at === i ? "on" : ""}`}>
                <span>{VOICE[l.voice]} <time>{clock(l.start)}</time></span>
                <p lang={sample.language}>{named(l.text)}</p>
                <p className="s-call-en">{named(l.en)}</p>
              </div>
            ))}
          </div>
          <div className="s-call-left">
            <h3>The notes, in your language</h3>
            <ul>
              <li>She tasted ours at her neighbour's, and the price did not surprise her. <Proof n={FROM.said[0]} /></li>
              <li>She had none on "dix-neuf soirs" (nineteen evenings) last winter. Twice she found out with the room full. <Proof n={FROM.said[1]} /></li>
              <li>Two a week to begin with, for Saturday. <Proof n={FROM.said[2]} /></li>
            </ul>
            <h3>The deal moves</h3>
            <p className="s-call-move"><span>{repo.config.stages[0].name}</span> <i>to</i> <b>{stage(deal.stage)}</b></p>
            <p>Who decides: {deal.decision_maker}. <Proof n={FROM.who} /></p>
            <h3>Two follow-ups appear</h3>
            <ul>
              <li><b>{day(follow_ups[0].due)}, Manolo.</b> {follow_ups[0].what}. <Proof n={FROM.ours} /></li>
              <li><b>{day(follow_ups[1].due)}, waiting for her.</b> {follow_ups[1].what}. <Proof n={FROM.theirs} /></li>
            </ul>
            <p className="s-call-note">The exact words stay for each price, date and promise. Press a time to see where it comes from.</p>
          </div>
        </div>
        <h3 className="s-round-t">No call starts from nothing</h3>
        <ol className="s-round">
          {ROUND.map((r) => <li key={r.t}><b>{r.t}</b><p>{r.d}</p><a href={r.href}>{r.see}</a></li>)}
        </ol>
        <p className="s-more"><a href="#/app/record">Walk through it in the example, with this same call</a></p>
      </div>
    </section>
    </>
  );
}
