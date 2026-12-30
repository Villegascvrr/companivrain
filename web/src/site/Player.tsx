import { Ban, BookOpen, Pencil, Save, Terminal, Webhook } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import ReactMarkdown from "react-markdown";
import { type Change, type Changes, near, sayer } from "./changes";
import { EXAMPLE } from "./example";
import { Go } from "./Go";
import type { Repo } from "./repo";
import { calm, useSeen } from "./seen";
import { sessions, type Diff, type Session, type Step } from "./sessions";
import { WatchGraph } from "./WatchGraph";
import { inWords, wordFor } from "./words";

const ICON = { hook: Webhook, read: BookOpen, run: Terminal, write: Pencil, save: Save, deny: Ban };
type Say = (diffs: Diff[]) => Changes[];

const Words = ({ c }: { c: Change }) => {
  if (c.was === undefined) return c.mark === "new" ? <ins>{c.now}</ins> : <s>{c.now}</s>;
  const [a, was, now, z] = near(c.was, c.now);
  return <>{a && `${a} `}{was && <><del>{was}</del> </>}<ins>{now}</ins>{z && ` ${z}`}</>;
};
const Wrote = ({ all }: { all: Changes[] }) => all.map(({ path, list }) => (
  <section key={path} className="play-file">
    <h4>{wordFor(path)}<code>{path}</code></h4>
    <dl>{list.map((c) => <div key={c.what + c.now}><dt>{c.what}</dt><dd><Words c={c} /></dd></div>)}</dl>
  </section>
));

function Detail({ step, say }: { step: Step; say: Say }) {
  return (
    <>
      <h3>{step.title}</h3>
      {step.note && <p>{step.note}</p>}
      {step.reads && <p className="play-touch">It opened <b>{inWords(step.reads, 5)}</b>.</p>}
      {step.diffs && <Wrote all={say(step.diffs)} />}
      {(step.cmd || step.out) && (
        <details className="play-raw" key={step.title}>
          <summary>{step.cmd ? "See the command and what it answered" : "See the exact text that the agent got"}</summary>
          {step.cmd && <pre className="cmd">{step.cmd}</pre>}
          {step.out && <pre>{step.out}</pre>}
        </details>
      )}
    </>
  );
}

/** The last step: what to take from it, everything that changed, and the way into the app. */
function End({ session, say }: { session: Session; say: Say }) {
  const all = say(session.steps.flatMap((s) => s.diffs ?? []));
  const place = EXAMPLE.watch[session.id];
  const next = sessions[sessions.indexOf(session) + 1];
  return (
    <>
      <h3>What to notice</h3>
      <p>{session.notice}</p>
      <div className="play-out">
        <Go small href={`#/app/${place?.href ?? ""}`}>{place?.go ?? "Open the example"}</Go>
        {next && <a href={`#/watch/${next.id}`}>Next, {next.title[0].toLowerCase() + next.title.slice(1)}</a>}
      </div>
      {all.length > 0 && <><h3 className="play-all">Everything it wrote</h3><p>In the app it is still the morning before this, so you will not find it there yet.</p><Wrote all={all} /></>}
    </>
  );
}

/** How long a step stays when it plays by itself: what it takes to read what is new in it. */
const reading = (s: Step) => Math.max(2200, Math.min(9000, 1200 + 26 * `${s.text ?? ""}${s.note ?? ""}${(s.diffs ?? []).map(() => "x".repeat(60)).join("")}`.length));

