import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { DEFAULTS } from "../lib/brain/config";
import { EXAMPLE } from "./example";
import { Next } from "./Next";
import type { Repo } from "./repo";
import { DOCS } from "./facts";
import { Title } from "./Site";
import data from "./together.json";
import { Ways } from "./Ways";
import "./together.css";

// "Use it together": you work in Claude Code and the app is where you look. What people say is written by hand in
// web/tools/together.py. What moves is what the real scripts left in the files, and it comes in together.json.
type Values = Record<string, string | undefined>;
type Moved = { kind: string; id: string; before?: Values; after: Values };
type Given = { kind: string; text?: string; who?: string; lines?: string[][]; seconds?: number; subject?: string; total?: string; shop?: string; date?: string; role?: string; company?: string } & { [k: string]: unknown };
type Handed = { id: string; name: string; from: string; given: Given; answer: string; reply?: { who: string; channel: string; text: string }; moved: Moved[]; names: Values };
const HANDED = data.handed as unknown as Handed[];
const TWO = data.two as Omit<typeof data.two, "moved"> & { moved: Moved[] };
const MAIL = data.mail;

const day = (iso = "") => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(+d) ? "" : d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
};
const money = (v = "", currency = "EUR") => (v ? `${Number(v).toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2 })} ${currency}` : "");
const first = (name = "") => name.split(" ")[0];

