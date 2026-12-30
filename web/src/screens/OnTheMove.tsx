import React, { useMemo } from "react";
import { Building2 } from "lucide-react";
import { dayText } from "../components/base/DateText";
import { StageTag } from "../components/crm/Deals";
import { FitTag } from "../components/crm/FitTag";
import { Blank, dateTone, Owner } from "../components/base/ui";
import { fitName, FITS } from "../lib/tables/columns";
import { memberName, team } from "../lib/brain/config";
import { company360, type Crm, STANDINGS, standingOf } from "../lib/crm/crm";
import { today } from "../lib/text/dates";
import { isOpenDeal } from "../lib/crm/deals";
import { firstSentence } from "../lib/docs/docs";
import { isOpen } from "../lib/crm/followUps";
import { useParam } from "../lib/screen/urlState";
import { companyHref } from "../store";
import { PersonFilter } from "./PersonFilter";
import { known, lastContacts } from "./salesLogic";

// Companies by what is next with each one, from their deals, follow-ups and meetings, in groups like the list of deals.

export const OnTheMove: React.FC<{ crm: Crm }> = ({ crm }) => {
  const [which, setWhich] = useParam("which", "moving");
  const [owner, setOwner] = useParam("owner", "all");
  const best = FITS[0];
  const day = today();
  const rows = useMemo(() => {
    const ids = known(crm);
    return crm.companies.filter((c) => ids.has(c.company_id)).map((c) => company360(crm, c.company_id)!).map((f) => ({
      f, at: standingOf(f, day), deal: f.deals.find(isOpenDeal), who: f.deals.find(isOpenDeal)?.owner ?? f.followUps.find(isOpen)?.owner ?? f.deals[0]?.owner ?? "",
    }));
  }, [crm, day]);
  if (!rows.length) return <Blank i={Building2} title="No company on the move">As soon as you note a contact, open a deal or leave something to do with a company, it comes up here.</Blank>;
  const shown = rows.filter((r) => (owner === "all" || r.who === owner) && (which === "best" ? r.f.company.fit === best : true));
  const groups = STANDINGS.map((g) => ({ ...g, rows: shown.filter((r) => r.at.id === g.id).sort((a, b) => (a.at.date ?? "9").localeCompare(b.at.date ?? "9") || a.f.company.name.localeCompare(b.f.company.name)) }));
  const full = groups.filter((g) => g.rows.length > 0 && (g.id !== "still" || which !== "moving"));
  const rest = groups.filter((g) => !full.includes(g));
  return (
    <>
      <div className="board-head move-head">
        <span className="muted small">{owner === "all" ? "Everybody's" : `${memberName(owner)}'s`}. One line for each company. With an open deal, whose move it is comes from the deal.</span>
        <PersonFilter options={[["all", "Everybody"], ...team().map((p): [string, string] => [p.id, memberName(p.id)])]} value={owner} onChange={setOwner} className="small-seg" />
        <div className="seg small-seg nocap" role="group" aria-label="Which companies">
          {[["moving", "On the move"], ["best", `Fit ${fitName(best)} only`], ["all", "All"]].map(([k, t]) => <button key={k} className={which === k ? "on" : ""} aria-pressed={which === k} onClick={() => setWhich(k)}>{t}</button>)}
        </div>
      </div>
      {full.map((g) => {
        const deals = g.rows.filter((r) => r.deal).length;
        return (
          <section key={g.id} className="move-group">
            <h3>{g.t} <span className="count">{g.rows.length}</span> <span className="muted small">{g.hint}{deals > 0 && deals < g.rows.length ? `. ${deals} with an open deal` : ""}</span></h3>
            <div className="move-scroll">
              <table className="grid move-table">
                <thead><tr><th>Company</th><th>{g.id === "met" ? "The meeting" : "What is next"}</th><th>{g.id === "met" ? "On" : "When"}</th><th>Last contact</th><th>Owner</th></tr></thead>
                <tbody>
                  {g.rows.map(({ f, at, deal, who }) => {
                    const last = lastContacts(crm).get(f.company.company_id);
                    return (
                      <tr key={f.company.company_id}>
                        <td className="move-name"><a href={companyHref(f.company.company_id)}>{f.company.name}</a> {deal ? <StageTag stage={deal.stage} /> : <FitTag fit={f.company.fit} />}</td>
                        <td className="move-why">{at.why ? firstSentence(at.why, 140) : <span className={g.id === "still" ? "muted" : "late"}>{g.id === "still" ? "nothing" : "no next step"}</span>}</td>
                        <td className="move-when">{at.date && <span className={g.id === "met" ? "muted" : dateTone(at.date)}>{dayText(at.date)}</span>}</td>
                        <td className="muted move-when">{last ? dayText(last.date) : "never"}</td>
                        <td>{who && <Owner who={who} withName />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      {full.length === 0 && <Blank compact title="No company here" action={<button onClick={() => { setOwner("all"); setWhich("moving"); }}>Show everybody's</button>} />}
      {rest.length > 0 && <p className="muted small">{rest.map((g) => `${g.t}: ${g.rows.length || "none"}`).join(" · ")}{which === "moving" && groups.some((g) => g.id === "still" && g.rows.length) && <>. <button className="link small" onClick={() => setWhich("all")}>See them all</button></>}</p>}
    </>
  );
};
