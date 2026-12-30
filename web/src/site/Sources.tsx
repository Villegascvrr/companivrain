import { useEffect, useState } from "react";
import { Copy, prompts } from "./Bring";
import { useRound } from "./seen";

// Where the company is written today, and the prompt that brings each place
const PLACES: [string, string][] = [
  ["CRM or spreadsheet", "crm-or-spreadsheet"], ["ChatGPT", "chatgpt-memory"], ["Claude", "claude-memory"], ["Google Drive", "drive-and-folders"], ["Notion", "notion-and-wikis"],
  ["Email and calendar", "mail-and-calendar"], ["Calls and chats", "calls-and-chats"], ["Your code", "code"], ["Nothing written down", "interview"],
];
const list = PLACES.map(([name, id]) => ({ name, prompt: prompts.find((p) => p.id === id)! })).filter((s) => s.prompt);

/** Every place joined to the text that brings it. It goes round them by itself until somebody chooses one. */
export function Sources() {
  const { ref, at, pick } = useRound<HTMLDivElement>(list.length, 4200);
  const [wires, setWires] = useState<string[]>([]);
  const now = list[at].prompt;
  useEffect(() => {
    const box = ref.current!, draw = () => {
      const b = box.getBoundingClientRect(), to = box.querySelector(".bring-paper")!.getBoundingClientRect();
      setWires([...box.querySelectorAll(".bring-from button")].map((el, i, all) => {
        const r = el.getBoundingClientRect(), x0 = r.right - b.left, y0 = r.top + r.height / 2 - b.top, x1 = to.left - b.left, y1 = to.top - b.top + 40 + ((to.height - 80) * i) / Math.max(1, all.length - 1);
        return `M${x0} ${y0}C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${y1} ${x1} ${y1}`;
      }));
    };
    const size = new ResizeObserver(draw);
    size.observe(box);
    void document.fonts?.ready.then(draw);
    return () => size.disconnect();
  }, [ref]);
  return (
    <section className="s-band s-white">
      <div className="s-in">
        <div className="s-top">
          <h2>Bring what you <em>already have</em></h2>
          <p className="s-lead">Your company is already written down somewhere. Choose where, and paste this text in Claude Code. It asks before it writes.</p>
        </div>
        <div className="bring" ref={ref}>
          <svg className="bring-wires" aria-hidden="true">{wires.map((d, i) => <g key={i} data-on={i === at || undefined}><path d={d} />{i === at && <path className="run" d={d} />}</g>)}</svg>
          <div className="bring-from" role="group" aria-label="Where your company is written today">{list.map((s, i) => <button key={s.name} type="button" aria-pressed={i === at} onClick={() => pick(i)}>{s.name}</button>)}</div>
          <div className="paper bring-paper">
            <h3>{now.title}</h3>
            <p>{now.gives}</p>
            <pre tabIndex={0} aria-label="The text to paste">{now.prompt}</pre>
            <div className="bring-foot"><Copy key={now.id} text={now.prompt} label="Copy the text" /><a href={`#/bring/${now.id}`}>What you need before</a></div>
          </div>
        </div>
        <p className="s-more"><a href="#/bring">All {prompts.length} texts, from an empty folder to the first week</a><a href="#/yours">Make the folder first</a></p>
      </div>
    </section>
  );
}
