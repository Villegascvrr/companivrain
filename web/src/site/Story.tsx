import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import type { Graph, Node } from "../graph/data";
import { kindOf } from "../graph/kinds";
import { SITE } from "../graph/frame";
import { KindMark } from "../graph/Mark";
import type { GraphView, Look, Scene, Sides } from "../graph/view";
import { calm } from "./seen";
import { EXAMPLE } from "./example";
import { Go } from "./Go";
import { CODE } from "./code";
import type { Repo } from "./repo";

const { call: CALL } = EXAMPLE;
const narrow = () => innerWidth <= 860;
const engine = () => import("../graph/engine");
type Engine = Awaited<ReturnType<typeof engine>>;

/** Where the words of a part end, at the right and at the bottom, in pixels of the picture. */
function wordsOf(part: Element, stage: DOMRect): [right: number, bottom: number] {
  let right = 0, bottom = 0;
  const add = (r: DOMRect) => r.width && ((right = Math.max(right, r.right - stage.left)), (bottom = Math.max(bottom, r.bottom - stage.top)));
  const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT), range = document.createRange();
  const under = (el: Element | null) => narrow() && !!el?.closest(".s-below"); // on a phone it goes under the graph
  while (walk.nextNode()) if (!under(walk.currentNode.parentElement)) range.selectNodeContents(walk.currentNode), [...range.getClientRects()].forEach(add);
  part.querySelectorAll("a, blockquote").forEach((el) => !under(el) && add(el.getBoundingClientRect()));
  return [right, bottom];
}

