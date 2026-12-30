import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Box, ChevronDown, FileText, Layers, Map as Flat, Minus, Pause, Play, Plus, RotateCcw, Search, SlidersHorizontal, Waypoints, X } from "lucide-react";
import { PageHelp } from "../components/first/Guide";
import { Skeleton } from "../components/base/Skeleton";
import { Blank, Ico } from "../components/base/ui";
import { around, buildGraph, type Graph as Data, type Link, type Node, path } from "../graph/data";
import { signOf } from "../graph/frame";
import { type Kind, KINDS, kindOf } from "../graph/kinds";
import { fold } from "../graph/layout";
import { BondMark, KindMark } from "../graph/Mark";
import { type Bond, BONDS, called, type Relation, RELATIONS, relationOf, sentence, tell } from "../graph/relations";
import { type Camera, GraphView, type Look } from "../graph/view";
import { config } from "../lib/brain/config";
import { addDays, daysBetween, readable, today } from "../lib/text/dates";
import { readLocal, writeLocal } from "../lib/screen/local";
import { setParams, useParam } from "../lib/screen/urlState";
import { isNarrow, useNarrow } from "../lib/screen/useNarrow";
import { go, useBrain, useRoute } from "../store";
import { besideOf, findNodes, hrefOf, type Lens, lensOf, namesAtRest, proofOf } from "./work/graph";
import { HELPER } from "./work/helpers";
import { useTexts } from "./work/useTexts";
import "./work.css";
import "./graph.css";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Up to this width, the sheet of the chosen thing goes over the panel and not at the other side.
const TIGHT = 1200;
// What covers the picture at each side: the panel, the sheet of the chosen thing, the buttons and the line of time.
const covered = (side: boolean) => (isNarrow() ? { left: 0, top: 104, right: 0, bottom: side ? Math.min(innerHeight * 0.46, 380) : 64 } : innerWidth <= TIGHT ? { left: side ? 348 : 324, top: 8, right: 56, bottom: 60 } : { left: 324, top: 8, right: side ? 356 : 56, bottom: 60 });
const SHOWN = 80;
const FEW = 25;
const FEW_LINKS = 8;
const LENSES: { id: Lens; t: string; title: string; none: string }[] = [
  { id: "late", t: "Late", title: "Follow-ups that are past their day", none: "Nothing is late." },
  { id: "loose", t: "Loose", title: "What nobody is moving: companies with nothing open, people nobody has spoken with, and what nothing else mentions", none: "Nothing is loose." },
  { id: "most", t: "Holds the most", title: "The twenty things that most others lead to", none: "There is nothing yet." },
];
const set = <T extends string>(text: string | null) => new Set((text ?? "").split(",").filter(Boolean) as T[]);
const nameOf = (n: Node) => (n.many ? `${n.many} ${n.name}` : (n.kind === "deal" && n.about) || n.name || n.id);
const underOf = (n: Node) => (n.kind === "deal" ? n.name : n.about);
const long = (d: string) => readable(d, { day: "numeric", month: "long", year: "numeric" });

