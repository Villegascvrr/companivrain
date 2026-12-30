import React from "react";
import { Section } from "../../components/base/ui";
import { isObj } from "../../lib/brain/brainJson";
import { hiddenOf, movedItem, put, SIDEBAR } from "../../lib/brain/settings";
import { type Editing, Pills, Rows, SaveBar, Tick } from "./parts";

export const SidebarPart: React.FC<{ d: Editing }> = ({ d }) => {
  const { value, set, x } = d;
  const hidden = hiddenOf(value.config);
  const show = (id: string, on: boolean) => {
    const next = on ? hidden.filter((h) => h !== id) : [...hidden, id];
    const { hidden: _, ...rest } = isObj(value.config.sidebar) ? value.config.sidebar : {};
    set(put(value, "sidebar", next.length || Object.keys(rest).length ? { ...rest, ...(next.length && { hidden: next }) } : undefined));
  };
  const views = value.views ?? [];
  const view = (id: string) => views.find((v) => v.view_id === id)!;
  const change = (id: string, c: Record<string, string>) => set({ ...value, views: views.map((v) => (v.view_id === id ? { ...v, ...c } : v)) });
  return (
    <>
      <Section title="What the sidebar shows">
        <p className="muted small">Hidden for everybody. It still opens with Ctrl K, and nothing in it is lost. Today, To do and Settings are always there.</p>
        <div className="set-sections">{SIDEBAR.map(([id, t]) => <Tick key={id} on={!hidden.includes(id)} set={(on) => show(id, on)}>{t}</Tick>)}</div>
      </Section>
      <Section title="Saved views" n={views.length}>
        {!views.length && <p className="muted">None yet. In Pipeline, Companies or People, choose the filters you want and press "Save view".</p>}
        <Rows
          ids={views.map((v) => v.view_id)}
          name={(id) => view(id).name}
          onMove={(a, b) => set({ ...value, views: movedItem(views, a, b) })}
          head={(id) => {
            const v = view(id);
            return (
              <>
                <input className="set-name" value={v.name} aria-label={`Name of the view ${v.name}`} onChange={(e) => change(id, { name: e.target.value })} />
                <Pills label="Who sees it" of={[[x.me, "Only me"], ["", "Everybody"]]} value={v.owner} set={(owner) => change(id, { owner })} />
                <a className="small set-count" href={v.link}>Open</a>
                <button className="link small set-x" onClick={() => set({ ...value, views: views.filter((y) => y.view_id !== id) })} aria-label={`Remove the view ${v.name}`}>Remove</button>
              </>
            );
          }}
        />
      </Section>
      <SaveBar d={d} />
    </>
  );
};
