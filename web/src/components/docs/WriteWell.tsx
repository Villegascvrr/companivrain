import React, { useState } from "react";
import { type Spelling, SPELLINGS, spellingsOf } from "../../lib/meetings/spellings";
import { useFile } from "../../lib/screen/useFile";
import { fileHref, useBrain } from "../../store";

// A name or a word that came out wrong, corrected once for this call and for the next ones.
export const WriteWell: React.FC<{ onAdd: (s: Spelling) => void | Promise<unknown>; note: string }> = ({ onAdd, note }) => {
  const [open, setOpen] = useState(false);
  const [heard, setHeard] = useState("");
  const [right, setRight] = useState("");
  const { blobOf } = useBrain();
  const known = spellingsOf(useFile(SPELLINGS));
  // The words that were selected in the text are the ones that are wrong.
  const begin = () => {
    setHeard((window.getSelection()?.toString() ?? "").replace(/\s+/g, " ").trim().slice(0, 60));
    setOpen(true);
  };
  if (!open) return <button className="link small no-print" onMouseDown={(e) => e.preventDefault()} onClick={begin}>A name came out wrong</button>;
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAdd({ heard: heard.trim(), right: right.trim() });
    setHeard("");
    setRight("");
    setOpen(false);
  };
  return (
    <form className="write-well no-print" onSubmit={(e) => void add(e)}>
      <div className="field-row">
        <label className="field"><span>It says</span><input autoFocus={!heard} value={heard} onChange={(e) => setHeard(e.target.value)} placeholder="As it came out" /></label>
        <label className="field"><span>It should say</span><input autoFocus={!!heard} value={right} onChange={(e) => setRight(e.target.value)} placeholder="As it is written" /></label>
      </div>
      <div className="actions">
        <button className="primary" type="submit" disabled={!heard.trim() || !right.trim() || heard.trim() === right.trim()}>Correct it</button>
        <button type="button" onClick={() => setOpen(false)}>Cancel</button>
        <span className="muted small">{note} {blobOf(SPELLINGS) && <a href={fileHref(SPELLINGS)}>{known.length} corrected until now</a>}</span>
      </div>
    </form>
  );
};
