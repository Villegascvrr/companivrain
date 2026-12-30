import React from "react";
import { MessagesSquare, UserPlus } from "lucide-react";
import { openCapture } from "../components/base/events";
import { AskOne } from "../components/first/Guide";
import { Blank, Ico } from "../components/base/ui";
import { useCrm } from "../lib/crm/crm";
import { readable } from "../lib/text/dates";
import { INTERACTIONS } from "../lib/tables/tables";
import { CrmTable } from "./CrmTable";
import { contactsSpec } from "./salesTables";

export const Contacts: React.FC = () => {
  const crm = useCrm();
  const first = crm?.interactions.reduce((a, i) => (i.date && i.date < a ? i.date : a), "9999");
  const add = <button className="primary" onClick={() => openCapture()} title="A call, a message, a meeting or a visit (C)"><Ico i={UserPlus} /> Note a call or message</button>;
  return (
    <CrmTable
      at="contacts"
      table={INTERACTIONS}
      crm={crm}
      spec={contactsSpec}
      actions={add}
      context={<><b>{crm?.interactions.length}</b> calls, messages, meetings and visits{first && first !== "9999" ? ` since ${readable(first, { day: "numeric", month: "long", year: "numeric" })}` : ""}. Click on a row to read all of it.</>}
      blank={<Blank i={MessagesSquare} title="Nothing noted yet" action={<>{add}<AskOne page="contacts" /></>}>Tell Claude Code about each call or message in a sentence, or note it here, and everybody knows where things are.</Blank>}
    />
  );
};
