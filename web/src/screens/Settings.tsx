import React, { useEffect, useRef } from "react";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, PageHead } from "../components/base/ui";
import { CONFIG_PATH, type SettingsPart, settingsHref } from "../lib/brain/config";
import { useLocal } from "../lib/screen/local";
import { useBrain } from "../store";
import { CampaignsPart } from "./settings/Campaigns";
import { ClaudePart } from "./settings/Claude";
import { CompanyPart } from "./settings/Company";
import { FieldsPart } from "./settings/Fields";
import { FixedPart } from "./settings/Fixed";
import { GoalPart } from "./settings/Goal";
import { GtmPart } from "./settings/Gtm";
import { ListsPart } from "./settings/Lists";
import { MessagesPart } from "./settings/Messages";
import { draftKey, type Editing, type Now, useDraft, useNow } from "./settings/parts";
import { PeoplePart } from "./settings/People";
import { PipelinePart } from "./settings/Pipeline";
import { SidebarPart } from "./settings/SidebarViews";
import "./settings/settings.css";

// How the tool speaks and works for this company. Each section has its own draft and its own Save, and lib/brain/settings.ts turns
// a draft into words and into what is written.

const PARTS: { id: SettingsPart; t: string; show: (d: Editing, item: string) => React.ReactNode }[] = [
  { id: "company", t: "Company", show: (d) => <CompanyPart d={d} /> },
  { id: "pipeline", t: "Pipeline", show: (d, item) => <PipelinePart d={d} item={item} /> },
  { id: "people", t: "People", show: (d, item) => <PeoplePart d={d} item={item} /> },
  { id: "lists", t: "Lists", show: (d, item) => <ListsPart d={d} item={item} /> },
  { id: "fields", t: "Your own fields", show: (d, item) => <FieldsPart d={d} item={item} /> },
  { id: "goal", t: "Goal", show: (d) => <GoalPart d={d} /> },
  { id: "campaigns", t: "Campaigns", show: (d) => <CampaignsPart d={d} /> },
  { id: "gtm", t: "Go to market", show: (d) => <GtmPart d={d} /> },
  { id: "claude", t: "Claude Code", show: (d) => <ClaudePart d={d} /> },
  { id: "messages", t: "Rules for messages", show: (d, item) => <MessagesPart d={d} item={item} /> },
  { id: "sidebar", t: "Sidebar and views", show: (d) => <SidebarPart d={d} /> },
  { id: "fixed", t: "What does not change here", show: () => <FixedPart /> },
];

const Tab: React.FC<{ part: (typeof PARTS)[number]; on: boolean }> = ({ part, on }) => {
  const [draft] = useLocal<unknown>(draftKey(part.id), null);
  const link = useRef<HTMLAnchorElement>(null);
  // On the phone the sections are a line that scrolls, and the one that is open has to be in sight.
  useEffect(() => {
    const [a, nav] = [link.current, link.current?.parentElement];
    if (on && a && nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft - nav.offsetLeft - 60;
  }, [on]);
  return <a ref={link} href={settingsHref(part.id)} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>{part.t}{!!draft && <span className="set-dot" title="With changes that are not saved" />}</a>;
};
const Open: React.FC<{ part: (typeof PARTS)[number]; now: Now; item: string }> = ({ part, now, item }) => <>{part.show(useDraft(part.id, now), item)}</>;

export const Settings: React.FC<{ part: string; item: string }> = ({ part, item }) => {
  const now = useNow();
  const { session } = useBrain();
  const at = PARTS.find((p) => p.id === part) ?? PARTS[0];
  return (
    <div className="page wide settings">
      <PageHead title="Settings" context={<>How this tool speaks and works for your company. It changes for everybody.{session?.kind === "example" && " This is the example, so your changes are lost when you reload."}</>} />
      <div className="set-grid">
        <nav className="set-nav" aria-label="Sections of Settings">{PARTS.map((p) => <React.Fragment key={p.id}><Tab part={p} on={p === at} />{p.id === "pipeline" && <a href="#/app/market?tab=profile">Who we sell to</a>}</React.Fragment>)}</nav>
        <div className="set-body">
          {now === "broken" ? <Blank title="brain.json cannot be read" action={<a className="btn" href={`#/app/raw/${CONFIG_PATH}`}>Open it</a>}>There is a comma, a quote or a bracket out of place. Until it is corrected, nothing can be changed here.</Blank>
            : now ? <Open key={at.id} part={at} now={now} item={item} /> : <Skeleton title={false} lines={8} />}
        </div>
      </div>
    </div>
  );
};
