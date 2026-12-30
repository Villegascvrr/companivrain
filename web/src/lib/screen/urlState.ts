import { useEffect, useState } from "react";
import { useRoute } from "../../store";

// The state of a screen lives in its address (#/app/companies?fit=A&country=Ireland). So a saved view is a link, it can be
// sent to somebody, and the back button respects it.

export const setParams = (changes: Record<string, string | null>) => {
  const [path, query = ""] = window.location.hash.slice(1).split("?");
  const p = new URLSearchParams(query);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === "") p.delete(k);
    else p.set(k, v);
  }
  const qs = p.toString();
  const h = `#${path || "/app"}${qs ? `?${qs}` : ""}`;
  if (h === window.location.hash) return;
  history.replaceState(history.state, "", h);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

// One value of the address. The default one is not written.
export const useParam = (key: string, initial = ""): [string, (v: string) => void] => {
  const { params } = useRoute();
  const inUrl = params.get(key) ?? initial;
  const [v, setV] = useState(inUrl);
  useEffect(() => setV(inUrl), [inUrl]);
  return [v, (next) => {
    setV(next);
    setParams({ [key]: next === initial ? null : next });
  }];
};

// The address of this screen, without what is not a filter (an open card, a form).
export const currentLink = () => {
  const [path, query = ""] = window.location.hash.slice(1).split("?");
  const p = new URLSearchParams(query);
  for (const k of ["d", "edit", "new", "peek"]) p.delete(k);
  const qs = p.toString();
  return `#${path || "/app"}${qs ? `?${qs}` : ""}`;
};
