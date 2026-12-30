import { useEffect, useRef, useState } from "react";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** If a piece of the page is on the screen now. With `once`, it stays true from the first time. */
export function useSeen<T extends HTMLElement>(part = 0.35, once = true) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    // Something taller than the screen never shows a third of itself on a phone, so half a screen of it is enough.
    const o = new IntersectionObserver(([e]) => {
      const on = e.isIntersecting && (e.intersectionRatio >= part || e.intersectionRect.height > innerHeight * 0.45);
      if (on || !once) setSeen(on);
    }, { threshold: [0, 0.1, 0.2, part, 0.5, 0.8] });
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, [part, once]);
  return [ref, seen] as const;
}

/** Goes round a list by itself while it is on the screen, until somebody chooses. */
export function useRound<T extends HTMLElement>(many: number, ms: number) {
  const [ref, here] = useSeen<T>(0.35, false);
  const [at, setAt] = useState(0);
  const [mine, setMine] = useState(false);
  const running = here && !mine && !calm();
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setAt((at + 1) % many), ms);
    return () => clearTimeout(t);
  }, [at, running, many, ms]);
  return { ref, at, running, pick: (i: number) => (setMine(true), setAt(i)) };
}
