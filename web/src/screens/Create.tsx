import React, { useEffect, useState } from "react";
import { ArrowLeft, CalendarCheck, CalendarClock, CircleCheck, FileText, type LucideIcon, Mic, PhoneCall, Scale, Send, SquareKanban, Table2, UserPlus, Building2 } from "lucide-react";
import { openCapture } from "../components/base/events";
import { Ico, PageHead } from "../components/base/ui";
import { CompanyPicker } from "../components/crm/CompanyPicker";
import { FolderPick } from "../components/docs/MovePage";
import { memberName } from "../lib/brain/config";
import { useCrm } from "../lib/crm/crm";
import { useKept } from "../lib/screen/kept";
import { blankDoc, FOLDERS_FOR_NEW, fromTemplate, isTemplate, readTemplate, type Template } from "../lib/docs/templates";
import { fileHref, useBrain, useRoute } from "../store";
import { CompanyForm } from "./create/CompanyForm";
import { DecisionForm } from "./create/DecisionForm";
import { Invite } from "./create/Invite";
import { ListForm } from "./create/ListForm";
import { MeetingForm } from "./create/MeetingForm";
import { Field, FormEnd, Recovered } from "./create/parts";
import { useNewDoc } from "./create/useNewDoc";
import "./docs.css";

// The templates of the brain, or null while they are read.
const useTemplates = (): Template[] | null => {
  const { files, read, sha } = useBrain();
  const [list, setList] = useState<Template[] | null>(null);
  const paths = files.map((f) => f.path).filter(isTemplate);
  useEffect(() => {
    if (!sha) return;
    let alive = true;
    void Promise.all(paths.map((p) => read(p).then((t) => readTemplate(p, t)))).then((l) => alive && setList(l.sort((a, b) => a.title.localeCompare(b.title))), () => alive && setList([]));
    return () => void (alive = false);
  }, [paths.join("|"), !!sha]); // eslint-disable-line react-hooks/exhaustive-deps
  return list;
};

