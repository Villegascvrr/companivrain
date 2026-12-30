import { useEffect, useMemo, useRef, useState } from "react";
import type { Node } from "../graph/data";
import { GLOW, SITE } from "../graph/frame";
import type { GraphView, Scene } from "../graph/view";
import { cells, type Repo, type Row } from "./repo";
import type { Session, Step } from "./sessions";

// The graph of the front page, next to a conversation: what the agent opens lights up, and what it writes lights up and stays.
const ID = /\b[A-Z]\d{4}\b/g;
const CAMERA = { x: 0.5, y: 0.5, zoom: 1.5, spin: 0.3, tilt: 0.35 };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The example with what this conversation will write in its tables, and what is new in it. */
function withSession(repo: Repo, session: Session) {
  const files = { ...repo.files }, fresh = new Map<string, [string, string]>();
  for (const d of session.steps.flatMap((s) => s.diffs ?? [])) for (const line of d.lines) {
    const id = line.match(/^\+([A-Z]\d{4}),/)?.[1];
    if (id && files[d.path] && !new RegExp(`^${id},`, "m").test(files[d.path])) fresh.set(id, [d.path, line.slice(1)]);
  }
  for (const [path, line] of fresh.values()) files[path] = `${files[path].trimEnd()}\n${line}\n`;
  return { files, fresh: new Set(fresh.keys()) };
}

/** The customers of what a step writes: the ones of a call, or else the ones of a date. */
const customers = (s: Step) => {
  const of = (path: string) => (s.diffs ?? []).filter((d) => d.path === path).flatMap((d) => d.lines.join("\n").match(/\bC\d{4}\b/g) ?? []);
  return [...new Set(of("crm/interactions.csv").length ? of("crm/interactions.csv") : of("crm/follow-ups.csv"))].slice(0, 2);
};
/** What a row says after it was written, to be the name of its dot. */
const namesOf = (steps: Step[]) => new Map(steps.flatMap((s) => s.diffs ?? []).filter((d) => d.path === "crm/deals.csv" || d.path === "crm/follow-ups.csv").flatMap((d) => d.lines.filter((l) => l[0] === "+").map((l): [string, string] => [l.slice(1, 6), cells(l.slice(1))[d.header!.indexOf(d.path === "crm/deals.csv" ? "name" : "what")]])));
const brief = (s: string) => (s.length > 28 ? `${s.slice(0, 27).replace(/\s+\S*$/, "")} …` : s);

/** What a step touches, as dots: the pages, and of each table the rows that are about this. */
export function touched(repo: Repo, session: Session) {
  const written = session.steps.flatMap((s) => s.diffs ?? []).flatMap((d) => d.lines.join("\n").match(ID) ?? []);
  const said = session.steps.filter((s) => s.k === "run").flatMap((s) => (s.cmd ?? "").match(ID) ?? []);
  const about = new Set([...written, ...said].filter((id) => /^[CPD]/.test(id)));
  const own = (rows: Row[], key: string) => rows.filter((r) => about.has(r[key]) || about.has(r.company_id)).map((r) => r[key]);
  const rowsOf: Record<string, string[]> = { "crm/companies.csv": [...about].filter((id) => id[0] === "C"), "crm/people.csv": own(repo.people, "person_id"), "crm/deals.csv": [...about].filter((id) => id[0] === "D") };
  return (s: Step) => ({
    reads: [...new Set((s.reads ?? []).flatMap((p) => rowsOf[p] ?? [p]))],
    /** the customer, so that what is written has something to hang from */
    home: customers(s),
    writes: [...new Set((s.diffs ?? []).flatMap((d) => (d.header ? d.lines.filter((l) => l[0] === "+").map((l) => l.slice(1, 6)) : [d.path])))],
  });
}

export function WatchGraph({ repo, session, at }: { repo: Repo; session: Session; at: number }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<GraphView | null>(null);
  const [ready, setReady] = useState(0);
  const { files, fresh } = useMemo(() => withSession(repo, session), [repo, session]);
  const steps = useMemo(() => session.steps.map(touched(repo, session)), [repo, session]);

  useEffect(() => {
    let live = true, v: GraphView | undefined;
    void import("../graph/engine").then(({ buildGraph, GraphView, signOf }) => {
      if (!live || !box.current) return;
      const graph = buildGraph(files, { ...repo.config, today: repo.config.today ?? new Date().toISOString().slice(0, 10) });
      const scene: Scene = { camera: { ...CAMERA }, look: () => ({ a: 1 }) };
      v = view.current = new GraphView(box.current, graph, scene, { currency: signOf(repo.config.currency), tone: SITE, calm: calm(), intro: false, rest: 20, names: 5 });
      v.fontSize = 12.5;
      setReady((n) => n + 1);
      setTimeout(() => void v!.solids(() => import("../graph/gl")).catch(() => {}), 60);
    }, () => {}); // without it, the words say the same
    return () => { live = false; view.current = null; v?.dispose(); };
  }, [files, repo]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const seen = steps.slice(0, at + 1), here = steps[at];
    const now = new Set([...here.reads, ...here.writes]), wrote = new Set(seen.flatMap((s) => s.writes)), read = new Set(seen.flatMap((s) => s.reads));
    const some = wrote.size + read.size > 0, home = new Set(seen.flatMap((s) => s.home)), names = namesOf(session.steps.slice(0, at + 1));
    const named = new Set([...here.writes, ...home, ...[...wrote].reverse(), ...here.reads].slice(0, 6)), label = (n: Node) => named.has(n.id) && brief(names.get(n.id) ?? n.name);
    const look = (n: Node) =>
      fresh.has(n.id) && !wrote.has(n.id) ? { a: 0 }
      : !some ? { a: 1 }
      : wrote.has(n.id) ? { a: 1, r: now.has(n.id) ? 1.7 : 1.35, ring: true, label: label(n) }
      : now.has(n.id) || home.has(n.id) ? { a: 1, r: 1.35, label: label(n) }
      : { a: read.has(n.id) ? 0.55 : 0.13 };
    const lit = (i: number) => [wrote, now, home].some((s) => s.has(v.g.nodes[i].id));
    v.show({ camera: { ...CAMERA, lines: some ? 0.6 : 1 }, look, way: some ? v.g.links.flatMap((l, q) => (lit(l.a) && lit(l.b) && l.kind !== "owns" ? [q] : [])) : [] });
    // While it opens things, all of them. When it writes, it goes near.
    if (some) wrote.size ? v.fit([...wrote, ...home], 4.5, 0.8) : v.fit(read, 2.6, 0.85);
    v.quiet();
    v.touch();
    [...here.reads.map((id) => [id, true] as const), ...here.writes.map((id) => [id, false] as const)].slice(0, 12).forEach(([id, back], q) => v.send([0, 0.5], id, GLOW, q * 90, back));
  }, [at, ready, steps, fresh, session]);

  return <div className="play-graph" ref={box} aria-hidden="true" />;
}
