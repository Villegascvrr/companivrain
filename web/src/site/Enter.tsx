import { useLayoutEffect, useRef, type ReactNode } from "react";
import { calm } from "./seen";

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const up = (by: string): Keyframe[] => [{ opacity: 0, transform: `translateY(${by})` }, { opacity: 1, transform: "none" }];
type Way = "title" | "text" | "block" | "row" | "line" | "count";
/** What comes in, and how. The first way that names a thing keeps it. */
const WHAT: [Way, string][] = [
  ["title", ".story h1, .story h2, .s-band h2, .s-title h1"],
  ["count", ".ours-all dt"],
  ["line", ".day-line"],
  ["text", ".s-lead, .s-free, .s-actions > *, .story-text > p, .s-more a, .watch-top p, .make form, .make p, .day-said, .day-key"],
  ["row", ".team-more li, .screens-list button, .sale-way li, .bring-from button, .limits dl > div, .ours-all dd, .board-col, .s-first li, .limits summary"],
  ["block", ".ask-chat, .once-told, .once-page, .desks, .screens-stage, .sale-one, .wrong-one, .bring-paper, .play-in"],
];
/** For each way: the wait before the first one, between one and the next, and how long it takes */
const TIME: Record<Way, [wait: number, step: number, long: number]> = { title: [0, 0, 800], text: [220, 90, 650], block: [160, 130, 800], row: [140, 50, 600], line: [200, 0, 1100], count: [200, 90, 1200] };

const move = (e: Element, steps: Keyframe[], duration: number, delay: number) => e.animate(steps, { duration, delay, easing: EASE, fill: "backwards" });

/** A title comes word by word. When it ends, its own text is back, so it is read and copied whole. */
function words(title: HTMLElement, delay: number) {
  const walk = document.createTreeWalker(title, NodeFilter.SHOW_TEXT), texts: Text[] = [];
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  let n = 0;
  for (const text of texts) {
    const all = text.data.split(/(\s+)/).filter(Boolean).map((w) => {
      if (!w.trim()) return document.createTextNode(w);
      const span = document.createElement("span");
      span.style.display = "inline-block";
      span.textContent = w;
      return span;
    });
    if (!all.length) continue;
    text.replaceWith(...all);
    const going = all.filter((w) => w instanceof HTMLElement).map((w) => move(w as HTMLElement, up("0.6em"), TIME.title[2], delay + n++ * 65));
    void Promise.allSettled(going.map((g) => g.finished)).then(() => {
      all[0].replaceWith(text);
      all.slice(1).forEach((w) => w.remove());
    });
  }
}

/** A number counts up to what it says. */
function count(e: HTMLElement, delay: number) {
  const text = e.firstChild as Text, said = text.data, to = +said.replace(/\D/g, ""), from = performance.now() + delay, long = TIME.count[2];
  const run = () => {
    const t = Math.min(1, Math.max(0, (performance.now() - from) / long));
    text.data = t < 1 ? Math.round(to * (1 - (1 - t) ** 4)).toLocaleString("en-GB") : said;
    if (t < 1 && e.isConnected) requestAnimationFrame(run);
  };
  run();
}

/** Its content comes in the first time that it is seen. Without motion the page is there from the start. */
export function Enter({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (calm()) return;
    const ways = new Map<HTMLElement, Way>();
    for (const [way, where] of WHAT) ref.current!.querySelectorAll<HTMLElement>(where).forEach((e) => ways.has(e) || ways.set(e, way));
    ways.forEach((_, e) => (e.style.opacity = "0"));
    const seen = new IntersectionObserver((all) => {
      const turns = new Map<string, number>();
      for (const { target, isIntersecting, boundingClientRect: r } of all) {
        const e = target as HTMLElement, past = r.bottom < 0 && r.height > 0;
        if (!isIntersecting && !past) continue;
        seen.unobserve(e);
        e.style.opacity = "";
        if (past) continue;
        const way = ways.get(e)!, [wait, step, long] = TIME[way], turn = turns.get(way) ?? 0, delay = wait + Math.min(turn, 12) * step;
        turns.set(way, turn + 1);
        if (way === "title") words(e, 0);
        else if (way === "count") count(e, delay), move(e, up("14px"), 600, delay);
        else if (way === "line") move(e, [{ clipPath: "inset(-90px 100% -40px -10px)" }, { clipPath: "inset(-90px -20px -40px -10px)" }], long, delay);
        else move(e, up(way === "block" ? "34px" : "16px"), long, delay);
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    ways.forEach((_, e) => seen.observe(e));
    return () => (seen.disconnect(), ways.forEach((_, e) => (e.style.opacity = "")));
  }, []);
  return <div ref={ref} style={{ display: "contents" }}>{children}</div>;
}
