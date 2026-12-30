import React from "react";
import { ChevronRight, Plus, Send } from "lucide-react";
import { Skeleton } from "../components/base/Skeleton";
import { AskOne } from "../components/first/Guide";
import { Blank, Ico, Owner, PageHead } from "../components/base/ui";
import { money } from "../lib/crm/deals";
import { setParams, useParam } from "../lib/screen/urlState";
import { useRoute } from "../store";
import { afterwards, askOf, type Campaign, finished, goingOf, isOver, notReady, resultsOf, whyStopped, type World } from "./work/campaigns";
import { capital, plural } from "./work/CampaignBits";
import { Never } from "./work/CampaignNever";
import { FunnelLine, PhaseTag } from "./work/CampaignParts";
import { NewCampaign } from "./work/NewCampaign";
import { useCampaigns } from "./work/useCampaigns";
import "./work.css";

// What is moving comes first, and the newest of each kind.
const ORDER = ["running", "paused", "draft", "finished"];

const Card: React.FC<{ c: Campaign; world: World }> = ({ c, world }) => {
  const href = `#/app/campaign/${c.id}`;
  const stop = whyStopped(c);
  const going = goingOf(c, world);
  const today = going.now.length + going.later.length;
  const asks = (kind: string) => c.rows.filter((r) => askOf(c, r) === kind).length;
  const [second, again] = [asks("second"), asks("again")];
  const deals = afterwards(c, world);
  const won = deals.filter((d) => d.end === "won").reduce((s, d) => s + d.value, 0);
  const open = deals.filter((d) => d.end === "open").reduce((s, d) => s + d.value, 0);
  const missing = c.phase === "draft" ? notReady(c) : [];
  const now: [number, string, string][] = [
    [asks("first"), "to read and approve", "first"],
    [second, second === 1 ? "second message due" : "second messages due", "second"],
    [again, again === 1 ? "text changed since you approved it" : "texts changed since you approved them", "changed"],
    [today, "can go out today", "today"],
    [finished(c).length, "with no answer after every message", "end"],
  ];
  const todo = now.filter(([n]) => n > 0);
  return (
    <section className="card cp-card">
      <div className="cp-card-h">
        <h2><a href={href}>{c.title}</a></h2>
        <PhaseTag phase={c.phase} />
        {c.phase === "draft" && <a className="btn cp-ready" href={href}>Get it ready</a>}
      </div>
      <div className="muted small cp-meta">
        {c.sender && <Owner who={c.sender} withName />}<span className="cp-rules">{capital(c.channel)}, {c.limit} a day at most, from {c.hours.join(" to ")} their time</span>
      </div>
      {stop && <div className="notice bad">Stopped by its own rule. {stop}.</div>}
      {c.phase === "draft" ? <p className="muted">{c.rows.length ? `${plural(c.rows.length, "person", "people")} in the queue.` : "Nobody in the queue yet."} {missing.length ? `Before it starts: ${missing.join(". ")}.` : "Nothing is missing, so it can start."}</p> : <FunnelLine r={resultsOf(c)} />}
      {deals.length > 0 && <a className="small" href={`${href}?tab=results`}>{plural(deals.length, "deal", "deals")} came afterwards{won > 0 && `, ${money(won)} won`}{open > 0 && `, ${money(open)} open`}</a>}
      {c.phase === "running" && (
        <div className="list cp-now">
          {todo.map(([n, t, show]) => <a key={t} className="line" href={`${href}?show=${show}`}><b className="num">{n}</b><span className="line-txt">{t}</span><Ico i={ChevronRight} size={14} /></a>)}
          {!todo.length && <div className="muted small">Nothing waits for you.</div>}
        </div>
      )}
            {c.phase === "paused" && <div className="muted small">{capital("paused")}. Nothing goes out until somebody starts it again.</div>}
    </section>
  );
};

export const Campaigns: React.FC = () => {
  const data = useCampaigns();
  const { params } = useRoute();
  const [tab, setTab] = useParam("tab", "campaigns");
  const start = () => setParams({ new: "1" });
  const running = data?.campaigns.filter((c) => c.phase === "running").length ?? 0;
  return (
    <div className="page wide">
      <PageHead title="Campaigns" context={<>First messages to people who do not know us, one by one and each with its reason. {!!data?.campaigns.length && <><b>{plural(data.campaigns.length, "campaign", "campaigns")}</b>, {running} running. </>}You approve the texts here. The app sends nothing.</>} actions={data && <button className="primary" onClick={start}><Ico i={Plus} size={14} /> Campaign</button>} />
      {data && params.has("new") && <NewCampaign campaigns={data.campaigns} from={params.get("from") ?? ""} market={params.get("market") ?? ""} onClose={() => setParams({ new: null, from: null, market: null })} />}
      {!data ? <Skeleton title={false} lines={10} /> : (
        <>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab !== "never"} className={tab !== "never" ? "on" : ""} onClick={() => setTab("campaigns")}>Campaigns <span className="count">{data.campaigns.length}</span></button>
            <button role="tab" aria-selected={tab === "never"} className={tab === "never" ? "on" : ""} onClick={() => setTab("never")}>Not to contact <span className="count">{data.never.filter((r) => !isOver(r)).length}</span></button>
          </div>
          {tab === "never" ? <Never rows={data.never} world={data.world} /> : data.campaigns.length ? (
            <div className="cp-cards">{[...data.campaigns].sort((a, b) => ORDER.indexOf(a.phase) - ORDER.indexOf(b.phase)).map((c) => <Card key={c.id} c={c} world={data.world} />)}</div>
          ) : (
            <Blank i={Send} title="No campaigns yet" action={<><button className="primary" onClick={start}>Start the first one</button><AskOne page="campaigns" /></>}>A few companies, one reason for each, and at most two messages. Do it here, or let your agent prepare it for you to approve.</Blank>
          )}
        </>
      )}
    </div>
  );
};
