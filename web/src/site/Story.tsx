import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import type { Graph, Node } from "../graph/data";
import { kindOf, PAINT } from "../graph/kinds";
import { GLOW, SITE } from "../graph/frame";
import { KindMark } from "../graph/Mark";
import type { GraphView, Look, Scene, Sides } from "../graph/view";
import { calm } from "./seen";
import { sessions } from "./sessions";
import { EXAMPLE } from "./example";
import { Go } from "./Go";
import { CODE } from "./code";
import type { Repo } from "./repo";

const { call: CALL } = EXAMPLE;
const TOLD = sessions[0].steps.find((s) => s.k === "user")!;
const SAID = TOLD.text!, HOME = CALL.company, READ = CALL.reads;
const short = (n: Node) => CALL.names.find(([like]) => like.test(n.id.startsWith("meetings/") ? n.id : n.name))?.[1] ?? n.name;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const narrow = () => innerWidth <= 860;
const engine = () => import("../graph/engine");
type Engine = Awaited<ReturnType<typeof engine>>;

/** The example with the rows that the call of the first session leaves, which stay hidden until it happens. */
function withCall(repo: Repo) {
  const files = { ...repo.files }, fresh = new Set<string>(), wrote: [string, string][] = [];
  for (const step of sessions[0].steps) for (const d of step.diffs ?? []) for (const line of d.lines) {
    const id = line.match(/^\+([A-Z]\d{4}),/)?.[1];
    if (!id || !files[d.path] || new RegExp(`^${id},`, "m").test(files[d.path])) continue;
    files[d.path] = files[d.path].trimEnd() + "\n" + line.slice(1) + "\n";
    fresh.add(id);
    wrote.push([id, d.path]);
  }
  return { files, fresh, wrote };
}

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
  const { files, fresh, wrote } = useMemo(() => withCall(repo), [repo]);
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState<{ v: GraphView; graph: Graph; tell: Engine["tell"] } | null>(null);
  const [part, setPart] = useState(0);
  const [tip, setTip] = useState<{ n: Node; x: number; y: number } | null>(null);
  const [day, setDay] = useState("");
  const [turn, setTurn] = useState({ letters: 0, read: 0, wrote: 0 });

  const base = (n: Node): Look => ({ a: fresh.has(n.id) ? 0 : 1 });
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
      const graph = buildGraph(files, { ...repo.config, today: repo.config.today ?? new Date().toISOString().slice(0, 10) });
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
      // everything it knew drifts away
      const far = graph.nodes.map((_, i): [number, number] => {
        const a = ((i * 7919) % 1009) / 160.6, r = 0.2 + 1.6 * Math.sqrt(((i * 3571) % 997) / 997);
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
      again = () => v.show({ camera: camera(1, 1.3, 0.3, { lines: 0, spin: 0.3 }), look: (n, i) => ({ a: fresh.has(n.id) ? 0 : 0.4, color: "#b9c1c6", r: 0.8, label: false, at: far[i] }) });
      again();
    }
    if (part === 2) {
      const from = Math.max(Date.parse(graph.from), Date.parse(CALL.from)), to = Date.parse(graph.to), long = 9000, start = performance.now();
      let now = graph.to;
      again = () => v.show({ camera: hero(2).camera, look: (n) => ({ a: fresh.has(n.id) || n.date > now ? 0 : 1 }) });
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
    if (part === 3) {
      const home = graph.index.get(HOME)!, about = new Set([HOME, ...graph.near[home].flatMap((q) => [graph.nodes[graph.links[q].a].id, graph.nodes[graph.links[q].b].id])]);
      // The papers that it reads come out of the middle to where the customer is, on a line over it.
      const papers = [...READ.flatMap((r) => r[1]), "STATE.md"].filter((id) => graph.nodes[graph.index.get(id) ?? -1]?.kind === "doc");
      let done = [0, 0];
      const draw = (read: number, written: number) => {
        done = [read, written];
        const r = new Set(READ.slice(0, read).flatMap((x) => x[1])), w = new Set(wrote.slice(0, written).map((x) => x[0]));
        if (written) w.add(CALL.deal).add("STATE.md");
        const lit = (i: number) => r.has(graph.nodes[i].id) || w.has(graph.nodes[i].id) || i === home;
        const view = camera(3, narrow() ? 2.7 : 2.5, 0.3, { focus: HOME, spin: 0.35, lines: 0.85 });
        const { width: W, height: H } = stage.current!.getBoundingClientRect(), half = Math.min(W, H * 1.25) / 2, wide = W - view.keep![0] - view.keep![2];
        const spot = (id: string): [number, number] => { const q = papers.indexOf(id); return [((q + 0.5) / papers.length - 0.56) * (wide * 0.86) / half, (view.keep![1] + (narrow() ? 26 : 46) + (q % 2) * 34 - view.y * H) / half]; };
        v.show({
          camera: view,
          way: graph.links.flatMap((l, q) => (lit(l.a) && lit(l.b) && !["owns", "written", "points"].includes(l.kind) ? [q] : [])),
          look: (n) => {
            const at = papers.includes(n.id) ? spot(n.id) : undefined;
            return w.has(n.id) ? { a: 1, at, r: 1.4, ring: true, label: fresh.has(n.id) ? (n.kind === "contact" || n.kind === "meeting" ? "Today's call" : short(n)) : n.kind === "deal" ? CALL.after : true }
              : r.has(n.id) ? { a: 1, at, r: 1.25, label: n.kind === "deal" ? CALL.before : n.id.startsWith("meetings/") ? short(n) : true }
              : { a: fresh.has(n.id) ? 0 : about.has(n.id) ? 0.5 : at ? 0.35 : 0.07, at, label: n.id === HOME };
          },
        });
      };
      again = () => draw(done[0], done[1]);
      const play = async () => {
        const [l, t] = room(3), { width: w, height: h } = stage.current!.getBoundingClientRect(), at: [number, number] = narrow() ? [0.5, (t + 4) / h] : [(l + 6) / w, 0.42];
        setTurn({ letters: 0, read: 0, wrote: 0 });
        draw(0, 0);
        await wait(300);
        for (const from = performance.now(); live; ) {
          const t = (performance.now() - from) / 1200;
          if (t >= 1) break;
          setTurn((s) => ({ ...s, letters: Math.ceil(SAID.length * t) }));
          await wait(26);
        }
        setTurn((t) => ({ ...t, letters: SAID.length }));
        await wait(150);
        for (let i = 1; i <= READ.length && live; i++) {
          READ[i - 1][1].forEach((id, q) => v.send(at, id, GLOW, q * 60, true));
          await wait(160);
          if (!live) return;
          draw(i, 0);
          setTurn((t) => ({ ...t, read: i }));
          await wait(160);
        }
        for (let i = 1; i <= wrote.length && live; i++) {
          v.send(at, wrote[i - 1][0], GLOW);
          if (i === 1) v.send(at, CALL.deal, GLOW, 80), v.send(at, "STATE.md", GLOW, 160);
          await wait(170);
          if (!live) return;
          draw(READ.length, i);
          setTurn((t) => ({ ...t, wrote: i }));
          await wait(170);
        }
      };
      if (calm()) draw(READ.length, wrote.length), setTurn({ letters: SAID.length, read: READ.length, wrote: wrote.length });
      else void play();
    }
    if (part === 4) (again = () => v.show(pipeline(repo, graph.nodes, fresh, stage.current!))), again();
    // On a phone the words go up with the finger, and the graph takes the place that they leave.
    // Somebody who leaves the page takes the graph away before this has stopped, so it asks if it is still there.
    let raf = 0;
    const follow = () => (raf ||= requestAnimationFrame(() => ((raf = 0), live && stage.current && (place(), again()))));
    const size = new ResizeObserver(follow);
    size.observe(stage.current!);
    size.observe(root.current!.querySelector(`[data-part="${part}"] .s-in`)!);
    if (narrow() && part && part < 4) addEventListener("scroll", follow, { passive: true });
    void document.fonts?.ready.then(follow);
    return () => {
      live = false;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      size.disconnect();
      removeEventListener("scroll", follow);
    };
  }, [part, on]); // eslint-disable-line react-hooks/exhaustive-deps

  const known = useMemo(() => on?.graph.nodes.filter((n) => !fresh.has(n.id) && n.date <= day).length ?? 0, [day, on, fresh]);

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
          <h2>Close the window <em>and the agent forgets</em></h2>
          <p>Tomorrow you explain the customer again, the price again, and why that idea was dropped. With two people and a few conversations open, each agent knows a different half of the company.</p>
        </div></div>
      </section>

      <section data-part="2" className="story-part">
        <div className="s-in"><div className="story-text">
          <h2>Here it stays, <em>and it joins up</em></h2>
          <p>Every call, visit, price and decision goes to its place, linked to who and what it is about. This is {CALL.long} of the example.</p>
          <dl className="story-count">
            <div><dt>{new Date((day || "2000-01-01") + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</dt><dd>{known}<span>things it knows</span></dd></div>
          </dl>
        </div></div>
      </section>

      <section data-part="3" className="story-part said">
        <div className="s-in"><div className="story-text">
          <h2>Say it once. <em>It goes where it belongs</em></h2>
          <blockquote className="story-said"><b>{TOLD.who}</b><p>{SAID.slice(0, turn.letters)}<span className="rest">{SAID.slice(turn.letters)}</span></p></blockquote>
          <div className="story-did">
            <div><h3>It reads first</h3><ul>{READ.map(([t], i) => <li key={t} data-on={i < turn.read || undefined}>{t}</li>)}</ul></div>
            <div className="w"><h3>Then it writes</h3><ul>{CALL.writes.map((t, i) => <li key={t} data-on={(turn.wrote * CALL.writes.length) / Math.max(1, wrote.length) > i || undefined}>{t}</li>)}</ul></div>
          </div>
          <p className="story-warn" data-on={turn.wrote >= wrote.length || undefined}>And it tells him what he did not ask. {CALL.warnings[0].name} <a href="#/watch/call">See the whole conversation</a></p>
        </div></div>
      </section>

      <section data-part="4" className="story-part last">
        <div className="s-in">
          <h2>The same files <em>are your pipeline</em></h2>
          <p>A deal moves when the buyer has done something, and each stage says what. It asks for the facts too. <a href="#/app/pipeline">Open the pipeline of the example</a></p>
        </div>
      </section>
    </div>
  );
}