/** A text with its words in bold. */
const Said = ({ t }: { t: string }) => <p>{t.split("**").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</p>;

/** What it was, crossed out, and what it is now. What did not change is not marked. */
const Was = ({ was, now, old }: { was?: string; now?: string; old?: boolean }) => (old && !was ? <>{now}</> : <>{was && was !== now && <><del>{was}</del> </>}<ins>{now}</ins></>);
const channel = (id = "") => DEFAULTS.channels.find((c) => c.id === id)?.name ?? id;

/** The thing itself, as it reaches Claude Code. */
function Thing({ g }: { g: Given }) {
  if (g.kind === "chat") return <><div className="tg-chat"><b>{g.who}</b>{g.lines!.map(([, text, at]) => <p key={at}>{text}<i>{at}</i></p>)}</div><p className="tg-line">{g.text}</p></>;
  if (g.kind === "voice")
    return (
      <div className="tg-voice">
        <div className="tg-wave" aria-label={`A voice note of ${g.seconds} seconds`} role="img">{Array.from({ length: 44 }, (_, i) => <i key={i} style={{ height: `${22 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45)) * 78}%` }} />)}<b>0:{g.seconds}</b></div>
        <p className="tg-line">{g.text}</p>
      </div>
    );
  if (g.kind === "email") return <div className="tg-mail"><p><b>{g.who}</b><span>{g.subject}</span></p><p>{g.text}</p></div>;
  if (g.kind === "receipt")
    return (
      <div className="tg-receipt"><b>{g.shop}</b><span>{g.date}</span>
        <dl>{g.lines!.map(([what, cost]) => <div key={what}><dt>{what}</dt><dd>{cost}</dd></div>)}<div><dt>Total</dt><dd>{g.total}</dd></div></dl>
      </div>
    );
  if (g.kind === "card") return <><div className="tg-card"><b>{g.who}</b><span>{g.role}</span><strong>{g.company}</strong>{(g.lines as unknown as string[]).map((l) => <span key={l}>{l}</span>)}</div><p className="tg-line">{g.text}</p></>;
  return <p className="tg-line big">{g.text}</p>;
}

/** What moved in the app, in the order in which somebody would look at it. */
function Moves({ repo, h, on }: { repo: Repo; h: Handed; on: boolean }) {
  const { pipelines, people } = repo.config;
  const who = (id = "") => first(people.find((p) => p.id === id)?.name) || id;
  const all = (kind: string) => h.moved.filter((m) => m.kind === kind);
  const deals = all("deal"), todo = all("todo"), money_ = all("expense");
  const said = all("contact").filter((m) => m.after.direction !== "draft");
  const added = [...all("company"), ...all("person")];
  let n = 0;
  const step = () => ({ "--n": n++ }) as CSSProperties;
  return (
    <div className="tg-moves" data-on={on || undefined} key={h.id}>
      {added.length > 0 && <section style={step()}><h4>Contacts</h4><ul>{added.map((m) => <li key={m.id}><ins>{m.after.name}</ins><span>{m.kind === "company" ? [m.after.region, m.after.country].join(", ") : m.after.role}</span></li>)}</ul></section>}
      {deals.map((m) => {
        const pipe = pipelines.find((p) => p.stages.some((s) => s.id === m.after.stage)) ?? pipelines[0], open = pipe.stages.filter((s) => !s.closed);
        const [was, now] = [open.findIndex((s) => s.id === m.before?.stage), open.findIndex((s) => s.id === m.after.stage)];
        return (
          <section key={m.id} className="tg-deal" style={step()}>
            <h4>{pipe === pipelines[0] ? "Pipeline" : pipe.name}</h4>
            <p className="tg-deal-name"><b>{h.names[m.after.company_id!]}</b>, <Was was={m.before?.name} now={m.after.name} old={!!m.before} /></p>
            <div className="tg-track" role="img" aria-label={was >= 0 ? `From ${open[was].name} to ${open[now].name}` : `In ${open[now].name}`}>
              {open.map((s, i) => <span key={s.id} data-at={i === now || undefined} data-was={i === was || undefined}><i />{s.name}</span>)}
              <em style={{ "--from": was >= 0 ? was : now, "--to": now, "--of": open.length } as CSSProperties} />
            </div>
            <dl>
              {m.after.value_eur && <div><dt>Value</dt><dd><Was was={money(m.before?.value_eur)} now={money(m.after.value_eur)} old={!!m.before} /></dd></div>}
              {m.after.next_step && <div><dt>Next</dt><dd><ins>{m.after.next_step}</ins>, {day(m.after.next_date)}</dd></div>}
            </dl>
          </section>
        );
      })}
      {todo.length > 0 && (
        <section style={step()}>
          <h4>To do</h4>
          <ul className="tg-todo">{todo.map((m) => <li key={m.id} data-done={m.after.status !== "open" || undefined}><i /><span>{m.after.status === "open" ? <ins>{m.after.what}</ins> : m.after.what}{" "}<small>{m.after.status === "open" ? `${who(m.after.owner)}, ${day(m.after.due)}` : "Done"}</small></span></li>)}</ul>
        </section>
      )}
      {money_.length > 0 && <section style={step()}><h4>Money</h4><ul>{money_.map((m) => <li key={m.id}><ins>{m.after.what}</ins><b>{money(m.after.amount, m.after.currency)}</b><span>Paid by {who(m.after.paid_by)}, to pay back{m.after.receipt === "missing" ? ". The receipt is missing" : ""}</span></li>)}</ul></section>}
      {said.length > 0 && <section style={step()}><h4>Noted</h4><ul>{said.map((m) => <li key={m.id}><ins>{m.after.summary?.replace(" (channel not said)", "")}</ins><span>{h.names[m.after.company_id!]}, {channel(m.after.channel)}</span></li>)}</ul></section>}
      {h.reply && <section className="tg-ready" style={step()}><h4>Ready for {h.reply.who}</h4><p>{h.reply.text}</p></section>}
    </div>
  );
}

/** Choose what to hand over, and see where it ends. */
export function Hand({ repo }: { repo: Repo }) {
  const [at, setAt] = useState(0);
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const h = HANDED[at];
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.2 });
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: HANDED.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = (to + HANDED.length) % HANDED.length;
    setAt(i);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div className="tg-hand" ref={box}>
      <div className="tg-pick" role="tablist" aria-label="What you hand over" onKeyDown={keys}>
        {HANDED.map((x, i) => <button key={x.id} type="button" role="tab" id={`tg-${x.id}`} aria-controls="tg-panel" aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>{x.name}</button>)}
      </div>
      <div className="tg-both" role="tabpanel" id="tg-panel" aria-labelledby={`tg-${h.id}`}>
        <div className="tg-you" key={h.id}>
          <h3>You, in Claude Code</h3>
          <div className="tg-given"><small>{h.from}</small><Thing g={h.given} /></div>
          <div className="tg-said"><Said t={h.answer} /></div>
        </div>
        <div className="tg-app">
          <h3>The app, by itself</h3>
          <Moves repo={repo} h={h} on={on} />
        </div>
      </div>
    </div>
  );
}

