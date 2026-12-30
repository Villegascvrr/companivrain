import React from "react";
import { and } from "../../lib/brain/settings";
import { useTrouble, tryNow } from "../../lib/github/trouble";
import { useNarrow } from "../../lib/screen/useNarrow";
import { fileHref, useBrain } from "../../store";

// What of the brain could not be read, over every page. What needs it waits, so without this the page would only be grey.
export const Unread: React.FC = () => {
  const { sha, blobOf, saveState: s, retrySave } = useBrain();
  const narrow = useNarrow();
  const all = useTrouble().filter((t) => blobOf(t.path));
  // The foot of the sidebar says why something does not go out. On a phone it is behind the menu.
  const stuck = narrow && s.kind === "error" && <div className="old-note unread" role="alert"><p><b>Not saved yet.</b> {s.msg}</p>{!s.conflict && <button type="button" className="small" onClick={retrySave}>Try again</button>}</div>;
  if (!sha || !all.length) return stuck || null;
  const broken = all.filter((t) => t.damaged);
  const waiting = all.filter((t) => !t.damaged);
  const more = waiting.length > 3 ? [...waiting.slice(0, 2).map((t) => t.path), `${waiting.length - 2} more`] : waiting.map((t) => t.path);
  return (
    <>
      {stuck}
      {broken.map((t) => <div key={t.path} className="old-note unread" role="alert"><p><b>{t.path} {t.why}</b> What needs it is not shown. Your agent can put it right, or <a href={fileHref(t.path)}>look at the file</a>.</p></div>)}
      {waiting.length > 0 && <div className="old-note unread" role="status"><p><b>{and(more)} could not be read.</b> {waiting[0].why.replace(/^could not be read\. /, "")} What needs {waiting.length > 1 ? "them" : "it"} waits, and nothing is lost.</p><button type="button" className="small" onClick={tryNow}>Try again</button></div>}
    </>
  );
};
