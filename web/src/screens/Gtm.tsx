import React, { useMemo } from "react";
import { Check, ChevronRight, FileText, FlaskConical, Minus, Target } from "lucide-react";
import { copyText } from "../lib/screen/copy";
import { CopyAsk } from "../components/first/Guide";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico, Owner, PageHead, RelDate, Section } from "../components/base/ui";
import { config, member, settingsHref } from "../lib/brain/config";
import { useCrm } from "../lib/crm/crm";
import { shortDate, today } from "../lib/text/dates";
import { plainText } from "../lib/docs/docs";
import { isUnknown } from "../lib/tables/parse";
import { arithmeticOf, beachheadOf, betsOf, brainOf, type Bet, CALLS, ENOUGH, FILES, inWords, judgedOf, mapOf, NUMBERS, numbersOf, PLAN, POSITION, sentOf, type Step, type Sum, tableOf } from "../lib/gtm/gtm";
import { companyName } from "../lib/tables/lookup";
import { EXPERIMENTS, FORECASTS } from "../lib/tables/tables";
import { firstStage, money, pipelineName, salesPipeline, severalPipelines, stageName, stageText } from "../lib/crm/deals";
import { useTable } from "../lib/screen/useFile";
import { fileHref, go, useBrain } from "../store";
import { useTexts } from "./work/useTexts";
import "./rhythm.css";
import "./gtm.css";

// The whole of go to market in one page: where the goal is, the steps from the first customer to the next one and what each of
// them lacks, the bets, the tests, and the numbers with what they hide. scripts/gtm.py says the same in Claude Code.

const QUEUE = /^campaigns\/[^/]+\/queue\.csv$/;
const WORDS = { half: "Something is missing", missing: "Not yet" } as const;
const PROFILE = "playbooks/market.json"; // it has a screen of its own
const pageHref = (path: string) => (path === PROFILE ? "#/app/market" : path.endsWith(".csv") ? `#/app/raw/${path}` : fileHref(path));
const nameOf = (path: string) => (path === PROFILE ? "who we sell to" : path.split("/").at(-1)!.replace(/\.(md|csv)$/, "").replace(/-/g, " "));

// ---------- The goal ----------
const Tile: React.FC<{ t: string; v: React.ReactNode; children: React.ReactNode; tone?: string }> = ({ t, v, children, tone }) => (
  <div><span>{t}</span><b className={tone}>{v}</b><small>{children}</small></div>
);
const Arithmetic: React.FC<{ x: Sum }> = ({ x }) => {
  const passed = !!x.last_day && x.last_day < today();
  const gap = x.missing - (x.give ?? 0);
  // The answer to the question of the title, before the sums. In the range and not only in the middle.
  const without = x.first > 0 && `Without ${x.first} that ${x.first === 1 ? "is" : "are"} only in ${stageName(firstStage(salesPipeline()))}. `;
  const verdict = !x.missing ? "You are there." : x.rate === undefined ? "" : x.give_low! >= x.missing ? "Yes, with what is open, if it ends in time."
    : gap <= 0 ? `It can be, with what is open. But it could also stop at ${x.now + x.give_low!}, so new deals are still needed.`
    : x.give_high! >= x.missing ? `Not with what is open, unless it goes very well. It needs about ${Math.ceil(gap / x.rate)} new deals${passed ? ", and there is no time for them" : ` before ${shortDate(x.last_day ?? x.by ?? "")}`}.`
    : `Not with what is open. It needs about ${Math.ceil(gap / x.rate)} new deals${passed ? ", and there is no time for them. Change the goal or the day" : ""}.`;
  return (
    <>
      {verdict && <p className="gtm-verdict">{verdict}</p>}
      <p className="gtm-goal muted">The goal is {x.text.replace(/\.$/, "")}{x.days === null ? ". It has no date, so nobody can say if there is time." : x.days < 0 ? ". Its day has passed." : `. ${x.days} days left.`}</p>
      <div className="stats gtm-sum">
        <Tile t={x.missing ? "Still to win" : "Won"} v={x.missing || x.now}>{x.now} of {x.target} so far</Tile>
        {x.rate !== undefined && x.missing > 0 ? (
          <>
            <Tile t="Deals we need" v={x.deals}>We win {x.won} of every {x.ended} that end. It could take from {x.fewest} to {x.most}</Tile>
            <Tile t="Open now" v={x.open} tone={gap > 0 ? "today" : ""}>{without}These should bring about {x.give} customers, from {x.give_low} to {x.give_high}{gap > 0 && `. ${gap} fewer than we need`}</Tile>
          </>
        ) : <Tile t="Open now" v={x.open}>{without}{x.missing ? "No deal has been won yet, so we cannot say how many it takes" : "The goal is reached. Write the next one"}</Tile>}
        {x.last_day && x.missing > 0 && <Tile t="Last day to start one" v={shortDate(x.last_day)} tone={passed ? "today" : ""}>{passed ? "It has passed. Only what is open can get there" : `From the first contact to a yes there are usually ${x.cycle} days`}</Tile>}
        {x.interested > 0 && <Tile t="Messages to interest one" v={Math.round(x.arrived / x.interested)}>Of {x.arrived} that had time to be answered, {x.answered} were, and {x.interested} were interested{x.recent > 0 && `. ${x.recent} more are too recent`}</Tile>}
      </div>
      {x.rate !== undefined && x.ended < ENOUGH && <p className="muted small">Only {x.ended} deals have ended, so take these numbers as a guess.</p>}
    </>
  );
};

