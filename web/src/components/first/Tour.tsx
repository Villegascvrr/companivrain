import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useCrm } from "../../lib/crm/crm";
import { readLocal, writeLocal } from "../../lib/screen/local";
import { whatStays } from "../../lib/github/session";
import { tourEnd, tourOf, type Way } from "../../lib/screen/tour";
import { hasSite } from "../../lib/brain/site";
import { useNarrow } from "../../lib/screen/useNarrow";
import { go, useBrain } from "../../store";
import { TOUR, type TourAt } from "../base/events";

// The tour. It asks what one came to see, goes through the real screens and lights one thing in each, and its place in the menu.
// With the keyboard, → and Enter go on, ← goes back and Esc leaves. This browser remembers where somebody left it.

const KEY = "tour-at";
export const tourKept = () => readLocal<TourAt | null>(KEY, null);

const GAP = 8;
const CARD = { w: 360, h: 230 };
type Box = { top: number; left: number; width: number; height: number };

const visible = (selectors: string): HTMLElement | null => {
  // In the order they are written: the first one that is there and can be seen.
  for (const s of selectors.split(", ")) for (const el of document.querySelectorAll<HTMLElement>(s)) if (el.offsetWidth && el.offsetHeight && el.getBoundingClientRect().right > 0) return el;
  return null;
};

export const Tour: React.FC = () => {
  const [from, setFrom] = useState<{ at?: TourAt } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setFrom({ at: (e as CustomEvent<TourAt | undefined>).detail ?? undefined });
    window.addEventListener(TOUR, on);
    return () => window.removeEventListener(TOUR, on);
  }, []);
  return from && <Running first={from.at} onClose={() => setFrom(null)} />;
};

const WAYS: Way[] = ["sell", "team"];

