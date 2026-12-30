import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCrm } from "../../lib/crm/crm";
import { noAccents } from "../../lib/docs/docs";
import { readRecents } from "../../lib/screen/recents";
import { findByName, type Found } from "../../lib/text/search";
import { DECISIONS_PATH } from "../../lib/docs/learnings";
import { useFile } from "../../lib/screen/useFile";
import { fileHref, go, useBrain } from "../../store";
import { queuedHref } from "../../screens/work/campaignLists";
import { routineNames } from "../../screens/work/names";
import { useQueued } from "../../screens/work/useQueue";
import { openCapture, PALETTE, startTour } from "../base/events";

// Ctrl K: find anything by its name and do things without knowing where they are.

const actions = (): Found[] => [
  { kind: "Create", title: "Note a call or message", sub: "Who it was, what was said and what comes next", words: "log contact visit meeting whatsapp email spoke talked interaction", run: openCapture },
  { kind: "Create", title: "New follow-up", sub: "Something to do, with a day and an owner", words: "add task reminder to do remind me", href: `#/app/todo?new=${Date.now()}` },
  { kind: "Create", title: "New deal", sub: "Something that a company may buy", words: "add sale opportunity order", href: `#/app/pipeline?new=${Date.now()}` },
  { kind: "Create", title: "New campaign", sub: "First messages to people who do not know us", words: "add cold emails outreach prospecting", href: "#/app/campaigns?new=1" },
  { kind: "Create", title: "New company", sub: "A customer, a partner or a supplier, with somebody who works there", words: "add customer client prospect lead person", href: "#/app/create?t=company" },
  { kind: "Create", title: "Paste a list of customers", sub: "From a spreadsheet or a CSV", words: "import excel csv companies contacts upload bring", href: "#/app/create?t=list" },
  { kind: "Create", title: "Prepare a meeting", sub: "What we know, the goal and the questions", words: "new visit agenda", href: "#/app/create?t=prepare" },
  { kind: "Create", title: "Notes of a meeting", sub: "What was said and what was agreed", words: "write minutes transcript", href: "#/app/create?t=notes" },
  { kind: "Create", title: "Record a call or a meeting", sub: "Or bring a recording. It becomes text with who said what", words: "audio voice memo transcribe transcript microphone zoom translate", href: "#/app/record" },
  { kind: "Create", title: "New decision", sub: "What was decided, who and why", words: "write decide", href: "#/app/create?t=decision" },
  { kind: "Create", title: "New expense", sub: "What it was, who paid and the receipt", words: "add receipt spend paid money invoice", href: `#/app/money?new=${Date.now()}` },
  { kind: "Create", title: "Send a receipt", sub: "A photo or a PDF. The agent writes the expense", words: "add photo invoice bill ticket scan", href: `#/app/money?t=receipts&new=receipt${Date.now()}` },
  { kind: "Create", title: "New routine", sub: "Something that runs by itself at its hour", words: "add schedule automation task every day", href: "#/app/routines?new=1" },
  { kind: "Create", title: "New page", sub: "Blank, or from a template", words: "blank document note write file template", href: "#/app/create?t=blank" },
  { kind: "Create", title: "New table", sub: "Your own rows and columns, as a table, a board or a calendar", words: "database board kanban calendar list spreadsheet notion own", href: "#/app/create?t=table" },
  { kind: "Create", title: "Invite a teammate", sub: "What to send them, and what they need", words: "add user person team colleague share access", href: "#/app/create?t=invite" },
  { kind: "Go to", title: "Today", words: "home start day", href: "#/app" },
  { kind: "Go to", title: "To do", words: "tasks follow-ups reminders pending", href: "#/app/todo" },
  { kind: "Go to", title: "Overdue, one by one", sub: "What is late, one after another", words: "queue", href: "#/app/queue?of=overdue" },
  { kind: "Go to", title: "Today, one by one", sub: "What is for today, one after another", words: "queue", href: "#/app/queue?of=today" },
  { kind: "Go to", title: "Messages to send, one by one", sub: "Copy, open and say that they went out", words: "queue drafts", href: "#/app/queue?of=send" },
  { kind: "Go to", title: "Pipeline", words: "deals sales board opportunities", href: "#/app/pipeline" },
  { kind: "Go to", title: "Campaigns", sub: "Who gets a first message, what it says and what came of it", words: "cold emails outreach", href: "#/app/campaigns" },
  { kind: "Go to", title: "Companies", words: "customers clients accounts", href: "#/app/companies" },
  { kind: "Go to", title: "People", words: "contacts persons", href: "#/app/people" },
  { kind: "Go to", title: "Activity log", sub: "Every call, message, meeting and visit", words: "contacts interactions history", href: "#/app/contacts" },
  { kind: "Go to", title: "Messages", sub: "Drafts waiting to be sent, and what came in", words: "inbox answers", href: "#/app/messages" },
  { kind: "Go to", title: "Go to market", sub: "The goal, the steps that are missing, the bets and what each number hides", words: "gtm strategy plan positioning forecast win rate cac payback map", href: "#/app/gtm" },
  { kind: "Go to", title: "Numbers", sub: "Activity, answers by channel and where deals get stuck", words: "metrics statistics report results", href: "#/app/numbers" },
  { kind: "Go to", title: "Ways of working", sub: "How things are done here, who changed them and why", words: "rules process playbook how", href: "#/app/ways" },
  { kind: "Go to", title: "Learnings", sub: "Lessons, decisions and what does not add up", words: "mistakes", href: "#/app/learnings" },
  { kind: "Go to", title: "Money", sub: "Expenses, subscriptions and what is to give back", words: "spending costs", href: "#/app/money" },
  { kind: "Go to", title: "Everything that was said", sub: "Look for it in calls, notes and messages, with its day and minute", words: "transcript quote when did they say call words", href: "#/app/said" },
  { kind: "Go to", title: "Meetings", words: "calendar agenda", href: "#/app/meetings" },
  { kind: "Go to", title: "Decisions", sub: "What was decided, who and why", href: fileHref(DECISIONS_PATH) },
  { kind: "Go to", title: "Graph", words: "map network", href: "#/app/graph" },
  { kind: "Go to", title: "Documents", words: "files notes pages", href: "#/app/documents" },
  { kind: "Go to", title: "Routines", sub: "What runs by itself, the agents and the skills", words: "automations scheduled tasks agent", href: "#/app/routines" },
  { kind: "Go to", title: "Tools", sub: "What helps your agent, the connections, the environment and the settings explained", words: "scrapling scraping pdf mcp connectors environment hooks permissions install", href: "#/app/tools" },
  { kind: "Go to", title: "Settings", sub: "The company, its lists, your own fields and the sidebar", words: "configuration options currency logo custom fields channels change", href: "#/app/settings" },
  { kind: "Go to", title: "Settings: pipelines and their stages", sub: "Add a pipeline, rename, order or remove a stage, and what it needs", words: "edit change columns pipeline expansion renewals partners investors", href: "#/app/settings/pipeline" },
  { kind: "Go to", title: "Settings: people", sub: "Who works here, and who has left", words: "team colleague teammate add", href: "#/app/settings/people" },
  { kind: "Go to", title: "Changes", sub: "What you have edited since you opened the app", words: "undo history", href: "#/app/changes" },
  { kind: "Go to", title: "State of the company", words: "status summary", href: fileHref("STATE.md") },
  { kind: "Help", title: "Help", sub: "What the words and the pages mean, and the shortcuts", words: "how what is this explain guide manual support glossary", href: "#/app/help" },
  { kind: "Help", title: "Take the tour", sub: "How it sells, or how the team and the agent work", words: "help show me around start learn", run: () => startTour() },
  { kind: "Help", title: "Where the agent is", sub: "How to talk to it, and where to paste a question", words: "help claude code ai assistant ask chat", href: "#/app/help?s=agent" },
];