export function Story({ repo }: { repo: Repo }) {
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState<{ v: GraphView; graph: Graph; tell: Engine["tell"] } | null>(null);
  const [part, setPart] = useState(0);
  const [tip, setTip] = useState<{ n: Node; x: number; y: number } | null>(null);
  const [day, setDay] = useState("");

  const base = (): Look => ({ a: 1 });
  /** The room that the words of a part leave. The graph has its own place, at the side or under them, and never goes out of it. */
  const room = (i: number): Sides => {
    const box = stage.current!.getBoundingClientRect(), [right, bottom] = wordsOf(root.current!.querySelector(`[data-part="${i}"] .s-in`)!, box);
    return narrow() ? [0, Math.max(0, Math.min(box.height, bottom + 10)), 0, i ? 0 : 1] : [right + 26, 0, 0, 0];
  };
  /** On a phone the graph has a place of its own in the first part, between the words and the buttons, and goes up with the page. */
  const place = () => {
    const el = stage.current, below = root.current?.querySelector(".s-below");
    if (!el || !below) return; // the page has gone, and the browser still had a size to tell
    el.style.height = narrow() && part === 0 ? `${Math.round(below.getBoundingClientRect().top - el.getBoundingClientRect().top)}px` : "";
  };
  useLayoutEffect(place, [part]);
  /** The camera in the middle of that room. `fill` is how much of its width the graph takes, and more than 1 goes out of the page. */
  const camera = (i: number, fill: number, tilt: number, more: Partial<Scene["camera"]> = {}): Scene["camera"] => {
    const { width: w, height: h } = stage.current!.getBoundingClientRect(), keep = room(i), [l, t, r] = keep, wide = w - l - r, tall = Math.max(180, h - t);
    return { x: (l + wide * 0.5) / w, y: (t + tall * 0.5) / h, zoom: (fill * Math.min(wide, tall * 1.5)) / Math.min(w, h * 1.25), spin: 0.7, tilt, keep, ...more };
  };
  const hero = (i = 0): Scene => ({ camera: camera(i, narrow() ? 1.45 : 1.35, 0.3), look: base });

  // The words are on the page first, and then the graph comes. It starts where the top of the page ends: under something
  // opaque, a browser can leave a piece of a canvas without drawing.
  useEffect(() => {
    const head = document.querySelector<HTMLElement>(".s-head"), seat = () => { if (stage.current) stage.current.style.top = `${head?.offsetHeight ?? 0}px`; }, size = new ResizeObserver(seat);
    seat();
    if (head) size.observe(head);
    let live = true, v: GraphView | undefined;
    const start = async () => {
      const { buildGraph, GraphView, signOf, tell } = await engine();
      if (!live) return;
      const graph = buildGraph(repo.files, { ...repo.config, today: repo.config.today ?? new Date().toISOString().slice(0, 10) });
      v = new GraphView(stage.current!, graph, hero(), { currency: signOf(repo.config.currency), tone: SITE, calm: calm(), intro: !calm(), alive: true, rest: Infinity, names: narrow() ? 4 : 8 });
      v.fontSize = narrow() ? 12 : 13.5;
      v.onHover = (n, x, y) => setTip(n && { n, x, y });
      // A finger sees first what it is, and a mouse has seen it already.
      v.onPick = (n, e) => (e.pointerType === "touch" ? setTip(n && { n, x: e.clientX, y: e.clientY - stage.current!.getBoundingClientRect().top }) : n?.to && (location.hash = n.to));
      setDay(graph.to);
      setOn({ v, graph, tell });
      setTimeout(() => void v!.solids(() => import("../graph/gl")).catch(() => {}), 60);
    };
    const raf = requestAnimationFrame(() => void start());
    return () => {
      live = false;
      size.disconnect();
      cancelAnimationFrame(raf);
      v?.dispose();
    };
  }, [repo]); // eslint-disable-line react-hooks/exhaustive-deps

  // the part of the page in the middle of the screen is the scene
  useEffect(() => {
    const seen = new IntersectionObserver((all) => all.forEach((e) => e.isIntersecting && setPart(+(e.target as HTMLElement).dataset.part!)), { rootMargin: "-50% 0px -50% 0px" });
    root.current!.querySelectorAll("[data-part]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!on) return;
    const { v, graph } = on;
    let live = true, timer = 0, again: () => void = () => {};
    setTip(null);
    v.quiet();
    v.touch();
    if (part === 0) (again = () => v.show(hero())), again();
    if (part === 1) {
      const from = Math.max(Date.parse(graph.from), Date.parse(CALL.from)), to = Date.parse(graph.to), long = 13000, start = performance.now();
      let now = graph.to;
      again = () => v.show({ camera: hero(1).camera, look: (n) => ({ a: n.date > now ? 0 : 1 }) });
      if (calm()) again(), setDay(graph.to);
      else {
        const tick = () => {
          const t = Math.min(1, (performance.now() - start) / long);
          now = new Date(from + (to - from) * t).toISOString().slice(0, 10);
          setDay(now);
          again();
          if (t < 1 && live) timer = window.setTimeout(tick, 90);
        };
        tick();
      }
    }
    // On a phone the words go up with the finger, and the graph takes the place that they leave.
    // Somebody who leaves the page takes the graph away before this has stopped, so it asks if it is still there.
    let raf = 0;
    const follow = () => (raf ||= requestAnimationFrame(() => ((raf = 0), live && stage.current && (place(), again()))));
    const size = new ResizeObserver(follow);
    size.observe(stage.current!);
    size.observe(root.current!.querySelector(`[data-part="${part}"] .s-in`)!);
    if (narrow() && part) addEventListener("scroll", follow, { passive: true });
    void document.fonts?.ready.then(follow);
    return () => {
      live = false;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      size.disconnect();
      removeEventListener("scroll", follow);
    };
  }, [part, on]); // eslint-disable-line react-hooks/exhaustive-deps

  const known = useMemo(() => on?.graph.nodes.filter((n) => n.date <= day).length ?? 0, [day, on]);
  // Some of what came in, so that somebody can read what the dots are
  const came = useMemo(() => {
    const all = (on?.graph.nodes ?? []).filter((n) => (n.id.startsWith("meetings/") || n.kind === "decision") && n.date >= CALL.from && !n.id.endsWith(".fr.md")).sort((a, b) => a.date.localeCompare(b.date));
    return all.filter((_, i) => Math.floor((i * 13) / all.length) !== Math.floor(((i - 1) * 13) / all.length));
  }, [on]);
  const last = came.filter((n) => n.date <= day).slice(-4).reverse();

  return (
    <div className={part ? "story" : "story at-top"} ref={root}>
      <div className="story-stage">
        <div className="story-graph" ref={stage}>
          {tip && (
            <div className="story-tip" style={{ transform: `translate(${Math.max(8, Math.min(tip.x + 16, innerWidth - 310))}px, ${tip.y > innerHeight - 260 ? tip.y - 150 : tip.y + 16}px)` }}>
              <span><KindMark kind={tip.n.kind} node={tip.n} tone={SITE} size={15} currency={repo.config.currency} />{tip.n.state === "team" ? "One of us" : kindOf(tip.n.kind).one}</span>
              <b>{tip.n.kind === "deal" ? tip.n.about : tip.n.name}</b>
              <p>{on?.tell(on.graph, on.graph.index.get(tip.n.id)!)}</p>
            </div>
          )}
        </div>
      </div>

      <section data-part="0" className="story-part first">
        <div className="s-in">
          <h1>The <b>go&#8209;to&#8209;market</b><br />system that never<br />forgets a customer</h1>
          <p className="s-lead"><b>A memory layer for the whole company.</b> Your team and Claude Code find customers, write to them and follow every deal with the full context, and the CRM moves by itself.</p>
          <div className="s-below">
          <p className="s-free"><b>Open source.</b> We built it for ourselves and we give it away.</p>
          <div className="s-actions">
            <Go href="#/app">Open the example</Go>
            <a className="go plain" href={CODE}>Get the code on GitHub</a>
            <a className="s-link" href="#/yours">Make yours</a>
          </div>
          </div>
        </div>
      </section>

      <section data-part="1" className="story-part">
        <div className="s-in"><div className="story-text">
          <h2>Everything stays, <em>and it joins up</em></h2>
          <p>Each dot is a call, a visit, a price or a decision, and each line says what it is about. These are {CALL.long} of a butcher who sells to restaurants.</p>
          <p className="story-count"><b>{known}</b> things it knows on {new Date((day || "2000-01-01") + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
          <ul className="story-came" aria-hidden="true">
            {last.map((n) => <li key={n.id}><KindMark kind={n.kind} node={n} tone={SITE} size={17} currency={repo.config.currency} /><span>{n.name}</span></li>)}
          </ul>
        </div></div>
      </section>
    </div>
  );
}
