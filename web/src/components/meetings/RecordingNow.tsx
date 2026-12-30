import React from "react";
import { clock, useLive } from "../../lib/meetings/callsHere";
import { useRoute } from "../../store";

// While something is being recorded and the person looks at another page: how long it has been, and the way back.
export const RecordingNow: React.FC = () => {
  const live = useLive();
  const { view } = useRoute();
  if (!live || view === "record") return null;
  return (
    <a className={`rec-now ${live.paused ? "paused" : ""} ${view === "meeting" ? "beside" : ""}`} href="#/app/record" title="Go back to the recording">
      <span className="rec-dot" aria-hidden /> {live.paused ? "Paused" : "Recording"} <b>{clock(live.seconds)}</b>{live.about && <span className="rec-now-t">{live.about}</span>}
    </a>
  );
};
