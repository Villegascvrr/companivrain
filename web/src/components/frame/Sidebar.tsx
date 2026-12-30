import React, { useEffect, useState } from "react";
import { ArrowLeft, BookOpenText, Bot, Building2, CalendarDays, ChartColumn, ChevronRight, ChevronsUpDown, CircleCheck, CircleHelp, Ellipsis, FileText, Flag, Footprints, History, Info, Lightbulb, LogOut, type LucideIcon, Mail, PanelLeftClose, PanelLeftOpen, PhoneCall, Plug, Plus, Route, Scale, Search, Send, Settings, SquareKanban, Sun, Wallet, Waypoints, Wrench } from "lucide-react";
import { config, member, memberClass, memberName, settingsHref, team } from "../../lib/brain/config";
import { daysToExpire, expiresIn } from "../../lib/github/github";
import { DECISIONS_PATH } from "../../lib/docs/learnings";
import { useLocal } from "../../lib/screen/local";
import { hasSite } from "../../lib/brain/site";
import { fileHref, go, useBrain, useFavourites, useRoute } from "../../store";
import { MENU, openCapture, openPalette } from "../base/events";
import { Logo } from "./Logo";
import { shortcutFor } from "./Shortcuts";
import { type SideCount, useSideCounts } from "./sideCounts";
import { PageTree } from "../docs/PageTree";
import { clearToasts, toast } from "../base/Toast";
import { SideViews } from "../tables/Views";
import { Ico } from "../base/ui";

// How the saving goes, in words, at the foot of the sidebar.
export const SaveBadge: React.FC = () => {
  const { session, saveState: s, retrySave, rescued } = useBrain();
  const left = rescued.length > 0 && <a className="save bad" href="#/app/not-saved">{rescued.length === 1 ? "1 change not saved" : `${rescued.length} changes not saved`}</a>;
  // On a phone this is behind the menu, and "Changes saved, Undo" could still be on the screen, so it is also said there.
  const wrong = s.kind === "error" ? s.msg : "";
  useEffect(() => {
    if (!wrong) return;
    clearToasts();
    toast(wrong, undefined, true);
  }, [wrong]);
  if (s.kind === "idle") return left || null;
  if (s.kind === "error")
    return (
      <div className="save bad">
        {s.msg} {!s.conflict && <button className="link" onClick={retrySave}>Try again</button>}
        {left}
      </div>
    );
  const saved = session?.kind === "example" ? "Saved here until you reload" : "Saved, everybody can see it";
  return (
    <>
      <div className={`save ${s.kind}`}>{{ pending: "Changes to send…", saving: "Saving…", saved }[s.kind]}</div>
      {left}
    </>
  );
};

// Without a valid token nothing can be saved, so it warns two weeks before.
const Expiry: React.FC = () => {
  const { session } = useBrain();
  const d = session?.kind === "github" ? daysToExpire(session.expires) : null;
  if (d === null || d > 14) return null;
  return <div className="save bad">Your GitHub token {expiresIn(d)}. Make another one and connect again.</div>;
};

const PeopleMenu: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { me, switchPerson } = useBrain();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    window.addEventListener("click", onClose);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("click", onClose);
    };
  }, [onClose]);
  return (
    <div className="pop who-pop" role="menu">
      <div className="side-label">See it as</div>
      {team().map((p) => (
        <button key={p.id} role="menuitemradio" aria-checked={p.id === me} className={`who-opt ${p.id === me ? "on" : ""}`} onClick={() => switchPerson(p.id)}>
          <span className={`who-a ${memberClass(p.id)}`} aria-hidden>{p.name[0]}</span>
          <span><b>{p.name}</b><span className="muted small">{p.role}</span></span>
        </button>
      ))}
      <button className="who-opt" onClick={() => go("#/app/connect")}><Ico i={Plug} /><span>Connect your own brain</span></button>
      {hasSite && <button className="who-opt" onClick={() => go("#/")}><Ico i={Info} /><span>About this project</span></button>}
    </div>
  );
};

