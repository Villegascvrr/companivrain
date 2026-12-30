import { useEffect, useRef, useState } from "react";
import { EXAMPLE } from "./example";
import { sessions, type Step } from "./sessions";
import "./ways.css";

/** One sentence that changes how something is done: the seven lines that changed with it, and the next day in the session of
    somebody else. Every line comes from the conversation `ways` of sessions.json, that really ran. */

const { was, now, places, sent } = EXAMPLE.way;
const steps: Step[] = sessions.find((s) => s.id === "ways")?.steps ?? [];
// Manolo asks for it, and then he types the yes that it needs. The next one who speaks is Tom.
const said = steps.find((s) => s.k === "user"), next = steps.find((s) => s.k === "user" && s.who !== said?.who);
const tom = steps.at(-1)?.text?.split("\n\n")[0] ?? "";
const tidy = (t = "") => t.replace(/\*\*/g, "");
// The sentence of a file that has the new way, without the marks of the file.
const sentence = new RegExp(`([^."|*]*\\. )?[^."|*]*${now}[^."|*]*\\.?`, "g");
const short = (t: string) => { const [a, ...b] = t.split(". "); return b.length && !b.join(". ").startsWith(now) ? b.join(". ") : [a, ...b].join(". "); };
const lines = Object.entries(places).flatMap(([path, name]) => {
  const line = steps.flatMap((s) => s.diffs ?? []).filter((d) => d.path === path).flatMap((d) => d.lines).find((l) => l[0] === "+" && l.includes(now));
  // In a check, the sentence is after the pattern.
  const text = line && short((line.slice(1).match(sentence) ?? []).filter((t) => !t.includes("\\")).at(-1)?.replace(/^[\s,-]+/, "") ?? "");
  return text ? [{ name, parts: text.split(now) }] : [];
});

export function Ways() {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.25 });
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  if (!lines.length) return null;
  return (
    <section className="s-band s-white">
      <div className="s-in">
        <div className="s-top">
          <h2>Say it once, <em>and it is done that way</em></h2>
          <p className="s-lead">Somebody changes how a thing is done, in the middle of any conversation. The agent changes every place where the old way was written, and the others hear it when they are about to do that thing.</p>
        </div>
        <div className="wy" ref={ref} data-on={seen || undefined}>
          <div className="wy-who">
            <b>Manolo, on Tuesday</b>
            <blockquote>{said?.text?.split(". ")[0]}.</blockquote>
          </div>
          <ol className="wy-lines">
            {lines.map((l, i) => (
              <li key={l.name} style={{ "--i": i } as React.CSSProperties}>
                <span>{l.name}</span>
                <p>{l.parts[0]}<del>{was}</del> <ins>{now}</ins>{l.parts.slice(1).join(now)}</p>
              </li>
            ))}
          </ol>
          <p className="wy-sent">{sent}</p>
          <div className="wy-who wy-next">
            <b>Tom, on Wednesday, at his own computer</b>
            <blockquote>{next?.text}</blockquote>
          </div>
          <div className="wy-answer"><b>His agent</b><p>{tidy(tom)}</p></div>
        </div>
        <p className="s-more wy-more">It can be for everybody, for a team, for one customer or only for you. When somebody else decides it, it waits for their yes. <a href="#/watch/ways">Watch that conversation</a></p>
      </div>
    </section>
  );
}
