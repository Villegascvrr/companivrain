import { useMemo, useState, type ReactNode } from "react";
import { EXPLAINED, KINDS, parseTools, SETTINGS, settingsOf } from "../lib/brain/tools";
import { Copy } from "./Bring";
import { Next } from "./Next";
import type { Repo } from "./repo";
import { CODE } from "./code";
import { Title } from "./Site";
import other from "./elsewhere.json";
import "./tools.css";

// What helps the agent, where it runs and what the settings do. The four examples are what the tools of scripts/tools
// printed on pages and files made for this, so change them only by running the tools again.

type Example = { id: string; title: string; text: string; ask: string; from: ReactNode; to: ReactNode; left: string; right: string; end: string };
const EXAMPLES: Example[] = [
  {
    id: "page", title: "A web page becomes text", ask: "Read this page whole and tell me if we should go.",
    text: "The menu, the cookies and the scripts go. The words, the tables and the links stay, and the agent reads all of it and not a summary.",
    left: "fair.example", right: "What the agent reads",
    from: (
      <div className="t-web">
        <p className="t-noise">Home &nbsp; Tickets &nbsp; Press</p>
        <h4>The food fair is back in May</h4>
        <p>Two days, one hall and <b>86 kitchens</b> from the region. Buyers come in free on the first morning, if they ask before the end of April.</p>
        <table><thead><tr><th>Day</th><th>Who</th><th>Hours</th></tr></thead><tbody><tr><td>7 May</td><td>Buyers</td><td>10 to 14</td></tr><tr><td>7 and 8 May</td><td>Everybody</td><td>14 to 20</td></tr></tbody></table>
        <p>Write to <u>stands@fair.example</u> to take a stand.</p>
        <p className="t-noise">We use cookies. Accept all</p>
      </div>
    ),
    to: <pre>{`# The food fair is back in May

Two days, one hall and **86 kitchens** from the region. Buyers come in free on the first morning, if they ask before the end of April.

| Day | Who | Hours |
| --- | --- | --- |
| 7 May | Buyers | 10 to 14 |
| 7 and 8 May | Everybody | 14 to 20 |

Write to [stands@fair.example](mailto:stands@fair.example) to take a stand.`}</pre>,
    end: "If the page asks for a login, or its robots.txt says no, the tool stops and says so. It has no way around.",
  },
  {
    id: "list", title: "A list becomes rows", ask: "Take the exhibitors of this fair, and tell me which ones we have already.",
    text: "Three pages of a website become one table, and the table is compared with the customers you have. Nothing is added until you say so.",
    left: "Exhibitors, page 1 of 3", right: "Six rows, compared with the CRM",
    from: (
      <ul className="t-stands">
        <li><b>The Old Mill</b><span>Restaurant, 60 covers</span></li>
        <li><b>Hotel Miramar</b><span>Two kitchens</span></li>
        <li className="t-noise">Next page</li>
      </ul>
    ),
    to: (
      <div className="t-scroll"><table className="t-rows">
        <thead><tr><th>company</th><th>website</th><th>What we know</th></tr></thead>
        <tbody>
          <tr><td>The Old Mill</td><td>oldmill.example</td><td>In the CRM, <code>C0001</code></td></tr>
          <tr><td>Hotel Miramar</td><td>hotelmiramar.example</td><td>In the CRM, <code>C0002</code></td></tr>
          <tr className="new"><td>Bar Avenida</td><td></td><td>New</td></tr>
          <tr><td>Casa Pepa</td><td>casapepa.example</td><td>They asked us not to write</td></tr>
          <tr className="new"><td>Green Fork</td><td>greenfork.example</td><td>New</td></tr>
          <tr><td>The old mill</td><td>www.oldmill.example</td><td>Repeated in this list</td></tr>
        </tbody>
      </table></div>
    ),
    end: "It waits between one page and the next. And finding an address is not permission to write to it: a person decides that.",
  },
  {
    id: "document", title: "A PDF becomes text", ask: "What does this quote leave out?",
    text: "Also Word, PowerPoint and Excel. The agent goes to open the file, and a hook tells it to turn it into text first. Read as pictures, a PDF costs more.",
    left: "quote.pdf", right: "What the agent reads",
    from: (
      <div className="t-web">
        <h4>Quote 2027-118</h4>
        <p>For: Ana Ruiz. Valid until 30 April 2027.</p>
        <table><thead><tr><th>Item</th><th>Units</th><th>Price</th></tr></thead><tbody><tr><td>Oak table, 180 cm</td><td>6</td><td>310.00</td></tr><tr><td>Chair, grey</td><td>24</td><td>58.50</td></tr></tbody></table>
        <p>Delivery in three weeks. Assembly is not included.</p>
      </div>
    ),
    to: <pre>{`Quote 2027-118
For: Ana Ruiz. Valid until 30 April 2027.

   Item   Units   Price

Oak table, 180 cm 6   310.00

Chair, grey   24   58.50

Delivery in three weeks. Assembly is not included.`}</pre>,
    end: "It happens on your computer, and the document does not leave it. A scan has no text inside, so it says that and the agent looks at the pages.",
  },
  {
    id: "meaning", title: "An answer written with other words", ask: "What happened when our truck failed?",
    text: "Nobody wrote \"truck\" or \"failed\". The search by words, that is always there, brings two documents that have nothing to do with it. The search by meaning brings the right one.",
    left: "By words", right: "By meaning",
    from: <ul className="t-stands"><li><b>goals.md</b><span>Shares the word "happened"</span></li><li><b>playbooks/onboarding.md</b><span>Shares the word "happened"</span></li></ul>,
    to: <div className="t-note"><b>notes/2027-01-22-van.md</b><p>The cold van stopped on the motorway with nine orders inside. Leo hired another one in forty minutes, from the garage behind the station, for 90 a day. Nothing was thrown away.</p></div>,
    end: "Asked in Spanish, it finds the same note. It is off until you want it: it takes about 430 MB of disk and two seconds more for each message.",
  },
];

