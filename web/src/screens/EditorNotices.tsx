import React from "react";
import { fileHref, useBrain } from "../store";
import type { Saving } from "./useSaving";

// What the two editors have to say about saving, above the text.
export const EditorNotices: React.FC<{ path: string; saving: Saving; left: boolean; onRecover: () => void; onDiscard: () => void; onReload: () => void }> = ({ path, saving, left, onRecover, onDiscard, onReload }) => {
  const { rescued } = useBrain();
  const kept = rescued.find((r) => r.path === path);
  const { conflict, others, push } = saving;
  return (
    <>
      {left && (
        <div className="notice">
          You have changes from the last time that were never saved. <button className="link" onClick={onRecover}>Recover them</button> · <button className="link" onClick={onDiscard}>Discard them</button>
        </div>
      )}
      {kept && (
        <div className="notice">
          What you wrote on {new Date(kept.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} could not be saved, because somebody else changed the same lines. It is safe. <a href="#/app/not-saved">See it and copy it</a>
        </div>
      )}
      {others && !conflict && (
        <div className={`notice ${others.joined ? "merged" : ""}`}>
          {others.joined ? `${others.who} changed this document too, and both changes are joined.` : `${others.who} changed this document while it was open here. If you touch other parts, both changes are joined when it is saved.`} <button className="link" onClick={onReload}>See the whole document</button>
        </div>
      )}
      {conflict && (
        <div className="error">
          {conflict} Your text is still here. <a href={fileHref(path)} target="_blank" rel="noreferrer">See the new version</a> · <button className="link" onClick={() => void push(true, true)}>Save mine on top</button>
        </div>
      )}
    </>
  );
};
