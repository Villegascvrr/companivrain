import { useLayoutEffect, useRef } from "react";

// The box that scrolls is `main` and not the page, so the browser does not look after it: a new screen opens at its top, and Back
// returns to where one was. Each entry of the history has a number, and here is how far down it was left.
const left = new Map<number, number>();
let last = Date.now();
const placeNow = () => (history.state as { place?: number } | null)?.place;

export const useScrollPlace = (screen: string) => {
  const box = useRef<HTMLElement>(null);
  const going = useRef(0);
  const stop = () => {
    cancelAnimationFrame(going.current);
    going.current = 0;
  };
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const to = left.get(placeNow() ?? 0) ?? 0;
    if (!placeNow()) history.replaceState({ ...history.state, place: ++last }, "");
    stop();
    el.scrollTop = to;
    // What it had takes a moment to be painted, and what comes in above moves the rest. So it is held for a moment, or until somebody moves.
    const until = performance.now() + 800;
    const again = () => {
      if (Math.abs(el.scrollTop - to) > 1) el.scrollTop = to;
      going.current = performance.now() < until ? requestAnimationFrame(again) : 0;
    };
    if (to) again();
    return stop;
  }, [screen]);
  return {
    ref: box,
    onWheel: stop,
    onPointerDown: stop,
    onTouchStart: stop,
    onKeyDown: stop,
    onScroll: (e: React.UIEvent<HTMLElement>) => {
      const place = placeNow();
      if (place && !going.current && e.target === e.currentTarget) left.set(place, e.currentTarget.scrollTop);
    },
  };
};
