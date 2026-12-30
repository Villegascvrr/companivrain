import React from "react";
import { shortDate } from "../../lib/text/dates";
import { useNarrow } from "../../lib/screen/useNarrow";
import { useBrain } from "../../store";

// What this browser kept goes on the screen before GitHub answers. Until it does, nobody should take it for new. On a computer
// the foot of the sidebar says that it is being updated, and on a phone, where it is not seen, this does.

export const OldNote: React.FC = () => {
  const { oldFrom, loading, error } = useBrain();
  const narrow = useNarrow();
  if (!oldFrom) return null;
  if (loading || !error) return narrow ? <div className="old-now" role="status">Updating…</div> : null;
  const at = oldFrom.getTime() ? ` It is how it was on ${shortDate(`${oldFrom.getFullYear()}-${String(oldFrom.getMonth() + 1).padStart(2, "0")}-${String(oldFrom.getDate()).padStart(2, "0")}`)} at ${oldFrom.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.` : "";
  return <div className="old-note" role="status"><b>What you see can be old.</b>{at} {error}</div>;
};