const Running: React.FC<{ first?: TourAt; onClose: () => void }> = ({ first, onClose }) => {
  const crm = useCrm();
  const { sha, me, session } = useBrain();
  const narrow = useNarrow();
  const [tour] = useState(() => crm && tourOf(crm, me, whatStays(session)));
  // Without a way, the first card asks for one. After the last stop comes the card of the end.
  const [way, setWay] = useState<Way | null>(first?.way ?? null);
  const [at, setAt] = useState(first?.at ?? 0);
  const [seen, setSeen] = useState<Way[]>([]);
  const [box, setBox] = useState<Box | null>(null);
  const [menu, setMenu] = useState<Box | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const stops = way && tour ? tour.ways[way].stops : [];
  const stop = way ? stops[at] : undefined;

  const leave = useCallback(() => {
    writeLocal(KEY, stop && way ? ({ way, at } satisfies TourAt) : null);
    onClose();
  }, [stop, way, at, onClose]);
  const begin = (w: Way) => { setWay(w); setAt(0); };
  const move = useCallback((n: number) => {
    if (n < 0) return setWay(null);
    if (n > stops.length) return;
    if (n === stops.length && way) setSeen((was) => [...was, way]);
    setAt(n);
  }, [stops.length, way]);

  // It goes to the screen, waits for the thing to be painted, and follows it while the page moves.
  useEffect(() => {
    setBox(null);
    setMenu(null);
    if (!stop) return;
    if (window.location.hash !== stop.href) go(stop.href);
    let el: HTMLElement | null = null;
    const start = performance.now();
    let id = 0;
    const around = (x: HTMLElement, gap: number): Box => {
      const r = x.getBoundingClientRect();
      const [top, bottom] = [Math.max(r.top - gap, 4), Math.min(r.bottom + gap, window.innerHeight - 4)];
      const [left, right] = [Math.max(r.left - gap, 4), Math.min(r.right + gap, window.innerWidth - 4)];
      return { top, left, width: right - left, height: Math.max(0, bottom - top) };
    };
    const same = (a: Box | null, b: Box | null) => a === b || (!!a && !!b && (["top", "left", "width", "height"] as const).every((k) => Math.abs(a[k] - b[k]) < 1));
    const measure = () => {
      if (!el?.isConnected) {
        const wanted = (narrow && stop.phone) || stop.at;
        const found = visible(wanted);
        // The one that is wanted may still be loading. After two seconds, whatever there is. A page that says that it has
        // nothing yet is not loading.
        const wait = visible("main .blank") ? 600 : 2000;
        if (found && (performance.now() - start > wait || !found.matches(".ph, .blank") || wanted.startsWith(".ph"))) {
          el = found;
          el.scrollIntoView({ block: el.offsetHeight > window.innerHeight * 0.5 ? "start" : "center" });
        }
      }
      if (el) {
        const now = around(el, 6), entry = narrow ? null : visible(".side-nav .nav.on"), there = entry && !entry.contains(el) ? around(entry, 2) : null;
        setBox((was) => (same(was, now) ? was : now));
        setMenu((was) => (same(was, there) ? was : there));
      }
      id = requestAnimationFrame(measure);
    };
    id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [stop, narrow]);
  useLayoutEffect(() => next.current?.focus({ preventScroll: true }), [at, way]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // What is under it does not hear the keys, and Tab goes round the buttons of the card.
      if (e.key === "Tab") {
        const all = [...(card.current?.querySelectorAll<HTMLElement>("button, a") ?? [])], q = all.indexOf(document.activeElement as HTMLElement);
        all[(q + (e.shiftKey ? all.length - 1 : 1) + (q < 0 && e.shiftKey ? 1 : 0)) % all.length]?.focus();
        e.preventDefault();
        return e.stopPropagation();
      }
      const what = { ArrowRight: () => stop && move(at + 1), ArrowLeft: () => way && move(at - 1), Escape: leave }[e.key];
      if (!what && (e.key === "Enter" || e.key === " " || e.key === "Shift" || e.ctrlKey || e.metaKey)) return;
      what?.();
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [at, way, stop, move, leave]);

  if (!tour || !sha) return null;
  const rest = WAYS.filter((w) => !seen.includes(w));
  const end = tourEnd(hasSite);
  const choice = (w: Way, i: number) => (
    <button key={w} type="button" ref={i ? undefined : next} className="tour-way" onClick={() => begin(w)}>
      <span><b>{tour.ways[w].t}</b><small>{tour.ways[w].d}</small></span>
      <em>{tour.ways[w].stops.length} stops</em><ChevronRight size={18} aria-hidden />
    </button>
  );
  const leaveTo = (href: string, t: string, d: string, first = false) => (
    <a key={href} ref={first ? (next as unknown as React.Ref<HTMLAnchorElement>) : undefined} className="tour-way" href={href} onClick={leave}><span><b>{t}</b><small>{d}</small></span><ChevronRight size={18} aria-hidden /></a>
  );
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-t" aria-describedby="tour-d">
      <svg className="tour-dark" aria-hidden>
        <mask id="tour-holes"><rect width="100%" height="100%" fill="#fff" />{box && <rect className="tour-hole" style={hole(box)} rx={10} />}{menu && <rect className="tour-hole" style={hole(menu)} rx={8} />}</mask>
        <rect width="100%" height="100%" mask="url(#tour-holes)" />
      </svg>
      {box && <div className="tour-light" style={box} />}
      {stop ? (
        <div className="tour-card" ref={card} style={place(box, narrow)} key="stop">
          <div className="tour-n"><span>{tour.ways[way!].t}</span><span className="num">{at + 1} of {stops.length}</span></div>
          <div className="tour-bar" aria-hidden><i style={{ width: `${((at + 1) * 100) / stops.length}%` }} /></div>
          <div className="tour-say" key={at} aria-live="polite">
            <h2 id="tour-t">{stop.t}</h2>
            <p id="tour-d">{stop.d}{!narrow && stop.keys && ` ${stop.keys}`}</p>
          </div>
          <div className="tour-do">
            <button type="button" className="link" onClick={leave}>Leave the tour</button>
            <span />
            <button type="button" onClick={() => move(at - 1)}>Back</button>
            <button type="button" ref={next} className="primary" onClick={() => move(at + 1)}>{at === stops.length - 1 ? "Finish" : "Next"}</button>
          </div>
        </div>
      ) : (
        <div className="tour-card tour-mid" ref={card} key={way ? "end" : "start"}>
          <h2 id="tour-t">{way ? (rest.length ? "That is half of it" : "You have seen it all") : tour.t}</h2>
          <p id="tour-d">{way ? (rest.length ? "Go on with the other half, or do something of your own." : end.say) : `${tour.d} What do you want to see?`}</p>
          <div className="tour-ways">
            {(way ? rest : WAYS).map(choice)}
            {way && leaveTo(end.href, end.t, end.d, !rest.length)}
            {way && hasSite && leaveTo("#/watch", "Watch a conversation", "What the agent reads and writes when somebody tells it about a call.")}
          </div>
          <div className="tour-do"><button type="button" className="link" onClick={leave}>{way ? "Stay here and look around" : "Look around alone"}</button></div>
        </div>
      )}
    </div>
  );
};

const hole = (b: Box) => ({ x: b.left, y: b.top, width: b.width, height: b.height }) as React.CSSProperties;

// Next to the light: below, above or at its side, wherever it fits. On a phone, at the bottom or at the top.
const place = (box: Box | null, narrow: boolean): React.CSSProperties => {
  const [w, h] = [window.innerWidth, window.innerHeight];
  if (narrow) return box && box.top + box.height / 2 > h * 0.55 ? { left: 12, right: 12, top: 12 } : { left: 12, right: 12, bottom: 76 };
  if (!box) return { left: (w - CARD.w) / 2, top: (h - CARD.h) / 2 };
  const left = Math.max(GAP * 2, Math.min(box.left, w - CARD.w - GAP * 2));
  if (box.left + box.width < 260) return { left: box.left + box.width + GAP * 2, top: Math.max(GAP * 2, Math.min(box.top, h - CARD.h - GAP * 2)) };
  // A high one has its card at its side.
  if (box.height > h * 0.35 && box.left + box.width + CARD.w + GAP * 4 < w) return { left: box.left + box.width + GAP * 2, top: Math.max(GAP * 2, Math.min(box.top + 24, h - CARD.h - GAP * 2)) };
  if (box.top + box.height + CARD.h + GAP * 2 < h) return { left, top: box.top + box.height + GAP * 2 };
  if (box.top - CARD.h - GAP * 2 > 0) return { left, bottom: h - box.top + GAP * 2 };
  return { right: GAP * 4, bottom: GAP * 4 };
};
