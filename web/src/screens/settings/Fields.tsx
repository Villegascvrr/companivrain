import React, { useState } from "react";
import { Section } from "../../components/base/ui";
import type { Field as OwnField, FieldTable } from "../../lib/brain/config";
import { FIELD_TABLES, FIELD_TYPES } from "../../lib/brain/fields";
import { fieldListOf, movedItem, newId, plural, put, setStage, stagesOf } from "../../lib/brain/settings";
import { human } from "../../lib/tables/tables";
import { AddOne, type Editing, Field, Rows, SaveBar, Tick, useOpen } from "./parts";

const HINTS: Record<FieldTable, string> = { companies: "Territory, number of sites…", people: "Birthday, language…", deals: "Practice area, serial number…" };
const typeName = (f: OwnField) => FIELD_TYPES.find((t) => t.id === f.type)?.t ?? f.type;

const OfTable: React.FC<{ d: Editing; of: (typeof FIELD_TABLES)[number]; item: string }> = ({ d, of, item }) => {
  const { base, value, set, x } = d;
  const [type, setType] = useState<OwnField["type"]>("text");
  const [open, setOpen] = useOpen(item);
  const all = fieldListOf(value.config, of.id);
  const live = all.filter((f) => !f.off);
  const off = all.filter((f) => f.off);
  const fresh = (id: string) => !fieldListOf(base.config, of.id).some((f) => f.id === id);
  const field = (id: string) => all.find((f) => f.id === id)!;
  const write = (next: OwnField[], from = value) => {
    const fields = { ...((from.config.fields as object | undefined) ?? {}), [of.id]: next } as Record<string, OwnField[]>;
    if (!next.length) delete fields[of.id];
    return put(from, "fields", Object.keys(fields).length ? fields : undefined);
  };
  const change = (id: string, c: Partial<OwnField>) => set(write(all.map((f) => {
    if (f.id !== id) return f;
    const next = { ...f, ...c };
    if (!next.ask) delete next.ask;
    if (!next.off) delete next.off;
    return next;
  })));
  // A field that goes from the screens cannot be something that a stage asks for.
  const take = (id: string) => {
    const without = of.id === "deals" ? stagesOf(value.config).filter((s) => s.needs?.includes(id)).reduce((v, s) => setStage(v, s.id, { needs: s.needs.filter((n) => n !== id) }), value) : value;
    set(write(fresh(id) ? all.filter((f) => f.id !== id) : all.map((f) => (f.id === id ? { ...f, off: true } : f)), without));
    setOpen(null);
  };
  const columns = x.columns[of.id];
  const loose = columns.filter((c) => !of.table.cols.includes(c) && !of.table.later?.includes(c) && !all.some((f) => f.id === c));
  const add = (name: string, id = newId(name, [...columns, ...of.table.cols, ...(of.table.later ?? []), ...all.map((f) => f.id)])) => {
    set(write([...live, { id, name, type, ...(type === "choice" && { options: [] }) }, ...off]));
    setOpen(id);
  };
  const filled = (id: string) => x.rows[of.id].filter((r) => r[id]).length;
  return (
    <Section title={of.t} n={live.length || undefined}>
      <Rows
        ids={live.map((f) => f.id)}
        name={(id) => field(id).name}
        onMove={(a, b) => set(write([...movedItem(live, a, b), ...off]))}
        open={open}
        setOpen={setOpen}
        head={(id) => <><input className="set-name" value={field(id).name} aria-label={`Name of the field ${field(id).name}`} onChange={(e) => change(id, { name: e.target.value })} /><span className="muted small set-count">{typeName(field(id))}{filled(id) ? ` · filled in ${filled(id)}` : ""}</span></>}
        body={(id) => {
          const f = field(id);
          const stages = of.id === "deals" ? stagesOf(value.config).filter((s) => s.needs?.includes(id)) : [];
          return (
            <>
              {f.type === "choice" && <Field t="The list, one in each line" help="Removing one does not change what is already written."><textarea rows={Math.max(3, (f.options?.length ?? 0) + 1)} value={(f.options ?? []).join("\n")} placeholder={"Employment\nProperty\nFamily"} onChange={(e) => change(id, { options: e.target.value.split("\n") })} onBlur={() => change(id, { options: [...new Set((f.options ?? []).map((o) => o.trim()).filter(Boolean))] })} /></Field>}
              {fresh(id) && <Field t="What goes in it"><select value={f.type} onChange={(e) => change(id, { type: e.target.value as OwnField["type"], options: e.target.value === "choice" ? f.options ?? [] : undefined })}>{FIELD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.t}</option>)}</select></Field>}
              <Tick on={!!f.ask} set={(on) => change(id, { ask: on })}>Ask for it when {of.id === "deals" ? "a deal" : of.id === "people" ? "a person" : "a company"} is created</Tick>
              {of.id === "deals" && <div className="muted small">{stages.length ? `${stages.map((s) => s.name).join(", ")} ${stages.length === 1 ? "needs" : "need"} it.` : "No stage needs it."} You choose that in <a href="#/app/settings/pipeline">Pipeline</a>.</div>}
              <div className="actions"><button className="link danger" onClick={() => take(id)}>{fresh(id) ? "Remove" : "Take it off the screens"}</button>{!fresh(id) && <span className="muted small">What was written stays in the file.</span>}</div>
            </>
          );
        }}
      />
      <AddOne what="Add a field" hint={HINTS[of.id]} taken={all.map((f) => f.name)} onAdd={(name) => add(name)} extra={<select value={type} aria-label="What goes in it" onChange={(e) => setType(e.target.value as OwnField["type"])}>{FIELD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.t}</option>)}</select>} />
      {off.length > 0 && <p className="muted small">Off the screens: {off.map((f) => <React.Fragment key={f.id}>{f.name} <button className="link small" onClick={() => change(f.id, { off: false })}>Show it again</button> </React.Fragment>)}</p>}
      {loose.length > 0 && <p className="muted small">{plural(loose.length, "column")} of the file {loose.length === 1 ? "is" : "are"} not on any screen: {loose.map((c) => <React.Fragment key={c}>{human(c)} <button className="link small" onClick={() => add(human(c).replace(/^./, (l) => l.toUpperCase()), c)}>Show it</button> </React.Fragment>)}</p>}
    </Section>
  );
};

export const FieldsPart: React.FC<{ d: Editing; item: string }> = ({ d, item }) => (
  <>
    <p className="muted set-lead">What you need to write about a company, a person or a deal and has no place yet. It appears in their page, in the forms and in the tables, and the agent can fill it in too.</p>
    {FIELD_TABLES.map((t) => <OfTable key={t.id} d={d} of={t} item={item} />)}
    <SaveBar d={d} />
  </>
);
