import React, { useState } from "react";
import { useRun } from "../../components/base/useRun";
import { member } from "../../lib/brain/config";
import { isDate, shortDate, today } from "../../lib/text/dates";
import { headingOf, opNewDecision } from "../../lib/docs/decide";
import { useKept } from "../../lib/screen/kept";
import { DECISIONS_PATH, parseDecisions } from "../../lib/docs/learnings";
import { useFile } from "../../lib/screen/useFile";
import { fileHref, go, useBrain } from "../../store";
import { type Change, Field, FormEnd, Recovered } from "./parts";

export const DecisionForm: React.FC = () => {
  const { me } = useBrain();
  const run = useRun();
  const text = useFile(DECISIONS_PATH);
  const { value: v, set, forget, recovered, restart } = useKept("create-decision", { title: "", who: member(me)?.name ?? "", why: "", date: today(), replaces: "" });
  const [busy, setBusy] = useState(false);
  const put = (k: keyof typeof v) => (e: Change) => set((x) => ({ ...x, [k]: e.target.value }));
  const old = parseDecisions(text ?? "").filter((d) => !d.reversed);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const { add, undo } = opNewDecision(v, me);
    if (!(await run([add], "Decision written", [undo], true))) return setBusy(false);
    forget();
    go(fileHref(DECISIONS_PATH, headingOf(v)));
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Recovered on={recovered} restart={restart} />
      <Field t="What was decided"><input autoFocus value={v.title} onChange={put("title")} placeholder="In one line, so that anybody understands it in a year" /></Field>
      <Field t="Why" hint="A decision without its reason is discussed again a month later."><textarea rows={4} value={v.why} onChange={put("why")} placeholder="What had happened, and what else you thought of" /></Field>
      <div className="field-row">
        <Field t="Who decided"><input value={v.who} onChange={put("who")} /></Field>
        <Field t="Day"><input type="date" value={v.date} onChange={put("date")} /></Field>
      </div>
      {old.length > 0 && (
        <Field t="Does it replace another one?" hint="Both stay written, and the old one says that this one is newer.">
          <select value={v.replaces} onChange={put("replaces")}>
            <option value="">No, it is new</option>
            {old.map((d) => <option key={`${d.date}${d.title}`} value={`${d.date}. ${d.title}`}>{shortDate(d.date)} · {d.title}</option>)}
          </select>
        </Field>
      )}
      <FormEnd busy={busy} t="Write the decision" missing={[!v.title.trim() && "what was decided", !v.why.trim() && "why", !v.who.trim() && "who", !isDate(v.date) && "the day"]} />
    </form>
  );
};
