import React, { useMemo } from "react";
import { CompanyPicker, hasCompany, NOBODY, PersonPicker, type WhoFields, withCompany } from "../../components/crm/CompanyPicker";
import { briefOf } from "../../lib/crm/brief";
import { member, teamLanguage } from "../../lib/brain/config";
import { type Crm, useCrm } from "../../lib/crm/crm";
import { isDate, readable, today } from "../../lib/text/dates";
import { firstSentence, plainText } from "../../lib/docs/docs";
import { useKept } from "../../lib/screen/kept";
import { DECISIONS_PATH, parseDecisions } from "../../lib/docs/learnings";
import { companyById, companyName, ofCompany, personById } from "../../lib/tables/lookup";
import { addWho } from "../../lib/crm/newcomers";
import { sameName } from "../../lib/crm/names";
import { meetingDoc } from "../../lib/docs/templates";
import { LANGUAGES, languageName, languageWith } from "../../lib/docs/twins";
import { useFile } from "../../lib/screen/useFile";
import { toast, toastError } from "../../components/base/Toast";
import { fileHref, useBrain, useRoute } from "../../store";
import { type Change, Field, FormEnd, Recovered, Suggest } from "./parts";
import { useNewDoc } from "./useNewDoc";

// The preparation of a meeting, or its notes. The preparation comes with what the brain knows, and the agent finishes it.

const PLACES = ["Video call", "Phone", "Their place", "Our place"];
type Written = { who: WhoFields; topic: string; date: string; time: string; place: string; ours: string; goal: string; language?: string };

