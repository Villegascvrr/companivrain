import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import { Blank, PageHead } from "../components/base/ui";
import { useCrm } from "../lib/crm/crm";
import { addDays, shortDate, today } from "../lib/text/dates";
import { isOpenDeal } from "../lib/crm/deals";
import { noAccents, sectionOf } from "../lib/docs/docs";
import { useLibrary } from "../lib/docs/library";
import { useLocal } from "../lib/screen/local";
import { companyName, personById } from "../lib/tables/lookup";
import { searchTexts } from "../lib/text/search";
import { around, pieces, termsOf, type Term, topicOf } from "../lib/text/words";
import { setParams, useParam } from "../lib/screen/urlState";
import { fileHref, useRoute } from "../store";
import { searchRows } from "./docs";
import { searchQueued } from "./work/campaignLists";
import { useQueued } from "./work/useQueue";
import "./docs.css";

const NONE: string[] = [];
const ROWS = 60;

// The words that were found, marked.
const Marked: React.FC<{ t: string; terms: Term[] }> = ({ t, terms }) => <>{pieces(t, terms).map((x, i) => (x.on ? <mark key={i}>{x.t}</mark> : x.t))}</>;

// Words inside every document and every row of the CRM.
export const Search: React.FC = () => {
  const lib = useLibrary();
  const crm = useCrm();
  const { params } = useRoute();
  const inUrl = params.get("q") ?? "";
  const [q, setQ] = useState(inUrl);
  // Another search from the palette, with this screen already open.
  useEffect(() => setQ((was) => (was.trim() === inUrl ? was : inUrl)), [inUrl]);
  const [archive, setArchive] = useParam("archive");
  const [where, setWhere] = useParam("in");
  const [recent, setRecent] = useLocal("searches", NONE);
  const words = useDeferredValue(q);
  const terms = useMemo(() => topicOf(termsOf(words)), [words]);
  const docs = useMemo(() => (lib ? searchTexts(lib, words, !!archive) : []), [lib, words, archive]);
  const queued = useQueued();
  const rows = useMemo(() => (crm ? [...searchRows(crm, words), ...searchQueued(queued, words)] : []), [crm, words, queued]);
  const type = (v: string) => {
    setQ(v);
    setParams({ q: v.trim() || null });
  };
  const searching = words.trim().length > 1;
  const found = docs.length + rows.length;
  // If there is nothing in one side, the other is shown.
  const side = where === "crm" ? (rows.length || !docs.length ? "crm" : "docs") : docs.length || !rows.length ? "docs" : "crm";

  // What found something is remembered in this browser, after a pause in the typing.
  useEffect(() => {
    const t = q.trim();
    if (t.length < 3 || !found) return;
    const id = setTimeout(() => setRecent([t, ...recent.filter((x) => noAccents(x) !== noAccents(t))].slice(0, 8)), 1200);
    return () => clearTimeout(id);
  }, [q, found]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggested = useMemo(() => {
    if (!crm) return { companies: NONE, people: NONE };
    const since = addDays(today(), -7);
    const lately = crm.interactions.filter((i) => i.date >= since && i.person_id).sort((a, b) => b.date.localeCompare(a.date));
    return {
      companies: [...new Set(crm.deals.filter(isOpenDeal).map((d) => companyName(crm, d.company_id)))].sort((a, b) => a.localeCompare(b)),
      people: [...new Set(lately.flatMap((i) => personById(crm, i.person_id)?.name ?? []))].slice(0, 10),
    };
  }, [crm]);
  const chips = (title: React.ReactNode, list: string[]) => list.length > 0 && (
    <section>
      <h3>{title}</h3>
      <div className="chips">{list.map((t) => <button key={t} className="chip" onClick={() => type(t)}>{t}</button>)}</div>
    </section>
  );

  return (
    <div className="page wide">
      <PageHead title="Search" context={<>Inside every document and every row. Ask it as you would ask a person.<span className="wide-only"> To go to a company or a page by its name, Ctrl K.</span></>} />
      <div className="toolbar">
        <input autoFocus value={q} onChange={(e) => type(e.target.value)} placeholder="What did we decide about discounts?" aria-label="Words to look for" />
        {searching && found > 0 && (
          <div className="seg nocaps" role="group" aria-label="Where">
            <button className={side === "docs" ? "on" : ""} aria-pressed={side === "docs"} onClick={() => setWhere("")}>Documents ({docs.length})</button>
            <button className={side === "crm" ? "on" : ""} aria-pressed={side === "crm"} onClick={() => setWhere("crm")}>Customers and contacts ({rows.length})</button>
          </div>
        )}
        <label className="muted small"><input type="checkbox" checked={!!archive} onChange={(e) => setArchive(e.target.checked ? "1" : "")} /> with the archive</label>
      </div>
      {!lib && <div className="muted small">Getting the search ready. The first time it reads every document…</div>}
      {side === "docs" && docs.map((r) => (
        <a key={r.path + (r.decision ? r.anchor : "")} href={fileHref(r.path, r.anchor)} className="result">
          <div className="r-title"><Marked t={r.title} terms={terms} /></div>
          <div className="r-path">{r.decision ? "Decisions" : sectionOf(r.path)}{r.anchor && !r.decision ? ` › ${r.anchor}` : ""}{r.archived ? " · archived" : ""}</div>
          <div className="r-snip"><Marked t={r.snippet} terms={terms} /></div>
        </a>
      ))}
      {side === "crm" && rows.slice(0, ROWS).map((r, i) => (
        <a key={i} href={r.href} className="result">
          <div className="r-title"><Marked t={r.title} terms={terms} /></div>
          <div className="r-path">{r.kind}{r.date ? ` · ${shortDate(r.date)}` : ""}</div>
          <div className="r-snip"><Marked t={around(r.text, terms, 260)} terms={terms} /></div>
        </a>
      ))}
      {side === "crm" && rows.length > ROWS && <div className="muted small pad">The first {ROWS} of {rows.length}. Add a word to see fewer.</div>}
      {searching && lib && crm && !found && <Blank i={SearchIcon} title="Nothing in the brain with that">{archive ? "Try one word, or part of it." : "Try one word, or look in the archive too."}</Blank>}
      {!q.trim() && (
        <div className="suggestions">
          {chips(<>Recent searches <button className="link small" onClick={() => setRecent([])}>forget them</button></>, recent)}
          {chips("Companies with an open deal", suggested.companies)}
          {chips("People of this week", suggested.people)}
        </div>
      )}
    </div>
  );
};
