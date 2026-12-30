// The part of "Go to market" about writing: a message checked in the page with the real rules, the rules to read, and the
// way of one person from a profile to an answer. The words of the example are here and in web/tools/path.py.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { guard, parseRules, withSubject, type About, type Problem } from "../lib/gtm/guard";
import { engine } from "./engine";
import path from "./path.json";
import { CODE } from "./code";
import { Title } from "./Site";
import { BEST, toldRules } from "./told";
import "./writing.css";

const LIST = "blank/playbooks/guard.json", PAGE = "blank/playbooks/messages.md";
const rules = parseRules(engine[LIST] ?? "[]");

// ---------- Try it ----------

type Letter = { who: string; subject: string; text: string };
const cut = (whole: string): Omit<Letter, "who"> => ({ subject: whole.match(/^Subject: (.*)/)?.[1] ?? "", text: whole.replace(/^Subject: .*\n\n/, "") });
const SAMPLES: [string, Letter & { channel: string }][] = [
  ["A bad one", {
    channel: "email", who: "Sean Garrity", subject: "Re: Premium quality beef solutions for your restaurant",
    text: "Hi Nora,\n\nI hope this email finds you well. We are a leading supplier of premium quality beef, and we work with top restaurants in your area. Our customers save 30% from the first month.\n\nDo you have 30 minutes on Tuesday? And who is your supplier now?\n\nPlease do not hesitate to contact me.\n\nManolo",
  }],
  ["The same, corrected", { channel: "email", who: "Sean Garrity", ...cut(path.said.good) }],
  ["A bad one in Spanish", {
    channel: "email", who: "Laura Peña", subject: "Carne de calidad premium para su restaurante",
    text: "Hola [nombre]:\n\nEspero que este correo te encuentre bien. Somos una empresa líder en el sector y ofrecemos soluciones integrales para restaurantes como el tuyo.\n\n¿Tienes 30 minutos el martes? ¿Quién es vuestro proveedor ahora?\n\nNo dudes en contactar conmigo.\n\nManolo",
  }],
];
const CHANNELS: [string, string][] = [["email", "Email"], ["linkedin", "LinkedIn"], ["whatsapp", "WhatsApp"]];
const MOMENTS: [string, string, About][] = [
  ["first", "They do not know me", { when: "first", cold: true }],
  ["again", "I wrote and they said nothing", { when: "again", cold: true }],
  ["reply", "They wrote to me", { when: "reply" }],
  ["known", "We know each other", { when: "known" }],
];

/** Where each problem is in the text, the longest first when two fall on the same words. */
function marks(text: string, found: Problem[]) {
  const low = text.toLowerCase(), out: { from: number; to: number; p: Problem }[] = [];
  for (const p of [...found].sort((a, b) => b.found.length - a.found.length)) {
    // "Nora, and this is for Sean" is the only one that says more than the words it found.
    const said = p.id === "wrong-name" ? p.found.split(",")[0] : p.found;
    const from = said.length > 1 ? low.indexOf(said.toLowerCase()) : -1, to = from + said.length;
    if (from >= 0 && !out.some((m) => from < m.to && to > m.from)) out.push({ from, to, p });
  }
  return out.sort((a, b) => a.from - b.from);
}
function Marked({ text, found, on }: { text: string; found: Problem[]; on: string }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of marks(text, found)) {
    out.push(text.slice(at, m.from), <mark key={m.from} data-level={m.p.level} data-on={m.p.id === on || undefined}>{text.slice(m.from, m.to)}</mark>);
    at = m.to;
  }
  return <>{out}{text.slice(at)}{"\n"}</>;
}
const things = (n: number, what: string) => `${n} ${n === 1 ? "thing" : "things"} ${what}`;

