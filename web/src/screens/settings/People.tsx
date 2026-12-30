import React, { useState } from "react";
import { Owner, Section } from "../../components/base/ui";
import { type Person, PERSON_COLOURS } from "../../lib/brain/config";
import { shortDate } from "../../lib/text/dates";
import { carries, isUsedPerson, peopleOf, personId, put } from "../../lib/brain/settings";
import { AddOne, type Editing, Field, Question, Rows, SaveBar, useOpen } from "./parts";

const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export const PeoplePart: React.FC<{ d: Editing; item: string }> = ({ d, item }) => {
  const { base, value, set, x } = d;
  const [open, setOpen] = useOpen(item);
  const [leaving, setLeaving] = useState<{ id: string; to: string } | null>(null);
  const all = peopleOf(value.config);
  const here = all.filter((p) => !p.left);
  const left = all.filter((p) => p.left);
  const person = (id: string) => all.find((p) => p.id === id)!;
  const write = (people: Person[], hands = value.hands) => set({ ...put(value, "people", people), hands });
  const change = (id: string, c: Partial<Person>) =>
    write(all.map((p) => {
      if (p.id !== id) return p;
      const next = { ...p, ...c } as Record<string, unknown>;
      for (const k of ["email", "role", "team", "github", "left"]) if (next[k] === "" || next[k] === undefined) delete next[k];
      return next as Person;
    }));
  const go = (id: string, to: string) => {
    write(all.map((p) => (p.id === id ? { ...p, left: x.day } : p)), { ...value.hands, ...(to && { [id]: to }) });
    setLeaving(null);
    setOpen(null);
  };
  const back = (id: string) => {
    const { [id]: _, ...hands } = value.hands ?? {};
    write(all.map((p) => {
      const { left: day, ...rest } = p;
      return p.id === id && day ? rest : p;
    }), Object.keys(hands).length ? hands : undefined);
  };
  // Taking one out of the list would give their colour to the next one, so the ones after keep theirs written.
  const drop = (id: string) => {
    const i = all.findIndex((p) => p.id === id);
    write(all.map((p, n) => (n > i && p.color === undefined ? { ...p, color: n % PERSON_COLOURS } : p)).filter((p) => p.id !== id));
  };
  const head = (id: string) => {
    const p = person(id);
    const colour = (p.color ?? all.indexOf(p)) % PERSON_COLOURS;
    return (
      <>
        <span className={`owner-a person-${colour} set-face`} aria-hidden>{p.name[0]?.toUpperCase()}</span>
        <span className="set-who"><b>{p.name}{id === x.me && <span className="muted small"> · you</span>}</b><span className="muted small">{[p.role, p.email].filter(Boolean).join(" · ")}</span></span>
      </>
    );
  };
  const body = (id: string) => {
    const p = person(id);
    const colour = (p.color ?? all.indexOf(p)) % PERSON_COLOURS;
    const has = carries(base.config, x.rows, id);
    const isNew = !peopleOf(base.config).some((y) => y.id === id);
    const used = isUsedPerson(x.rows, id);
    return (
      <>
        <div className="field-row">
          <Field t="Name and surname"><input value={p.name} onChange={(e) => change(id, { name: e.target.value })} /></Field>
          <Field t="What they do"><input value={p.role ?? ""} placeholder="Sales and customers" onChange={(e) => change(id, { role: e.target.value })} /></Field>
          <Field t="Team" help="What is decided for a team reaches the ones in it."><input value={p.team ?? ""} list="set-teams" placeholder="sales" onChange={(e) => change(id, { team: e.target.value })} /><datalist id="set-teams">{[...new Set(all.map((y) => y.team).filter(Boolean))].map((t) => <option key={t} value={t} />)}</datalist></Field>
        </div>
        <div className="field-row">
          <Field t="Email" help="With it, the app knows who is saving."><input type="email" value={p.email ?? ""} onChange={(e) => change(id, { email: e.target.value.trim() })} /></Field>
          <Field t="GitHub account" help="The name of the account they connect with."><input value={p.github ?? ""} onChange={(e) => change(id, { github: e.target.value.trim() })} /></Field>
        </div>
        <Field t="Colour" group>
          <div className="set-colours">{Array.from({ length: PERSON_COLOURS }, (_, i) => <button key={i} type="button" className={`owner-a person-${i} ${i === colour ? "on" : ""}`} aria-pressed={i === colour} aria-label={`Colour ${i + 1}`} onClick={() => change(id, { color: i })}>{p.name[0]?.toUpperCase()}</button>)}</div>
        </Field>
        {leaving?.id === id ? (
          <Question>
            <b>{has.length ? `${p.name.split(" ")[0]} carries ${and(has)}. Who takes them?` : `${p.name.split(" ")[0]} carries nothing that is open.`}</b>
            {has.length > 0 && <select value={leaving.to} onChange={(e) => setLeaving({ id, to: e.target.value })} aria-label="Who takes them">{here.filter((y) => y.id !== id).map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>}
            <span className="muted small">What {p.name.split(" ")[0]} did keeps the name. Nothing new goes to them, and they cannot be chosen any more.</span>
            <div className="actions"><button onClick={() => setLeaving(null)}>Cancel</button><button className="danger" onClick={() => go(id, has.length ? leaving.to : "")}>{p.name.split(" ")[0]} has left</button></div>
          </Question>
        ) : (
          <div className="actions">
            {isNew ? <button className="link danger" onClick={() => drop(id)}>Remove</button> : (
              <>
                <button className="link danger" disabled={here.length < 2 || id === x.me} title={id === x.me ? "This is you. Somebody else has to do it." : here.length < 2 ? "There has to be somebody." : undefined} onClick={() => setLeaving({ id, to: here.find((y) => y.id !== id)?.id ?? "" })}>This person has left</button>
                {!used && id !== x.me && <button className="link danger" onClick={() => drop(id)} title="Nothing in the tables names this person">Delete, they were never here</button>}
              </>
            )}
          </div>
        )}
      </>
    );
  };
  return (
    <>
      <p className="muted set-lead">Who works here. Each deal, follow-up and expense belongs to one of them, and the agent knows who it is talking to by the email.</p>
      <Section title="The team" n={here.length}>
        <Rows ids={here.map((p) => p.id)} name={(id) => person(id).name} open={open} setOpen={setOpen} head={head} body={body} />
        <AddOne what="Add a person" hint="Name and surname" onAdd={(name) => { const id = personId(name, all.map((p) => p.id)); write([...all, { id, name }]); setOpen(id); }} />
        <p className="muted small">To open this brain they also need access to the repository on GitHub. <a href="#/app/create?t=invite">How to invite somebody</a> says how, and what to send them.</p>
      </Section>
      {left.length > 0 && (
        <Section title="Not here any more" n={left.length}>
          {left.map((p) => <div key={p.id} className="set-gone small"><Owner who={p.id} /> {p.name} <span className="muted">since {shortDate(p.left!)}</span> <button className="link small" onClick={() => back(p.id)}>{value.hands?.[p.id] || !peopleOf(base.config).find((y) => y.id === p.id)?.left ? "Undo" : "Is back"}</button></div>)}
        </Section>
      )}
      <SaveBar d={d} />
    </>
  );
};
