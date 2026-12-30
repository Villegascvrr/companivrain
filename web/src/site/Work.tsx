import { About } from "./About";
import { Call } from "./Call";
import { Title } from "./Site";
import { engine } from "./engine";
import { PartRow } from "./Inside";
import { GtmWay } from "./GtmWay";
import { Next, useFiles } from "./Next";
import type { Repo } from "./repo";
import { SKILLS } from "./skills";
import { inWords, isPlain } from "./words";
import { OnePerson, Writing } from "./Writing";

const RUN: [string, string, string][] = [
  ["onboard", "A deal is won", "What was promised becomes a row for each step, with an owner and a day, until the customer is using it."],
  ["incident", "Something breaks", "Who else is affected, what we say today, what we promise and by when. It ends as a lesson with a check."],
  ["renewal", "A year is ending", "What they got, what they complained about and what changes in the price, before the invoice and not after."],
  ["buy", "Parts are running low", "The shelf and the orders against the deals that could close, so nobody promises a date we cannot meet."],
  ["expense", "Somebody pays for something", "A photo of the receipt is enough. Who paid, the exchange rate and what is owed back."],
];

const head = (path: string, key: string) => engine[path]?.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1] ?? "";
const title = (s: string) => (s[0].toUpperCase() + s.slice(1)).replace(/-/g, " ");
/** The entry "Go to market" of the menu, but for "Who to sell to", which is Market.tsx. */
export function Work({ repo, at }: { repo: Repo; at: string }) {
  if (at === "person") return <><OnePerson /><Next title="Try the check with a message of yours" href="#/work/writing" go="The rules for writing">It is read in this page while you type, and it goes nowhere.</Next></>;
  if (at === "writing") return <><Writing /><Next title="See them at work on one person" href="#/work/person" go="One contact, step by step">From a profile of LinkedIn to the answer, in nine days.</Next></>;
  if (at === "calls") return <><Call repo={repo} /><Next title="What a call changes" href="#/watch/call" go="Watch one">The deal, the dates and the page that everybody reads first, in one conversation.</Next></>;
  if (at === "routines") return <Jobs repo={repo} />;
  return <Way />;
}

function Way() {
  const [files, hidden] = useFiles();
  return (
    <div className={hidden}>
      <Title a="From a list" b="to a renewal">Who to sell to, what to say, which deals are real, and who can bring the next one. Agents look, prepare, check and write down. People talk to customers, approve what goes out and decide. An agent here is Claude Code with one job and a page that says how to do it.</Title>
      <GtmWay files={files} />
      <section className="s-band s-white" id="checked">
        <div className="s-in">
          <div className="s-top">
            <h2>What it says, <em>and what checks it</em></h2>
            <p className="s-lead">These are skills. A skill is a page of instructions that the agent opens when the task needs it. The ones where a mistake is expensive end in a script, and not in an opinion.</p>
          </div>
          <dl className="m-checked">{SKILLS.map((k) => <div key={k.id}><dt>{k.name}</dt><dd>{k.says}</dd><dd>{k.checked}</dd></div>)}</dl>
        </div>
      </section>
      <section className="s-band">
        <div className="s-in">
          <h2>After the sale</h2>
          <p className="s-lead">Five more skills, for what comes when they say yes. Open one and read it.</p>
          <div className="s-list">
            {RUN.filter(([id]) => engine[`.claude/skills/${id}/SKILL.md`]).map(([id, when, what]) => <PartRow key={id} part={{ name: when, what, file: `.claude/skills/${id}/SKILL.md` }} />)}
          </div>
        </div>
      </section>
      <Next title="Begin with who you sell to" href="#/market" go="Who to sell to">Change one condition of the butcher and see who moves up and who falls.</Next>
    </div>
  );
}

function Jobs({ repo }: { repo: Repo }) {
  const hour = (cron: string) => cron.split(" ").slice(0, 2).reverse().map((x) => x.split(",")[0].padStart(2, "0")).join(":");
  const routines = [...repo.routines].sort((a, b) => hour(a.cron).localeCompare(hour(b.cron)));
  const agents = Object.keys(engine).filter((p) => p.startsWith(".claude/agents/"));
  const [files, hidden] = useFiles();
  return (
    <div className={hidden}>
      <Title a={`${routines.length} jobs`} b="you can turn on">Claude Code can do a job at an hour while nobody is looking. None of these runs until you ask for it. Each one has to leave something behind. One that says it went well and left nothing is shown as a problem.</Title>
      <section className="s-band s-white">
        <div className="s-in">
          <div className="s-row"><p className="s-made"><About repo={repo} more="These are its hours." /></p>{files}</div>
          <ol className="s-time">
            {routines.map((r) => (
              <li key={r.id}>
                <time>{hour(r.cron)}</time>
                <div>
                  <b>{r.name}</b>
                  <p>{r.when}. It leaves {inWords(r.writes)}.</p>
                  {isPlain(r.stops_when) && <p className="s-soft">It does nothing when: {r.stops_when}</p>}
                  <span className="s-path">{r.writes.join(", ")}</span>
                </div>
              </li>
            ))}
          </ol>
          <p className="s-more"><a href="#/app/routines">See every run in the example, also the ones that failed</a></p>
        </div>
      </section>
      <section className="s-band">
        <div className="s-in">
          <h2>{agents.length} agents with one job each</h2>
          <p className="s-lead">A second pair of eyes only helps if it does not start from your conclusion. Open one to read what it receives, what it hands back, and what it must not do.</p>
          <div className="s-list">{agents.map((file) => <PartRow key={file} part={{ name: title(head(file, "name")), what: head(file, "description"), file }} />)}</div>
        </div>
      </section>
      <Next title="All of this comes in the folder" href="#/yours" go="Make yours">Start with one call and one customer, and leave the rest for later.</Next>
    </div>
  );
}
