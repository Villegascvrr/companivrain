import React, { useEffect, useMemo } from "react";
import { Building2, Plus } from "lucide-react";
import { AskOne } from "../components/first/Guide";
import { Blank, Ico } from "../components/base/ui";
import { useCrm } from "../lib/crm/crm";
import { today } from "../lib/text/dates";
import { COMPANIES } from "../lib/tables/tables";
import { setParams } from "../lib/screen/urlState";
import { go, useRoute } from "../store";
import { CrmTable } from "./CrmTable";
import { inPlay, RECENT_DAYS } from "./salesLogic";
import { companiesSpec, type Shown } from "./salesTables";

// It opens on the companies in play. With a filter or a search in the address and nothing said about which ones (a link, a
// saved view), it looks in all of them.
const NOT_FILTERS = ["show", "peek", "edit", "sort"];

export const Companies: React.FC = () => {
  const crm = useCrm();
  const { params } = useRoute();
  const asked = params.get("show");
  const setShow = (v: Shown) => setParams({ show: v });
  const filtered = [...params.keys()].some((k) => !NOT_FILTERS.includes(k));
  const ids = crm && inPlay(crm, today());
  const show: Shown = asked === "play" || asked === "all" ? asked : filtered || params.has("edit") || ids?.size === 0 ? "all" : "play";
  // It is written in the address, so filtering inside the ones in play does not jump to all of them.
  useEffect(() => {
    if (crm && asked !== show) setShow(show);
  }, [crm, asked, show]); // eslint-disable-line react-hooks/exhaustive-deps
  const spec = useMemo(() => (crm ? companiesSpec(crm, show) : null), [crm, show]);
  const add = <button className="primary" onClick={() => go("#/app/create?t=company")}><Ico i={Plus} /> New company</button>;
  return (
    <CrmTable
      at="companies"
      table={COMPANIES}
      crm={crm}
      spec={spec}
      part={show}
      actions={add}
      context={show === "play"
        ? <><b>{ids?.size}</b> in play, with an open deal, something to do or a contact in the last {RECENT_DAYS} days. Click on a row for a quick look.</>
        : !crm?.companies.length ? "Everybody you sell to, buy from or work with." : <><b>{crm?.companies.length}</b> {crm?.companies.length === 1 ? "company" : "companies"} in the CRM, also the ones where nothing goes on.</>}
      before={
        <div className="seg nocaps" role="group" aria-label="Which companies">
          <button className={show === "play" ? "on" : ""} aria-pressed={show === "play"} onClick={() => setShow("play")} title={`With an open deal, something to do or a contact in the last ${RECENT_DAYS} days`}>In play{ids ? ` (${ids.size})` : ""}</button>
          <button className={show === "all" ? "on" : ""} aria-pressed={show === "all"} onClick={() => setShow("all")} title="Every company in the CRM">All{crm ? ` (${crm.companies.length})` : ""}</button>
        </div>
      }
      blank={<Blank i={Building2} title="No companies yet" action={<>{add}<a className="btn" href="#/app/create?t=list">Paste a list</a><AskOne page="companies" n={1} /></>}>Add the first one you sell to, buy from or work with. Or give the agent your notes and your contacts, and ask it to fill this in.</Blank>}
    />
  );
};