function Try() {
  const [letter, setLetter] = useState<Letter>(SAMPLES[0][1]);
  const [channel, setChannel] = useState("email");
  const [moment, setMoment] = useState("first");
  const [on, setOn] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const change = (part: Partial<Letter>) => setLetter((l) => ({ ...l, ...part }));
  const empty = !letter.text.trim();
  const found = useMemo(() => {
    const about: About = { ...MOMENTS.find((m) => m[0] === moment)![2], names: letter.who.trim() ? [letter.who.trim()] : undefined };
    return empty ? [] : guard(channel === "email" ? withSubject(letter.subject, letter.text) : letter.text, channel, rules, about).sort((a, b) => +(b.level === "block") - +(a.level === "block"));
  }, [letter, channel, moment, empty]);
  const stops = found.filter((p) => p.level === "block").length, looks = found.length - stops;
  const pick = (s: Letter & { channel: string }) => (setLetter(s), setChannel(s.channel), setMoment("first"), setOn(""));
  const same = (s: Letter) => s.text === letter.text && s.subject === letter.subject;
  return (
    <>
    <Title a="Would you answer" b="this message?">{`Paste one that you are about to send, or correct this one. It is read while you type, in your browser, with the same ${rules.length} checks that come in the folder. What you write stays on this page.`}</Title>
    <section className="s-band s-white w-try" id="try">
      <div className="s-in">
        <div className="w-pick" role="group" aria-label="Messages to try">
          {SAMPLES.map(([name, s]) => <button key={name} type="button" aria-pressed={same(s)} onClick={() => pick(s)}>{name}</button>)}
          <button type="button" aria-pressed={empty} onClick={() => (setLetter({ who: "", subject: "", text: "" }), setOn(""), box.current?.focus())}>Write yours</button>
        </div>
        <div className="w-desk">
          <div className="paper w-letter">
            <div className="w-line">
              <div className="w-ways" role="group" aria-label="Channel">{CHANNELS.map(([id, name]) => <button key={id} type="button" aria-pressed={channel === id} onClick={() => setChannel(id)}>{name}</button>)}</div>
              <select value={moment} onChange={(e) => setMoment(e.target.value)} aria-label="Who they are to you">{MOMENTS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
            </div>
            <label className="w-line"><span>To</span><input value={letter.who} onChange={(e) => change({ who: e.target.value })} placeholder="Their name, to check the greeting" autoComplete="off" /></label>
            {channel === "email" && <label className="w-line"><span>Subject</span><input value={letter.subject} onChange={(e) => change({ subject: e.target.value })} placeholder="Two to five words" autoComplete="off" /></label>}
            <div className="w-text">
              <div aria-hidden="true"><Marked text={letter.text} found={found} on={on} /></div>
              <textarea
                ref={box} value={letter.text} aria-label="The message" placeholder="Paste a message or start to type" spellCheck={false}
                onChange={(e) => change({ text: e.target.value })}
                // Somebody who pastes a whole message brings another person too, and the name of the sample would be wrong for them.
                onPaste={(e) => e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === letter.text.length && change({ who: "", subject: "" })}
              />
            </div>
          </div>
          <div className="w-says">
            <p className="w-verdict" role="status" data-level={stops ? "block" : looks ? "warn" : "ok"}>
              {empty ? <b>Nothing to read yet</b> : stops ? <><b>It does not go out</b> {things(stops, "to correct first")}{looks > 0 && `, and ${looks} to look at`}.</> : looks ? <><b>It can go, with a second look</b> {things(looks, "to look at")}.</> : <><b>Nothing to correct</b> Now read it as the person who gets it. No script does that.</>}
            </p>
            <ul>
              {found.map((p) => {
                const at = marks(letter.text, found).find((m) => m.p.id === p.id);
                const go = () => at && (box.current?.focus(), box.current?.setSelectionRange(at.from, at.to), setOn(p.id));
                return (
                  <li key={p.id + p.level} data-level={p.level} onMouseEnter={() => setOn(p.id)} onMouseLeave={() => setOn("")}>
                    {at ? <button type="button" onClick={go} aria-label={`Show it in the message: ${p.found}`}>{p.found}</button> : <b>{p.found}</b>}
                    <p>{p.why}{p.do && <> <strong>{p.do}</strong></>}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <p className="w-more">In the brain it also knows who gets it: the language they asked for, what you told them last time, if a colleague of theirs got the same text, their holidays, and who asked you not to write. It acts in the app while you type, in each draft of the agent, in every row of a campaign, and before an email goes out. A script does not see everything, so there is another list, of rules for whoever writes. The twenty that change most are below.</p>
      </div>
    </section>
    </>
  );
}

// ---------- The rules ----------

function Twenty() {
  const all = useMemo(() => new Map(toldRules(engine[PAGE] ?? "", rules).map((r) => [r.n, r])), []);
  return (
    <section className="s-band w-rules">
      <div className="s-in">
        <div className="s-top">
          <h2>The twenty that change most</h2>
          <p className="s-lead">They come from our own mistakes and from what we read. The limits are our choice, and you can change them. <a href={`${CODE}/blob/main/${PAGE}`}>All {all.size}, with the reason of each one</a></p>
        </div>
        {BEST.map(([when, numbers]) => (
          <div key={when} className="w-when">
            <h3>{when}</h3>
            <ul>
              {numbers.map((n) => all.get(n)).filter((r) => !!r).map((r) => (
                <li key={r.n}>
                  <b>{r.title}</b>
                  {r.why && <p>{r.why}</p>}
                  {r.bad && r.good && <dl><div><dt>Not</dt><dd>{r.bad}</dd></div><div><dt>Better</dt><dd>{r.good}</dd></div></dl>}
                  <p className="w-you">{r.from}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- One person, from a profile to an answer ----------

type Key = keyof typeof path.out;
const lines = (key: Key, from: RegExp, to?: RegExp) => {
  const all = path.out[key].split("\n"), a = all.findIndex((l) => from.test(l)), b = to ? all.findIndex((l, i) => i > a && to.test(l)) : all.length;
  return all.slice(Math.max(a, 0), b < 0 ? undefined : b).join("\n").trim();
};
const only = (key: Key, ...like: RegExp[]) => path.out[key].split("\n").filter((l) => like.some((r) => r.test(l))).join("\n");
const Said = ({ children, all }: { children: string; all?: Key }) => (
  <div className="w-said"><pre>{children}</pre>{all && path.out[all] !== children && <details><summary>Everything it said</summary><pre>{path.out[all]}</pre></details>}</div>
);
const Mail = ({ whole, from }: { whole: string; from?: string }) => {
  const { subject, text } = cut(whole);
  return <div className="paper w-mail">{from && <span>{from}</span>}{subject && <b>{subject}</b>}{text.split("\n\n").map((p) => <p key={p}>{p}</p>)}</div>;
};
const WHY: [string, string][] = [
  ["Your winter menu has a rib for two over charcoal.", "Their thing. It could not be sent to the restaurant next door."],
  ["We age beef on the bone and cut it to order for restaurants, delivered before eleven.", "What we do, once, with verbs."],
  ["Do the ribs come to you cut to your thickness, or do you cut them in the kitchen?", "One question, that a cook answers standing up. It is also what we want to know."],
  ["If this is not for you, tell me and I will not write again.", "A way to say no. Whoever has one does not press spam."],
];

const STEPS: { day: string; name: string; text: string; rule: [string, string]; see: ReactNode }[] = [
  { day: "Tuesday 16 March", name: "Tom brings a profile", text: "A supplier told him about a new head chef. He opens the profile on LinkedIn, saves it as PDF and gives it to the agent.",
    rule: ["No program opens LinkedIn", "Their rules do not allow it. A person brings the PDF, the agent reads it, and it is not kept."],
    see: <Said all="read">{`${lines("read", /^USEFUL/, /^- Before/)}\n${only("read", /^- (In their|Published)/)}\n\n${lines("read", /^STAYS OUT/, /^- That you/)}\n\n${lines("read", /^WE HAVE/, /^NEXT/)}`}</Said> },
  { day: "The same minute", name: "What do we want?", text: "The agent asks one question before the first word, and says what it would choose.",
    rule: ["One thing is asked for", "A stranger gives you a word before half an hour. The visit comes with the answer."],
    see: <Said all="goals">{lines("goals", /^answer/, /^introduction/).replace(/^ +/gm, "").replace(/ {3,}/, "  ")}</Said> },
  { day: "Ten minutes later", name: "Is there a reason?", text: "The winter menu of The Low Door has a rib for two over charcoal. It is on their page, and the agent keeps the link and the day. Now the company and the person go into the CRM, once.",
    rule: ["No reason, no message", "If ten minutes of looking give nothing of theirs, the agent says so and stops. That is a good end too."],
    see: <Said all="add">{path.out.add}</Said> },
  { day: "Before lunch", name: "The first message", text: "The first draft does not get past the check. The second one does, and each sentence says why it is there.",
    rule: ["The check is not an opinion", "It runs by itself. The agent and the campaigns do not let a stopped text pass, and the app asks you before you copy it."],
    see: <><Said all="bad">{path.out.bad.split("\n").map((l) => l.replace(/^(\w+) ([\w-]+), found (['"].*?['"])\. .*$/, "$1 $2, found $3")).join("\n")}</Said>
      <div className="paper w-mail w-each"><b>{cut(path.said.good).subject}</b><p>Hi Sean,</p>{WHY.map(([s, why]) => <div key={s}><p>{s}</p><small>{why}</small></div>)}<p>Manolo</p></div>
      <Said>{path.out.good}</Said></> },
  { day: "At noon", name: "Manolo sends it", text: "From his own mailbox, after reading it. From then on, what comes next has a day and a reason.",
    rule: ["Two emails and another way. Then stop", "Some advise to go on. We stop at two, because each one after that costs more of your name than it brings. It is our choice, and you can change it."],
    see: <Said all="steps">{path.out.steps.split("\n").filter((l) => /^(done|next|later|NOW) /.test(l)).map((l) => l.replace(/ {2,}/g, "  ")).join("\n")}</Said> },
  { day: "Wednesday 24 March", name: "Who goes first today", text: "Sean has said nothing, and four more people are waiting. The limit that day is three. The queue decides the order and gives the reason of each place.",
    rule: ["Whoever answered goes before everybody", "Then second messages, because that conversation has begun. Then new ones, the best fit first and the freshest reason. What does not fit today keeps its turn."],
    see: <Said all="queue">{`${lines("queue", /^ANSWER/, /^CAN GO/)}\n\n${lines("queue", /^CAN GO/, /^LATER/)}\n\n${lines("queue", /^NOT TODAY/, /^Nothing here/)}`}</Said> },
  { day: "Ten o'clock", name: "The second message", text: "Three sentences in the same conversation, with something that was not in the first one.",
    rule: ["Never “just following up”", "It says that you want something. A date, a fact or an easier question gives them something."],
    see: <><Mail whole={path.said.second} /><Said>{path.out.second}</Said></> },
  { day: "Thursday 25 March", name: "He answers", text: "Everything that was planned for Sean stops, and the answer becomes today's work.",
    rule: ["Any answer stops everything", "Also a no, and for everybody in that company. Nobody gets a reminder an hour after writing to you."],
    see: <><Mail whole={path.said.answer} from="Sean Garrity" /><Said all="reply">{path.out.reply}</Said></> },
];

/** The page of one contact. */
export function OnePerson() {
  return (
    <>
    <Title a="One person, from a profile" b="to an answer">Nine days of a butcher who sells to restaurants. The letters are written by hand. Everything in grey is what the scripts really said, and each step has the rule that acts there.</Title>
    <section className="s-band s-white w-path" id="one-person">
      <div className="s-in">
        <ol>
          {STEPS.map((s) => (
            <li key={s.name}>
              <div className="w-step"><span>{s.day}</span><h3>{s.name}</h3><p>{s.text}</p><div className="w-rule"><b>{s.rule[0]}</b><p>{s.rule[1]}</p></div></div>
              <div className="w-see">{s.see}</div>
            </li>
          ))}
        </ol>
        <p className="w-more">After the answer comes the visit, and the agent prepares it with what Sean has said. <a href={`${CODE}/blob/main/blank/playbooks/first-contact.md`}>The whole way, with the reason of each number</a></p>
      </div>
    </section>
    </>
  );
}

/** The page of the rules. */
export const Writing = () => <><Try /><Twenty /></>;
