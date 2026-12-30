import { useEffect } from "react";
import { config } from "../../lib/brain/config";
import { useCrm } from "../../lib/crm/crm";
import { companyName } from "../../lib/tables/lookup";
import { ownTables } from "../../lib/brain/ownTables";
import { useBrain, useRoute } from "../../store";

const NAMES: Record<string, string> = {
  "": "Today", todo: "To do", queue: "Queue", pipeline: "Pipeline", campaigns: "Campaigns", campaign: "Campaign", companies: "Companies", company: "Company", market: "Who we sell to", people: "People", contacts: "Activity log",
  meetings: "Meetings", meeting: "Meeting mode", messages: "Messages", gtm: "Go to market", numbers: "Numbers", learnings: "Learnings", ways: "Ways of working", money: "Money", documents: "Documents", graph: "Graph", search: "Search", create: "Create",
  comments: "Corrections", record: "Record a call", said: "What was said", routines: "Routines", tools: "Tools", changes: "Changes", "not-saved": "Not saved", connect: "Connect", settings: "Settings", help: "Help",
};

// The tab of the browser says which screen it is, to tell several apart.
export const TabTitle: React.FC = () => {
  const { view, rest } = useRoute();
  const { titleFor, sha } = useBrain();
  const crm = useCrm();
  const name = view === "doc" && rest ? titleFor(rest) : (view === "edit" || view === "raw") && rest ? `Editing ${titleFor(rest)}` : view === "company" && crm ? companyName(crm, rest) : view === "table" ? ownTables().find((t) => t.id === rest)?.name ?? rest : NAMES[view] ?? "";
  const title = [name, sha ? config().company : "Brain"].filter(Boolean).join(" · ");
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => void (document.title = before);
  }, [title]);
  return null;
};
