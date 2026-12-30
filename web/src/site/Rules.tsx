import { Title } from "./Site";
import { useEffect, useState } from "react";
import { Next, useFiles } from "./Next";
import { CODE } from "./code";
import data from "./rules.json";

type Rule = { id: string; group: string; rule: string; story: string; cost: string; how: string; where: string; file?: string };
const rules = data as Rule[];
export const HOW: Record<string, string> = { hook: "Watched by a hook", check: "Checked by a script", script: "Built into a script", skill: "Part of a skill", habit: "A habit, nothing checks it" };
const FIRST: [string, string][] = [
  ["search-before-answering", "Look in the files before answering"],
  ["nothing-stays-in-the-chat", "Write it down before you close the conversation"],
  ["every-date-is-a-row", "Give every date an owner and a place"],
  ["replace-the-old-truth", "Correct the old sentence, do not add another"],
  ["drafting-is-not-sending", "Nothing goes out without a yes"],
];

export function Rules({ id }: { id: string }) {
  const [files, hidden] = useFiles();
  const [only, setOnly] = useState("");
  const groups = [...new Set(rules.map((r) => r.group))];
  useEffect(() => void (id && document.getElementById(id)?.scrollIntoView()), [id]);
  return (
    <div className={hidden}>
    <Title a={`${rules.length} rules, and`} b="what went wrong">Every story is real, with nobody's name in it. We run a company of two on this.</Title>
    <div className="s-in s-page">
      <h2>If you only take five</h2>
      <ol className="s-first">
        {FIRST.map(([to, short]) => <li key={to}><a href={`#/rules/${to}`} onClick={() => setOnly("")}>{short}</a><p>{rules.find((r) => r.id === to)?.rule}</p></li>)}
      </ol>
      <div className="s-row"><h2>All of them, with their story</h2>{files}</div>
      <p className="s-lead">Each one says what makes us follow it. The strongest is a hook, a small script that Claude Code runs by itself. The weakest is a habit.</p>
      <div className="chips" role="group" aria-label="Filter">
        {["", ...groups].map((g) => <button key={g} aria-pressed={only === g} onClick={() => setOnly(g)}>{g || "All"}</button>)}
      </div>
      {groups.filter((g) => !only || g === only).map((g) => (
        <section key={g} className="s-group">
          <h2>{g}</h2>
          <div className="s-list">
            {rules.filter((r) => r.group === g).map((r) => (
              <article key={r.id} id={r.id} className="s-rule">
                <h3>{r.rule}</h3>
                <div><p>{r.story}</p>{r.cost && <p className="s-soft">{r.cost}</p>}</div>
                <div className="how"><b>{HOW[r.how]}</b><span>{r.where}</span>{r.file && <><a className="s-path" href={`${CODE}/blob/main/${r.file}`}>{r.file}</a></>}</div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
    <Next title="The rules come with the folder" href="#/yours" go="Make yours">The ones that a script can hold already hold on the first day. Add yours when something goes wrong.</Next>
    </div>
  );
}
