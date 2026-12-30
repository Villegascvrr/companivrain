import { type Graph, joined, type Link, type Node } from "./data";
import { type Kind, kindOf } from "./kinds";

// Where each dot goes in space: a loose web. What is joined pulls, everything pushes a little, and what belongs to one
// customer stays close to it. There is no chance in it, so the same brain always looks the same.
export type Layout = {
  /** three numbers for each dot */
  p: Float32Array;
  /** goes on working on it for some milliseconds. False when there is nothing left to do */
  work(ms?: number): boolean;
  /** the same web pressed on a floor, for who looks from above. It is worked out the first time that it is asked for */
  flat(): Float32Array;
  /** how far from the middle nine of every ten dots are. The rest goes further, as loose threads */
  reach: number;
};

export const sizeOf = (n: Node) => {
  const s = kindOf(n.kind).size;
  if (n.many) return s * Math.min(3.4, 1.6 + Math.log10(n.many) * 0.7);
  if (n.kind === "company") return s + Math.min(6, Math.sqrt(n.degree) * 0.95);
  if (n.kind === "deal") return s * Math.max(0.75, Math.min(1.7, 0.55 + Math.sqrt((n.value ?? 0) / 14000)));
  if (n.state === "team") return s * 1.7;
  return s * (1 + Math.min(0.75, Math.sqrt(n.degree) * 0.11));
};

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** What is of a customer, or of a campaign, is held with a short thread, and the rest with a long and weak one. */
const REST: Partial<Record<Kind, number>> = { contact: 17, todo: 19, person: 30, deal: 34, meeting: 40 };

export function layout(g: Graph): Layout {
  const n = g.nodes.length, p = new Float32Array(n * 3), size = Float32Array.from(g.nodes, sizeOf);
  // The customers start far from each other, with their own things around them, and the pages of the company in the middle.
  const heads = g.nodes.flatMap((x, i) => (x.kind === "company" ? [i] : [])), place = (i: number, q: number, all: number, r: number, from = -1) => {
    const y = 1 - (2 * (q + 0.5)) / all, s = Math.sqrt(1 - y * y), a = q * GOLDEN, o = from * 3;
    p.set([Math.cos(a) * s * r + (from < 0 ? 0 : p[o]), y * r + (from < 0 ? 0 : p[o + 1]), Math.sin(a) * s * r + (from < 0 ? 0 : p[o + 2])], i * 3);
  };
  heads.forEach((i, q) => place(i, q, heads.length, 120 + 70 * (((q * 61) % 97) / 97)));
  const inside = new Map<number, number>();
  g.nodes.forEach((x, i) => {
    if (x.kind === "company") return;
    const head = g.index.get(x.home ?? "") ?? -1, q = inside.get(head) ?? 0;
    inside.set(head, q + 1);
    head < 0 || head === i ? place(i, i, n, 40 + 60 * (((i * 37) % 100) / 100)) : place(i, q % 40, 40, 16 + (q % 7) * 3, head);
  });
  // The first steps are done at once, so there is something to see. The rest can come while it is already on the page.
  const pull = pulls(g), step = steps(p, size, pull, STEPS, 1);
  for (let s = 0; s < FIRST; s++) step();
  let flat: Float32Array | undefined, left = true;
  const plan: Layout = {
    p,
    reach: 40,
    work(ms = Infinity) {
      for (const from = performance.now(); left && performance.now() - from < ms; ) left = step();
      plan.reach = reachOf(p);
      return left;
    },
    flat() {
      if (flat) return flat;
      plan.work();
      const press = steps((flat = p.slice()), size, pull, 70, 0.3, true);
      while (press());
      return flat;
    },
  };
  plan.reach = reachOf(p);
  return plan;
}
const reachOf = (p: Float32Array) => {
  const far = Float32Array.from({ length: p.length / 3 }, (_, i) => Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])).sort();
  return Math.max(40, far[Math.floor(far.length * 0.9)] ?? 0);
};