export const Sidebar: React.FC = () => {
  const { session, me, sha, leave, updatedAt, oldFrom, error, loading, titleFor } = useBrain();
  const { view, rest } = useRoute();
  const { favourites } = useFavourites();
  const example = session?.kind === "example";
  const current = view === "doc" || view === "edit" ? rest : "";
  const counts = useSideCounts(me);

  // On a phone the sidebar is a menu that opens from the bar at the bottom.
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(MENU, on);
    return () => window.removeEventListener(MENU, on);
  }, []);
  const route = `${view}/${rest}`;
  useEffect(() => setOpen(false), [route]);

  // On a computer it folds to a column of icons, to leave room for the document.
  const [folded, setFolded] = useLocal("sidebar-folded", false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "\\") return;
      e.preventDefault();
      setFolded(!folded);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [folded]); // eslint-disable-line react-hooks/exhaustive-deps

  const nav = (href: string, text: string, icon: LucideIcon, on: boolean, n?: SideCount | null) => {
    // What the company hides in Settings. Two of them are documents.
    const id = href === fileHref("STATE.md") ? "state" : href === fileHref(DECISIONS_PATH) ? "decisions" : href.replace(/^#\/app\/?/, "");
    if (config().sidebar?.hidden?.includes(id)) return null;
    const key = shortcutFor(href);
    return (
      <a href={href} className={`item nav ${on ? "on" : ""}`} title={[text, n?.n ? n.says : "", !folded && key ? `shortcut ${key}` : ""].filter(Boolean).join(" · ")} aria-current={on ? "page" : undefined}>
        <Ico i={icon} />
        <span className="nav-t">{text}</span>
        {n && n.n > 0 && <span className={`nav-n ${n.late ? "late" : ""}`} aria-label={n.says}>{n.n}</span>}
      </a>
    );
  };
  const inMeetings = view === "meetings" || view === "meeting" || current.startsWith("meetings/");
  const inCampaigns = view === "campaigns" || view === "campaign" || current.startsWith("campaigns/");
  const inDocs = view === "documents" || view === "table" || (!!current && !inMeetings && !inCampaigns && current !== "STATE.md" && current !== DECISIONS_PATH);
  // What is looked at now and then is behind "More", which opens by itself on one of its pages.
  const [moreOpen, setMoreOpen] = useLocal("sidebar-more", false);
  const more = [
    nav("#/app/money", "Money", Wallet, view === "money", counts.money),
    nav("#/app/routines", "Routines", Bot, view === "routines", counts.routines),
    nav("#/app/ways", "Ways of working", Footprints, view === "ways"),
    nav(fileHref(DECISIONS_PATH), "Decisions", Scale, current === DECISIONS_PATH),
    nav(fileHref("STATE.md"), "State of the company", Flag, current === "STATE.md"),
    nav("#/app/tools", "Tools", Wrench, view === "tools"),
    nav("#/app/changes", "Changes", History, view === "changes"),
  ];
  const inMore = ["money", "routines", "ways", "tools", "changes"].includes(view) || current === DECISIONS_PATH || current === "STATE.md";
  const showMore = moreOpen || inMore;
  const waiting = [counts.money, counts.routines].filter((c): c is SideCount => !!c && c.n > 0);
  const seen = updatedAt ?? oldFrom;
  const sync = loading ? "Updating…" : example || !seen ? "" : `${error || oldFrom ? "Last check" : "Up to date ·"} ${seen.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  const name = memberName(me);

  return (
    <>
      {open && <div className="side-back" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? "open" : ""} ${folded ? "folded" : ""}`}>
        {hasSite && <a className="side-back-site" href="#/" title="Back to the website"><Ico i={ArrowLeft} size={14} /><span className="nav-t">Back to the website</span></a>}
        <div className="side-head">
          <a className="brand" href="#/app" title="Today">
            <Logo />
            <span className="brand-t">{sha ? config().company : "Brain"}</span>
          </a>
          <button className="side-fold" onClick={() => setFolded(!folded)} title={`${folded ? "Show" : "Fold"} the sidebar (Ctrl+\\)`} aria-label={`${folded ? "Show" : "Fold"} the sidebar`}>
            <Ico i={folded ? PanelLeftOpen : PanelLeftClose} />
          </button>
        </div>
        <div className="side-find">
          <button className="search-btn" onClick={openPalette} title="Search or create (Ctrl K)">
            <Ico i={Search} />
            <span className="nav-t">Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button className="new-btn" onClick={() => go("#/app/create")} title="Create: a company, a deal, a meeting, a decision, a document…" aria-label="Create"><Ico i={Plus} /></button>
        </div>
        <button className="search-btn note-btn" onClick={() => openCapture()} title="Note a call or message (C)">
          <Ico i={PhoneCall} />
          <span className="nav-t">Note a call or message</span>
        </button>
        <nav className="side-nav" aria-label="Sections">
          <div className="side-sec">
            {nav("#/app", "Today", Sun, view === "")}
            {nav("#/app/todo", "To do", CircleCheck, view === "todo" || view === "queue", counts.todo)}
            {nav("#/app/messages", "Messages", Mail, view === "messages", counts.messages)}
          </div>
          <div className="side-sec">
            <div className="side-label">Sales</div>
            {nav("#/app/pipeline", "Pipeline", SquareKanban, view === "pipeline")}
            {nav("#/app/companies", "Companies", Building2, ["companies", "company", "market", "people", "contacts"].includes(view))}
            {nav("#/app/campaigns", "Campaigns", Send, inCampaigns, counts.campaigns)}
            {nav("#/app/gtm", "Go to market", Route, view === "gtm")}
            {nav("#/app/numbers", "Numbers", ChartColumn, view === "numbers")}
          </div>
          <div className="side-sec">
            <div className="side-label">Knowledge</div>
            {nav("#/app/documents", "Documents", FileText, inDocs)}
            <PageTree current={current} shown={inDocs} />
            {nav("#/app/meetings", "Meetings", CalendarDays, inMeetings)}
            {nav("#/app/learnings", "Learnings", Lightbulb, view === "learnings", counts.learnings)}
            {nav("#/app/graph", "Graph", Waypoints, view === "graph")}
          </div>
          {more.some(Boolean) && (
            <div className="side-sec side-more">
              <button className="item nav" aria-expanded={showMore} onClick={() => setMoreOpen(!showMore)} disabled={inMore} title="Money, routines, ways of working, decisions, the state of the company, tools and changes">
                <Ico i={Ellipsis} />
                <span className="nav-t">More</span>
                {!showMore && waiting.length > 0 && <span className={`nav-n ${waiting.some((c) => c.late) ? "late" : ""}`} aria-label={waiting.map((c) => c.says).join(", ")} title={waiting.map((c) => c.says).join(", ")}>{waiting.reduce((n, c) => n + c.n, 0)}</span>}
                <Ico i={ChevronRight} size={14} className="side-caret" />
              </button>
              {showMore && more.map((x, i) => <React.Fragment key={i}>{x}</React.Fragment>)}
            </div>
          )}
          {favourites.length > 0 && (
            <div className="side-sec side-favs">
              <div className="side-label">Favourites</div>
              {favourites.map((p) => (
                <a key={p} href={fileHref(p)} className={`item file ${current === p ? "on" : ""}`} title={titleFor(p)}>
                  <Ico i={BookOpenText} />
                  <span className="nav-t">{titleFor(p)}</span>
                </a>
              ))}
            </div>
          )}
          <SideViews />
        </nav>
        <div className="side-spacer" />
        <div className="side-foot">
          <Expiry />
          <SaveBadge />
          <div className="who">
            {example ? (
              <button className="who-btn" onClick={(e) => { e.stopPropagation(); setPeople(!people); }} aria-haspopup="menu" aria-expanded={people} title={`You see it as ${member(me)?.name ?? name}. Change person`}>
                <span className={`who-a ${memberClass(me)}`} aria-hidden>{name[0]}</span>
                <span className="nav-t who-n">{name}</span>
                <span className="nav-t"><Ico i={ChevronsUpDown} size={14} /></span>
              </button>
            ) : (
              <>
                <span className={`who-a ${memberClass(me)}`} aria-hidden>{name[0]}</span>
                <span className="nav-t who-n">{name}</span>
              </>
            )}
            <span className="nav-t who-sync muted">{sync}</span>
            {!example && <button className="who-leave" onClick={() => void leave()} title="Leave. It forgets the token and removes from this browser the copy of the brain" aria-label="Leave"><Ico i={LogOut} /></button>}
            <a className={`btn who-leave ${view === "help" ? "on" : ""}`} href="#/app/help" title="Help" aria-label="Help" aria-current={view === "help" ? "page" : undefined}><Ico i={CircleHelp} /></a>
            <a className={`btn who-leave ${view === "settings" ? "on" : ""}`} href={settingsHref()} title="Settings" aria-label="Settings" aria-current={view === "settings" ? "page" : undefined}><Ico i={Settings} /></a>
            {people && <PeopleMenu onClose={() => setPeople(false)} />}
          </div>
        </div>
      </aside>
    </>
  );
};