export const MeetingForm: React.FC<{ kind: "prepare" | "notes" }> = ({ kind }) => {
  const crm = useCrm();
  return crm ? <Form crm={crm} kind={kind} /> : null;
};
const Form: React.FC<{ crm: Crm; kind: "prepare" | "notes" }> = ({ crm, kind }) => {
  const { me, save } = useBrain();
  const { params } = useRoute();
  const { create, busy, there } = useNewDoc();
  const asked = params.get("company") ?? "";
  const from = useMemo((): WhoFields => {
    const c = companyById(crm, asked) ?? (asked ? sameName(crm.companies, asked)[0] : undefined);
    return c ? withCompany(crm, c.company_id) : { ...NOBODY, company: asked };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const day = params.get("date") ?? "";
  const { value: v, set, forget, recovered, restart } = useKept<Written>(asked ? null : `create-${kind}`, { who: from, topic: "", date: isDate(day) ? day : today(), time: "", place: "", ours: member(me)?.name ?? "", goal: "" });
  const put = (k: keyof Written) => (e: Change) => set((x) => ({ ...x, [k]: e.target.value }));
  const setWho = (f: (w: WhoFields) => WhoFields) => set((x) => ({ ...x, who: f(x.who) }));
  const { who } = v;
  const decisions = useFile(DECISIONS_PATH);
  const brief = useMemo(() => (kind === "prepare" && who.company_id ? briefOf(crm, who.company_id, who.person_id, parseDecisions(decisions ?? "")) : null), [crm, kind, who.company_id, who.person_id, decisions]);

  // What they are usually written in, unless somebody says another one.
  const spoken = v.language || languageWith(crm, who.person_id, who.company_id) || teamLanguage();
  const name = who.company_id ? companyName(crm, who.company_id) : who.company.trim();
  // `apart` when that day already has the preparation, or the notes, of the same meeting and this goes in another document.
  const submit = async (apart = false) => {
    // A company that is new goes in with the document, so it can name it.
    const isNew = !who.company_id && !!name;
    const { ops, undo, ids } = isNew
      ? addWho({ company_id: "", person_id: "", company: { name, source: `A meeting on ${v.date}` }, person: who.person.trim() ? { name: who.person, role: who.role } : undefined })
      : { ops: [], undo: [], ids: { company_id: who.company_id, person_id: who.person_id } };
    const person = who.person.trim() || personById(crm, who.person_id)?.name || "";
    const fresh = brief ?? briefOf(crm, "", "", []);
    const doc = () => meetingDoc({ kind, company: name, companyId: ids.company_id, person, topic: v.topic, date: v.date, time: v.time, place: v.place, ours: v.ours, goal: v.goal, spokenIn: spoken === teamLanguage() ? "" : spoken, known: fresh.known, questions: fresh.questions }, me);
    const { path, text } = doc();
    const ok = await create(
      { path: apart ? path.replace(/\.md$/, kind === "notes" ? "-notes.md" : "-preparation.md") : path, text },
      `${kind === "notes" ? "notes" : "preparation"} of the meeting with ${name || person}`,
      forget,
      kind,
      ops,
      () => doc().text,
    );
    if (ok && isNew) toast(`${name} is in your companies`, () => void save(undo, true).catch(toastError));
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Recovered on={recovered} restart={restart} />
      <div className="field">
        <span>Company</span>
        <CompanyPicker autoFocus={!hasCompany(who)} value={who.company_id} onChange={(c) => setWho(() => (c ? withCompany(crm, c) : NOBODY))} fresh={who.company} onFresh={(company) => setWho((w) => ({ ...w, company_id: company ? "" : w.company_id, company }))} />
      </div>
      {hasCompany(who) && (
        <PersonPicker key={who.company_id} people={who.company_id ? ofCompany(crm.people, who.company_id) : []} value={who.person_id} onChange={(person_id) => setWho((w) => ({ ...w, person_id }))} name={who.person} role={who.role} onName={(person) => setWho((w) => ({ ...w, person }))} onRole={(role) => setWho((w) => ({ ...w, role }))} />
      )}
      <Field t="What about"><input value={v.topic} onChange={put("topic")} placeholder="Trial, prices, first call…" /></Field>
      {kind === "prepare" && <Field t="What do you want from it?"><input value={v.goal} onChange={put("goal")} placeholder="For example: know who decides, and a day for the trial" /></Field>}
      <div className="field-row">
        <Field t="Day"><input type="date" value={v.date} onChange={put("date")} /></Field>
        <Field t="Time"><input type="time" value={v.time} onChange={put("time")} /></Field>
        <Field t="Where"><input list="new-places" value={v.place} onChange={put("place")} placeholder="Phone, their place…" /><Suggest id="new-places" of={PLACES} /></Field>
      </div>
      <div className="field-row">
        <Field t="Who goes from our side"><input value={v.ours} onChange={put("ours")} /></Field>
        <Field t={kind === "prepare" ? "In which language will it be?" : "In which language was it?"}><select value={spoken} onChange={put("language")}>{[...new Set([spoken, ...LANGUAGES])].map((l) => <option key={l} value={l}>{languageName(l)}</option>)}</select></Field>
      </div>
      {kind === "prepare" && spoken !== teamLanguage() && <p className="muted small">The preparation is written in {languageName(teamLanguage())}. When it is done, its page has what to ask the agent to have it in {languageName(spoken)} too.</p>}
      {brief && (
        <details className="brief" open>
          <summary>What the document will already have</summary>
          <ul>
            {brief.known.split(/\n(?=- )/).map((l) => {
              const [head, ...under] = l.split("\n");
              const [, t, rest] = head.match(/^- \*\*(.+?)\.\*\*\s*(.*)$/) ?? [];
              // Of a list, how many there are and the first one.
              return <li key={l}><b>{t}</b> {rest || `(${under.length}) ${firstSentence(plainText(under[0]), 110)}`}</li>;
            })}
            <li><b>{brief.questions.length} questions</b> {brief.questions.slice(0, 2).join(" ")}</li>
          </ul>
        </details>
      )}
      <FormEnd busy={busy} t={kind === "prepare" ? "Create the preparation" : "Create and write"} missing={[!hasCompany(who) && "the company", !isDate(v.date) && "the day"]} error={there && <>There is already a document for {readable(v.date, { day: "numeric", month: "long" })} with that name. <a href={fileHref(there)}>Open it</a> and write there, change what it is about, or <button type="button" className="link" onClick={() => void submit(true)}>make another document for the {kind === "notes" ? "notes" : "preparation"}</button>.</>} />
    </form>
  );
};