type Pull = { a: number; b: number; rest: number; /** how much of the way each end gives */ wa: number; wb: number };
function pulls(g: Graph): Pull[] {
  // Customers of one country are neighbours, with more or less room between them.
  const last = new Map<string, number>(), beside: Pull[] = [];
  g.nodes.forEach((n, i) => {
    if (n.kind !== "company" || !n.group) return;
    const before = last.get(n.group);
    if (before !== undefined) beside.push({ a: before * 3, b: i * 3, rest: 40 + ((i * 53) % 60), wa: 0.025, wb: 0.025 });
    last.set(n.group, i);
  });
  return beside.concat(g.links.flatMap((l) => {
    const a = g.nodes[l.a], b = g.nodes[l.b];
    // Somebody of the team is joined to nearly all, and would tie it in a knot.
    if (l.kind === "owns" || ((a.state === "team" || b.state === "team") && Math.max(a.degree, b.degree) > 20)) return [];
    const same = l.b === g.index.get(a.home ?? "") || l.a === g.index.get(b.home ?? ""), sort = a.kind === "company" ? b.kind : a.kind;
    const rest = same ? (REST[sort] ?? 52) * 1 : a.home && a.home === b.home ? 26 : 115, less = Math.sqrt(Math.max(1, Math.min(a.degree, b.degree))), k = (same ? 0.55 : 0.05) / less / (a.degree + b.degree);
    return [{ a: l.a * 3, b: l.b * 3, rest, wa: k * b.degree, wb: k * a.degree }];
  }));
}

const STEPS = 110, FIRST = 26;
/** Everything pushes everything, what is joined pulls, and all of it is drawn a little to the middle. */
function steps(p: Float32Array, size: Float32Array, pull: Pull[], all: number, heat: number, floor = false): () => boolean {
  const m = p.length, n = m / 3, v = new Float32Array(m);
  // With many dots each one takes less room, or the picture would be only air.
  const push = 680 * Math.min(1.6, Math.sqrt(600 / Math.max(60, n)));
  // What is not held as strongly goes further out, so the edge is loose and not a ball.
  const weight = Float32Array.from({ length: n }, (_, i) => 0.021 * (1 + 0.8 * (((i * 7919) % 101) / 50 - 1)));
  let s = 0;
  return () => {
    if (s >= all) return false;
    const h = heat * 0.982 ** s, f0 = push * h;
    for (let a = 0; a < m; a += 3) {
      const x0 = p[a], y0 = p[a + 1], z0 = p[a + 2];
      let vx = 0, vy = 0, vz = 0;
      for (let b = a + 3; b < m; b += 3) {
        const x = x0 - p[b], y = y0 - p[b + 1], z = z0 - p[b + 2], d2 = x * x + y * y + z * z + 30;
        if (d2 > 42000) continue;
        const f = f0 / (d2 * Math.sqrt(d2));
        vx += x * f; vy += y * f; vz += z * f;
        v[b] -= x * f; v[b + 1] -= y * f; v[b + 2] -= z * f;
      }
      v[a] += vx; v[a + 1] += vy; v[a + 2] += vz;
    }
    for (const { a, b, rest, wa, wb } of pull) {
      const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z) + 0.01, f = ((d - rest) / d) * h;
      v[a] += x * f * wa; v[a + 1] += y * f * wa; v[a + 2] += z * f * wa;
      v[b] -= x * f * wb; v[b + 1] -= y * f * wb; v[b + 2] -= z * f * wb;
    }
    for (let i = 0; i < m; i++) (v[i] = (v[i] - p[i] * weight[(i / 3) | 0] * h) * 0.72), (p[i] += v[i]);
    if (floor) for (let i = 1; i < m; i += 3) (p[i] *= s === all - 1 ? 0 : 0.86), (v[i] *= 0.86);
    if (s >= all - 12) apart(p, size, n);
    return ++s < all;
  };
}
/** No dot is inside another. */
function apart(p: Float32Array, size: Float32Array, n: number) {
  const cell = 26, box = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / cell) + 512) * 1048576 + (Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++)
      for (const j of box.get(key(p[o] + x * cell, p[o + 1] + y * cell, p[o + 2] + z * cell)) ?? []) {
        const q = j * 3, dx = p[o] - p[q], dy = p[o + 1] - p[q + 1], dz = p[o + 2] - p[q + 2], d = Math.hypot(dx, dy, dz) || 0.01, more = (size[i] + size[j] + 1.5 - d) / d / 2;
        if (more <= 0) continue;
        p[o] += dx * more; p[o + 1] += dy * more; p[o + 2] += dz * more;
        p[q] -= dx * more; p[q + 1] -= dy * more; p[q + 2] -= dz * more;
      }
    const k = key(p[o], p[o + 1], p[o + 2]), there = box.get(k);
    there ? there.push(i) : box.set(k, [i]);
  }
}

// ---------- A big brain ----------