/** Two computers and one customer, from the top to the bottom. */
export function TwoPeople({ repo }: { repo: Repo }) {
  const [manolo, tom] = repo.config.people.map((p) => first(p.name));
  const deal = TWO.moved.find((m) => m.kind === "deal")!;
  const { save, message, every } = TWO.seconds;
  return (
    <div className="tg-two">
      <div className="tg-names" aria-hidden><b>{manolo}'s computer</b><b>{tom}'s computer</b></div>
      <ol>
        <li className="b"><small>{tom}, preparing an order</small><p className="tg-bubble">{TWO.asks}</p></li>
        <li className="a"><small>{manolo}, after a call</small><p className="tg-bubble">{TWO.says}</p><div className="tg-reply"><Said t={TWO.saved} /></div></li>
        <li className="mid"><p><b>{save.toFixed(1)} s</b> to check it, join it with what others did and save it</p></li>
        <li className="mid"><p><b>{every} s</b> at most while {tom} is working, until his computer looks. He does nothing</p></li>
        <li className="a"><small>The app, on any screen that is open</small>
          <div className="tg-heard">
            <p>{repo.companies.find((c) => c.company_id === TWO.customer)?.name}, in Pipeline</p>
            <ul>
              <li><Was was={deal.before?.name} now={deal.after.name} /></li>
              <li><Was was={money(deal.before?.value_eur)} now={money(deal.after.value_eur)} /></li>
              <li><ins>{deal.after.next_step}</ins>, {day(deal.after.next_date)}</li>
            </ul>
          </div>
        </li>
        <li className="b"><small>{tom}, a minute later</small><p className="tg-bubble">{TWO.next}</p>
          <div className="tg-heard">
            <p>His session already has it, before it answers</p>
            <ul>
              <li><Was was={deal.before?.name} now={deal.after.name} /></li>
              <li><Was was={money(deal.before?.value_eur)} now={money(deal.after.value_eur)} /></li>
              <li><ins>{TWO.moved.find((m) => m.kind === "contact")!.after.summary}</ins></li>
            </ul>
          </div>
          <div className="tg-reply"><Said t={TWO.tells} /></div>
        </li>
      </ol>
      <p className="tg-note">These are the times of a real run, with two copies of the example on one computer. The road to GitHub adds a little. Reading what is new took {message.toFixed(1)} s of {tom}'s message. The app looks at GitHub every {every} seconds too, and when you come back to its tab.</p>
    </div>
  );
}

const Top = ({ a, b, children }: { a: string; b: string; children: ReactNode }) => <div className="s-top"><h2>{a} <em>{b}</em></h2><p className="s-lead">{children}</p></div>;

const TEAM: [string, string][] = [
  ["It knows who is talking", "By your account of Claude. What you tell it is signed with your name, and what your colleague saved arrives with theirs."],
  ["\"Tom, check this\"", "It becomes a line of Tom's, with a day. He hears it when he opens, and his agent already has what you know."],
  ["The same customer, the same hour", "It tells both of you, by name, with the next message of each one."],
  ["The same document", "Two people can write in it. Only a real contradiction is left for you to decide."],
  ["Nobody has to remember to save", "It saves at the end of each task. If something did not arrive, the next message says so."],
  ["If you want somebody to look first", "A change goes in through a pull request, which is a change that waits on GitHub. All of them go in by themselves, or the ones you choose wait for a person."],
];
const MAILS: [string, string][] = [
  ["Connect it", "Your work mailbox, Gmail or Microsoft 365, with your own account. You choose what it can touch."],
  ["It reads", "Who answered, and what they said. It notes one line for each email and never copies the whole of it."],
  ["It writes", "With what it knows about that person and with your rules. It checks the text before you see it."],
  ["You say yes", "Out of the box, you send it yourself. If you turn it on, Claude Code shows you who gets it and the whole text, and your yes there sends it."],
  ["It notes it", "As sent, with the day to write again if nobody answers."],
];
const STOPS = ["A text that is not the one that was written down", "One email to several people outside", "Anybody who asked us to stop", "A session where nobody is there to say yes", "WhatsApp and LinkedIn. You copy the text and send it"];
const LOOK: [string, string, string][] = [
  ["In a meeting, to see every deal at once", "app/pipeline", "Pipeline"],
  ["To see what is joined to what", "app/graph", "Graph"],
  ["To read the messages of a campaign and say yes, one by one", "app/campaigns", "Campaigns"],
  ["For somebody of the team who does not use Claude Code", "app", "Today"],
];

