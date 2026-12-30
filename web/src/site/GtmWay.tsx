// The first part of "Go to market": the whole way in thirteen steps, from scripts/data/gtm.json, and what the scripts say of the
// example and of a new brain. web/tools/gtm.py runs them and leaves it in gtm.json, and a test says when it is old.
import type { ReactNode } from "react";
import steps from "../../../scripts/data/gtm.json";
import out from "./gtm.json";
import { CODE } from "./code";
import { shortPath } from "./Inside";
import "./gtmway.css";

const ASKS: { say: string; text: string; see: string; all: string }[] = [
  { say: "Can we reach the goal?", text: "It goes back from the goal to the deals and the messages it takes, with your own rates and not with the ones of an article. With seven deals it says that seven are few, and gives the range.", see: out.goal.split("\n").slice(0, 8).join("\n"), all: out.goal },
  { say: "How do I move this deal?", text: "Who decides, uses it, pays, speaks for you and can stop it, each one with what proves it. What nobody knows is written as unknown, and it is the next question.", see: out.deal, all: out.deal },
  { say: "Who can we ask for a name?", text: "The best moment is just after something went well. It says who today, and why not the others. A customer with something open is not asked for a favour.", see: out.ask, all: out.ask },
  { say: "Which of the two messages is better?", text: "Before a test starts it counts how many people you need. If you have not got them, it tells you, and nobody waits six weeks for a winner by luck.", see: out.size, all: out.size },
];

export const GtmWay = ({ files }: { files: ReactNode }) => (
  <>
    <section className="s-band s-white m-way" id="way">
      <div className="s-in">
        <div className="s-top">
          <h2>The thirteen steps</h2>
          <p className="s-lead">From who you sell to, to the customer who brings another. Each step has its page, its script and the words that start it. The app shows which ones you have and which ones are missing. <a href="#/app/gtm">See it with the butcher</a></p>
        </div>
        <ol>
          {steps.steps.map((s) => <li key={s.id}><h3>{s.name}</h3><span className="s-who">{s.by}</span><p>{s.does}</p><q>{s.say[0]}</q>{s.skills.map((id) => <span key={id} className="s-path">{shortPath(`.claude/skills/${id}/SKILL.md`)}</span>)}{s.id === "who" && <a href="#/market">Who to sell to, and how to find them</a>}</li>)}
        </ol>
        {files}
      </div>
    </section>

    <section className="s-band m-said" id="asks">
      <div className="s-in">
        <div className="s-top">
          <h2>You ask, and it counts</h2>
          <p className="s-lead">What is in grey is what the scripts say today about Carnicerías Manolo, word for word. It uses what the customers did and said, and nobody types a percentage.</p>
        </div>
        <ol>
          {ASKS.map((a) => (
            <li key={a.say}>
              <div><h3>“{a.say}”</h3><p>{a.text}</p></div>
              <div className="w-said"><pre>{a.see}</pre>{a.all !== a.see && <details><summary>Everything it said</summary><pre>{a.all}</pre></details>}</div>
            </li>
          ))}
          <li>
            <div><h3>And on the first day</h3><p>With an empty brain it says what is missing and the words to begin with. You begin with the first one, because the ones below use it.</p></div>
            <div className="w-said"><pre>{out.first.split("\n").slice(0, 7).join("\n")}</pre><details><summary>Everything it said</summary><pre>{out.first}</pre></details></div>
          </li>
        </ol>
        <p className="w-more">Many of these ideas are not ours. <a href={`${CODE}/blob/main/playbooks/learned-from.md`}>What we learned about selling, and what we changed</a></p>
      </div>
    </section>
  </>
);
