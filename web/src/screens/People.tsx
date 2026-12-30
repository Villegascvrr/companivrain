import React, { useMemo } from "react";
import { Users } from "lucide-react";
import { Blank } from "../components/base/ui";
import { useCrm } from "../lib/crm/crm";
import { PEOPLE } from "../lib/tables/tables";
import { CrmTable } from "./CrmTable";
import { peopleSpec } from "./salesTables";

export const People: React.FC = () => {
  const crm = useCrm();
  const spec = useMemo(() => (crm ? peopleSpec(crm) : null), [crm]);
  return (
    <CrmTable
      at="people"
      table={PEOPLE}
      crm={crm}
      spec={spec}
      context={<><b>{crm?.people.length}</b> people, with their company, their role and how close we are. Click on a row to see their company next to it.</>}
      blank={<Blank i={Users} title="Nobody yet">Add the people you talk to, with the way each one prefers to be reached.</Blank>}
    />
  );
};
