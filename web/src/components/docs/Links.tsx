import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCrm } from "../../lib/crm/crm";
import { isOpenDeal, stageText, stageTone } from "../../lib/crm/deals";
import { plainText, sectionOf } from "../../lib/docs/docs";
import { channelName, directionName } from "../../lib/crm/interactions";
import { backlinksOf, useLibrary } from "../../lib/docs/library";
import { companyById, ofCompany } from "../../lib/tables/lookup";
import { happened } from "../../lib/crm/relation";
import { shortDate } from "../../lib/text/dates";
import { fileHref, useBrain } from "../../store";

// Which documents link to this one.
export const Backlinks: React.FC<{ path: string; title?: string }> = ({ path, title = "Linked from" }) => {
  const lib = useLibrary();
  const from = useMemo(() => (lib ? backlinksOf(lib, path) : null), [lib, path]);
  return (
    <section className="backlinks no-print">
      <h3>{title} {from && <span className="count">{from.length}</span>}</h3>
      {!from && <div className="muted small">Looking for the documents that link here…</div>}
      {from?.length === 0 && <div className="muted small">No document links here. Nobody finds a fact on its own, so link it from where it matters.</div>}
      {from?.map((d) => (
        <a key={d.path} className="backlink" href={fileHref(d.path)}><span>{d.title}</span> <span className="muted small">{sectionOf(d.path)}</span></a>
      ))}
    </section>
  );
};

// The sections of a document, on the right of a wide screen. Only with four or more.
export const Outline: React.FC<{ text: string }> = ({ text }) => {
  const [heads, setHeads] = useState<HTMLElement[]>([]);
  const [at, setAt] = useState(0);
  // The text is painted later, because its engine loads apart, so the headings are read each time the page changes.
  useEffect(() => {
    const page = document.querySelector("main .page");
    if (!page) return;
    let t: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const now = [...page.querySelectorAll<HTMLElement>(".md h2")];
        setHeads((was) => (was.length === now.length && was.every((h, k) => h === now[k]) ? was : now));
      }, 150);
    };
    look();
    const watch = new MutationObserver(look);
    watch.observe(page, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      clearTimeout(t);
    };
  }, [text]);
  useEffect(() => {
    if (heads.length < 4) return;
    const on = () => setAt(Math.max(0, heads.filter((h) => h.getBoundingClientRect().top < 140).length - 1));
    window.addEventListener("scroll", on, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", on, { capture: true });
  }, [heads]);
  if (heads.length < 4) return null;
  return (
    <nav className="outline no-print" aria-label="In this document">
      <div className="outline-t">In this document</div>
      {heads.map((h, k) => (
        <button key={k} className={`link ${k === at ? "on" : ""}`} onClick={() => h.scrollIntoView({ block: "start", behavior: "smooth" })}>{h.textContent}</button>
      ))}
    </nav>
  );
};

// What is behind a link, when the mouse stops on it. A document shows its first lines. A company, its deal and last contact.
const DOC = "#/app/doc/";
const COMPANY = "#/app/company/";
type Over = { x: number; y: number; href: string };

export const LinkPreview: React.FC = () => {
  const lib = useLibrary();
  const crm = useCrm();
  const { titleFor } = useBrain();
  const [over, setOver] = useState<Over | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    // On a touch screen a tap also fires "mouseover", so after one nothing is shown.
    let touched = 0;
    const touch = () => (touched = Date.now());
    const enter = (e: MouseEvent) => {
      if (Date.now() - touched < 1000 || !(e.target instanceof Element)) return;
      clearTimeout(timer.current);
      if (e.target.closest(".link-preview")) return;
      const a = e.target.closest<HTMLAnchorElement>(`a[href^='${DOC}'], a[href^='${COMPANY}']`);
      if (!a || a.closest(".sidebar, .pal, .peek-bar, .crumbs")) {
        timer.current = setTimeout(() => setOver(null), 120);
        return;
      }
      const r = a.getBoundingClientRect();
      const href = a.getAttribute("href")!;
      timer.current = setTimeout(() => setOver({ href, x: Math.min(r.left, window.innerWidth - 380), y: r.bottom + 6 > window.innerHeight - 220 ? r.top - 226 : r.bottom + 6 }), 450);
    };
    const away = () => setOver(null);
    document.addEventListener("touchstart", touch, { passive: true });
    document.addEventListener("mouseover", enter);
    window.addEventListener("hashchange", away);
    window.addEventListener("scroll", away, true);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("touchstart", touch);
      document.removeEventListener("mouseover", enter);
      window.removeEventListener("hashchange", away);
      window.removeEventListener("scroll", away, true);
    };
  }, []);
  if (!over) return null;
  let body: React.ReactNode = null;
  if (over.href.startsWith(COMPANY) && crm) {
    const id = over.href.slice(COMPANY.length).split("?")[0];
    const c = companyById(crm, id);
    if (!c) return null;
    const deal = ofCompany(crm.deals, id).find(isOpenDeal);
    const last = ofCompany(crm.interactions, id).filter(happened).sort((a, b) => b.date.localeCompare(a.date))[0];
    body = (
      <>
        <b>{c.name}</b>
        <div className="muted small">{[c.fit && `Fit ${c.fit}`, c.type, c.region, c.country].filter(Boolean).join(" · ")}</div>
        {deal && <div className="small"><span className={`tag stage-tag ${stageTone(deal.stage)}`}>{stageText(deal.stage)}</span> {deal.next_step}</div>}
        <div className="muted small">{last ? `Last contact ${shortDate(last.date)} · ${channelName(last.channel)} · ${directionName(last.direction)}` : "No contact on record"}</div>
      </>
    );
  } else if (over.href.startsWith(DOC)) {
    const path = decodeURIComponent(over.href.slice(DOC.length).split("?")[0]);
    const d = lib?.byPath.get(path);
    if (!d) return null;
    const text = plainText(d.body.replace(/^#+\s.*$/gm, "").replace(/\|/g, " ").replace(/-{3,}/g, " "));
    body = (
      <>
        <b>{titleFor(path)}</b>
        {d.updated && <div className="muted small">Updated {shortDate(d.updated)}</div>}
        <div className="small lp-text">{text.slice(0, 360)}{text.length > 360 ? "…" : ""}</div>
      </>
    );
  } else return null;
  return <div className="link-preview" style={{ left: Math.max(8, over.x), top: Math.max(8, over.y) }} onMouseLeave={() => setOver(null)}>{body}</div>;
};
