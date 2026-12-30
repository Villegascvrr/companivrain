import React, { Suspense, useEffect } from "react";
import { Capture } from "./components/crm/Capture";
import { Connect } from "./components/first/Connect";
import { Dialogs } from "./components/base/Dialog";
import { ExampleBand } from "./components/frame/ExampleBand";
import { LinkPreview } from "./components/docs/Links";
import { MobileBar } from "./components/frame/MobileBar";
import { OldNote } from "./components/docs/OldNote";
import { RecordingNow } from "./components/meetings/RecordingNow";
import { Palette } from "./components/frame/Palette";
import { Skeleton } from "./components/base/Skeleton";
import { Shortcuts } from "./components/frame/Shortcuts";
import { Sidebar } from "./components/frame/Sidebar";
import { TabTitle } from "./components/base/TabTitle";
import { Toaster } from "./components/base/Toast";
import { Tour } from "./components/first/Tour";
import { Barrier } from "./components/base/ui";
import { Unread } from "./components/base/Unread";
import { WriteMessage } from "./components/crm/WriteMessage";
import { Campaign } from "./screens/Campaign";
import { Campaigns } from "./screens/Campaigns";
import { Changes } from "./screens/Changes";
import { Comments } from "./screens/Comments";
import { Companies } from "./screens/Companies";
import { MarketScreen } from "./screens/market/Market";
import { Company } from "./screens/Company";
import { Contacts } from "./screens/Contacts";
import { Create } from "./screens/Create";
import { Documents } from "./screens/Documents";
import { DocView } from "./screens/DocView";
import { Help } from "./screens/Help";
import { Learnings } from "./screens/Learnings";
import { MeetingMode } from "./screens/MeetingMode";
import { Meetings } from "./screens/Meetings";
import { Messages } from "./screens/Messages";
import { Money } from "./screens/Money";
import { NotSaved } from "./screens/NotSaved";
import { Gtm } from "./screens/Gtm";
import { Numbers } from "./screens/Numbers";
import { People } from "./screens/People";
import { Pipeline } from "./screens/Pipeline";
import { Queue } from "./screens/Queue";
import { Routines } from "./screens/Routines";
import { Tools } from "./screens/Tools";
import { Search } from "./screens/Search";
import { Settings } from "./screens/Settings";
import { Today } from "./screens/Today";
import { Todo } from "./screens/Todo";
import { Ways } from "./screens/Ways";
import { useBrain, useRoute } from "./store";
import { useScrollPlace } from "./lib/screen/scrollPlace";
import "./components/base/menu.css";
import "./components/first/onboarding.css";
import "./components/frame/phone.css"; // The last one, because it has the last word on a phone.

// The editors and the recorder are heavy, so they load when somebody opens one.
const OwnTable = React.lazy(() => import("./screens/OwnTable").then((m) => ({ default: m.OwnTable })));
const DocEditor = React.lazy(() => import("./screens/DocEditor").then((m) => ({ default: m.DocEditor })));
const Graph = React.lazy(() => import("./screens/Graph").then((m) => ({ default: m.Graph })));
const Record = React.lazy(() => import("./screens/Record").then((m) => ({ default: m.Record })));
const Said = React.lazy(() => import("./screens/Said").then((m) => ({ default: m.Said })));
const RawEditor = React.lazy(() => import("./screens/RawEditor").then((m) => ({ default: m.RawEditor })));

type Route = { rest: string; params: URLSearchParams };
// Every screen of the app and its address, after #/app/.
const SCREENS: Record<string, (r: Route) => React.ReactNode> = {
  "": () => <Today />,
  todo: () => <Todo />,
  queue: ({ params }) => <Queue key={params.get("of") ?? ""} />,
  pipeline: () => <Pipeline />,
  campaigns: () => <Campaigns />,
  campaign: ({ rest }) => <Campaign key={rest} id={rest} />,
  companies: () => <Companies />,
  company: ({ rest }) => <Company key={rest} id={rest} />,
  market: () => <MarketScreen />,
  people: () => <People />,
  contacts: () => <Contacts />,
  meetings: () => <Meetings />,
  meeting: ({ rest }) => <MeetingMode key={rest} path={rest} />,
  record: ({ params }) => <Record key={params.get("take") ?? ""} params={params} />,
  said: () => <Said />,
  messages: () => <Messages />,
  gtm: () => <Gtm />,
  numbers: () => <Numbers />,
  learnings: () => <Learnings />,
  ways: () => <Ways />,
  money: () => <Money />,
  documents: () => <Documents />,
  table: ({ rest }) => <OwnTable key={rest} id={rest} />,
  doc: ({ rest, params }) => <DocView path={rest} anchor={params.get("h")} />,
  edit: ({ rest }) => (rest.endsWith(".md") ? <DocEditor key={rest} path={rest} /> : <RawEditor key={rest} path={rest} />),
  raw: ({ rest }) => <RawEditor key={rest} path={rest} />,
  graph: () => <Suspense fallback={<Skeleton page lines={12} />}><Graph /></Suspense>,
  search: () => <Search />,
  create: ({ params }) => <Create key={params.get("t") ?? ""} />,
  comments: () => <Comments />,
  routines: () => <Routines />,
  tools: () => <Tools />,
  changes: () => <Changes />,
  settings: ({ rest, params }) => <Settings part={rest} item={params.get("item") ?? ""} />,
  "not-saved": () => <NotSaved />,
  help: () => <Help />,
};

const loadMarkdown = () => void import("./components/docs/MarkdownImpl");

export const App: React.FC = () => {
  const { session, sha, error } = useBrain();
  const { view, rest, params } = useRoute();
  const ready = !!sha;
  const scrolls = useScrollPlace(`${view}/${rest}`);
  // With the screen painted and the browser idle, the Markdown engine comes in, so the first document does not wait for it.
  useEffect(() => {
    if (!ready) return;
    if ("requestIdleCallback" in window) window.requestIdleCallback(loadMarkdown);
    else setTimeout(loadMarkdown, 2000);
  }, [ready]);

  if (!session || view === "connect")
    return (
      <>
        <Connect />
        <TabTitle />
        <Dialogs />
      </>
    );
  const screen = SCREENS[view] ?? SCREENS[""];
  return (
    <div className="app">
      <button className="skip" onClick={() => document.querySelector<HTMLElement>("main")?.focus()}>Skip to content</button>
      <Sidebar />
      <main tabIndex={-1} {...scrolls}>
        <ExampleBand />
        <OldNote />
        <Unread />
        <Barrier at={`${view}/${rest}`}>
          {ready ? <Suspense fallback={<div className="page muted">Opening…</div>}>{screen({ rest, params })}</Suspense> : <div className="page"><div className={error ? "error" : "muted"}>{error ? `The brain could not be opened. ${error}` : "Opening the brain…"}</div></div>}
        </Barrier>
      </main>
      <Palette />
      <Capture />
      <WriteMessage />
      <Shortcuts />
      <Tour />
      <LinkPreview />
      <TabTitle />
      <MobileBar />
      <RecordingNow />
      <Toaster />
      <Dialogs />
    </div>
  );
};
