import React, { useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { useLocal } from "../../lib/screen/local";
import { ownTables, pathOf } from "../../lib/brain/ownTables";
import { folderName, foldersIn, folderPath } from "../../lib/docs/pages";
import { fileHref, go, useBrain } from "../../store";
import { PageMenu } from "./PageMenu";
import "./pages.css";
import { Ico } from "../base/ui";
import { usePages } from "./usePages";

// The pages by folder, under Documents in the sidebar. A folder opens and closes, "+" writes a page in it, and a page is
// dragged to another folder, or moved from its menu. A folder is a folder of the repository, so agents see the same.
type Branch = { folder: string; under: Branch[]; pages: { path: string; title: string }[]; n: number };
const NONE: Record<string, boolean> = {};
const FEW = 40;
const parent = (p: string) => p.split("/").slice(0, -1).join("/");
const DRAG = "text/x-page";

const grow = (paths: string[], titleFor: (p: string) => string): Branch[] => {
  const all = new Map<string, Branch>(foldersIn(paths).filter((f) => f !== "meetings").map((folder) => [folder, { folder, under: [], pages: [], n: 0 }]));
  for (const p of paths) if (p.endsWith(".md")) all.get(parent(p))?.pages.push({ path: p, title: titleFor(p) });
  for (const b of all.values()) b.pages.sort((x, y) => x.title.localeCompare(y.title, undefined, { numeric: true }));
  for (const f of [...all.keys()].reverse()) {
    const b = all.get(f)!;
    b.n = b.pages.length + b.under.reduce((s, x) => s + x.n, 0);
    all.get(parent(f))?.under.unshift(b);
  }
  return [...all.values()].filter((b) => !b.folder.includes("/") && b.folder !== "tables" && b.folder !== "files" && (b.n || b.folder !== "templates"));
};

const Folder: React.FC<{ b: Branch; current: string; open: Record<string, boolean>; set: (folder: string, on: boolean) => void }> = ({ b, current, open, set }) => {
  const pages = usePages();
  const [over, setOver] = useState(false);
  const [all, setAll] = useState(false);
  const on = open[b.folder] ?? current.startsWith(`${b.folder}/`);
  const name = folderName(b.folder);
  const drop = (e: React.DragEvent) => {
    setOver(false);
    const path = e.dataTransfer.getData(DRAG);
    if (!path || parent(path) === b.folder) return;
    e.preventDefault();
    void pages.move({ from: path, to: `${b.folder}/${path.split("/").pop()}` }, `move to ${folderPath(b.folder)}`, `It is in ${folderPath(b.folder)}`);
  };
  return (
    <li>
      <div className={`tree-row ${over ? "over" : ""}`} onDragOver={(e) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <button type="button" className="tree-fold" aria-expanded={on} onClick={() => set(b.folder, !on)}><Ico i={ChevronRight} size={14} /><span>{name}</span><span className="tree-n" aria-label={`${b.n} pages`}>{b.n}</span></button>
        <button type="button" className="tree-act" title={`New page in ${name}`} aria-label={`New page in ${name}`} onClick={() => go(`#/app/create?t=blank&in=${encodeURIComponent(b.folder)}`)}><Ico i={Plus} size={14} /></button>
      </div>
      {on && (
        <ul>
          {b.under.map((x) => <Folder key={x.folder} b={x} current={current} open={open} set={set} />)}
          {(all ? b.pages : b.pages.slice(0, FEW)).map((p) => (
            <li key={p.path}>
              <div className={`tree-row ${current === p.path ? "on" : ""}`}>
                <a href={fileHref(p.path)} title={p.title} aria-current={current === p.path ? "page" : undefined} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, p.path); e.dataTransfer.effectAllowed = "move"; }}>{p.title}</a>
                <PageMenu path={p.path} className="tree-act" />
              </div>
            </li>
          ))}
          {!all && b.pages.length > FEW && <li><button type="button" className="link small tree-all" onClick={() => setAll(true)}>{b.pages.length - FEW} more</button></li>}
          {!b.n && <li className="tree-none muted small">Nothing here yet</li>}
        </ul>
      )}
    </li>
  );
};

// The tables that the company made, with the pages, because they are looked for together.
const Tables: React.FC<{ current: string; on: boolean; set: (on: boolean) => void }> = ({ current, on, set }) => {
  const all = ownTables();
  return (
    <li>
      <div className="tree-row">
        <button type="button" className="tree-fold" aria-expanded={on} onClick={() => set(!on)}><Ico i={ChevronRight} size={14} /><span>Tables</span><span className="tree-n" aria-label={`${all.length} tables`}>{all.length}</span></button>
        <a className="tree-act" href="#/app/create?t=table" title="New table" aria-label="New table"><Ico i={Plus} size={14} /></a>
      </div>
      {on && <ul>{all.map((t) => <li key={t.id}><div className={`tree-row ${current === pathOf(t.id) ? "on" : ""}`}><a href={`#/app/table/${t.id}`} title={t.about ?? t.name} aria-current={current === pathOf(t.id) ? "page" : undefined}>{t.name}</a></div></li>)}
        {!all.length && <li className="tree-none muted small"><a href="#/app/create?t=table">Make the first one</a></li>}</ul>}
    </li>
  );
};

export const PageTree: React.FC<{ current: string; shown: boolean }> = ({ current, shown }) => {
  const { files, titleFor, sha } = useBrain();
  const [open, setOpen] = useLocal<Record<string, boolean>>("tree-open", NONE);
  const tree = useMemo(() => (sha ? grow(files.map((f) => f.path), titleFor) : []), [files, titleFor, sha]);
  const on = open[""] ?? shown;
  const set = (folder: string, v: boolean) => setOpen({ ...open, [folder]: v });
  if (!tree.length) return null;
  return (
    <div className="page-tree">
      <button type="button" className="tree-top" aria-expanded={on} title={on ? "Hide the pages" : "Show the pages by folder"} aria-label={on ? "Hide the pages" : "Show the pages by folder"} onClick={() => set("", !on)}><Ico i={ChevronRight} size={14} /></button>
      {on && <ul aria-label="Pages by folder">{tree.map((b) => <Folder key={b.folder} b={b} current={current} open={open} set={set} />)}<Tables current={current} on={open["tables/"] ?? current.startsWith("tables/")} set={(v) => set("tables/", v)} /></ul>}
    </div>
  );
};