// ---------- The map ----------
const StepCard: React.FC<{ s: Step; n: number; first: boolean }> = ({ s, n, first }) => (
  <details className={`gtm-step ${s.state}`} open={first || undefined}>
    <summary>
      <span className="gtm-dot" aria-hidden>{s.state === "there" ? <Ico i={Check} size={14} /> : s.state === "half" ? <Ico i={Minus} size={14} /> : null}</span>
      <b>{n}. {s.name}</b>
      <span className="gtm-now">{s.lacks.length ? `Missing: ${s.lacks.join(", ")}` : s.now ? s.now.replace(/\d{4}-\d{2}-\d{2}/g, (d) => shortDate(d)).replace(/^./, (c) => c.toUpperCase()) : s.does}</span>
      {s.state !== "there" && <span className={`tag ${s.state === "half" ? "amber" : "grey"}`}>{WORDS[s.state]}</span>}
      <Ico i={ChevronRight} size={14} className="gtm-caret" />
    </summary>
    <div className="gtm-step-in">
      <p>{s.does}</p>
      <div className="gtm-say">{(s.lacks.length ? [s.fill, ...s.say] : s.say).map((w, i) => <button type="button" key={w} className={first && !i ? "primary" : ""} title="Copy it, and paste it in Claude Code" onClick={() => void copyText(w, "Copied. Paste it in Claude Code, in this folder")}>"{w}"</button>)}</div>
      <p className="small muted">{s.pages.map((p, i) => <React.Fragment key={p}>{i > 0 && " · "}<a href={pageHref(p)}>{nameOf(p)}</a></React.Fragment>)}</p>
    </div>
  </details>
);

