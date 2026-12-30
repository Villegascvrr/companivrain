import { useEffect, useState } from "react";

// A narrow screen, a phone: below 820 px tables and boards change shape.
const NARROW = "(max-width: 820px)";
export const isNarrow = () => window.matchMedia(NARROW).matches;
export const useNarrow = () => {
  const [narrow, setNarrow] = useState(isNarrow);
  useEffect(() => {
    const m = window.matchMedia(NARROW);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
};