function Examples() {
  return (
    <section className="s-band s-white">
      <div className="s-in">
        <div className="s-top">
          <h2>What the agent asks for, <em>and what it gets</em></h2>
          <p className="s-lead">First what there was, and then what the tools really gave back.</p>
        </div>
        <div className="t-examples">
          {EXAMPLES.map((x) => (
            <article key={x.id} className="t-example" id={`tool-${x.id}`}>
              <div className="t-say"><h3>{x.title}</h3><p>{x.text}</p><p className="t-ask"><b>You say</b>{x.ask}</p></div>
              <figure className="paper"><figcaption>{x.left}</figcaption>{x.from}</figure>
              <figure className="paper t-to"><figcaption>{x.right}</figcaption>{x.to}</figure>
              <p className="t-end">{x.end}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Catalogue({ repo }: { repo: Repo }) {
  const tools = parseTools(repo.files["settings/tools.json"] ?? null) ?? [];
  const about: Record<string, string> = { inside: "It is there from the first day, and needs nothing else.", optional: "One command installs each one, outside your folder. Without it, the rest works the same.", recommended: "Made by others. We say what each one is for, and you decide." };
  return (
    <section className="s-band">
      <div className="s-in">
        <div className="s-top">
          <h2>What comes with it, <em>and what does not</em></h2>
          <p className="s-lead">Each tool has an entry that says when to use it, when not, what it costs and what it may never do. Your agent reads it before it chooses.</p>
        </div>
        <div className="t-kinds">
          {KINDS.map((k) => (
            <div key={k.id}>
              <h3>{k.t}</h3><p>{about[k.id]}</p>
              <ul>{tools.filter((t) => t.kind === k.id).map((t) => <li key={t.id}><b>{t.link && k.id === "recommended" ? <a href={t.link}>{t.name}</a> : t.name}</b>{t.cost === "paid" && <i>Paid</i>}<span>{t.for}</span></li>)}</ul>
            </div>
          ))}
        </div>
        <p className="s-more"><a href="#/app/tools">The same list in the app, with the command of each one</a></p>
      </div>
    </section>
  );
}

// ---------- Where it runs ----------

type Day = "normal" | "laptop" | "account";
const DAYS: [Day, string][] = [["normal", "A normal day"], ["laptop", "The laptop is stolen"], ["account", "The account is blocked"]];
const BACK: Record<Day, { title: string; steps: ReactNode[] }> = {
  normal: { title: "Each thing has its place", steps: [
    <>Claude Code opens the folder, on your computer or on a machine in the cloud that is new each time.</>,
    <>What it learns goes to the repository. That is the only copy that counts.</>,
    <>The accounts and the tasks with an hour are yours, and the keys stay where you keep your passwords.</>,
  ] },
  laptop: { title: "How it comes back", steps: [
    <>Clone the repository on the new one. Everything that was saved is there.</>,
    <><code>bash scripts/setup.sh</code> prepares git and installs the optional tools again.</>,
    <><code>python3 scripts/environment.py check</code> says in plain words what is still missing. The keys come from where you keep your passwords, and the old ones are cancelled.</>,
  ] },
  account: { title: "How it comes back", steps: [
    <>The company knows the same as yesterday, because nothing of it was in the account.</>,
    <><code>settings/environment.json</code> has the names of what is gone: each account, each task, each key and each address. Never a value.</>,
    <>You say "use the skill rebuild". The agent goes down the list with you, and you press what only a person can press.</>,
  ] },
};
const PLACES: { id: string; title: string; text: string; lost: Day[]; items: [string, Day[]][] }[] = [
  { id: "runs", title: "Where Claude Code runs", text: "Your computer, the cloud, or both.", lost: [], items: [["Your computer", ["laptop"]], ["The optional tools on it", ["laptop"]], ["The setup of the cloud machine", ["account"]]] },
  { id: "repo", title: "The repository", text: "Plain files with every version, in a private place.", lost: [], items: [["What the company knows", []], ["Hooks, skills, agents and settings", []], ["The list of tools", []], ["The list of what is not here", []]] },
  { id: "account", title: "Your accounts", text: "Each person connects their own.", lost: [], items: [["Mailbox, calendar and files", ["account"]], ["Tasks that run by themselves", ["account"]], ["Keys, in your password manager", []]] },
];

function Where() {
  const [day, setDay] = useState<Day>("normal");
  return (
    <section className="s-band s-white">
      <div className="s-in">
        <div className="s-top">
          <h2>Where it runs, <em>and what you can lose</em></h2>
          <p className="s-lead">The files are safe in git. Some things cannot be there, so there is a list of them. Press a bad day and see.</p>
        </div>
        <div className="t-days" role="group" aria-label="What happens">{DAYS.map(([id, t]) => <button key={id} aria-pressed={day === id} onClick={() => setDay(id)}>{t}</button>)}</div>
        <div className="t-where">
          {PLACES.map((p, i) => (
            <div key={p.id} className="t-place" data-id={p.id}>
              {i > 0 && <span className="t-wire" aria-hidden>{i === 1 ? "reads and saves" : "asks, with your yes"}</span>}
              <h3>{p.title}</h3><p>{p.text}</p>
              <ul>{p.items.map(([t, lost]) => <li key={t} data-lost={lost.includes(day) || undefined}><span>{t}</span>{lost.includes(day) && <b>Lost</b>}</li>)}</ul>
            </div>
          ))}
        </div>
        <div className="t-back" aria-live="polite">
          <h3>{BACK[day].title}</h3>
          <ol>{BACK[day].steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </div>
      </div>
    </section>
  );
}

// ---------- The settings, line by line ----------

function Lines({ repo }: { repo: Repo }) {
  const s = useMemo(() => settingsOf(repo.files[SETTINGS] ?? null, repo.files[EXPLAINED] ?? null), [repo]);
  if (!s) return null;
  // The same script can have several rules. Its reason is said once.
  const rules = s.rules.filter((r, i, all) => i === 0 || all[i - 1].does !== r.does).map((r) => ({ ...r, all: s.rules.filter((x) => x.does === r.does) }));
  return (
    <section className="s-band">
      <div className="s-in">
        <div className="s-top">
          <h2>The settings, <em>line by line</em></h2>
          <p className="s-lead">One file tells Claude Code what to run by itself and what may run without asking you. It is short, and you should know what it says before you trust it.</p>
        </div>
        <div className="t-file">
          <p className="t-name"><a href={`${CODE}/blob/main/${SETTINGS}`}>{SETTINGS}</a></p>
          <h3>Hooks <span>Programs that Claude Code runs at a fixed moment. The agent does not decide if they run.</span></h3>
          {s.hooks.map((h, i) => (
            <div key={i} className="t-line">
              <code><b>{h.event}</b>{h.on && <> on {h.on}</>}<br />{h.file.split("/").pop()}</code>
              <div><p>{h.does}</p><p className="t-why"><b>Without it</b> {h.without}</p></div>
            </div>
          ))}
          <h3>Permissions <span>What runs without asking, what always asks and what Claude may not run. On your computer, everything else asks you first. In the cloud of Anthropic, <a href="https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup">what runs without asking is not read</a>.</span></h3>
          {rules.map((r) => (
            <div key={r.rule} className="t-line">
              <code>{r.list !== "allow" && <b>{r.list === "deny" ? "Never" : "Asks"}</b>}{r.all.map((x) => <span key={x.rule}>{x.short.replace(/^(python3|bash) scripts\//, "")}</span>)}</code>
              <div><p>{r.does} {r.why}</p></div>
            </div>
          ))}
        </div>
        <div className="t-files">
          <div><h3>For everybody</h3><p><code>.claude/settings.json</code> is in the repository. Two people have the same hooks and the same rules.</p></div>
          <div><h3>Only for you</h3><p><code>.claude/settings.local.json</code> stays on your computer. When you answer "Yes, and don't ask again", the rule goes there.</p></div>
          <div><h3>To connect a tool for the team</h3><p><code>.mcp.json</code> has the address of the tool and the name of its key. Claude Code asks each person before it uses it.</p></div>
        </div>
        <p className="s-more">From the documentation of Claude Code: <a href="https://code.claude.com/docs/en/settings">settings</a>, <a href="https://code.claude.com/docs/en/hooks">hooks</a>, <a href="https://code.claude.com/docs/en/permissions">permissions</a>, <a href="https://code.claude.com/docs/en/mcp">MCP</a> and <a href="https://code.claude.com/docs/en/cloud-environments">the cloud</a>.</p>
      </div>
    </section>
  );
}

const CHOOSE = "Read prompts/04-choose-your-tools.md and do what its prompt says. Help me choose at most three tools for what I do every week, and set up the ones I say yes to.";
const START = "What is for today?";
function Elsewhere() {
  return (
    <>
      <Title a="In Codex, Cursor" b="or Antigravity">It is made for Claude Code, and that is what we recommend. If you or a colleague use another tool, the rules, the skills and the hooks are in the same folder.</Title>
      <section className="s-band s-white">
        <div className="s-in">
          <div className="s-top">
            <h2>What works <em>in each one</em></h2>
            <p className="s-lead">We wrote the part of the other three from their documentation. Nobody has opened the brain inside those tools yet. If something fails there, <a href={`${CODE}/issues`}>tell us</a>.</p>
          </div>
          <table className="beside other">
            <thead><tr><td />{other.tools.map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{other.rows.map(([what, ...cells]) => <tr key={what}><th scope="row">{what}</th>{cells.map((c, i) => <td key={i} data-t={other.tools[i]}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="s-band">
        <div className="s-in t-files">
          <div><h3>The Claude Code extension</h3><p>In Cursor, VS Code or another editor that takes it, <a href="https://code.claude.com/docs/en/vs-code">the extension</a> is Claude Code, with the same hooks, settings and permissions. This page is not for you.</p></div>
          <div><h3>To start in another tool</h3><p>Open the folder and trust it. In Codex, write <code>/hooks</code> too, and trust them. Then ask "{START}" If it does not know who you are, the hooks are off.</p></div>
          <div><h3>How an email leaves there</h3><p>If you turned it on, the agent shows you the whole text and a number. You type <code>send 4821</code>, and that email goes, once. If one word changes, it needs another yes. <a href={`${CODE}/blob/main/docs/other-tools.md`}>What is weaker there</a></p></div>
        </div>
      </section>
      <Next title="And what it may do" href="#/tools/settings" go="Where it runs, and settings">What is forbidden here is forbidden in every tool. What asks for a yes here is refused there, and a person does it, except what you turned on to send.</Next>
    </>
  );
}

export function Tools({ repo, at }: { repo: Repo; at: string }) {
  if (at === "elsewhere") return <Elsewhere />;
  if (at === "settings")
    return (
      <>
        <Title a="Where it runs," b="and what it may do">Your agent has to know on which machine it is, what it can lose there, and what it may run without asking you.</Title>
        <Where />
        <Lines repo={repo} />
        <Next title="And what goes wrong" href="#/rules" go="Rules and mistakes">Every rule is there because of a mistake of ours, and each one says what it cost.</Next>
      </>
    );
  return (
    <>
      <Title a="The tools" b="your agent can use">It works better when it can read a website, a PDF or an old note. The four that you see here run on your own computer.</Title>
      <Examples />
      <Catalogue repo={repo} />
      <section className="s-band s-white">
        <div className="s-in t-start">
          <div><h2>Start with one</h2><p className="s-lead">In your own brain, paste this in Claude Code. It asks what you do by hand every week, and proposes three tools at most.</p></div>
          <div className="t-do"><p>{CHOOSE}</p><Copy text={CHOOSE} /></div>
        </div>
      </section>
    </>
  );
}