// ---------- The bets ----------
const BET: Record<Bet["state"], [string, string]> = { open: ["Open", ""], right: ["Right", "ok"], wrong: ["Wrong", "bad"], stop: ["Stop it", "bad"], later: ["Later", "grey"], unclear: ["A person has to judge it", "amber"] };
const ORDER: Bet["state"][] = ["stop", "unclear", "open", "later", "right", "wrong"];
const Bets: React.FC<{ rows: Bet[] }> = ({ rows }) => (
  <div className="lrn-frame">
    {[...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map((b) => (
      <div key={b.bet} className="lrn-card">
        <div className="lrn-card-top"><b>{b.bet}</b><span className={`tag ${BET[b.state][1]}`}>{BET[b.state][0]}</span></div>
        <div className="small" title={b.right}>{b.says.replace(/^(RIGHT|WRONG\. The day has passed|STOP)[,:.] ?/, (m) => (m.startsWith("WRONG") ? "The day has passed: " : "")).replace(/^./, (c) => c.toUpperCase())}.</div>
        <div className="small muted gtm-foot">{member(b.owner) ? <Owner who={b.owner} withName /> : b.owner || "No owner"} <span>To decide by {shortDate(b.by)}</span>{b.stop ? <span title={b.stop}>Stop if: {inWords(b.stop)}</span> : <span>It does not say when to stop</span>}</div>
      </div>
    ))}
  </div>
);

export const Gtm: React.FC = () => {
  const { files, blobOf } = useBrain();
  const queues = useMemo(() => files.map((f) => f.path).filter((p) => QUEUE.test(p)).sort(), [files]);
  const there = useMemo(() => [...FILES, ...queues, ...queues.map(sentOf)].filter((p) => blobOf(p)), [blobOf, queues]); // `files` has no .json, and the profile is one
  const texts = useTexts(there);
  const crm = useCrm();
  const tests = useTable(EXPERIMENTS.path);
  const forecasts = useTable(FORECASTS.path);
  const x = useMemo(() => {
    if (!texts) return null;
    const b = brainOf((p) => texts[p] ?? "", queues);
    return { sum: arithmeticOf(b), map: mapOf(b), bets: betsOf(b), group: beachheadOf(b), numbers: numbersOf(b), words: tableOf(texts[POSITION] ?? "", "words for each").filter((r) => r[3] && !isUnknown(r[3])) };
  }, [texts, queues, today(), config()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!x || !crm || !tests || !forecasts) return <div className="page wide"><Skeleton /></div>;
  const ready = x.map.filter((s) => s.state === "there").length;
  const judged = judgedOf(forecasts, crm.deals, today());
  const last = forecasts.reduce((d, f) => (f.date > d ? f.date : d), "");
  const latest = forecasts.filter((f) => f.date === last && f.call !== "out");
  return (
    <div className="page wide gtm">
      <PageHead title="Go to market" context={<>From who we sell to, to the customer who brings another. {ready} of {x.map.length} steps are ready.</>} more={[{ t: "The plan", i: FileText, run: () => go(fileHref(PLAN)) }, { t: "Why us", i: FileText, run: () => go(fileHref(POSITION)) }]} />

      <Section title="Can we reach the goal?" id="goal">
        {x.sum ? <Arithmetic x={x.sum} /> : <Blank compact i={Target} title="There is no goal with a number" action={<a className="btn" href={settingsHref("goal")}>Write it</a>}>Like "10 paying customers by 30 June". From it, this page goes back to the deals and the messages it takes.</Blank>}
      </Section>

      <Section title="The whole way" n={`${ready} of ${x.map.length}`} id="map">
        <p className="muted small">{ready < x.map.length ? "Begin with the first one that is not ready, because the ones below need it. Copy its words and paste them in Claude Code." : "Every step is done. Open one to see what is written and what to say to the agent."}</p>
        <div className="gtm-map">{x.map.map((s, i) => <StepCard key={s.id} s={s} n={i + 1} first={s === x.map.find((y) => y.state !== "there")} />)}</div>
      </Section>

      <Section title="The bets of the quarter" n={x.bets.length} id="bets" extra={<a className="small" href={fileHref(PLAN)}>Open the plan</a>}>
        {x.bets.length ? <Bets rows={x.bets} /> : <Blank compact title="No bets yet" action={<CopyAsk t="Copy what to ask the agent" p="Use the skill plan. Make the plan of this quarter with me: who goes first, two channels, and the bets, each one with what would prove it wrong and when we stop." />}>A bet says what will happen, by what day, and when we stop. This page counts it by itself.</Blank>}
        {x.group && <p className="small muted">{x.group.inside} of the {x.group.all} open deals{severalPipelines() && ` in ${pipelineName(salesPipeline() ?? "")}`} are with the group that we go after first, {money(x.group.value)} of {money(x.group.of)}.</p>}
      </Section>

      {x.words.length > 0 && (
        <Section title="What we say to each one" n={x.words.length} id="words" extra={<a className="small" href={fileHref(POSITION)}>Open the page</a>}>
          <div className="gtm-words">
            {x.words.map((r) => (
              <div key={r[0]} className="g-tile"><span className="g-tile-l">{r[0]}{r[1] && !isUnknown(r[1]) && <span className="muted">, {r[1]}</span>}</span><p>{plainText(r[3])}</p><span className="small muted">Worries about: {plainText(r[2])}</span></div>
            ))}
          </div>
        </Section>
      )}

      <div className="gtm-two">
        <Section title="Tests" n={tests.length} id="tests">
          {tests.length ? (
            <div className="lrn-frame">{[...tests].sort((a, b) => b.starts.localeCompare(a.starts)).map((e) => (
              <div key={e.experiment_id} className="lrn-card">
                <div className="lrn-card-top"><b>{e.name}</b><span className={`tag ${e.status === "running" ? "" : "grey"}`}>{e.status === "done" ? (e.result === "a" || e.result === "b" ? `${e.result.toUpperCase()} won` : "Nobody won") : e.status}</span></div>
                <div className="small">{e.learned || e.hypothesis}</div>
                <div className="small muted">{e.status === "done" ? "" : <>Decided <RelDate d={e.decide_by} />. </>}It needs {e.size} in each group</div>
              </div>
            ))}</div>
          ) : <Blank compact i={FlaskConical} title="Nothing is being tested" action={<CopyAsk t="Copy what to ask the agent" p="Use the skill what-works. I want to try one thing against another. Tell me first how many people each group needs, and if we have not got them, say so." />}>One change at a time, with its day. The script says if there are enough people to tell.</Blank>}
        </Section>
        <Section title="What will close" id="forecast">
          {latest.length > 0 ? (
            <>
              <p className="muted small">What was written down on {shortDate(last)}, by what each customer had said and done.</p>
              <ul className="gtm-list">{latest.map((f) => { const d = crm.deals.find((r) => r.deal_id === f.deal_id); return <li key={f.forecast_id}><b>{d ? companyName(crm, d.company_id) : f.deal_id}</b> <span className="tag grey">{CALLS.find(([c]) => c === f.call)?.[1] ?? f.call}</span>{d && <span className="small muted"> in {stageText(d.stage)}</span>}<div className="small muted">{f.why}</div></li>; })}</ul>
              {judged.length > 0 && <p className="small"><b>How right we were.</b> {CALLS.flatMap(([call, t]) => { const own = judged.filter((j) => j.row.call === call); return own.length ? [`${t}: ${own.filter((j) => j.came === "won").length} of ${own.length} were won by their day`] : []; }).join(". ")}.{judged.length < ENOUGH && ` With ${judged.length}, it is too early to learn from it.`}</p>}
            </>
          ) : <Blank compact title="No forecast is written down" action={<CopyAsk t="Copy what to ask the agent" p="Use the skill pipeline. What will close this quarter? Go by what each customer has said and done, and keep the forecast, so that later we can see how right it was." />}>Written down once a month, it says later how right it was.</Blank>}
        </Section>
      </div>

      <Section title="The numbers, and what each one hides" id="numbers" extra={<a className="small" href={settingsHref("gtm")}>What counts as a cost</a>}>
        <div className="lrn-frame gtm-numbers">
          {NUMBERS.map((d) => {
            const c = x.numbers[d.id];
            return (
              <details key={d.id} className="lrn-card">
                <summary><b>{d.name}</b><span className="gtm-says">{c.value === null ? <span className="muted">{c.says.replace(/^./, (l) => l.toUpperCase())}</span> : c.says}</span>{c.value !== null && c.n < d.enough && <span className="tag grey" title={`It begins to mean something from ${d.enough} cases`}>too few to tell</span>}</summary>
                <p className="small"><b>What it is.</b> {d.exactly}</p>
                <p className="small"><b>What it hides.</b> {d.hides}</p>
              </details>
            );
          })}
        </div>
      </Section>
    </div>
  );
};
