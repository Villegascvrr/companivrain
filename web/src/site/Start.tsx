import { useState, type ReactNode } from "react";
import { EXAMPLE } from "./example";
import { FIGURES, file, LIMITS, NEED, PRIVATE } from "./facts";
import { Go } from "./Go";
import { Monday } from "./Monday";
import { OneCall } from "./OneCall";
import type { Repo } from "./repo";
import rules from "./rules.json";
import { Sale } from "./Sale";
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
  const [at, setAt] = useState(1);
  const [, to, name, text] = SHOTS[at];
  return (
    <section className="s-band look">
      <div className="s-in">
        <div className="s-top">
          <h2>The app is <em>where you look</em></h2>
          <p className="s-lead">In a meeting, to see every deal at once. Or for somebody of the team who does not use Claude Code. You can change anything there too, and it changes in your files.</p>
        </div>
        <div className="look-tabs" role="tablist" aria-label="Pages of the app">
          {SHOTS.map(([id, , n], i) => <button key={id} type="button" role="tab" aria-selected={i === at} aria-controls="look" onClick={() => setAt(i)}>{n}</button>)}
        </div>
        <div id="look" role="tabpanel">
          <a className="look-stage" href={`#/${to}`} aria-label={`Open ${name} in the example`}>
            {SHOTS.map(([id, , n], i) => (
              <picture key={id} hidden={i !== at}>
                <source media="(max-width: 860px)" srcSet={`${import.meta.env.BASE_URL}shots/${id}-phone.png`} width={390} height={560} />
                <img src={`${import.meta.env.BASE_URL}shots/${id}.png`} alt={`The page ${n} of the app`} width={1360} height={850} loading="lazy" />
              </picture>
            ))}
          </a>
          <p className="look-says">{text} <a href={`#/${to}`}>Open it</a></p>
        </div>
      </div>
    </section>
  );
}

const BESIDE: [string, string, string, string, string][] = [
  ["HubSpot, Attio or Pipedrive", "Your CRM. Nothing here writes in it.", "Export the deals that are open, and try with those. In a few weeks choose which one counts, because two places to write the same thing do not last.", "bring/crm-or-spreadsheet", "How to export from each one"],
  ["Notion, Confluence or Coda", "Your pages. It reads them and never changes them.", "It makes a list first, and you choose what is still true. The rest stays there.", "bring/notion-and-wikis", "How to bring the good pages"],
  ["Apollo, Hunter or a list you bought", "Your account there. This does not sell contacts.", "Bring the list as a file, and it says who you have already and who asked you not to write.", "market", "How it looks for companies"],
  ["Gmail or Microsoft 365", "Your mailbox, with your own account.", "It reads who answered, and writes the reply with what it knows. You send it.", "together/mail", "What it can touch"],
];

const Beside = () => (
  <section className="s-band">
    <div className="s-in">
      <div className="s-top">
        <h2>Next to <em>what you have</em></h2>
        <p className="s-lead">You do not have to leave anything to try it. And if you leave this one day, you take the folder: the tables open in any spreadsheet, and the pages are text.</p>
      </div>
      <table className="beside">
        <thead><tr><th scope="col">If you use</th><th scope="col">You keep</th><th scope="col">What you do here</th></tr></thead>
        <tbody>{BESIDE.map(([who, keep, how, to, go]) => <tr key={who}><th scope="row">{who}</th><td data-t="You keep">{keep}</td><td data-t="What you do here">{how} <a href={`#/${to}`}>{go}</a></td></tr>)}</tbody>
      </table>
    </div>
  </section>
);

const Pairs = ({ of }: { of: { name: string; text: ReactNode }[] }) => <dl>{of.map(({ name, text }) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>;
const Limits = () => (
  <section className="s-band s-white limits">
    <div className="s-in">
      <div className="limits-need">
        <h2>What you need</h2>
        <Pairs of={NEED.map(([name, text]) => ({ name, text }))} />
        <p>You do not write code. Claude Code does the steps with you.</p>
      </div>
      <div className="limits-not">
        <h2>What it does not do</h2>
        <Pairs of={LIMITS} />
        <p>For somebody technical: <a href={file("docs/architecture.md")}>how it is built</a>, <a href={file("SECURITY.md")}>what is protected</a> and <a href="#/inside">what happens in one turn</a>.</p>
      </div>
    </div>
  </section>
);

const OURS = "an-id-clash-is-two-rows";
const Ours = () => (
  <section className="s-band s-deep ours" id="who-runs-on-it">
    <div className="s-in">
      <h2>HeavyDeals, a company of two, works on its private version every day</h2>
      <ul className="ours-all">
        {PRIVATE.counted.map(([n, what, more]) => <li key={n}><b>{n}</b>{"\u00a0"}<strong>{what}</strong> <span>{more}</span></li>)}
      </ul>
      <p className="ours-day">Counted on {PRIVATE.day} in that private version, and not in the folder that you download.</p>
      <div className="ours-one">
        <b className="ours-n">{FIGURES.lost}</b>
        <div>
          <h3>rows about our customers went missing, without a warning</h3>
          <p>Two conversations had taken the same number at the same time, and we kept only one of the two. We got all of them back by hand. The rule since then: both stay, and one gets another number. <a href={`#/rules/${OURS}`}>Read it whole</a></p>
          <p>Each time something goes wrong we write the rule and what it cost.</p>
          <Go href="#/rules">{`Read the ${rules.length} rules and their mistakes`}</Go>
        </div>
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
    <OneCall repo={repo} />
    <Team repo={repo} />
    <Sale repo={repo} />
    <Monday repo={repo} />
    <App />
    <Beside />
    <Limits />
    <Ours />
    <Make />
  </>
);
