// "Who to sell to": one condition that anybody can change and who moves with it, and the way from an empty folder to a
// list that can be written to. What the scripts say comes from web/tools/market.py.
import { useMemo, useState, type ReactNode } from "react";
import { KINDS, MARKET, readMarket, sureText, World, type Judged, type Kind, type Market } from "../lib/gtm/market";
import { parseTable } from "../lib/tables/csvRows";
import type { Row } from "../lib/tables/csv";
import { About } from "./About";
import market from "./market.json";
import { Next } from "./Next";
import type { Repo } from "./repo";
import { CODE } from "./code";
import { Title } from "./Site";
import "./writing.css";
import "./who.css";

// ---------- Change a condition ----------

type Choice = Kind | "off";
const CHOICES: [Choice, string][] = [["must", "Must"], ["adds", "Helps"], ["off", "Not used"]];
const OUT: [Choice, string][] = [["out", "Rules it out"], ["off", "Not used"]];
const STATE = { yes: "Yes", no: "No", unknown: "Nobody has asked" };
const rows = (repo: Repo, path: string) => (parseTable(repo.files[path] ?? "").data as Row[]);
const dated = (date: string) => new Date(`${date}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
const proof = (x: Judged) => {
  if (x.state === "unknown") return x.proof.length > 1 || x.why.startsWith("two") ? "Two sources disagree" : `Ask: ${x.ask}`;
  const f = x.proof[0];
  return f ? `${f.value === x.state ? "" : `${f.value}, `}${sureText({ ...f, source: f.source.replace(/^I\d+$/, ""), date: "" })}${f.date ? `, ${dated(f.date)}` : ""}` : "";
};

function Change({ repo }: { repo: Repo }) {
  const base = useMemo(() => {
    const tables = { companies: rows(repo, "crm/companies.csv"), people: rows(repo, "crm/people.csv"), deals: rows(repo, "crm/deals.csv"), interactions: rows(repo, "crm/interactions.csv"), facts: rows(repo, "crm/facts.csv"), never: rows(repo, "crm/do-not-contact.csv") };
    const file = readMarket(repo.files[MARKET]);
    return file && { file, tables, was: new World(file, tables, repo.config.today ?? "") };
  }, [repo]);
  const [set, setSet] = useState<Record<string, Choice>>({});
  const [open, setOpen] = useState("");
  const [last, setLast] = useState("");
  const now = useMemo(() => {
    if (!base) return null;
    const criteria = base.file.criteria.filter((c) => set[c.id] !== "off").map((c) => ({ ...c, kind: (set[c.id] as Kind) ?? c.kind }));
    return new World({ ...base.file, criteria } as Market, base.tables, base.was.day);
  }, [base, set]);
  if (!base || !now) return null;
  const { was, file } = base;
  const all = now.companies.filter((c) => was.tier(c));
  const moved = all.filter((c) => was.tier(c) !== now.tier(c));
  const chosen = all.find((c) => c.company_id === open);
  const shown = file.criteria.filter((c) => c.kind !== "adds");
  const none = !now.market.criteria.some((c) => c.kind === "must");
  return (
    <section className="s-band s-white" id="change">
      <div className="s-in">
        <div className="s-top">
          <h2>Change one condition and see who moves</h2>
          <p className="s-lead">These are the {all.length} places of the example that buy or could buy, and what the butcher asks of a good customer. Everybody who sells has a page like this one. Here the page decides who gets the next hour of work.</p>
        </div>
        <div className="m-desk">
          <div>
            <ul className="m-asks">
              {shown.map((c) => {
                const value = set[c.id] ?? c.kind;
                return (
                  <li key={c.id}>
                    <b>{c.name}</b><p>{c.means}.</p>
                    <div className="m-ways" role="group" aria-label={`${c.name}. ${KINDS[c.kind]}`}>
                      {(c.kind === "out" ? OUT : CHOICES).map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => (setSet((s) => ({ ...s, [c.id]: id })), setLast(c.id))}>{name}</button>)}
                    </div>
                    {last === c.id && <p className="m-here" role="status">{moved.length ? moved.map((m) => `${m.name} ${was.tier(m)} to ${now.tier(m)}`).join(", ") : "Everybody is where they were"}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="m-tiers">
            <p className="m-verdict" role="status">
              {none ? <><b>With nothing that must be true, nobody can be first</b> Leave one at least.</> : moved.length ? <><b>{moved.length} {moved.length === 1 ? "of them changes" : "of them change"} place</b> The brain says who and why, and asks before it keeps the change.</> : <><b>This is the profile today</b> Touch a condition, or a name to see its proof.</>}
              {Object.keys(set).length > 0 && <button type="button" onClick={() => setSet({})}>Put it back</button>}
            </p>
            {now.levels.slice(0, 3).map((t, i) => {
              const here = all.filter((c) => now.tier(c) === t);
              return (
                <div key={t} className="m-tier">
                  <h3>{t} <span>{["All of it is proved. One by one, this week", "Something is still to ask. One question", "It does not fit. We answer if they write"][i]}</span> <i>{here.length}</i></h3>
                  <div>{here.map((c) => <button key={c.company_id} type="button" aria-pressed={open === c.company_id} data-moved={was.tier(c) !== t || undefined} onClick={() => setOpen(open === c.company_id ? "" : c.company_id)}>{c.name}{was.tier(c) !== t && <small>was {was.tier(c)}</small>}</button>)}</div>
                  {chosen && here.includes(chosen) && (
                    <div className="paper m-proof">
                      <b>{chosen.name}, {now.tier(chosen)}</b>
                      <dl>{now.judge(chosen).filter((x) => x.kind !== "adds" || x.state === "yes").map((x) => <div key={x.id} data-state={x.state}><dt>{x.name}</dt><dd><b>{STATE[x.state]}.</b> {proof(x).replace(/^\w/, (l) => l.toUpperCase())}</dd></div>)}</dl>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <p className="w-more">What nobody has asked counts as not known, and never as a no. That is why most of a list starts in B, with the question that would move it.</p>
      </div>
    </section>
  );
}

// ---------- The way ----------

const out = market.out;
type Key = keyof typeof out;
const only = (key: Key, ...like: RegExp[]) => out[key].split("\n").filter((l) => like.some((r) => r.test(l))).map((l) => l.trim()).join("\n");
const Said = ({ children, all }: { children: string; all?: Key }) => (
  <div className="w-said"><pre>{children}</pre>{all && out[all] !== children && <details><summary>Everything it said</summary><pre>{out[all]}</pre></details>}</div>
);
/** The first part of what `segments` said, as a table that a phone can show. */
function Divided() {
  const part = out.segments.split("\n\n")[0].split("\n").slice(1).map((l) => {
    const m = l.trim().match(/^(.+?)\s{2,}(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
    return m && [m[1], m[2].replace("~", "about "), m[3], m[6], m[8]];
  }).filter((x) => !!x);
  return (
    <div className="w-said">
      <table className="m-table">
        <thead><tr><th>What they are</th><th>There are</th><th>We have</th><th>Answered</th><th>Buy</th></tr></thead>
        <tbody>{part.map((r) => <tr key={r[0]}>{r.map((x, i) => (i ? <td key={i}>{x}</td> : <th key={i}>{x}</th>))}</tr>)}</tbody>
      </table>
      <pre>{only("segments", /^In no segment/, /^Count again/, /^In two that/)}</pre>
      <details><summary>Everything it said</summary><pre>{out.segments}</pre></details>
    </div>
  );
}

type Step = { day: string; name: string; text: ReactNode; rule: [string, ReactNode]; see: ReactNode };
const FIRST: Step[] = [
  { day: "Nine in the morning", name: "There is nothing yet", text: "Manolo says in his words who buys from him today. The agent makes three conditions of it, and each one can be proved with a yes or a no.",
    rule: ["Three customers are enough to start", "If there are none yet, three that you would like to have. It is written down as a belief until sales prove it."],
    see: <><Said>{out.empty}</Said><Said all="profile">{only("profile", /^WHO/, /has to be true/, /rules it out/)}</Said></> },
  { day: "Half past nine", name: "How many are there?", text: "He has two free lists of the county, the guild of restaurants and the names of a chefs' evening. The brain compares them.",
    rule: ["Two lists say how many nobody has seen", <>If they share most of the names, few are left to find. If they share almost none, nearly everything is still out there. Biologists count animals like this, and the formula is <a href="https://en.wikipedia.org/wiki/Mark_and_recapture#Chapman_estimator">Chapman's</a>.</>],
    see: <Said>{out.count}</Said> },
  { day: "Ten minutes later", name: "Both lists go in", text: "The second one calls the first restaurant Slate Room Ltd, and writes Fennel & Ash with another sign. They are here already, and only what is new goes in.",
    rule: ["One company, one row", "The names, the short names and the website are compared before anything is added. If two could be the same and it is not clear, a person decides."],
    see: <><Said all="import">{only("import", /Slate Room/, /Hotel Marisma/, /^Written/)}</Said><Said>{out.again}</Said></> },
  { day: "Before lunch", name: "What is worth finding out", text: "Each row says what is missing and where to look for it first. The agent does it in small groups and can stop at any moment.",
    rule: ["Free first, and stop when it is found", "Our own notes, their website, an open register. A service that costs money comes last, with a limit for the month, and only if you turn it on."],
    see: <Said>{out.plan}</Said> },
  { day: "One o'clock", name: "The call that changes the place", text: <>Nora, of The Slate Room, says on the phone: "{market.call}" It was a B with a question. Now it is an A.</>,
    rule: ["Each answer keeps where it came from", "Who said it, the day, and if they told us, we saw it, or somebody else said so. You decide how long each one is good for, and then it is asked again."],
    see: <><Said all="before">{only("before", /^C0001/, /PENDING/, /Ask:/)}</Said><Said all="fit">{only("fit", /^C0001/, /YES/, /With A/)}</Said></> },
  { day: "Three o'clock", name: "Two people say the opposite", text: "A driver told Tom that The Low Door runs out. The chef says that they never do. The brain keeps both and counts neither until somebody decides.",
    rule: ["It never chooses in silence", "What a customer said weighs more than what we heard, and something weaker never writes over it. When they disagree, you see both."],
    see: <Said>{out.conflicts}</Said> },
  { day: "Four o'clock", name: "An address that nobody published", text: "The website of The Quiet Oar has two addresses made in the same way. The address of the manager is not there.",
    rule: ["A guess is called a guess", "Nobody gets a message to try if it arrives, and no mail server is asked. The campaign stops there until a person says yes."],
    see: <Said>{out.email}</Said> },
  { day: "Half past four", name: "One of them asks to be forgotten", text: "Their name goes from the tables and the pages. The week after, another list brings the same person.",
    rule: ["Out means out", "A mark stays that nobody can read a name from. It is what stops the next list. The old versions of the folder still have the name, and it tells you."],
    see: <><Said all="forget">{only("forget", /^-/, /^Done/)}</Said><Said>{out.back}</Said></> },
  { day: "Five o'clock", name: "Who can get a message", text: "The segment goes to a campaign. It says who can be written to and, for each of the others, why they cannot.",
    rule: ["The list is ready when this is empty", "Each person still needs a reason of their own, and the yes of somebody to the exact text."],
    see: <Said>{out.find.replace(/\. $/m, "")}</Said> },
];
const LATER: Step[] = [
  { day: "Who bought", name: "Does the profile tell the truth?", text: "The brain puts the customers who bought next to the ones who did not. Here it says that seven stories are too few, and that one customer who pays every month is somebody that the profile would send away.",
    rule: ["Too few is an answer", "Under twenty on each side it draws no conclusion. The twenty are our choice. Until then you get the cases to read, one by one."],
    see: <Said all="learn">{only("learn", /^Bought/, /^TOO FEW/, /^\s+(bought|lost)/, /rules it out/)}</Said> },
  { day: "The parts of the market", name: "Where are we, and where have we never been?", text: "A segment is a rule, so it fills itself when a company comes in. Next to it, how many there are, with the list they were counted from.",
    rule: ["Nobody hides", "A company in no segment, or in two that cannot both be true, is on the page until somebody looks at it."],
    see: <Divided /> },
  { day: "Where to look", name: "Which places gave good customers", text: "Every search is written down with what it gave and the minutes it took, also when it gave nothing.",
    rule: ["A dead end is worth writing down", "Without it, somebody spends the same afternoon there in three months."],
    see: <Said all="where">{only("where", /H0009|H0001|H0007/, /NOT TRIED/, /DEAD ENDS/)}</Said> },
  { day: "Why now", name: "What happened to them this week", text: "A new grill, a bad weekend, a message to us. Each one has a last day to act and something to say.",
    rule: ["A reason gets old", "Two days to act on a bad weekend, a month for a new kitchen. You decide each one, and an old reason is not used in a message."],
    see: <Said all="signals">{only("signals", /Killacreggan|other|somewhere else/)}</Said> },
  { day: "The people", name: "Deals that hang on one person", text: "It knows which roles a sale needs here, who has talked to us, and who is missing.",
    rule: ["Two people, before the quote", "If the only one who talks to us goes on holiday, the deal goes too. Asking who cooks it costs nothing."],
    see: <Said all="people">{only("people", /C0001|C0004|C0010|C0002/, /in all|missing\.$/)}</Said> },
];
const Way = ({ steps }: { steps: Step[] }) => (
  <ol>
    {steps.map((s) => (
      <li key={s.name}>
        <div className="w-step"><span>{s.day}</span><h3>{s.name}</h3><p>{s.text}</p><div className="w-rule"><b>{s.rule[0]}</b><p>{s.rule[1]}</p></div></div>
        <div className="w-see">{s.see}</div>
      </li>
    ))}
  </ol>
);

// ---------- The page ----------

export function Who({ repo }: { repo: Repo }) {
  return (
    <>
      <Title a="Who to sell to" b="and how to find them">Say what a good customer is, count how many there are, find them, and know where each thing comes from. The first list is possible on the first day, with free places and no key.</Title>
      <Change repo={repo} />
      <section className="s-band w-path" id="first-day">
        <div className="s-in">
          <div className="s-top">
            <h2>The first day, from nothing to a list</h2>
            <p className="s-lead">A new brain and two free lists. The names are written by hand. Everything in grey is what the scripts really said.</p>
          </div>
          <Way steps={FIRST} />
        </div>
      </section>
      <section className="s-band s-white w-path" id="later">
        <div className="s-in">
          <div className="s-top"><h2>Five months later, it answers</h2><p className="s-lead"><About repo={repo} /></p></div>
          <Way steps={LATER} />
          <p className="w-more">It is a page in the app, inside Companies, where a person can change everything. <a href="#/app/market">Open it in the example</a>. And it is written in short pages that anybody can read: <a href={`${CODE}/blob/main/blank/playbooks/prospecting.md`}>where to look</a>, <a href={`${CODE}/blob/main/blank/playbooks/enrichment.md`}>what is worth knowing</a> and <a href={`${CODE}/blob/main/blank/playbooks/qualification.md`}>how to decide who fits</a>.</p>
        </div>
      </section>
      <Next title="You know who. Now, what do you say?" href="#/work" go="Write to them">The list is the easy half. The next page is the first message, with a check that you can try.</Next>
    </>
  );
}