const Picture: React.FC<{ g: Data; all: Data; onOpen: (ids: string[]) => void }> = ({ g, all, onOpen }) => {
  const { params } = useRoute(), narrow = useNarrow();
  const hide = params.get("hide"), norel = params.get("norel");
  const hidden = useMemo(() => set<Kind>(hide), [hide]), without = useMemo(() => set<Relation>(norel), [norel]);
  const [q, setQ] = useParam("q");
  const lens = LENSES.find((l) => l.id === params.get("lens"))?.id;
  const span = Math.max(1, daysBetween(g.from, g.to));
  const [days, setDays] = useState(span);
  const [playing, setPlaying] = useState(false);
  const [tip, setTip] = useState<{ n: Node; x: number; y: number } | null>(null);
  const [filters, setFilters] = useState(false);
  const [each, setEach] = useState(false);
  // The next dot that is chosen is the other end of a path.
  const [asking, setAsking] = useState(false);
  // What is chosen is in the address, so it can be sent to somebody, and a company links to its place in the graph.
  const [focus] = useParam("focus"), [end] = useParam("to");
  const steps = Math.min(3, Math.max(1, Number(params.get("steps")) || 1));
  const at = g.index.get(focus) ?? -1, to = g.index.get(end) ?? -1;
  const chosen: Node | undefined = g.nodes[at], other: Node | undefined = at === to ? undefined : g.nodes[to];
  // Flat or with depth: what the address says, or what this person chose before, or what suits the machine.
  const [poor, setPoor] = useState(false);
  const said = params.get("view") ?? readLocal("graph-view", ""), flat = said ? said === "flat" : calm() || poor;
  const box = useRef<HTMLDivElement>(null), view = useRef<GraphView | null>(null), list = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera>({ x: 0.5, y: 0.5, zoom: 0.9, spin: 0.35, tilt: 0.3 });
  const day = addDays(g.from, days);

  const passes = useMemo(() => (l: Link) => !without.has(l.kind) && ![g.nodes[l.a], g.nodes[l.b]].some((n) => hidden.has(n.kind) || (days < span && n.date > day)), [g, without, hidden, days, span, day]);
  const there = useMemo(() => new Set(g.nodes.filter((n) => !hidden.has(n.kind) && (days >= span || n.date <= day))), [g, hidden, day, days, span]);
  const lenses = useMemo(() => Object.fromEntries(LENSES.map((l) => [l.id, new Set([...lensOf(g, l.id)].map((i) => g.nodes[i]).filter((n) => there.has(n)))])) as Record<Lens, Set<Node>>, [g, there]);
  const found = useMemo(() => {
    const pool = [...there].filter((n) => !lens || lenses[lens].has(n)), hits = findNodes(pool, q);
    // What is folded inside another dot is found too, by its own name.
    const inside = all !== g && q.trim() ? findNodes(all.nodes.filter((n) => g.nodes[g.index.get(n.id) ?? -1]?.many), q).slice(0, SHOWN) : [];
    return [...hits, ...inside];
  }, [there, q, lens, lenses, all, g]);
  const beside = useMemo(() => (chosen ? besideOf(g, chosen.id, passes) : []), [g, chosen, passes]);
  const near = useMemo(() => (chosen ? around(g, at, steps, passes) : null), [g, chosen, at, steps, passes]);
  const way = useMemo(() => (chosen && other ? path(g, at, to, passes) : undefined), [g, chosen, other, at, to, passes]);

  const look = useMemo(() => {
    const show = (f: (n: Node, i: number) => Look) => (n: Node, i: number): Look => (there.has(n) ? f(n, i) : { a: 0 });
    if (way?.length) {
      const on = new Set(way.flatMap((l) => [g.links[l].a, g.links[l].b]));
      return show((_, i) => (on.has(i) ? { a: 1, ring: i === at || i === to, label: true, r: 1.25 } : { a: 0.1, label: false }));
    }
    if (near) return show((_, i) => (near.has(i) ? { a: [1, 1, 0.8, 0.6][near.get(i)!], ring: i === at, label: i === at || (near.get(i) === 1 && near.size < 40) || undefined, r: i === at ? 1.2 : 1 } : { a: 0.1, label: false }));
    if (q.trim() || lens) {
      const hits = new Set(found);
      return show((n) => (hits.has(n) ? { a: 1, label: hits.size <= FEW || undefined, ring: hits.size <= FEW, r: lens ? 1.35 : 1.15 } : { a: 0.14, label: false }));
    }
    const names = namesAtRest([...there]);
    return show((n) => ({ a: 1, label: names.has(n) || undefined }));
  }, [g, there, found, q, lens, near, way, at, to]);
  const scene = () => ({ camera: camera.current, look, without, way: way?.length ? way : undefined });
  const first = useRef(scene);
  first.current = scene;

  const choose = (n: Node | null | undefined, keep = false) => {
    if (!n) return setAsking(false), setParams({ focus: null, to: null, steps: null });
    if ((asking || keep) && chosen && n !== chosen) return setAsking(false), setParams({ to: n.id });
    setParams({ focus: n.id, to: null });
  };
  const hands = useRef(choose);
  hands.current = choose;

  useEffect(() => {
    const v = new GraphView(box.current!, g, first.current(), { hands: true, calm: calm(), intro: !calm() && !focus, currency: signOf(config().currency), rest: 9, marks: true });
    if (isNarrow()) v.fontSize = 12;
    v.onHover = (n, x, y) => setTip(n && { n, x, y });
    v.onPick = (n, e) => hands.current(n, e.shiftKey);
    v.onOpen = (n) => !n.many && go(hrefOf(n));
    view.current = v;
    // The solids come after the first picture is on the page.
    const t = setTimeout(() => void v.solids(() => import("../graph/gl")).then(() => setPoor(v.bare)).catch(() => {}), 30);
    return () => {
      clearTimeout(t);
      v.dispose();
      view.current = null;
    };
  }, [g]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    view.current?.show(first.current());
  }, [look, without, g]);

  // The picture goes to what is chosen and what it touches, to a path, to what the search finds, or back to everything. It
  // waits for the second click of a double one, but not the first time.
  const few = (q.trim() || lens) && found.length > 0 && found.length <= FEW ? found.map((n) => n.id).join("|") : "";
  const opened = useRef(false);
  const fit = () => {
    const v = view.current;
    if (!v) return;
    v.pinned = way?.length ? -1 : at;
    v.inset = covered(!!chosen);
    camera.current.flat = flat;
    // Under the words of the panel there is nothing to see, and it would only make them harder to read.
    camera.current.keep = isNarrow() ? undefined : [v.inset.left, 0, chosen && innerWidth > TIGHT ? v.inset.right - 8 : 0, 0];
    // On a phone, turned to one side, what is chosen would be too small.
    if (way?.length) return v.fit(way.flatMap((l) => [g.nodes[g.links[l].a].id, g.nodes[g.links[l].b].id]), 6);
    // What is chosen is seen with its own customer around it, large. The pages in the middle that name it are further away,
    // and to fit them too would make a knot of everything.
    const homeOf = (n: Node) => (n.kind === "company" ? n.id : n.home), own = near && steps === 1 && chosen && homeOf(chosen) ? [...near.keys()].map((i) => g.nodes[i]).filter((n) => homeOf(n) === homeOf(chosen)) : [];
    if (own.length > 4) return v.fit(own.map((n) => n.id), 6, isNarrow() ? 0.9 : 0.8);
    if (near) return v.fit(near.size > 70 ? [...near].filter(([, s]) => s < 2).map(([i]) => g.nodes[i].id) : [...near.keys()].map((i) => g.nodes[i].id), 6, near.size > 25 ? 1.12 : 1);
    v.fit(few ? few.split("|") : undefined, few ? 5 : 1.6, few ? 1 : isNarrow() ? 1.3 : 1.04);
  };
  useEffect(() => {
    if (!opened.current) return (opened.current = true), fit();
    const t = setTimeout(fit, chosen ? 260 : 60);
    return () => clearTimeout(t);
  }, [g, few, near, way, flat, narrow]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) return;
    // The months when nothing was learned go by quickly: the time is shared by what was learned, and only a little by the days.
    const at = g.nodes.map((n) => Math.max(0, Math.min(span, daysBetween(g.from, n.date)))).sort((x, y) => x - y), pace = Array.from({ length: span + 1 }, (_, d) => d / span / 5);
    for (let d = 0, i = 0; d <= span; d++) {
      while (at[i] <= d) i++;
      pace[d] += (i / at.length) * 0.8;
    }
    const from = days >= span ? 0 : days, first = pace[from], start = performance.now(), whole = Math.max(1, 9000 * (1 - first));
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / whole);
      const d = pace.findIndex((p) => p >= first + (1 - first) * t);
      setDays(d < 0 || t === 1 ? span : d);
      t < 1 ? (raf = requestAnimationFrame(tick)) : setPlaying(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = <T extends string>(key: string, now: Set<T>, ids: T[]) => {
    const next = new Set(now), on = ids.some((id) => !now.has(id));
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setParams({ [key]: [...next].join(",") || null });
  };
  // Up and down go through the list, from the search box and back to it.
  const arrows = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      if (asking) return setAsking(false);
      if (chosen) return choose(null);
      if (q || lens) return setParams({ q: null, lens: null }), e.currentTarget.querySelector("input")?.focus();
      return setFilters(false);
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const stops = [e.currentTarget.querySelector("input")!, ...(list.current?.querySelectorAll("button") ?? [])] as HTMLElement[], here = stops.indexOf(document.activeElement as HTMLElement);
    if (here < 0) return;
    e.preventDefault();
    stops[Math.max(0, Math.min(stops.length - 1, here + (e.key === "ArrowDown" ? 1 : -1)))].focus();
  };
  const turn = (e: React.KeyboardEvent) => {
    const v = view.current, step: Record<string, () => void> = {
      ArrowLeft: () => v?.turn(-0.05), ArrowRight: () => v?.turn(0.05), ArrowUp: () => v?.turn(0, 0.035), ArrowDown: () => v?.turn(0, -0.035),
      "+": () => v?.zoom(1.3), "=": () => v?.zoom(1.3), "-": () => v?.zoom(1 / 1.3), "0": fit, Escape: () => choose(null),
    };
    if (!step[e.key] || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    step[e.key]();
  };
  const tally = useMemo(() => {
    const kinds = new Map<Kind, number>(), bonds = new Map<Relation, number>(), known = (n: Node) => days >= span || n.date <= day;
    g.nodes.forEach((n) => known(n) && kinds.set(n.kind, (kinds.get(n.kind) ?? 0) + (n.many ?? 1)));
    g.links.forEach((l) => known(g.nodes[l.a]) && known(g.nodes[l.b]) && bonds.set(l.kind, (bonds.get(l.kind) ?? 0) + 1));
    return { kinds, bonds, links: g.links.filter(passes).length, things: [...there].reduce((sum, n) => sum + (n.many ?? 1), 0) };
  }, [g, there, passes, days, span, day]);

  const pick = (n: Node) => {
    // One that is inside another comes out of it first.
    if (g.nodes[g.index.get(n.id) ?? -1]?.id !== n.id) onOpen([n.id]);
    choose(n);
    setFilters(false);
  };
  const members = useMemo(() => (chosen?.many ? all.nodes.filter((n) => g.index.get(n.id) === at) : []), [chosen, all, g, at]);
  const listed = !narrow || q.trim() || lens ? found.slice(0, SHOWN) : [];
  const count = (n: number | undefined) => <span className="num">{(n ?? 0).toLocaleString("en")}</span>;
  const legend = !narrow || filters;

  return (
    <div className={`gr-page ${chosen ? "with-side" : ""} ${asking ? "asking" : ""} ${narrow && filters ? "with-legend" : ""}`}>
      <div className="gr-box" ref={box} tabIndex={0} role="application" aria-roledescription="graph" onKeyDown={turn} onContextMenu={(e) => e.preventDefault()}
        aria-label={`${tally.things} things and ${tally.links} links between them. The arrows turn it, plus and minus go in and out, and zero shows all of it. The list has the same things in words`} />
      <div className="gr-panel" onKeyDown={arrows}>
        <div className="gr-head">
          <h1>Graph <PageHelp /></h1>
          <p className="muted small">{tally.things.toLocaleString("en")} things and {tally.links.toLocaleString("en")} links. Each link is written in a file. Click a thing to see what it touches, and twice to open it.</p>
        </div>
        <div className="gr-find">
          <Ico i={Search} /><input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={asking ? "The other end of the path" : "Find a company, a person, a rule"} aria-label="Find in the graph" />
          {narrow && <button className="gr-more" aria-expanded={filters} onClick={() => setFilters(!filters)}><Ico i={SlidersHorizontal} />Legend</button>}
        </div>
        {legend && (
          <div className="gr-legend">
            <div className="gr-lenses" role="group" aria-label="Show only">
              {LENSES.map((l) => <button key={l.id} title={l.title} aria-pressed={lens === l.id} data-late={l.id === "late" || undefined} disabled={!lenses[l.id].size && lens !== l.id} onClick={() => setParams({ lens: lens === l.id ? null : l.id, focus: null, to: null })}>{l.t}{l.id !== "most" && <> {count(lenses[l.id].size)}</>}</button>)}
            </div>
            <div className="gr-kinds" role="group" aria-label="Kinds of things">
              {KINDS.filter((k) => tally.kinds.get(k.id)).map((k) => <button key={k.id} aria-pressed={!hidden.has(k.id)} title={hidden.has(k.id) ? `Show the ${k.many.toLowerCase()}` : `Hide the ${k.many.toLowerCase()}`} onClick={() => flip("hide", hidden, [k.id])}><KindMark kind={k.id} currency={config().currency} /><span>{k.many}</span>{count(tally.kinds.get(k.id))}</button>)}
            </div>
            <div className="gr-bonds" role="group" aria-label="Kinds of links">
              {(Object.keys(BONDS) as Bond[]).map((b) => {
                const own = RELATIONS.filter((r) => r.bond === b && tally.bonds.get(r.id));
                if (!own.length) return null;
                const off = own.every((r) => without.has(r.id));
                return (
                  <React.Fragment key={b}>
                    <button aria-pressed={!off} title={own.map((r) => r.t).join(", ")} onClick={() => flip("norel", without, own.map((r) => r.id))}><BondMark bond={b} /><span>{BONDS[b].t}</span>{count(own.reduce((s, r) => s + (without.has(r.id) ? 0 : tally.bonds.get(r.id)!), 0))}</button>
                    {each && <div className="gr-each">{own.map((r) => <button key={r.id} aria-pressed={!without.has(r.id)} onClick={() => flip("norel", without, [r.id])}>{r.t} {count(tally.bonds.get(r.id))}</button>)}</div>}
                  </React.Fragment>
                );
              })}
              <button className="gr-fold" aria-expanded={each} onClick={() => setEach(!each)}><Ico i={ChevronDown} size={14} />{each ? "Only the families" : "Each kind of link"}</button>
            </div>
            <p className="gr-size muted small"><svg width="42" height="16" viewBox="0 0 42 16" aria-hidden="true"><circle cx="4" cy="8" r="2.6" /><circle cx="16" cy="8" r="4.6" /><circle cx="33" cy="8" r="7" /></svg>Bigger when more things lead to it. A deal, when it is worth more.</p>
          </div>
        )}
        {listed.length > 0 && !(narrow && (filters || chosen)) && (
          <div className="gr-list" ref={list} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as HTMLElement | null) && view.current?.point()} onMouseLeave={() => view.current?.point()}>
            {listed.map((n) => (
              <button key={n.id} aria-pressed={n === chosen} onFocus={() => view.current?.point(n.id)} onMouseEnter={() => view.current?.point(n.id)} onClick={() => pick(n)} onDoubleClick={() => !n.many && go(hrefOf(n))}>
                <KindMark kind={n.kind} node={n} currency={config().currency} /><span title={nameOf(n)}>{nameOf(n)}</span><small>{[kindOf(n.kind).one, underOf(n)].filter(Boolean).join(", ")}</small>
              </button>
            ))}
            {found.length > SHOWN && <div className="muted small pad">And {found.length - SHOWN} more. Type to find them.</div>}
          </div>
        )}
        {!found.length && (q.trim() || lens) && <div className="gr-list"><div className="muted small pad">{lens && !q.trim() ? LENSES.find((l) => l.id === lens)!.none : `Nothing is called that${days < span || hidden.size || lens ? ", with these filters" : ""}.`}</div></div>}
      </div>

      <div className="gr-tools">
        <button className="gr-view" aria-pressed={!flat} title={flat ? "See it with depth, and turn it" : "See it flat, from above"} onClick={() => { writeLocal("graph-view", flat ? "deep" : "flat"); setParams({ view: flat ? "deep" : "flat" }); }}><Ico i={flat ? Box : Flat} />{flat ? "3D" : "Flat"}</button>
        <button onClick={() => view.current?.zoom(1.4)} aria-label="Closer"><Ico i={Plus} /></button>
        <button onClick={() => view.current?.zoom(1 / 1.4)} aria-label="Further"><Ico i={Minus} /></button>
        <button onClick={() => (chosen || q || lens ? setParams({ focus: null, to: null, steps: null, q: null, lens: null }) : fit())} aria-label="See all of it" title="See all of it"><Ico i={RotateCcw} size={14} /></button>
      </div>
      <div className="gr-time">
        <button onClick={() => setPlaying(!playing)} aria-label={playing ? "Stop" : "See how it grew"} title={playing ? "Stop" : "See how it grew"}><Ico i={playing ? Pause : Play} size={14} /></button>
        <label><span className="muted">What we knew on</span><input type="range" min={0} max={span} value={days} onChange={(e) => (setPlaying(false), setDays(Number(e.target.value)))} aria-valuetext={long(day)} /></label>
        <output className="num">{days >= span ? "today" : readable(day, { day: "numeric", month: "short", year: "numeric" })}</output>
      </div>

      {asking && chosen && <div className="gr-ask" role="status">Choose the other end, on the picture or in the list. <button className="ghost" onClick={() => setAsking(false)}>Leave it</button></div>}
      {chosen && (
        <aside className="gr-side" aria-label={`What ${nameOf(chosen)} touches`} onKeyDown={(e) => e.key === "Escape" && choose(null)}>
          <div className="gr-side-head">
            <KindMark kind={chosen.kind} node={chosen} size={26} currency={config().currency} />
            <span className="muted small">{chosen.state === "team" ? "One of us" : chosen.state === "late" ? "Follow-up, late" : kindOf(chosen.kind).one}</span>
            <button className="ghost" onClick={() => choose(null)} aria-label="Close" title="Close. Esc does the same"><Ico i={X} /></button>
          </div>
          <h2>{nameOf(chosen)}</h2>
          {way !== undefined && other ? (
            <>
              <p className="muted small">What joins it to <b>{nameOf(other)}</b></p>
              {way?.length ? (
                <ol className="gr-way">
                  {way.map((i) => { const l = g.links[i]; return <li key={i}><BondMark bond={relationOf(l.kind).bond} long={22} /><div>{sentence(g, l)}.<a href={proofOf(l)} title={`Written in ${l.file}`}>{l.file.replace(/^.*\//, "")}{l.at && !l.at.includes(" ") ? `, ${l.at}` : ""}</a></div></li>; })}
                </ol>
              ) : <p>Nothing written joins them{without.size || hidden.size || days < span ? ", with these filters" : ""}.</p>}
              <div className="actions"><button onClick={() => setParams({ to: null })}>Back to {called(chosen).slice(0, 28)}</button></div>
            </>
          ) : (
            <>
              <p className="gr-tell">{tell(g, at)}</p>
              <p className="muted small">{[underOf(chosen), !chosen.many && `Known since ${long(chosen.date)}`].filter(Boolean).join(". ")}</p>
              <div className="actions">
                {chosen.many ? <button className="primary" onClick={() => onOpen(members.map((n) => n.id))} disabled={members.length > 1200}><Ico i={Layers} />Show them one by one</button> : <a className="btn primary" href={hrefOf(chosen)}>Open</a>}
                <button onClick={() => setAsking(true)} title="Shows what joins this to another thing">Path to…</button>
              </div>
              {beside.length > 0 && (
                <div className="gr-steps" role="group" aria-label="How far around it">
                  <span className="muted small">Around it</span>
                  {[1, 2, 3].map((s) => <button key={s} aria-pressed={steps === s} onClick={() => setParams({ steps: s === 1 ? null : String(s) })}>{s} {s === 1 ? "step" : "steps"}</button>)}
                </div>
              )}
              {beside.map((x) => <Joined key={`${chosen.id} ${x.relation}${x.out}`} g={g} side={x} from={chosen.id} onPick={(n) => choose(n)} onPoint={(id) => view.current?.point(id)} />)}
              {chosen.many && members.slice(0, 40).map((n) => <button key={n.id} className="gr-member" onClick={() => pick(n)}><KindMark kind={n.kind} node={n} currency={config().currency} /><span>{nameOf(n)}</span></button>)}
            </>
          )}
        </aside>
      )}
      {tip && !narrow && there.has(tip.n) && (
        <div className="gr-tip" style={{ left: tip.x, top: tip.y, transform: `translate(${tip.x > (box.current?.clientWidth ?? 0) - 300 ? "calc(-100% - 14px)" : "14px"}, ${tip.y > (box.current?.clientHeight ?? 0) - 130 ? "calc(-100% - 10px)" : "14px"})` }}>
          <div className="muted small"><KindMark kind={tip.n.kind} node={tip.n} currency={config().currency} />{tip.n.state === "team" ? "One of us" : kindOf(tip.n.kind).one}</div>
          <b>{nameOf(tip.n)}</b><div className="small">{tell(g, g.index.get(tip.n.id)!)}</div>
        </div>
      )}
    </div>
  );
};

// One relation of the chosen thing: what it is called, what is at the other end, and the file that says each one.
const Joined: React.FC<{ g: Data; side: ReturnType<typeof besideOf>[number]; from: string; onPick: (n: Node) => void; onPoint: (id?: string) => void }> = ({ g, side, from, onPick, onPoint }) => {
  const [whole, setWhole] = useState(false), items = whole ? side.items : side.items.slice(0, FEW_LINKS);
  return (
    <section onMouseLeave={() => onPoint()}>
      <h3><BondMark bond={relationOf(side.relation).bond} long={22} />{side.t} <span className="count">{side.items.length}</span></h3>
      <div className="gr-links">
        {items.map(({ n, l }) => (
          <div key={`${n.id} ${l.a}`}>
            <button onClick={() => onPick(n)} onMouseEnter={() => onPoint(from)} title={sentence(g, l)}><KindMark kind={n.kind} node={n} currency={config().currency} /><span>{nameOf(n)}{l.sure === false && <small> as far as we know</small>}</span></button>
            <a href={proofOf(l)} aria-label={`Written in ${l.file}`} title={`Written in ${l.file}${l.at && !l.at.includes(" ") ? `, ${l.at}` : ""}`}><Ico i={FileText} size={14} /></a>
          </div>
        ))}
      </div>
      {side.items.length > FEW_LINKS && !whole && <button className="ghost small" onClick={() => setWhole(true)}>{side.items.length - FEW_LINKS} more <Ico i={ArrowRight} size={13} /></button>}
    </section>
  );
};

const READ = /\.(md|csv)$|^routines\/routines\.json$/;
export const Graph: React.FC = () => {
  const { files, tree } = useBrain(), { params } = useRoute();
  const paths = useMemo(() => [...new Set([...files.map((f) => f.path).filter((p) => READ.test(p)), ...tree.map((f) => f.path).filter((p) => HELPER.test(p) || p === "routines/routines.json")])], [files, tree]);
  const texts = useTexts(paths);
  const all = useMemo(() => texts && buildGraph(texts, { ...config(), today: today() }), [texts]);
  // A big brain is folded: what is of one kind in one place is one dot. What somebody opens or chooses comes out of it.
  const [out, setOut] = useState<string[]>([]), focus = params.get("focus") ?? "";
  const open = (ids: string[]) => setOut((now) => [...new Set([...now, ...ids])]);
  const g = useMemo(() => all && fold(all, undefined, new Set(out)), [all, out]);
  useEffect(() => {
    const n = all?.nodes[all.index.get(focus) ?? -1];
    if (n && g && g.nodes[g.index.get(focus)!].id !== focus) open([n.home || n.id]);
  }, [all, g, focus]);
  if (!all || !g) return <Skeleton page lines={12} />;
  if (!g.nodes.some((n) => n.kind !== "agent" && n.kind !== "skill" && n.kind !== "routine" && n.state !== "team")) return <div className="page"><Blank i={Waypoints} title="Nothing to draw yet">Add a company or a document, and it is here. A line joins two of them when a file says it.</Blank></div>;
  return <Picture key={out.length} g={g} all={all} onOpen={open} />;
};