const BlankForm: React.FC = () => {
  const { me } = useBrain();
  const { params } = useRoute();
  const crm = useCrm();
  const templates = useTemplates();
  const { create, busy, there } = useNewDoc();
  const { value: v, set, forget, recovered, restart } = useKept("create-blank", { title: "", folder: FOLDERS_FOR_NEW[0] as string, from: "", company: "" });
  // The "+" of a folder of the sidebar says where, also with a form that was half written.
  const wanted = params.get("in");
  const asked = params.get("from");
  useEffect(() => {
    if (wanted || asked) set((x) => ({ ...x, ...(wanted ? { folder: wanted } : {}), ...(asked ? { from: asked } : {}) }));
  }, [wanted, asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = templates?.find((t) => t.id === v.from);
  const company = crm?.companies.find((c) => c.company_id === v.company);
  const pick = (t?: Template) => set({ ...v, from: t?.id ?? "", folder: wanted ?? t?.folder ?? v.folder });
  const doc = () => from ? fromTemplate(from, { title: v.title, folder: v.folder, company: company && { id: company.company_id, name: company.name } }, memberName(me), me) : blankDoc(v.title, v.folder, me);
  return (
    <form onSubmit={(e) => { e.preventDefault(); void create(doc(), `new document "${v.title.trim()}"`, forget); }}>
      <Recovered on={recovered} restart={restart} />
      <Field t="Title"><input autoFocus value={v.title} onChange={(e) => set({ ...v, title: e.target.value })} /></Field>
      {!!templates?.length && (
        <div className="field" role="group" aria-label="Start from">
          <span>Start from</span>
          <div className="from-grid">
            <button type="button" className={from ? "" : "on"} aria-pressed={!from} onClick={() => pick()}><b>Nothing</b><span>An empty page</span></button>
            {templates.map((t) => <button key={t.id} type="button" className={from === t ? "on" : ""} aria-pressed={from === t} onClick={() => pick(t)}><b>{t.title}</b><span>{t.about}</span></button>)}
          </div>
          <span className="muted small">A template is a page of your brain. {from ? <a href={fileHref(from.path)}>See or change this one</a> : "Any page can become one, from its menu."}</span>
        </div>
      )}
      {from?.asksCompany && <div className="field"><span>Which company</span><CompanyPicker value={v.company} onChange={(id) => set({ ...v, company: id })} /></div>}
      <div className="field"><label htmlFor="new-folder">Where it goes</label><FolderPick id="new-folder" key={from?.id ?? ""} value={v.folder} onChange={(folder) => set({ ...v, folder })} only={["notes", "context", "playbooks", "templates"]} /></div>
      <FormEnd busy={busy} t="Create and write" missing={[!v.title.trim() && "the title", !!from?.asksCompany && !company && "the company"]} error={there && <>There is already a document with that name. <a href={fileHref(there)}>Open it</a></>} />
    </form>
  );
};

const TableForm = React.lazy(() => import("./own/TableForm").then((m) => ({ default: m.TableForm })));
const OwnTableForm: React.FC = () => <TableForm of={useRoute().params.get("of") ?? undefined} />;

// What can be created. The ones with a form open here, and the others go to where they live.
type Kind = { id?: string; t: string; d: string; i: LucideIcon; form?: React.ReactNode; href?: () => string; run?: () => void };
const GROUPS: { t: string; kinds: Kind[] }[] = [
  {
    t: "Every day",
    kinds: [
      { t: "Call or message", d: "Who it was, what was said and what comes next", i: PhoneCall, run: () => openCapture() },
      { t: "Follow-up", d: "Something to do, with a day and an owner", i: CircleCheck, href: () => `#/app/todo?new=${Date.now()}` },
      { t: "Deal", d: "Something that a company may buy from you", i: SquareKanban, href: () => `#/app/pipeline?new=${Date.now()}` },
      { id: "prepare", t: "Prepare a meeting", d: "It comes with what you know of them and the questions", i: CalendarClock, form: <MeetingForm key="prepare" kind="prepare" /> },
      { t: "Record a call or a meeting", d: "Or bring a recording. It becomes text with who said what", i: Mic, href: () => "#/app/record" },
      { id: "notes", t: "Notes of a meeting", d: "What was said and what was agreed", i: CalendarCheck, form: <MeetingForm key="notes" kind="notes" /> },
    ],
  },
  {
    t: "Customers",
    kinds: [
      { id: "company", t: "New company", d: "A customer, a partner or a supplier, and somebody who works there", i: Building2, form: <CompanyForm /> },
      { id: "list", t: "Paste a list of customers", d: "From a spreadsheet or a CSV. It says what is repeated before it adds anything", i: Table2, form: <ListForm /> },
      { t: "Campaign", d: "First messages to people who do not know you, each one approved by you", i: Send, href: () => "#/app/campaigns?new=1" },
    ],
  },
  {
    t: "The company",
    kinds: [
      { id: "decision", t: "New decision", d: "What was decided, who and why, so that it is not discussed again", i: Scale, form: <DecisionForm /> },
      { id: "blank", t: "New page", d: "Empty, or from one of your templates", i: FileText, form: <BlankForm /> },
      { id: "table", t: "New table", d: "Your own rows and columns, as a table, a board or a calendar. Or paste a spreadsheet", i: Table2, form: <OwnTableForm /> },
      { id: "invite", t: "Invite a teammate", d: "What to send them so that they can come in", i: UserPlus, form: <Invite /> },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.kinds);

export const Create: React.FC = () => {
  const { params } = useRoute();
  const kind = ALL.find((k) => k.id && k.id === params.get("t"));
  if (kind)
    return (
      <div className="page create-page">
        <PageHead before={<a href="#/app/create" className="back"><Ico i={ArrowLeft} size={14} /> Create</a>} title={kind.id === "table" && params.get("of") ? "Name and columns" : kind.t} context={kind.id === "table" && params.get("of") ? "What the rows say stays as it is." : `${kind.d}.`} />
        {kind.form}
      </div>
    );
  return (
    <div className="page create-page">
      <PageHead title="Create" context="Choose what it is. Each form says what is missing, and keeps what you write if you leave it half done." />
      {GROUPS.map((g) => (
        <section key={g.t} aria-label={g.t}>
          <h2 className="create-h">{g.t}</h2>
          <div className="create-grid">
            {g.kinds.map((k) => {
              const inside = <><Ico i={k.i} size={18} /><span><b>{k.t}</b><span>{k.d}</span></span></>;
              return k.run ? <button key={k.t} type="button" onClick={k.run}>{inside}</button> : <a key={k.t} href={k.id ? `#/app/create?t=${k.id}` : k.href!()}>{inside}</a>;
            })}
          </div>
        </section>
      ))}
    </div>
  );
};
