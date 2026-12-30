import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { decode } from "../lib/text/address";
import { CODE } from "./code";
import { Enter } from "./Enter";
import { Go } from "./Go";
import { loadRepo, type Repo } from "./repo";
import { Story } from "./Story";
// The styles of the pages come before these two, and all at once. If each came with its page they would win over them.
import "./front.css";
import "./writing.css";
import "./who.css";
import "./ways.css";
import "./watch.css";
import "./together.css";
import "./tools.css";
import "./call.css";
import "./gtmway.css";
import "@fontsource-variable/geist";
import "./site.css";
import "./landing.css";
import logo from "./heavydeals.svg";
import logoWhite from "./heavydeals-white.svg";

/** The name of the product, spelt like this on purpose. */
const NAME = "compani vrain";
/** The menu, with what is inside each entry. A page that is not here does not exist for whoever is reading. */
const MENU: { name: string; to: string; in?: [to: string, name: string][] }[] = [
  { name: "Watch it work", to: "watch" },
  { name: "Use it together", to: "together", in: [["together", "Give it what you have"], ["together/team", "A team, one memory"], ["together/mail", "Email and phone"]] },
  { name: "Go to market", to: "work", in: [["work", "The thirteen steps"], ["market", "Who to sell to"], ["work/person", "One contact, step by step"], ["work/writing", "Writing"], ["work/calls", "Calls"], ["work/routines", "Jobs and agents"]] },
  { name: "How it works", to: "inside", in: [["inside", "One turn"], ["tools", "Tools"], ["tools/settings", "Where it runs, and settings"], ["tools/elsewhere", "Codex, Cursor and Antigravity"], ["inside/parts", "Every part, and how it grew"]] },
  { name: "Rules", to: "rules" },
  { name: "Make yours", to: "yours", in: [["yours", "Your own folder"], ["bring", "Bring your data"]] },
];
/** Where an address is in the menu: its entry, and the page inside it. The address of a prompt or a rule is that of its page. */
export function placeOf(page: string, rest: string) {
  const entry = MENU.find((m) => m.to === page || m.in?.some(([to]) => to.split("/")[0] === page));
  const inside = entry?.in?.find(([to]) => to === `${page}/${rest}`) ?? entry?.in?.find(([to]) => to === page);
  return { entry, inside };
}

/** Opens the share sheet of a phone, and copies the link where there is none. */
function Share() {
  const [done, setDone] = useState(false);
  const url = location.origin + location.pathname;
  const share = async () => {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return void navigator.share({ title: NAME, url }).catch(() => {});
    await navigator.clipboard.writeText(url);
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return <button type="button" onClick={() => void share()} aria-live="polite">{done ? "link copied" : "share the link"}</button>;
}

/** The top of every page but the first. */
export const Title = ({ a, b, children }: { a: string; b?: string; children?: ReactNode }) => (
  <div className="s-title"><div className="s-in"><h1>{a} {b && <em>{b}</em>}</h1>{children && <p className="s-lead">{children}</p>}</div></div>
);

/** What else there is in the same entry of the menu. */
function Inner({ page, rest }: { page: string; rest: string }) {
  const { entry, inside } = placeOf(page, rest);
  if (!entry?.in) return null;
  return <nav className="s-inner" aria-label={entry.name}><div className="s-in">{entry.in.map((x) => <a key={x[0]} href={`#/${x[0]}`} aria-current={x === inside ? "page" : undefined}>{x[1]}</a>)}</div></nav>;
}

// The front page needs its story and nothing else to be seen. The rest of it, and every other page, is another piece.
const pieces: (() => Promise<unknown>)[] = [];
const piece = <P extends object>(load: () => Promise<ComponentType<P>>) => {
  const come = () => load().then((c) => ({ default: c }));
  pieces.push(come);
  return lazy(come);
};
const Start = piece(() => import("./Start").then((m) => m.Start));
const Watch = piece(() => import("./Watch").then((m) => m.Watch));
const Together = piece(() => import("./Together").then((m) => m.Together));
const Work = piece(() => import("./Work").then((m) => m.Work));
const Who = piece(() => import("./Market").then((m) => m.Who));
const Inside = piece(() => import("./Inside").then((m) => m.Inside));
const Tools = piece(() => import("./Tools").then((m) => m.Tools));
const Rules = piece(() => import("./Rules").then((m) => m.Rules));
const BringPage = piece(() => import("./Bring").then((m) => m.BringPage));
const Yours = piece(() => import("./Yours").then((m) => m.Yours));
// Once the page is still they all come, so changing to another is as quick as if they had always been here.
const bringTheRest = () => {
  const go = () => pieces.forEach((come) => void come().catch(() => undefined));
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 8000 });
  else setTimeout(go, 3000);
};
const Empty = () => <div style={{ minHeight: "100vh", background: "#f7f7f8" }} />;

