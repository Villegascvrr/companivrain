import type { CSSProperties } from "react";
import { HOW } from "./Rules";
import rules from "./rules.json";
import { useRound } from "./seen";

const SIX: [string, string][] = [
  ["an-id-clash-is-two-rows", "Two conversations, the same number"],
  ["ask-which-one", "Two customers with the same name"],
  ["nothing-stays-in-the-chat", "Notes that stayed in a chat"],
  ["no-placeholders-in-drafts", "Emails that left with a blank"],
  ["silence-is-a-guess", "The answer was in the mailbox"],
  ["a-gap-is-not-zero", "A missing number that became zero"],
];

/** Some of the rules, each with what went wrong before it was written. It goes round them until somebody chooses. */
export function Mistakes() {
  const { ref, at, running, pick } = useRound<HTMLDivElement>(SIX.length, 7000), one = rules.find((r) => r.id === SIX[at][0])!;
  return (
    <section className="s-band s-white" id="rules">
      <div className="s-in">
        <div className="s-top">
          <h2>{rules.length} rules, <em>and what went wrong before each one</em></h2>
          <p className="s-lead">They happened to us. We wrote what it cost and what we do now, and the rules come in your folder.</p>
        </div>
        <div className="wrong" ref={ref}>
          <div className="screens-list" role="tablist" aria-label="Mistakes" style={{ "--long": "7s" } as CSSProperties}>
            {SIX.map(([id, name], i) => (
              <button key={id} type="button" role="tab" aria-selected={i === at} aria-controls="wrong" onClick={() => pick(i)}>
                <b>{name}</b>
                <i key={`${i === at}`} data-run={(i === at && running) || undefined} />
              </button>
            ))}
          </div>
          <article id="wrong" role="tabpanel" className="wrong-one" key={one.id}>
            <dl>
              <div><dt>What happened</dt><dd>{one.story}</dd></div>
              <div><dt>What it cost</dt><dd>{one.cost}</dd></div>
            </dl>
            <div className="wrong-rule"><h3>The rule now</h3><p>{one.rule}</p><span>{HOW[one.how]}. {one.where}</span></div>
          </article>
        </div>
        <p className="s-more"><a href="#/rules">{`Read the ${rules.length} rules`}</a><a href={`#/rules/${one.id}`}>This one, in its place</a></p>
      </div>
    </section>
  );
}
