import type { Crm } from "../crm/crm";
import type { Ask } from "../screen/help";
import { GUIDE_ME } from "../screen/help";

// The first steps of a brain that knows nothing yet. Each one is ticked by what is written in the files, so it does not
// matter who did it, or whether it was the app or the agent.

export const FIRST_LIST = "notes/start-here.md";
export type First = { goals: string; company: string; crm: Crm; people: number; paths: readonly string[] };
export type Step = { id: string; t: string; d: string; done: boolean; go?: { t: string; href?: string; run?: "capture" }[]; ask?: Ask };

// The text under a heading of a document, up to the next one.
const under = (text: string, heading: RegExp) => {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^##\s/.test(l) && heading.test(l));
  if (at < 0) return "";
  const end = lines.findIndex((l, i) => i > at && /^##?\s/.test(l));
  return lines.slice(at + 1, end < 0 ? undefined : end).join("\n").trim();
};
const known = (text: string) => !!text && !/^(unknown|pending)\b/i.test(text);

export const stepsOf = ({ goals, company, crm, people, paths }: First): Step[] => [
  {
    id: "goal", t: "Write what you want to achieve", d: "One number and one date. Everything else is measured against it.",
    done: known(under(goals, /goal/i)),
    go: [{ t: "Write it", href: "#/app/edit/goals.md" }],
  },
  {
    id: "stages", t: "Check the stages of your sales", d: "The steps from the first contact to a yes. Each one says what the buyer did to get there. Rename them so that they say what you say.",
    done: crm.deals.length > 0,
    go: [{ t: "See them", href: "#/app/settings/pipeline" }],
  },
  {
    id: "company", t: "Add your first customer", d: "One is enough to begin. If you have a list in a spreadsheet, paste it.",
    done: crm.companies.length > 0,
    go: [{ t: "Add one", href: "#/app/create?t=company" }, { t: "Paste a list", href: "#/app/create?t=list" }],
  },
  {
    id: "call", t: "Tell it your last call or message", d: "In Claude Code, in a sentence, or here by hand. Who it was, what was said and what comes next. This is the habit that matters.",
    done: crm.interactions.length > 0,
    go: [{ t: "Note it", run: "capture" }],
  },
  {
    id: "agent", t: "Let the agent interview you", d: "It asks about the company, one question at a time, and writes the answers in their files.",
    done: paths.includes(FIRST_LIST) || known(under(company, /do not do/i)),
    ask: { t: "Copy what to say", p: GUIDE_ME },
  },
  {
    id: "team", t: "Invite whoever sells with you", d: "They see the same things, and what they note has their name.",
    done: people > 1,
    go: [{ t: "How to invite", href: "#/app/create?t=invite" }],
  },
];
