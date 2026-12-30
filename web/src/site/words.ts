// Files, said in the words of somebody who has never opened the folder.
const WORDS: Record<string, string> = {
  "crm/companies.csv": "Companies",
  "crm/people.csv": "People",
  "crm/deals.csv": "Deals",
  "crm/interactions.csv": "Calls and messages",
  "crm/follow-ups.csv": "Follow-ups",
  "STATE.md": "Where the company is",
  "goals.md": "Goals",
  "decisions.md": "Decisions",
  "crm/do-not-contact.csv": "Who we do not write to",
  "money/expenses.csv": "Expenses",
  "money/subscriptions.csv": "Subscriptions",
  "money/inbox.csv": "Receipts from the phone",
  "playbooks/guard.json": "What we never send",
  "playbooks/pricing.md": "Prices",
  "playbooks/ways.csv": "Ways of working",
  "playbooks/ways-seen.csv": "What each person has heard",
  "context/lessons.md": "Mistakes we made once",
  "crm/stage-history.csv": "When each deal moved",
  "routines/routines.json": "The work that runs alone",
  "playbooks/outreach.md": "How we write",
  "playbooks/messages.md": "Rules for messages, with the reasons",
  "playbooks/first-contact.md": "From a name to an answer",
  "playbooks/cold-email.md": "Writing to strangers, the law and the mailbox",
  "playbooks/calling.md": "Calling somebody who does not expect it",
  "routines/routine-log.csv": "The log of what ran",
};
const LIKE: [RegExp, string][] = [
  [/^archive\//, "The archive"],
  [/^\.claude\/skills\//, "How the agent does it"],
  [/^campaigns\//, "The list of the campaign"],
  [/^crm\//, "Customers"],
  [/^money\//, "Money"],
  [/^meetings\//, "Meetings"],
  [/morning/, "The morning page"],
  [/pipeline-review/, "A review of every deal"],
  [/week/, "The review of the week"],
  [/signals/, "Who could need us now"],
  [/^notes\//, "A note"],
  [/^context\//, "Who we are"],
  [/^playbooks\//, "How we do things"],
];
export const wordFor = (path: string) => WORDS[path] ?? LIKE.find(([like]) => like.test(path))?.[1] ?? path;
const low = (s: string) => s[0].toLowerCase() + s.slice(1);

/** "calls and messages, deals and follow-ups". The log is in every routine, so it says nothing. */
export function inWords(paths: string[], most = Infinity) {
  const every = [...new Set(paths.filter((p) => p !== "routines/routine-log.csv").map((p) => low(wordFor(p))))];
  const all = every.length > most + 1 ? [...every.slice(0, most), `${every.length - most} more`] : every;
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : (all[0] ?? "a line in the log");
}
/** A sentence with a command or a file in it is for somebody who already knows the folder. */
export const isPlain = (s: string) => !/python3|scripts\/|\.(md|csv|json|py|sh)\b|\w\/(\s|$|\.)/.test(s);
