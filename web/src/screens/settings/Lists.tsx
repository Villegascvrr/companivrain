import React from "react";
import { Section } from "../../components/base/ui";
import { type Obj } from "../../lib/brain/brainJson";
import { type IdList, ID_LISTS, idUse, isLocked, movedItem, newId, plural, put, slug, type Word, type WordList, WORD_LISTS, wordUse } from "../../lib/brain/settings";
import { channelsOf, fitsOf, kindsOf } from "../../lib/brain/settings";
import { AddOne, type Editing, Rows, SaveBar, Tick, useOpen } from "./parts";

const WORD_HELP: Record<WordList, string> = {
  company_types: "What a company is for you: client, partner, supplier. It is a filter in Companies.",
  lost_reasons: "Chosen with one click when a deal is lost, so that Numbers can count them. The reason in their own words goes beside it.",
  expense_categories: "What you spend money on. Money adds them up.",
};
const ID_HELP: Record<IdList, string> = {
  channels: "How you talk with people.",
  kinds: "What there is to do. To do puts the follow-ups together by kind.",
  fits: "How good a company is for you, the best one first. The agent uses what it means to decide.",
};
type Item = { id: string; name: string; about?: string; off?: boolean; written?: boolean; met?: boolean };

const Words: React.FC<{ d: Editing; list: WordList }> = ({ d, list }) => {
  const { value, set, x } = d;
  const words = value.words?.[list] ?? [];
  const write = (next: Word[]) => set({ ...value, words: { ...value.words, [list]: next } });
  const { t } = WORD_LISTS[list];
  return (
    <Section title={t} n={words.length} id={`set-${list}`}>
      <p className="muted small">{WORD_HELP[list]}</p>
      <Rows
        ids={words.map((_, i) => String(i))}
        name={(i) => words[+i].now}
        onMove={(a, b) => write(movedItem(words, a, b))}
        head={(id) => {
          const i = +id;
          const w = words[i];
          const use = w.was === null ? null : wordUse(x.rows, list, w.was);
          const joins = words.some((y, n) => n !== i && y.now.trim().toLowerCase() === w.now.trim().toLowerCase());
          return (
            <>
              <input className="set-name" value={w.now} aria-label={`${t}: ${w.was ?? "new"}`} onChange={(e) => write(words.map((y, n) => (n === i ? { ...y, now: e.target.value } : y)))} />
              <span className="muted small set-count">{joins ? "joins the other one" : use?.says ? `in ${use.says}` : "not used"}</span>
              {use?.says ? <span className="set-x" /> : <button className="link small set-x" onClick={() => write(words.filter((_, n) => n !== i))} aria-label={`Remove ${w.now}`}>Remove</button>}
            </>
          );
        }}
      />
      <AddOne what="Add" hint={list === "lost_reasons" ? "Price, no time, went to somebody else…" : "A new one"} taken={words.map((w) => w.now)} onAdd={(now) => write([...words, { was: null, now }])} />
      {words.some((w) => w.was !== null && !!wordUse(x.rows, list, w.was).says) && <p className="muted small">A new name changes it everywhere it is written, in the same save. One that is in use cannot be removed: give it the name of another and the two become one.</p>}
    </Section>
  );
};

const Items: React.FC<{ d: Editing; list: IdList }> = ({ d, list }) => {
  const { value, set, x } = d;
  const items = { channels: channelsOf, kinds: kindsOf, fits: fitsOf }[list](value.config) as Item[];
  const write = (next: Item[]) => set(put(value, list, next));
  const item = (id: string) => items.find((i) => i.id === id)!;
  const change = (id: string, c: Partial<Item>) =>
    write(items.map((i) => {
      if (i.id !== id) return i;
      const next = { ...i, ...c } as Obj;
      for (const k of ["about", "off", "written", "met"]) if (!next[k]) delete next[k];
      return next as unknown as Item;
    }));
  const { t, what } = ID_LISTS[list];
  // A level is usually one letter, and it is the same one in the file and on the screen.
  const idFor = (name: string) => (list === "fits" && /^[A-Za-z0-9]{1,3}$/.test(name) && !items.some((i) => i.id === name) ? name : newId(slug(name), items.map((i) => i.id)));
  return (
    <Section title={t} n={items.filter((i) => !i.off).length} id={`set-${list}`}>
      <p className="muted small">{ID_HELP[list]}</p>
      <Rows
        ids={items.filter((i) => !i.off).map((i) => i.id)}
        name={(id) => item(id).name}
        onMove={(a, b) => write([...movedItem(items.filter((i) => !i.off), a, b), ...items.filter((i) => i.off)])}
        head={(id) => {
          const i = item(id);
          const n = idUse(x.rows, list, id);
          return (
            <>
              <input className="set-name short" value={i.name} aria-label={`Name of ${i.name}`} onChange={(e) => change(id, { name: e.target.value })} />
              {list === "channels" ? (
                <span className="set-ticks">
                  <Tick on={!!i.written} set={(on) => change(id, { written: on })} title="There can be drafts, and the rules for messages look at it">It is written</Tick>
                  <Tick on={!!i.met} set={(on) => change(id, { met: on })} title="It counts as having met them">You meet</Tick>
                </span>
              ) : <input className="set-about" value={i.about ?? ""} placeholder="What it means" aria-label={`What ${i.name} means`} onChange={(e) => change(id, { about: e.target.value })} />}
              <span className="muted small set-count">{n ? plural(n, what, what === "company" ? "companies" : undefined) : "not used"}</span>
              {isLocked(list, id) ? <span className="set-x muted small" title="The app uses it by itself. You can change its name">always there</span>
                : <button className="link small set-x" onClick={() => (n ? change(id, { off: true }) : write(items.filter((y) => y.id !== id)))} title={n ? "It cannot be chosen any more. What was written with it stays" : undefined} aria-label={`${n ? "Stop using" : "Remove"} ${i.name}`}>{n ? "Stop using" : "Remove"}</button>}
            </>
          );
        }}
      />
      <AddOne what="Add" hint="A new one" taken={items.map((i) => i.name)} onAdd={(name) => write([...items.filter((i) => !i.off), { id: idFor(name), name }, ...items.filter((i) => i.off)])} />
      {items.some((i) => i.off) && <p className="muted small">Not used any more: {items.filter((i) => i.off).map((i) => <React.Fragment key={i.id}>{i.name} <button className="link small" onClick={() => change(i.id, { off: false })}>Use it again</button> </React.Fragment>)}</p>}
    </Section>
  );
};

export const ListsPart: React.FC<{ d: Editing; item: string }> = ({ d, item }) => {
  useOpen(item && "");
  React.useEffect(() => {
    if (item) document.getElementById(`set-${item}`)?.scrollIntoView({ block: "start" });
  }, [item]);
  return (
    <>
      <Words d={d} list="company_types" />
      <Items d={d} list="fits" />
      <Items d={d} list="channels" />
      <Items d={d} list="kinds" />
      <Words d={d} list="lost_reasons" />
      <Words d={d} list="expense_categories" />
      <SaveBar d={d} />
    </>
  );
};
