import React from "react";
import type { Row } from "../../lib/tables/csv";
import { BUYERS } from "../../lib/tables/tables";
import { useTable } from "../../lib/screen/useFile";
import "../../screens/gtm.css";
import { CopyAsk } from "../first/Guide";

// Who decides, uses, pays, defends us and can stop each open deal, from crm/buyers.csv. Whoever is not known shows as a hole,
// because that is the next question. scripts/deals.py writes the rows, each one with what proves it.
export const ROLES = [["decides", "Decides"], ["uses", "Uses it"], ["pays", "Pays"], ["defends", "Defends us"], ["can-stop", "Can stop it"]] as const;
const TONE: Record<string, string> = { for: "ok", against: "bad", neutral: "grey", unknown: "grey" };
const STANCE: Record<string, string> = { for: "for", against: "against", neutral: "neutral", unknown: "not known" };

export const Buyers: React.FC<{ deals: Row[]; people: Row[]; company: string }> = ({ deals, people, company }) => {
  const all = useTable(BUYERS.path);
  if (!all || !deals.length) return null;
  return (
    <>
      {deals.map((d) => {
        const own = all.filter((b) => b.deal_id === d.deal_id);
        const holes = ROLES.filter(([r]) => !own.some((b) => b.role === r));
        return (
          <section key={d.deal_id} className="side-card buyers">
            <h3>Who is who in the deal</h3>
            {own.length > 0 && (
              <dl>
                {ROLES.flatMap(([r, t]) => own.filter((b) => b.role === r).map((b) => (
                  <React.Fragment key={b.buyer_id}>
                    <dt>{t}</dt>
                    <dd title={b.why}>{people.find((p) => p.person_id === b.person_id)?.name || b.who} <span className={`tag ${TONE[b.stance] ?? "grey"}`}>{STANCE[b.stance] ?? b.stance}</span></dd>
                  </React.Fragment>
                )))}
              </dl>
            )}
            {holes.length > 0 && <div className="its-missing small">Not known: who {holes.map(([, t]) => t.toLowerCase()).join(", ")}</div>}
            <div className="side-acts"><CopyAsk t="How do I move this deal?" p={`Use the skill deal on ${d.deal_id}, ${company}. Tell me who is who and with what proof, what is weak, the two questions that are missing and the one thing to do today.`} /></div>
          </section>
        );
      })}
    </>
  );
};