/** Every deal in the column of its stage. On a phone, in the row. */
function pipeline(repo: Repo, nodes: Node[], fresh: Set<string>, stage: HTMLElement): Scene {
  const { width: w, height: h } = stage.getBoundingClientRect(), half = Math.min(w, h * 1.25) / 2;
  // The first pipeline. The others have their own columns in the app.
  const stages = repo.config.pipelines[0].stages, upright = narrow(), words = stage.closest(".story")!.querySelector('[data-part="4"] .s-in')!;
  const x = (px: number) => (px - w / 2) / half, y = (px: number) => (px - h / 2) / half;
  // The words come to rest at the top, and the columns start under where they end.
  const long = wordsOf(words, words.getBoundingClientRect())[1] - stage.offsetTop;
  const edge = (w - Math.min(w, 1440)) / 2 + parseFloat(getComputedStyle(words).paddingLeft), top = upright ? Math.max(h * 0.36, long + 24) : Math.max(h * 0.42, long + 44), step = upright ? (h - top - 16) / stages.length : (w - edge * 2) / stages.length;
  const count = new Map<string, number>(), at = new Map<string, [number, number]>(), sign = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: repo.config.currency, maximumFractionDigits: 0 });
  for (const n of [...nodes].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))) {
    const s = stages.findIndex((q) => q.id === n.stage);
    if (n.kind !== "deal" || fresh.has(n.id) || s < 0) continue;
    const i = count.get(n.stage!) ?? 0;
    count.set(n.stage!, i + 1);
    at.set(n.id, upright ? [x(edge + 9 + i * 26), y(top + s * step + Math.min(31, step * 0.62))] : [x(edge + s * step + 11), y(top + 80 + i * 54)]);
  }
  return {
    camera: { x: 0.5, y: 0.5, zoom: 1.1, lines: 0, spin: 0 },
    look: (n) => (at.has(n.id) ? { a: 1, at: at.get(n.id), color: n.state === "open" ? PAINT.company : undefined, r: upright ? 1.5 : 0.9, under: upright ? undefined : sign(n.value ?? 0), label: upright ? false : n.name, wide: step - 44 } : { a: 0, label: false }),
    marks: stages.map((s, i) => {
      const inside = nodes.filter((n) => n.kind === "deal" && !fresh.has(n.id) && n.stage === s.id), sum = inside.reduce((t, n) => t + (n.value ?? 0), 0);
      return { x: (upright ? edge : edge + i * step) / w, y: (upright ? top + i * step + 8 : top) / h, text: s.name, small: `${inside.length} ${inside.length === 1 ? "deal" : "deals"}${sum ? `, ${sign(sum)}` : ""}`, long: (upright ? w - edge * 2 : step - 14) / w };
    }),
  };
}
