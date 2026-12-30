import React from "react";
import { pipelines, severalPipelines } from "../../lib/crm/deals";
import { setParams, useParam } from "../../lib/screen/urlState";

export const ALL = "all";

// The pipeline that is on the screen. It lives in the address, and it starts in the first one.
export const usePipe = (all = false, first = pipelines()[0]?.id ?? ""): [string, (id: string) => void] => {
  const [p, set] = useParam("pipeline", first);
  return [(all && p === ALL) || pipelines().some((x) => x.id === p) ? p : first, set];
};

// Which pipeline you see. With one there is nothing to choose.
export const PipeSwitch: React.FC<{ value: string; set?: (id: string) => void; all?: boolean }> = ({ value, set = (id) => setParams({ pipeline: id }), all }) =>
  severalPipelines() ? (
    <span className="seg small-seg nocap pipe-switch" role="group" aria-label="Pipeline">
      {[...pipelines(), ...(all ? [{ id: ALL, name: "All", about: "Every pipeline, one below another" }] : [])].map((p) => (
        <button key={p.id} className={value === p.id ? "on" : ""} aria-pressed={value === p.id} title={p.about} onClick={() => set(p.id)}>{p.name}</button>
      ))}
    </span>
  ) : null;