export const Palette: React.FC = () => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    const on = () => setOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener(PALETTE, on);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener(PALETTE, on);
    };
  }, []);
  return open ? <Box onClose={() => setOpen(false)} /> : null;
};

const Box: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { files, tree, titleFor } = useBrain();
  const routines = useFile("routines/routines.json");
  const crm = useCrm();
  const docs = useMemo(() => files.filter((f) => f.path.endsWith(".md")).map((f) => {
    const title = titleFor(f.path);
    return { path: f.path, title, plain: noAccents(title) };
  }), [files, titleFor]);
  const decisions = useFile(DECISIONS_PATH) ?? "";
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const queued = useQueued();
  const rows = useMemo(() => queued.map((x) => ({ kind: "Campaign", title: x.row.company, sub: [x.row.name, x.row.queue_id, x.row.status].filter(Boolean).join(" · "), href: queuedHref(x) })), [queued]);
  const items = useMemo(() => findByName(q, crm, docs, q.trim() ? [...actions(), ...routineNames(tree, routines)] : actions(), readRecents(), fileHref, decisions, rows), [q, crm, docs, decisions, rows, tree, routines]);

  useEffect(() => setAt(0), [q]);
  useEffect(() => void list.current?.querySelector(".pal-item.on")?.scrollIntoView({ block: "nearest" }), [at]);

  const run = (it: Found) => {
    onClose();
    if (it.run) it.run();
    else if (it.href) go(it.href);
  };
  return (
    <div className="pal-back" onClick={onClose}>
      <div className="pal" role="dialog" aria-label="Search or create" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="A company, a person, a question, or what you want to do"
          aria-label="Search or create"
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt((s) => Math.min(s + 1, items.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter" && items[at]) run(items[at]);
          }}
        />
        <div className="pal-list" ref={list}>
          {items.map((it, i) => (
            <button key={`${it.kind}-${it.title}-${i}`} className={`pal-item ${i === at ? "on" : ""}`} onMouseEnter={() => setAt(i)} onClick={() => run(it)}>
              <span className="pal-kind">{it.kind}</span>
              <span className="pal-title">{it.title}</span>
              {it.sub && <span className="pal-sub">{it.sub}</span>}
            </button>
          ))}
        </div>
        <div className="pal-foot muted small">↑ ↓ to move · Enter to open · Esc to close</div>
      </div>
    </div>
  );
};