export function Player({ repo, id }: { repo: Repo; id: string }) {
  const session = sessions.find((s) => s.id === id) ?? sessions[0];
  const last = session.steps.length - 1;
  // It begins when somebody speaks. What happened before is in the list, for whoever wants to open it.
  const first = session.steps.findIndex((s) => s.k === "user");
  const [at, setAt] = useState(first);
  const [look, setLook] = useState<number | null>(null);
  // It plays by itself while it is on the screen, and stops when somebody takes the controls
  const [playing, setPlaying] = useState(() => !calm());
  const [box, seen] = useSeen<HTMLDivElement>(0.35, false);
  const feed = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const say = useMemo(() => sayer(repo, session.steps.flatMap((s) => s.diffs ?? [])), [repo, session]);

  useEffect(() => {
    if (!playing || !seen) return;
    if (at >= last) return setPlaying(false);
    const t = setTimeout(() => { setLook(null); setAt(at + 1); }, reading(session.steps[at]));
    return () => clearTimeout(t);
  }, [playing, seen, at, last, session]);
  // A long answer is read from its first line
  useEffect(() => {
    const box = feed.current, end = box?.lastElementChild as HTMLElement | null;
    if (box && end) box.scrollTo({ top: at === first ? 0 : Math.min(box.scrollHeight, end.offsetTop - box.offsetTop - 18), behavior: calm() ? "instant" : "smooth" });
  }, [at, first]);
  const here = look ?? at;
  useEffect(() => void detail.current?.scrollTo(0, 0), [here]);
  // On a phone the seven are in a line, and the one that is open can be out of it.
  useEffect(() => {
    const box = list.current, on = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - 16;
  }, [session]);

  // The first step brings the whole conversation into the screen, with its controls on top.
  const settle = useCallback(() => {
    const far = (top.current?.getBoundingClientRect().top ?? 0) - (document.querySelector(".s-head")?.getBoundingClientRect().height ?? 0) - (innerWidth < 861 ? 0 : 12);
    if (far > 0) scrollBy({ top: far, behavior: calm() ? "instant" : "smooth" });
  }, []);
  const go = useCallback((n: number) => { setPlaying(false); setLook(null); setAt(Math.max(first, Math.min(last, n))); }, [first, last]);
  const play = () => { settle(); if (at === last) setAt(first); setLook(null); setPlaying(!playing); };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    go(at + by);
  };

  const shown = session.steps[here];
  const before = session.steps.slice(0, here + 1);
  const about: Step =
    shown.k === "user" && here === first ? { k: "user", title: session.title, note: `${session.about} ${EXAMPLE.watch[session.id]?.who ?? ""}` }
    : shown.k === "user" ? { k: "user", title: `${shown.who} writes`, note: shown.text }
    : shown.k === "say" ? { k: "say", title: "The agent answers", note: "Before it answered it had done all this.", reads: before.flatMap((s) => s.reads ?? []), diffs: before.flatMap((s) => s.diffs ?? []) }
    : shown;
  if (!about.reads?.length) about.reads = undefined;
  const now = session.steps[here], files = (n: number) => (n === 1 ? "one file" : `${n} files`), doing = now.k === "deny" ? "It is stopped, and nothing changes" : now.writes?.length ? `It writes in ${files(now.writes.length)}` : now.reads?.length ? `It opens ${files(new Set(now.reads).size)}` : now.k === "user" ? "What the company knows" : "What it has written until now";

  return (
    <div className="play">
      <nav className="play-list" aria-label="Conversations" ref={list}>
        {sessions.map((s) => <a key={s.id} href={`#/watch/${s.id}`} aria-current={s === session || undefined}><b>{s.title}</b><span>{s.about}</span></a>)}
      </nav>
      <div className="play-main" ref={top} onKeyDown={keys}>
        <div className="play-ctl">
          <button className="primary" onClick={play}>{playing ? "Pause" : at === last ? "Play again" : "Play"}</button>
          <button onClick={() => go(at - 1)} disabled={at === first}>Back</button>
          <button onClick={() => { settle(); go(at + 1); }} disabled={at === last}>Next</button>
          <div className="play-line" role="group" aria-label="Steps">
            {session.steps.slice(first).map((s, i) => {
              const n = i + first;
              return <button key={n} className={n <= at ? "done" : ""} aria-current={n === at ? "step" : undefined} data-run={(n === at && playing && seen) || undefined} style={n === at ? { "--long": `${reading(s)}ms` } as CSSProperties : undefined} aria-label={`Step ${i + 1}, ${s.title ?? (s.k === "user" ? `${s.who} writes` : "the agent answers")}`} title={s.title ?? s.who ?? "The agent answers"} onClick={() => go(n)}><i /></button>;
            })}
          </div>
          <span className="play-n">{at + 1 - first} of {last + 1 - first}</span>
        </div>
        <div className="play-in" ref={box}>
          <div className="play-feed" ref={feed} tabIndex={0} aria-label="Conversation">
            {session.steps.slice(0, at + 1).map((s, i) => {
              if (s.k === "user") return <div key={i} className="play-user"><b>{s.who}</b>{s.text}</div>;
              if (s.k === "say") return <div key={i} className="play-say"><b>The agent</b><ReactMarkdown>{s.text!}</ReactMarkdown></div>;
              const Icon = ICON[s.k];
              return (
                <button key={i} className={`play-act ${s.k}${i === here ? " on" : ""}`} aria-pressed={i === here} onClick={() => { setPlaying(false); setLook(i); }}>
                  <Icon size={15} aria-hidden />{i < first ? `Before ${session.steps[first].who} writes, the conversation opens` : s.title}
                </button>
              );
            })}
          </div>
          <div className="play-see">
            <figure className="play-pic"><WatchGraph repo={repo} session={session} at={here} /><figcaption>{doing}</figcaption></figure>
            <div className="play-detail" ref={detail} tabIndex={0} aria-live={playing ? "off" : "polite"}>{here === last ? <End session={session} say={say} /> : <Detail step={about} say={say} />}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
