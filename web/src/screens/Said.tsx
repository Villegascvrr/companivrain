import React, { useEffect, useMemo, useState } from "react";
import { Search as Look } from "lucide-react";
import { CompanyPicker } from "../components/crm/CompanyPicker";
import { CopyAsk } from "../components/first/Guide";
import { MdLine } from "../components/docs/MdLine";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, PageHead } from "../components/base/ui";
import { useCrm } from "../lib/crm/crm";
import { readable } from "../lib/text/dates";
import { useLibrary } from "../lib/docs/library";
import { companyName } from "../lib/tables/lookup";
import { everythingSaid, type Said as Line, saidWith } from "../lib/crm/said";
import { useParam } from "../lib/screen/urlState";
import { pieces, type Term, termsOf } from "../lib/text/words";
import { companyHref, fileHref, useBrain } from "../store";
import "./said.css";

// Everything that was said with one customer, or with all of them, with a search that knows the minute.

const Marked: React.FC<{ t: string; terms: Term[] }> = ({ t, terms }) => <>{pieces(t, terms).map((x, i) => (x.on ? <mark key={i}>{x.t}</mark> : x.t))}</>;
const hrefOf = (s: Line) => (s.kind === "contact" ? companyHref(s.company) : s.kind === "call" ? `${fileHref(s.path)}?at=${s.at}` : fileHref(s.path, "what-was-said"));
const STEP = 80;
const KIND = { call: "Recorded call", notes: "Notes", contact: "" };

const REPEATS = (company: string) =>
  `Run python3 scripts/recordings.py asked${company ? ` --company ${company}` : ""} and read what customers asked and said against us in calls and meetings. Group what is the same thing in other words, and count in how many companies it came up. Compare it with playbooks/objections.md and playbooks/answers.md. Show me what is missing there, with the day, the minute and their exact words, and the answer that worked best if one did. Change nothing in those pages until I say yes.`;

export const Said: React.FC = () => {
  const crm = useCrm();
  const lib = useLibrary();
  const { files } = useBrain();
  const [company, setCompany] = useParam("company");
  const [q, setQ] = useParam("q");
  const [only, setOnly] = useParam("only");
  const all = useMemo(() => (crm && lib ? everythingSaid(crm, lib, files.map((f) => f.path)) : null), [crm, lib, files]);
  const rows = useMemo(() => (all ? saidWith(all, { company, q, them: only === "them", questions: only === "questions" }) : []), [all, company, q, only]);
  const [painted, setPainted] = useState(STEP);
  useEffect(() => setPainted(STEP), [company, q, only]);
  const shown = rows.slice(0, painted);
  if (!crm || !all) return <Skeleton page lines={10} />;
  const terms = q.trim() ? termsOf(q) : [];
  // One block for each call, meeting or contact, in the order they come.
  const blocks: Line[][] = [];
  for (const s of shown) {
    const last = blocks[blocks.length - 1];
    if (last?.[0].path === s.path) last.push(s);
    else blocks.push([s]);
  }
  return (
    <div className="page said-page">
      <PageHead title="Everything that was said" context={company ? <>With <a href={companyHref(company)}>{companyName(crm, company)}</a>, in calls, meetings and messages, the newest first.</> : "In calls, meetings and messages, the newest first."} actions={<CopyAsk t="Ask the agent what repeats" p={REPEATS(company)} />} />
      <div className="said-bar">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="When did they say…" aria-label="Look in what was said" />
        <CompanyPicker value={company} onChange={setCompany} />
        <div className="seg small-seg nocap" role="group" aria-label="Whose words">
          {[["", "Everything"], ["them", "Only them"], ["questions", "What they ask"]].map(([id, t]) => <button key={id} className={only === id ? "on" : ""} aria-pressed={only === id} onClick={() => setOnly(id)}>{t}</button>)}
        </div>
      </div>
      {!all.length ? (
        <Blank i={Look} title="Nothing is written yet" action={<a className="btn primary" href="#/app/record">Record a call</a>}>What is said in a recorded call, in the notes of a meeting or in a message shows up here, with its day.</Blank>
      ) : !rows.length ? (
        <Blank compact title={q ? `Nobody said "${q}"` : "There is nothing here"} action={<button onClick={() => { setQ(""); setOnly(""); }}>See everything</button>}>It looks in calls, notes and messages, and in their translations. Try one word less.</Blank>
      ) : (
        <>
          <p className="muted small" role="status">{rows.length} {rows.length === 1 ? "place" : "places"}</p>
          {blocks.map((b) => (
            <section key={`${b[0].path}${b[0].at}${b[0].date}`} className="said-block">
              <h3>
                <span>{readable(b[0].date, { day: "numeric", month: "short", year: "numeric" })}</span>
                {!company && b[0].company && <a href={companyHref(b[0].company)}>{companyName(crm, b[0].company)}</a>}
                <span className="muted small">{KIND[b[0].kind] || b[0].title}</span>
              </h3>
              {b.map((s, i) => (
                <div key={i} className={`said-line ${s.side}`}>
                  <a className="said-at small" href={hrefOf(s)} title="Go to where it was said">{s.at || "Open"}</a>
                  <div>
                    {s.who && <b className="small">{s.who}</b>}
                    <p>{terms.length ? <Marked t={s.text} terms={terms} /> : s.kind === "notes" ? <MdLine text={s.text} from={s.path} /> : s.text}</p>
                    {s.twin && <p className="muted small"><Marked t={s.twin} terms={terms} /></p>}
                  </div>
                </div>
              ))}
            </section>
          ))}
          {painted < rows.length && <button onClick={() => setPainted(painted + STEP * 4)}>Show more</button>}
        </>
      )}
    </div>
  );
};
