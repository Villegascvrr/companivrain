import React, { useState } from "react";
import { Copy, Ellipsis, type LucideIcon } from "lucide-react";
import { member, memberClass, memberName } from "../../lib/brain/config";
import { useRoute } from "../../store";
import { AskAgent, hasHelp, PageHelp, useAsks } from "../first/Guide";
import { type Entry, MenuButton } from "./Menu";
import { useNarrow } from "../../lib/screen/useNarrow";
import { daysBetween, isDate, readable, today } from "../../lib/text/dates";

// The common pieces of the interface. They only show things: they neither read nor write the brain.

export const Ico: React.FC<{ i: LucideIcon; size?: number; className?: string; title?: string }> = ({ i: I, size = 16, className, title }) => (
  <I size={size} strokeWidth={1.75} className={`ico ${className ?? ""}`} aria-hidden={title ? undefined : true} aria-label={title} />
);

// The top of every page: title with its "?", one line of context (what it is and how many), and on the right the one thing
// that is done most here (`actions`). Everything else goes in the menu (`more`), with the questions for the agent at the end.
// On a phone the line of context goes behind the "?", unless the page is nothing without it (`keep`).
export const PageHead: React.FC<{ title: React.ReactNode; context?: React.ReactNode; actions?: React.ReactNode; more?: (Entry | false | null | undefined)[]; before?: React.ReactNode; className?: string; keep?: boolean }> = ({ title, context, actions, more, before, className, keep }) => {
  const { view } = useRoute();
  return (
    <header className={`ph ${className ?? ""}`}>
      {before && <div className="ph-before">{before}</div>}
      <div className="ph-title"><h1 className="doc-title">{title}</h1><PageHelp context={keep ? undefined : context} /></div>
      <div className="ph-actions"><MoreMenu more={more} />{actions}</div>
      {context && <div className={`ph-ctx ${keep || !hasHelp(view) ? "keep" : ""}`}>{context}</div>}
    </header>
  );
};

// What is done less often on a page. With nothing in it but the questions, the questions have their own button.
export const MoreMenu: React.FC<{ more?: (Entry | false | null | undefined)[]; label?: string }> = ({ more, label = "More" }) => {
  const [asking, setAsking] = useState(false);
  const asks = useAsks();
  const narrow = useNarrow();
  const items = (more ?? []).filter((e): e is Entry => !!e);
  if (!items.length && (!narrow || !asks.length)) return <AskAgent />;
  return (
    <>
      <MenuButton label={label} className="page-more" side="right" items={() => (asks.length ? [...items, ...(items.length ? ["-" as const] : []), { t: "Copy a question for the agent", i: Copy, run: () => setAsking(true) }] : items)}><Ico i={Ellipsis} /></MenuButton>
      <AskAgent held={{ open: asking, set: setAsking }} />
    </>
  );
};

export const Section: React.FC<{ title: React.ReactNode; n?: number | string; extra?: React.ReactNode; children?: React.ReactNode; className?: string; id?: string }> = ({ title, n, extra, children, className, id }) => (
  <section className={`sec ${className ?? ""}`} id={id}>
    <div className="sec-h">
      <h2>{title}{n !== undefined && <span className="sec-n">{n}</span>}</h2>
      {extra && <div className="sec-x">{extra}</div>}
    </div>
    {children}
  </section>
);

// "today", "tomorrow", "yesterday", "3 days ago", "in 5 days", "2 weeks ago". "no date" if it is not one.
export const relDate = (d: string, from = today()): string => {
  if (!isDate(d)) return "no date";
  const n = daysBetween(from, d);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  const a = Math.abs(n);
  const t = a < 14 ? `${a} days` : a < 60 ? `${Math.round(a / 7)} weeks` : `${Math.round(a / 30)} months`;
  return n < 0 ? `${t} ago` : `in ${t}`;
};
export const dateTone = (d: string, from = today()): "" | "late" | "today" => (!isDate(d) ? "" : d < from ? "late" : d === from ? "today" : "");
export const RelDate: React.FC<{ d: string; className?: string }> = ({ d, className }) => (
  <span className={`rel-date ${dateTone(d)} ${className ?? ""}`} title={isDate(d) ? readable(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : undefined}>
    {relDate(d)}
  </span>
);

// Who carries something: the initial on the colour of that person.
export const Owner: React.FC<{ who: string; size?: "sm" | "md"; withName?: boolean }> = ({ who, size = "sm", withName }) => {
  const name = who ? memberName(who) : "No owner";
  return (
    <span className={`owner ${size}`} title={name}>
      <span className={`owner-a ${memberClass(who)}`} aria-hidden>{who === "agent" ? "AI" : member(who) ? name[0].toUpperCase() : "?"}</span>
      {withName && <span className="owner-n">{name}</span>}
    </span>
  );
};

// Nothing here: an icon, a sentence and what to do about it.
export const Blank: React.FC<{ i?: LucideIcon; title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; compact?: boolean }> = ({ i, title, children, action, compact }) => (
  <div className={`blank ${compact ? "compact" : ""}`}>
    {i && <Ico i={i} size={compact ? 18 : 22} className="blank-i" />}
    <div className="blank-t">{title}</div>
    {children && <div className="blank-d">{children}</div>}
    {action && <div className="blank-actions">{action}</div>}
  </div>
);

// If a screen fails, it says so in its place and the rest of the app goes on working.
export class Barrier extends React.Component<{ at: string; children: React.ReactNode }, { error: Error | null; at: string }> {
  state = { error: null as Error | null, at: this.props.at };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  static getDerivedStateFromProps(p: { at: string }, s: { error: Error | null; at: string }) {
    return p.at !== s.at ? { error: null, at: p.at } : null;
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page">
        <Blank title="This screen could not be shown" action={<button onClick={() => window.location.reload()}>Reload</button>}>
          {this.state.error.message}. Reload the page and try again.
        </Blank>
      </div>
    );
  }
}
