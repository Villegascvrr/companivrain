import { useEffect, useState } from "react";
import { Go } from "./Go";
import { Next } from "./Next";
import { Title } from "./Site";

export type Prompt = { id: string; group: string; title: string; gives: string; before?: string; where?: string; prompt: string; file: string; minutes?: number };
const found = import.meta.glob<{ default: Prompt[] }>("./prompts.json", { eager: true });
export const prompts: Prompt[] = Object.values(found)[0]?.default ?? [];

export function Copy({ text, label = "Copy the prompt" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <Go small onClick={() => void navigator.clipboard.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 2000)))}>{done ? "Copied" : label}</Go>;
}

/** The page with every prompt. */
export function BringPage({ id }: { id: string }) {
  const groups = [...new Set(prompts.map((p) => p.group))];
  useEffect(() => void (id && document.getElementById(id)?.scrollIntoView()), [id]);
  // The address says which one is open, so that it can be sent to somebody.
  const opened = (p: string, open: boolean) => {
    const to = open ? `#/bring/${p}` : "#/bring";
    if (open ? location.hash !== to : location.hash === `#/bring/${p}`) history.replaceState(null, "", to);
  };
  return (
    <>
    <Title a="Bring what you" b="already have">{`${prompts.length} prompts, in order. A prompt is a text that you paste in Claude Code, and it does the work with you. Each one looks first, tells you what it found and asks before it writes.`}</Title>
    <div className="s-in s-page">
      <p className="s-lead">You need a brain of your own first, even if it is empty. If you do not know where to begin, <a href="#/bring/guide-me">let the agent guide you</a> and leave the others.</p>
      {groups.map((g) => (
        <section key={g} className="s-group">
          <h2>{g}</h2>
          {prompts.filter((p) => p.group === g).map((p) => (
            <details key={p.id} id={p.id} className="prompt" open={p.id === id || undefined} onToggle={(e) => opened(p.id, e.currentTarget.open)}>
              <summary><b>{p.title}</b><span>{p.gives}</span></summary>
              <div>
                {p.before && <p><b>Before.</b> {p.before}</p>}
                {p.where && <p><b>Where to paste it.</b> {p.where}</p>}
                <pre tabIndex={0}>{p.prompt}</pre>
                <Copy text={p.prompt} />
              </div>
            </details>
          ))}
        </section>
      ))}
    </div>
    <Next title="First, a place to put it" href="#/yours" go="Make yours">You fill in a form and download an empty brain with the name of your company. These prompts are inside the folder too.</Next>
    </>
  );
}