/** More than this is not a picture, it is a stain. */
export const MOST = 1400;
/** Puts together what is of one kind in one place until there are few enough dots. What is in `open` stays as it is. */
export function fold(g: Graph, most = MOST, open: Set<string> = new Set()): Graph {
  if (g.nodes.length <= most) return g;
  const into = new Map<string, { name: string; kind: Kind; home?: string; group?: string }>(), where = new Array<string | null>(g.nodes.length).fill(null);
  const busy = new Set(g.links.flatMap((l) => (l.kind === "buys" && g.nodes[l.b].state === "open" ? [g.nodes[l.a].id] : [])));
  const names: Partial<Record<Kind, string>> = { contact: "calls and messages", meeting: "meetings", todo: "follow-ups", person: "people", doc: "documents", deal: "deals", decision: "decisions", lesson: "lessons" };
  // In this order: first what there is most of and says least by itself.
  const steps: ((n: Node) => [key: string, name: string] | null)[] = [
    (n) => (n.kind === "contact" || (n.kind === "todo" && n.state === "done") ? [`${n.kind} ${n.home ?? ""}`, names[n.kind]!] : null),
    (n) => (n.kind === "company" && !busy.has(n.id) ? [`company ${n.group}`, `companies${n.group ? ` in ${n.group}` : ""}`] : n.home && !busy.has(n.home) && n.kind !== "todo" ? [`${n.kind} of ${g.nodes[g.index.get(n.home) ?? -1]?.group ?? ""}`, `${names[n.kind] ?? "things"}${g.nodes[g.index.get(n.home) ?? -1]?.group ? ` in ${g.nodes[g.index.get(n.home)!].group}` : ""}`] : null),
    (n) => (n.kind === "doc" || n.kind === "meeting" || n.kind === "decision" || n.kind === "lesson" ? [`${n.kind} ${n.home ?? n.group ?? ""}`, `${names[n.kind]}${n.kind === "doc" && n.group ? ` in ${n.group}` : ""}`] : null),
    (n) => (n.home && (n.kind === "person" || n.kind === "todo" || n.kind === "deal") ? [`${n.kind} ${n.home}`, names[n.kind]!] : null),
    (n) => (n.kind === "company" ? [`company ${n.group}`, `companies${n.group ? ` in ${n.group}` : ""}`] : n.home ? [`${n.kind} of ${g.nodes[g.index.get(n.home) ?? -1]?.group ?? ""}`, names[n.kind]!] : n.kind === "todo" ? ["todo", names.todo!] : null),
  ];
  for (const step of steps) {
    const count = new Map<string, number>();
    const keys = g.nodes.map((n) => (open.has(n.id) || (n.home && open.has(n.home)) ? null : step(n)));
    keys.forEach((k) => k && count.set(k[0], (count.get(k[0]) ?? 0) + 1));
    keys.forEach((k, i) => {
      if (!k || count.get(k[0])! < 3) return;
      where[i] = `many:${k[0]}`;
      const n = g.nodes[i], alone = k[0] === `${n.kind} ${n.home ?? ""}` && n.home;
      into.set(where[i]!, { name: k[1], kind: n.kind, home: alone ? n.home : undefined, group: n.group });
    });
    if (new Set(where.map((w, i) => w ?? i)).size <= most) break;
  }
  const nodes: Node[] = [], index = new Map<string, number>(), now = g.nodes.map((n, i) => {
    const key = where[i];
    if (!key) return index.set(n.id, nodes.length), nodes.push({ ...n }) - 1;
    const there = index.get(key), box = into.get(key)!;
    if (there === undefined) return index.set(key, nodes.length), nodes.push({ id: key, kind: box.kind, name: box.name, about: "Kept together", date: n.date, state: "", home: box.home, group: box.group, degree: 0, many: 1 }) - 1;
    const m = nodes[there];
    (m.many = m.many! + 1), (m.date = n.date < m.date ? n.date : m.date);
    return there;
  });
  const seen = new Set<string>(), links: Link[] = [];
  for (const l of g.links) {
    const a = now[l.a], b = now[l.b], key = `${a} ${l.kind} ${b}`;
    if (a !== b && !seen.has(key)) seen.add(key), links.push({ ...l, a, b });
  }
  // A dot that was folded is found by its own name, in the one that holds it.
  g.nodes.forEach((n, i) => index.set(n.id, now[i]));
  return joined({ nodes, links, index, from: g.from, to: g.to });
}
