import React, { useEffect, useRef, useState } from "react";
import { go, useRoute } from "../../store";
import { NEW_FOLLOW_UP, openCapture, openPalette, writingIn } from "../base/events";
import { useFocusTrap } from "../base/useFocusTrap";

// Keyboard shortcuts for the whole app: G and a letter to go somewhere, one letter to create, "/" to search and "?" for the
// list. They do nothing while somebody types or with a panel open. Some screens add their own.

const GO: [string, string, string][] = [
  ["h", "Today", "#/app"],
  ["t", "To do", "#/app/todo"],
  ["p", "Pipeline", "#/app/pipeline"],
  ["c", "Companies", "#/app/companies"],
  ["e", "People", "#/app/people"],
  ["i", "Messages", "#/app/messages"],
  ["m", "Meetings", "#/app/meetings"],
  ["a", "Campaigns", "#/app/campaigns"],
  ["n", "Numbers", "#/app/numbers"],
  ["l", "Learnings", "#/app/learnings"],
  ["y", "Money", "#/app/money"],
  ["d", "Documents", "#/app/documents"],
  ["r", "Routines", "#/app/routines"],
  ["g", "Graph", "#/app/graph"],
  ["u", "Changes", "#/app/changes"],
  ["o", "Overdue, one by one", "#/app/queue?of=overdue"],
];
export const shortcutFor = (href: string) => {
  const x = GO.find(([, , h]) => h === href);
  return x ? `G ${x[0].toUpperCase()}` : "";
};

export const SECTIONS: { t: string; rows: [string, string][] }[] = [
  { t: "Go to", rows: GO.map(([k, t]) => [`G ${k.toUpperCase()}`, t]) },
  {
    t: "Create and search",
    rows: [
      ["C", "Note a call or message (on the page of a company, with it filled in)"],
      ["T", "New follow-up (on the page of a company, with it filled in)"],
      ["/  or  Ctrl K", "Search or do something. It opens with what you saw last"],
      ["Ctrl \\", "Fold or show the sidebar"],
      ["?", "The shortcuts"],
    ],
  },
  {
    t: "Companies and people",
    rows: [
      ["J  K", "Down and up the rows"],
      ["Space  or  Enter", "Quick look at the row"],
      ["X", "Select the row (with Shift, a range)"],
      ["↑  ↓", "With the quick look open, the one before and the next"],
      ["Enter", "With the quick look open, the whole page"],
      ["Esc", "Close the quick look"],
    ],
  },
  {
    t: "Tables of your own",
    rows: [
      ["J  K", "Down and up the rows"],
      ["E", "Write in the row that is marked. Enter keeps it, Tab goes to the next cell, Esc leaves it"],
      ["[  ]", "In a board, the card to the column before and after"],
    ],
  },
  {
    t: "Writing a page",
    rows: [
      ["/", "Headings, boxes, pictures, tables and code"],
      ["@", "A page, a company or a person. With a name that does not exist, a new page"],
      ["Ctrl K", "With words selected, a link"],
      ["Alt ↑  Alt ↓", "Move the block"],
      ["Ctrl Shift V", "Paste without its formatting"],
    ],
  },
  {
    t: "Queue (overdue, today, to send)",
    rows: [
      ["D", "Done"],
      ["P", "Postpone. Type \"Monday\", \"in 3 days\", \"15 Oct\"…"],
      ["R", "Note the call or message and mark it as done"],
      ["Y  ·  C", "To send: it went out · copy the message"],
      ["←  →", "Previous and next, without touching it"],
    ],
  },
  {
    t: "Campaigns",
    rows: [
      ["J  K", "Next and previous row of the queue"],
      ["A  ·  S", "Approve the text · skip it, with a reason"],
      ["E", "An approved one went out"],
    ],
  },
  {
    t: "Meeting mode (with text selected)",
    rows: [
      ["S", "Underline"],
      ["T", "Strike out"],
      ["R", "Highlight"],
      ["N", "Note on the text"],
      ["Esc", "Close the bar"],
    ],
  },
];

export const PANELS_OPEN = ".drawer-back, .pal-back, .sheet-back, .shortcuts-back, .dlg-back, .tour";
// Is somebody typing, or is a panel open? Then a letter is not a shortcut.
export const isBusy = (e: KeyboardEvent, open = PANELS_OPEN) => {
  const t = e.target as HTMLElement;
  return e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || !!document.querySelector(open);
};

export const Shortcuts: React.FC = () => {
  const { view, params } = useRoute();
  const writing = writingIn(view, params.get("t"));
  const [help, setHelp] = useState(false);
  const [g, setG] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, () => setHelp(false), help);
  const wait = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (writing || isBusy(e)) return;
      const key = e.key.toLowerCase();
      if (g) {
        setG(false);
        clearTimeout(wait.current);
        const to = GO.find(([l]) => l === key);
        if (!to) return;
        e.preventDefault();
        return go(to[2]);
      }
      if (e.key === "?") setHelp(true);
      else if (key === "g") {
        setG(true);
        wait.current = setTimeout(() => setG(false), 1500);
      } else if (key === "/") openPalette();
      else if (view === "queue") return; // The queue has its own letters.
      else if (key === "c") openCapture();
      else if (key === "t") {
        // The page of a company, or the quick look, opens it with the company filled in. If nobody does, To do opens it.
        const ev = new Event(NEW_FOLLOW_UP, { cancelable: true });
        window.dispatchEvent(ev);
        if (!ev.defaultPrevented) go(`#/app/todo?new=${Date.now()}`);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [g, help, view, writing]);
  return (
    <>
      {g && <div className="shortcut-group">G… <span className="muted">{GO.map(([k, t]) => `${k} ${t.toLowerCase().split(",")[0]}`).join(" · ")}</span></div>}
      {help && (
        <div className="shortcuts-back" onClick={() => setHelp(false)}>
          <div ref={box} className="shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <h2>Keyboard shortcuts</h2>
            <div className="shortcuts-cols">
            {SECTIONS.map((s) => (
              <div key={s.t} className="shortcuts-part">
                <h3>{s.t}</h3>
                {s.rows.map(([k, t]) => (
                  <div key={k + t} className="shortcut-row">
                    <span>{t}</span>
                    <span className="shortcut-keys">{k.split("  ").map((x, i) => <React.Fragment key={i}>{x === "or" || x === "·" ? <span className="muted"> {x} </span> : <kbd>{x}</kbd>}</React.Fragment>)}</span>
                  </div>
                ))}
              </div>
            ))}
            </div>
            <p className="muted small">They do nothing while you type in a field, and the letters do nothing in a page that is open to write. Esc closes this. What the words mean and the tour are in <a href="#/app/help" onClick={() => setHelp(false)}>Help</a>.</p>
          </div>
        </div>
      )}
    </>
  );
};