/** Three pages in one entry of the menu: what you hand over, a team, and the email and the phone. */
export function Together({ repo, at }: { repo: Repo; at: string }) {
  if (at === "team") return <Team repo={repo} />;
  if (at === "mail") return <Mail />;
  return (
    <>
      <Title a="You work in Claude Code." b="The app is where you look">Claude Code is a program of Anthropic. You open it on the folder of your company and write to it as you would to a colleague. It writes everything down and the CRM moves by itself, for the whole team.</Title>
      <section className="s-band s-white">
        <div className="s-in">
          <Top a="Give it what you have" b="in your hand">Choose one and see where it ends. The words are written by hand. Everything that moves is what the real scripts did with them.</Top>
          <Hand repo={repo} />
          <p className="tg-note">A voice note is turned into text first. A recording of a call can be turned into text on your own computer. "Undo that" takes back any of these changes. And a profile of LinkedIn, saved as PDF, has <a href="#/work/person">a page of its own, step by step</a>.</p>
        </div>
      </section>
      <section className="s-band" id="app">
        <div className="s-in tg-look">
          <div><h2>When do I open <em>the app, then?</em></h2><p className="s-lead">When you want to see it all, or show it. You can also change anything there by hand, and Claude Code will know.</p></div>
          <ul>{LOOK.map(([t, href, name]) => <li key={name}><a href={`#/${href}`}><span>{t}</span><b>{name}</b></a></li>)}</ul>
        </div>
      </section>
      <Next title="Now with somebody else" href="#/together/team" go="A team, one memory">What one of you saves reaches the conversation that the other has open.</Next>
    </>
  );
}

function Team({ repo }: { repo: Repo }) {
  const seller = first(repo.config.people[0].name);
  return (
    <>
      <Title a="One saves it," b="the others know it">This is what it was made for. {seller} and his colleague are on the same customer, each with a conversation open. Neither of them has to tell the other.</Title>
      <section className="s-band s-white">
        <div className="s-in">
          <TwoPeople repo={repo} />
          <dl className="tg-team">{TEAM.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        </div>
      </section>
      <Ways />
      <Next title="See whole conversations" href={`#/watch/${EXAMPLE.together.watch}`} go="Watch it work">What a person says, what the agent reads, and every line that changes.</Next>
    </>
  );
}

function Mail() {
  return (
    <>
      <Title a="Emails go out from Claude Code," b="with your yes">Your yes is for one text and one person. If a single word is different from what was written down, it does not leave.</Title>
      <section className="s-band s-white">
        <div className="s-in">
          <div className="tg-post">
            <ol>{MAILS.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ol>
            <div className="tg-ask" role="img" aria-label="What Claude Code asks before it sends an email">
              <b>{MAIL.question}</b>
              <dl><div><dt>To</dt><dd>{MAIL.to}</dd></div><div><dt>Subject</dt><dd>{MAIL.subject}</dd></div></dl>
              <p>{MAIL.text}</p>
              <span className="tg-yes">Yes</span><span className="tg-no">No</span>
            </div>
            <div className="tg-never"><h3>What it stops</h3><ul>{STOPS.map((x) => <li key={x}>{x}</li>)}</ul><p>It is a brake on the mail tools of Claude Code, and not a wall. The key of your mailbox is still yours, so connect only what you need.</p></div>
          </div>
        </div>
      </section>
      <section className="s-band" id="phone">
        <div className="s-in">
          <Top a="Also from the phone," b="between two visits">In the Claude app for iPhone and Android there is a tab called Code. You write to the same memory from there, in one of two ways.</Top>
          <div className="tg-phone">
            <div><h3>With your computer off</h3><p>Connect GitHub, choose your repository and say what happened. It runs on a computer of Anthropic, and it goes on when you put the phone away.</p><a href={`${DOCS}/web-quickstart`}>How to do it, in the documentation of Claude Code</a></div>
            <div><h3>With your computer on</h3><p>You go on from the phone with the conversation that is open on your computer. The photos that you attach in the app arrive there, so a card or a screenshot is one picture away.</p><a href={`${DOCS}/remote-control`}>How to do it, in the documentation of Claude Code</a></div>
            <p>You need the same account of Claude as on your computer. <a href={`${DOCS}/mobile`}>What Claude Code does on a phone</a></p>
          </div>
        </div>
      </section>
      <Next title="What a good message has" href="#/work/writing" go="The rules for writing">Paste one of yours and see what the check says, before a customer does.</Next>
    </>
  );
}
