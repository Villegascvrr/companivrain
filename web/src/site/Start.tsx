import { useState, type ReactNode } from "react";
import { Day } from "./Day";
import { EXAMPLE } from "./example";
import { FIGURES, file, LIMITS, NEED, PRIVATE } from "./facts";
import { Go } from "./Go";
import type { Repo } from "./repo";
import rules from "./rules.json";
import { Sale } from "./Sale";
import { useRound } from "./seen";
import { Sources } from "./Sources";
import { Team } from "./Team";
import "./front.css";

const SHOTS: [string, string, string, string][] = [
  ["today", "app", "Today", "What is late, what is for today, and the messages waiting for your yes."],
  ["pipeline", "app/pipeline", "Pipeline", "Who has to move in each deal, and what is missing to go on."],
  ["company", `app/company/${EXAMPLE.customer}`, "A customer", "Calls, visits, prices and promises in one line of time."],
  ["graph", "app/graph", "Graph", "Everything joined to everything it is about."],
  ["campaign", "app/campaigns", "Campaigns", "Who to write to, why, and what they answered."],
  ["routines", "app/routines", "Routines", "What ran, what it left behind, and what failed."],
];

function App() {
  const { ref, at, pick, running } = useRound<HTMLDivElement>(SHOTS.length, 5200);
  return (
    <section className="s-band">
      <div className="s-in">
        <div className="s-top">
          <h2>The app is <em>where you look</em></h2>
          <p className="s-lead">To see every deal at once, or for somebody of the team who does not use Claude Code. You can change anything there too, and it changes in your files.</p>
        </div>
        <div className="screens" ref={ref}>
          <div className="screens-list" role="tablist" aria-label="Pages of the app">
            {SHOTS.map(([id, , name, text], i) => (
              <button key={id} type="button" role="tab" aria-selected={i === at} aria-controls="screen" onClick={() => pick(i)}>
                <b>{name}</b>
                <span>{text}</span>
                <i key={`${i === at}`} data-run={(i === at && running) || undefined} />
              </button>
            ))}
          </div>
          <a id="screen" role="tabpanel" className="screens-stage" href={`#/${SHOTS[at][1]}`} aria-label={`Open ${SHOTS[at][2]} in the example`}>
            {SHOTS.map(([id, , name], i) => (
              <picture key={id}>
                <source media="(max-width: 860px)" srcSet={`${import.meta.env.BASE_URL}shots/${id}-phone.png`} width={390} height={560} />
                <img data-on={i === at || undefined} src={`${import.meta.env.BASE_URL}shots/${id}.png`} alt={i === at ? `The page ${name} of the app` : ""} width={1360} height={850} loading="lazy" />
              </picture>
            ))}
          </a>
        </div>
      </div>
    </section>
  );
}

const Pairs = ({ of }: { of: { name: string; text: ReactNode }[] }) => <dl>{of.map(({ name, text }) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>;
const Limits = () => (
  <section className="s-band limits">
    <div className="s-in">
      <div className="s-top">
        <h2>What you need</h2>
        <p className="s-lead">You do not write code. Claude Code does the steps with you.</p>
      </div>
      <Pairs of={NEED.map(([name, text]) => ({ name, text }))} />
      <details>
        <summary>What it does not do, in {LIMITS.length} points</summary>
        <Pairs of={LIMITS} />
        <p>For somebody technical: <a href={file("docs/architecture.md")}>how it is built</a>, <a href={file("SECURITY.md")}>what is protected</a> and <a href="#/inside">what happens in one turn</a>.</p>
      </details>
    </div>
  </section>
);

const OURS = "an-id-clash-is-two-rows";
const Ours = () => (
  <section className="s-band s-white ours" id="who-runs-on-it">
    <div className="s-in">
      <div className="s-top">
        <h2>HeavyDeals works on <em>its private version every day</em></h2>
        <p className="s-lead">We are a company of two. Counted on {PRIVATE.day} in that private version, and not in the folder that you download.</p>
      </div>
      <dl className="ours-all">
        {PRIVATE.counted.map(([n, what, more]) => <div key={n}><dt>{n}</dt><dd><b>{what.replace(/,$/, "")}</b> {more}</dd></div>)}
      </dl>
      <div className="ours-one">
        <b>{FIGURES.lost}</b>
        <div>
          <h3>rows about our customers went missing, without a warning</h3>
          <p>Two conversations had taken the same number at the same time, and we kept only one of the two. Each time something goes wrong we write the rule and what it cost. <a href={`#/rules/${OURS}`}>Read this one</a></p>
        </div>
        <Go href="#/rules">{`Read the ${rules.length} rules`}</Go>
      </div>
    </div>
  </section>
);

function Make() {
  const [name, setName] = useState("");
  return (
    <section className="s-band make">
      <div className="s-in">
        <h2>Make one for {name.trim() || "your company"}</h2>
        <form onSubmit={(e) => (e.preventDefault(), (location.hash = `/yours/${encodeURIComponent(name.trim())}`))}>
          <label><span>Company</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" maxLength={40} placeholder="Its name" /></label>
          <Go>Continue</Go>
        </form>
        <p>One short form more and you download it, with the steps to start. It is made in this page, and nothing you type leaves your browser.</p>
      </div>
    </section>
  );
}

/** The front page, after its story. */
export const Start = ({ repo }: { repo: Repo }) => (
  <>
    <Team repo={repo} />
    <App />
    <Sale repo={repo} />
    <Day repo={repo} />
    <Sources />
    <Limits />
    <Ours />
    <Make />
  </>
);
