// What the front page and the README both say of the product, once. web/tests/context.test.ts looks for the source of each
// figure, and fails if the page, the README or the source changes alone.
import type { ReactNode } from "react";
import { CODE } from "./code";

export const DOCS = "https://code.claude.com/docs/en";
export const file = (path: string) => `${CODE}/blob/main/${path}`;

/** Each one is what a script prints or what a test does. */
export const FIGURES = {
  /** tests/attacks/test_attacks.py prints it, and SECURITY.md says it */
  attacks: 59, stopped: 46, through: 13,
  /** PEOPLE, in tests/test_many.py */
  saving: 20,
  /** EVERY, in scripts/others.py */
  look: 45,
  /** tests/skills/RESULTS.md, the first round and not the best one */
  cases: 15, whole: 9,
  /** rules.json */
  lost: 83,
};
const F = FIGURES;

/** Who runs on it. They are not of this repository: they are of the private version of HeavyDeals, which nobody outside can count, so
 *  the page says so and says the day. Commits of main, documents in Markdown, contacts without the drafts, lessons and skills. */
export const PRIVATE: { day: string; counted: [n: string, what: string, more: string][] } = {
  day: "29 December 2026",
  counted: [
    ["8,204", "saves", "to the main branch, each one checked and merged by itself"],
    ["1,876", "documents,", "from decisions to meeting notes"],
    ["7,100", "calls, messages and meetings", "in the log"],
    ["300", "lessons", "written down after something went wrong"],
    ["24", "skills,", "from noting a call to the Friday review"],
  ],
};

export const NEED: [string, ReactNode][] = [
  ["Claude Code", <>The program of Anthropic in which Claude reads and changes the files of a folder. It has a desktop app, so you do not need a terminal. <a href={`${DOCS}/desktop-quickstart`}>How to get it</a>. The free account of Claude does not include it. <a href={`${DOCS}/setup#authenticate`}>Which accounts do</a>. With Codex, Cursor or Antigravity, <a href="#/tools/elsewhere">this is what works</a></>],
  ["A GitHub account", <>Your folder lives there, in a private repository. That is a place that keeps every version and opens only to the people you invite.</>],
  ["Git and Python 3.9", <>Two programs that many computers already have. If yours does not, Claude Code tells you how to get them.</>],
];
/** The limits. Each one is also in the README, with the same id in a comment of the test. */
export const LIMITS: { id: string; name: string; text: ReactNode }[] = [
  { id: "send", name: "It does not write to anybody alone", text: <>You send. If you turn it on, Claude Code sends one email after your yes to that exact text. LinkedIn and WhatsApp always go by hand.</> },
  { id: "contacts", name: "It does not sell you contacts", text: <>There is no database of companies inside. It looks in fairs, public registers and websites, and in the lists that you bring.</> },
  { id: "everybody", name: "Everybody sees everything", text: <>Whoever can open the folder can read all of it. There are no permissions by row or by team, so it is not for a big company.</> },
  { id: "model", name: "What you write goes to the model", text: <>Claude reads what it needs to answer. Think about the personal data of your contacts before you write it down.</> },
  { id: "brake", name: "It is a brake, not a wall", text: <>We tried {F.attacks} attacks on it. {F.stopped} are stopped and {F.through} get through, and <a href={file("SECURITY.md#what-gets-through")}>each of those is written down</a>.</> },
  { id: "keys", name: "It is not a place for passwords", text: <>It knows some forty kinds of key and refuses to save them. It cannot see one in a picture.</> },
  { id: "live", name: "It is not two people typing in one page", text: <>What the others do arrives when they save. While you work, your conversation looks every {F.look} seconds.</> },
  { id: "skills", name: "The skills are not perfect", text: <>We set cases with a trap, and {F.whole} of {F.cases} passed every check in the first round. The other six were faults of ours. The agent had the folder and not our hooks, the scripts that run by themselves, and did each case once. <a href={file("tests/skills/RESULTS.md")}>Every result</a></> },
  { id: "systems", name: "We have only worked with it on Linux", text: <>Its tests pass on macOS and Windows too, and nobody has used it there day after day yet. If something fails, <a href={`${CODE}/issues`}>tell us</a>.</> },
];
