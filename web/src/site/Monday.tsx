import { useState, type ReactNode } from "react";
import { Copy, prompts } from "./Bring";
import type { Repo } from "./repo";

// Where the company is written today, and the prompt that brings each place
const PLACES: [string, string][] = [
  ["CRM or spreadsheet", "crm-or-spreadsheet"], ["ChatGPT", "chatgpt-memory"], ["Claude", "claude-memory"], ["Google Drive", "drive-and-folders"], ["Notion", "notion-and-wikis"],
  ["Email and calendar", "mail-and-calendar"], ["Calls and chats", "calls-and-chats"], ["Your code", "code"], ["Nothing written down", "interview"],
];

/** The first week, in the order in which it is done. The second step has the text that does it. */
export function Monday({ repo }: { repo: Repo }) {
  const [id, setId] = useState(PLACES[0][1]);
  const now = prompts.find((p) => p.id === id) ?? prompts[0];
  const steps: [string, ReactNode, ReactNode][] = [
    ["Make the folder", "You write the name of your company in this page and download it, with the steps to put it on GitHub.", <a href="#/yours">Make yours</a>],
    ["Bring the deals that are open", "Leave your CRM where it is. Paste this text in Claude Code: it counts what there is, shows you ten rows of each table and waits for your yes before it writes.", <a href="#/bring">All {prompts.length} texts, in order</a>],
    ["Tell it about your first call", "As soon as you hang up, as you would tell a colleague. It writes down the call, the deal and the dates, and asks what is missing.", <a href="#/bring/day-2-tell-it-about-a-call">The text for that day</a>],
    ["On Friday, choose what goes on by itself", <>There are {repo.routines.length} jobs you can turn on, from the plan of the morning to the review of the week. None of them runs until you say so, and one that leaves nothing behind is shown as a problem.</>, <a href="#/work/routines">The {repo.routines.length} jobs, with their hours</a>],
  ];
  return (
    <section className="s-band s-white">
      <div className="s-in monday">
        <div className="monday-way">
          <h2>Your Monday</h2>
          <ol>{steps.map(([t, d, go]) => <li key={t}><h3>{t}</h3><p>{d}</p>{go}</li>)}</ol>
        </div>
        <div className="monday-text">
          <h3 id="places">What do you have today?</h3>
          <div className="monday-from" role="group" aria-labelledby="places">{PLACES.map(([name, to]) => <button key={to} type="button" aria-pressed={to === id} onClick={() => setId(to)}>{name}</button>)}</div>
          <div className="monday-paper">
            <h4>{now.title}</h4>
            <p>{now.gives}</p>
            <pre tabIndex={0} aria-label="The text to paste">{now.prompt}</pre>
            <div><Copy key={now.id} text={now.prompt} label="Copy the text" /><a href={`#/bring/${now.id}`}>What you need before</a></div>
          </div>
        </div>
      </div>
    </section>
  );
}