export function Site({ route }: { route: string }) {
  const [page = "", rest = ""] = route.replace(/^\/+/, "").split("/");
  const [repo, setRepo] = useState<Repo | null>(null);
  const menu = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);
  const { entry, inside } = placeOf(page, rest);
  useEffect(() => void loadRepo().then(setRepo), []);
  useEffect(() => {
    document.title = [inside?.[1] ?? entry?.name, `${NAME} by HeavyDeals`].filter(Boolean).join(", ");
    // the address of one rule or one prompt goes to it, also when the page was here already
    const one = (page === "rules" || page === "bring") && rest ? document.getElementById(rest) : null;
    if (one) one.scrollIntoView();
    else scrollTo(0, 0);
    // on a narrow screen the menu slides, and the page you are on has to be in sight
    const on = menu.current?.querySelector<HTMLElement>("[aria-current]");
    if (menu.current) menu.current.scrollLeft = on ? on.offsetLeft - menu.current.offsetLeft - (menu.current.clientWidth - on.offsetWidth) / 2 : 0;
  }, [page, inside?.[0]]); // eslint-disable-line react-hooks/exhaustive-deps
  // on a phone the menu does not fit, and a button says so until its end
  useEffect(() => {
    const el = menu.current!, look = () => setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 8), size = new ResizeObserver(look);
    look();
    size.observe(el);
    el.addEventListener("scroll", look, { passive: true });
    void document.fonts?.ready.then(look);
    return () => (size.disconnect(), el.removeEventListener("scroll", look));
  }, []);
  useEffect(() => void (repo && bringTheRest()), [repo]);
  return (
    <div className="site">
      <header className="s-head">
        <div className="s-in">
          <a className="s-brand" href="#/"><b>{NAME}</b><span>by</span><img src={logo} alt="HeavyDeals" width="85" height="26" /></a>
          <nav aria-label="Pages" ref={menu} data-more={more || undefined}>
            {MENU.map((m) => <a key={m.to} href={`#/${m.to}`} aria-current={m === entry ? "page" : undefined}>{m.name}</a>)}
            <a href={CODE}>GitHub</a>
          </nav>
          {more && <button type="button" className="s-more-menu" aria-label="The rest of the menu" onClick={() => menu.current!.scrollBy({ left: menu.current!.clientWidth * 0.7, behavior: "smooth" })}><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M7 4l5 5-5 5" /></svg></button>}
          <Go href="#/app" small>Open the example</Go>
        </div>
      </header>
      <main style={{ overflow: "visible" }}>
        <Inner page={page} rest={rest} />
        {!repo ? <Empty /> : (
          <Suspense key={`${page} ${inside?.[0]}`} fallback={<Empty />}>
            {!entry ? (
              <>
                <Enter><Story repo={repo} /></Enter>
                <Suspense fallback={null}><Enter><Start repo={repo} /></Enter></Suspense>
              </>
            ) : (
              <Enter>
                {page === "watch" ? <Watch repo={repo} id={rest} /> : page === "together" ? <Together repo={repo} at={rest} /> : page === "work" ? <Work repo={repo} at={rest} /> : page === "market" ? <Who repo={repo} /> : page === "inside" ? <Inside repo={repo} at={rest} /> : page === "tools" ? <Tools repo={repo} at={rest} /> : page === "rules" ? <Rules id={rest} /> : page === "bring" ? <BringPage id={rest} /> : page === "yours" ? <Yours repo={repo} name={decode(rest)} /> : null}
              </Enter>
            )}
          </Suspense>
        )}
      </main>
      <footer className="s-foot">
        <div className="s-in">
          <a className="s-foot-logo" href="https://heavy-deals.com" aria-label="HeavyDeals"><img src={logoWhite} alt="" width="124" height="38" /></a>
          <p>Made at HeavyDeals by <a href="https://cristianviro.com">Cristian Villegas</a>. The company runs on a private version of this. MIT licence.</p>
          <p className="s-foot-links">
            <span>If it is useful to you, <a href={CODE}>save it as a favourite on GitHub</a>, with the star, or <Share />.</span>
            <span><a href="https://github.com/Villegascvrr">GitHub</a><a href="https://www.linkedin.com/in/cristianvillegasromero">LinkedIn</a><a href="https://heavy-deals.com">HeavyDeals</a><a href={`${import.meta.env.BASE_URL}third-party.txt`}>Licences</a></span>
          </p>
        </div>
      </footer>
    </div>
  );
}
