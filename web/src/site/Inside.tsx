import { About } from "./About";
import { file } from "./facts";
import { Title } from "./Site";
import { useMemo, useState } from "react";
import { named, ranked } from "./context";
import { engine } from "./engine";
import { FileMap, openHref } from "./FileMap";
import { Next, useFiles } from "./Next";
import type { Repo, Row } from "./repo";
import system from "./system.json";

type Part = { name: string; what: string; file: string };
type Turn = { t: string; p: string; f: string; c?: string };

function Ask({ repo }: { repo: Repo }) {
  const examples = repo.config.example_messages ?? [];
  const [text, setText] = useState(examples[0] ?? "");
  const found = useMemo(() => {
    const who = named(text, repo.companies, repo.people);
    const docs = ranked(text, repo.docs);
    const files = new Set([...docs.map((d) => d.path), ...who.companies.flatMap((c) => repo.filesAbout(c.company_id))]);
    return { ...who, docs, files };
  }, [text, repo]);
  const company = (c: Row) => <a href={`#/app/company/${c.company_id}`}>{c.name}</a>;
  return (
    <div className="ask">
      <input value={text} onChange={(e) => setText(e.target.value)} aria-label="A message for the agent" placeholder="Write a message as if you were talking to it" />
      <div className="chips">{examples.map((m) => <button key={m} aria-pressed={m === text} onClick={() => setText(m)}>{m}</button>)}</div>
      <div className="play" style={{ marginTop: 22, boxShadow: "none" }}><FileMap repo={repo} reads={found.files} /></div>
      <div className="s-two even" style={{ marginTop: 26 }}>
        <div>
          <h3>Who it names</h3>
          <ul style={{ marginTop: 10 }}>
            {found.doubts.map(([word, who]) => (
              <li key={word}><b>Not clear who "{word}" is.</b> It could be {who.map((p, i) => <span key={p.person_id}>{i > 0 && " or "}{p.name} of {repo.companies.find((c) => c.company_id === p.company_id)?.name}</span>)}. The agent has to ask.</li>
            ))}
            {found.companies.map((c) => <li key={c.company_id}>{company(c)}, in {repo.filesAbout(c.company_id).length} files. It gets the deal, the last calls and what is pending.</li>)}
            {!found.companies.length && !found.doubts.length && <li className="s-soft">Nobody we know.</li>}
          </ul>
        </div>
        <div>
          <h3>Documents about this</h3>
          <ul style={{ marginTop: 10 }}>
            {found.docs.map((d) => (
              <li key={d.path}><a href={openHref(repo, d.path)}>{d.title}</a>{d.status === "archived" && " (archived, may no longer be true)"}<br /><span className="s-soft">Shares {d.words.map((w) => <span key={w}><mark>{w}</mark> </span>)}</span></li>
            ))}
            {!found.docs.length && <li className="s-soft">No document shares its words.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ".claude/skills/save/SKILL.md" is "skills/save" to a reader
export const shortPath = (p: string) => p.replace(/^\.claude\//, "").replace(/\/SKILL\.md$/, "");

export const PartRow = ({ part }: { part: Part }) => (
  <details className="s-part">
    <summary><b>{part.name}</b><span>{part.what}</span><span className="s-path">{shortPath(part.file)}</span></summary>
    <pre>{engine[part.file]}</pre>
  </details>
);

/** Two answers on the same line of time. The times are of the private version, and the page says so. */
const Behind = () => (
  <section className="s-band s-white">
    <div className="s-in">
      <h2>First the answer. <em>The notes, behind</em></h2>
      <p className="s-lead">Somebody is waiting for a reply, so the agent looks once, checks the text and gives it to you. A second agent writes down what was said while you copy it. When it has saved, or if it could not, one line tells you.</p>
      <dl className="s-clock">
        <dt>When it saved first</dt>
        <dd><i style={{ width: "89.2%" }}><span>It looks, writes and saves</span></i><b style={{ left: "89.2%" }}>2 min</b></dd>
        <dt>Now</dt>
        <dd><i className="now" style={{ width: "20%" }}><span>Answer</span></i><i className="behind" style={{ left: "20%" }}><span>The notes are saved, and you are not waiting</span></i><b style={{ left: "20%" }}>½ min</b></dd>
      </dl>
      <p className="s-soft s-clock-note">These times are of our private version, and they are round. We asked for a few replies with the session just opened, and counted until the text was on the screen. They went from nearly two minutes to about half a minute. Yours depends on what you ask.</p>
    </div>
  </section>
);

export function Inside({ repo, at }: { repo: Repo; at: string }) {
  return at === "parts" ? <Parts /> : <OneTurn repo={repo} />;
}

function OneTurn({ repo }: { repo: Repo }) {
  const [files, hidden] = useFiles();
  return (
    <div className={hidden}>
      <Title a="What happens" b="in one turn">A turn is what you write and what the agent does until it answers. A hook is a small script that Claude Code runs by itself. These four make it use the memory without anybody asking.</Title>
      <div className="s-in s-page">
        <div className="s-row"><p className="s-lead">A session is one conversation with Claude Code, from the moment you open it.</p>{files}</div>
        <div className="s-steps">
          {(system.turn as Turn[]).map((t) => <div key={t.t} className={t.c}><h3>{t.t}</h3><p>{t.p}</p><span className="s-path">{t.f}</span></div>)}
        </div>
      </div>
      <Behind />
      <section className="s-band soft">
        <div className="s-in">
          <h2>What would the agent read?</h2>
          <p className="s-lead">Write a message as if you were talking to it. This is what the second hook hands to it before the agent answers, worked out here with the same rules.</p>
          <p className="s-made"><About repo={repo} more="The names in these messages are its customers." /></p>
          <Ask repo={repo} />
        </div>
      </section>
      <Next title="Read every part of it" href="#/inside/parts" go="Every part">The scripts, the skills and the agents, each one with its text, and the week in which it was added.</Next>
    </div>
  );
}

const Technical = () => <>For somebody technical: <a href={file("docs/architecture.md")}>how it is built</a>, with its limits and what we left out, <a href={file("docs/schema.md")}>the format of every table</a>, <a href={file("SECURITY.md")}>what is protected and what gets through</a>, and <a href={file("docs/mcp.md")}>the CRM for other programs</a>.</>;

function Parts() {
  const [files, hidden] = useFiles();
  return (
    <div className={hidden}>
      <Title a="Every part," b="and how it grew">Nobody designed this. Each part was added the week something broke. Open any of them and read it.</Title>
      <div className="s-in s-page parts-top"><div className="s-row"><p><Technical /></p>{files}</div></div>
      <section className="s-band">
        <div className="s-in">
          {(system.parts as { name: string; about: string; items: Part[] }[]).map((group, i) => (
            <div key={group.name} className={i ? "s-group" : undefined}>
              <h2>{group.name}</h2>
              <p className="s-lead">{group.about}</p>
              <div className="s-list">{group.items.map((x) => <PartRow key={x.file} part={x} />)}</div>
            </div>
          ))}
        </div>
      </section>
      <section className="s-band soft">
        <div className="s-in">
          <h2>How it grew</h2>
          <ul className="s-time">
            {system.timeline.map((t) => (
              <li key={t.date + t.title}>
                <time dateTime={t.date}>{new Date(t.date + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</time>
                <div><b>{t.title}</b><p>{t.what} {t.why}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <Next title="Start one that is empty" href="#/yours" go="Make yours">You do not need to understand any of this to use it. It comes in the folder, and it works from the first conversation.</Next>
    </div>
  );
}
