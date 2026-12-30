import React, { useMemo, useRef, useState } from "react";
import { foldersIn, folderPath, folderSlug, renamed, wrongPlace } from "../../lib/docs/pages";
import { backlinksOf, useLibrary } from "../../lib/docs/library";
import { useBrain } from "../../store";
import { useFocusTrap } from "../base/useFocusTrap";
import { usePages } from "./usePages";

// Where a page lives, chosen from the folders there are, or a new one inside the chosen one.
export const FolderPick: React.FC<{ value: string; onChange: (folder: string) => void; id?: string; only?: string[] }> = ({ value, onChange, id, only }) => {
  const { files } = useBrain();
  const folders = useMemo(() => {
    const all = foldersIn(files.map((f) => f.path)).filter((f) => !only || only.includes(f.split("/")[0]));
    return all.includes(value) || !value ? all : [...all, value];
  }, [files, value, only]);
  const [fresh, setFresh] = useState<string | null>(null);
  const base = useRef(value);
  return (
    <span className="folder-pick">
      <select id={id} value={fresh === null ? value : base.current} onChange={(e) => { base.current = e.target.value; onChange(folderSlug(fresh ?? "") ? `${e.target.value}/${folderSlug(fresh!)}` : e.target.value); }}>
        {folders.map((f) => <option key={f} value={f}>{folderPath(f)}</option>)}
      </select>
      {fresh === null
        ? !value.startsWith("meetings") && <button type="button" className="link small" onClick={() => { base.current = value; setFresh(""); }}>New folder in it</button>
        : <input autoFocus value={fresh} placeholder="Name of the new folder" aria-label="Name of the new folder" onChange={(e) => { setFresh(e.target.value); onChange([base.current, folderSlug(e.target.value)].filter(Boolean).join("/")); }} />}
    </span>
  );
};

// The title and the place of a page. Everything that names it is corrected in the same save.
export const MovePage: React.FC<{ path: string; first: "title" | "folder"; onClose: () => void }> = ({ path, first, onClose }) => {
  const { titleFor, blobOf } = useBrain();
  const lib = useLibrary();
  const pages = usePages();
  const was = titleFor(path);
  const [title, setTitle] = useState(was);
  const here = path.split("/").slice(0, -1).join("/");
  const [folder, setFolder] = useState(here);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  useFocusTrap(box, onClose);
  const named = title.replace(/\s+/g, " ").trim();
  const name = named === was ? path.split("/").pop()! : renamed(path, named).split("/").pop()!;
  const to = `${folder}/${name}`;
  const same = to === path && named === was;
  const wrong = !named ? "It needs a title." : same ? null : to !== path && blobOf(to) ? "There is already a page with that name there." : wrongPlace(to);
  const links = lib ? backlinksOf(lib, path).length : 0;
  const send = async () => {
    if (wrong || busy) return;
    if (same) return onClose();
    setBusy(true);
    const moved = folder !== here;
    const says = moved && named !== was ? `It is called "${named}" and is in ${folderPath(folder)}` : moved ? `"${named}" is in ${folderPath(folder)}` : `It is called "${named}"`;
    if (await pages.move({ from: path, to, title: named }, moved ? `move "${was}" to ${folderPath(folder)}` : `rename "${was}" to "${named}"`, says)) onClose();
    else setBusy(false);
  };
  return (
    <div className="dlg-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form ref={box} className="dlg move-page" role="dialog" aria-modal="true" aria-label="Rename or move" tabIndex={-1} onSubmit={(e) => { e.preventDefault(); void send(); }} onKeyDown={(e) => { if (e.key !== "Tab") e.stopPropagation(); if (e.key === "Escape") onClose(); }}>
        <label className="field"><span>Title</span><input autoFocus={first === "title"} value={title} onFocus={(e) => e.target.select()} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="field"><label htmlFor="move-to">Where it lives</label><FolderPick id="move-to" value={folder} onChange={setFolder} /></div>
        <p className="muted small move-note">
          {wrong ?? <>The file is <code>{to}</code>. {links ? `${links === 1 ? "The page that links" : `The ${links} pages that link`} to it ${links === 1 ? "is" : "are"} corrected too.` : "No page links to it yet."}</>}
        </p>
        <div className="dlg-foot">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!!wrong || busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
};
