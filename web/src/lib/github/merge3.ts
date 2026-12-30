// Three way merge by lines: base (what there was when it was opened), ours (what this person saves) and theirs (what there
// is now). Changes in different lines are joined. Changes in the same lines give null, and the person is told.

type Hunk = { from: number; to: number; lines: string[] }; // replaces base[from, to) with lines

const MAX_CELLS = 6_000_000;

// Changes from a to b as pieces over a (longest common subsequence of the part that differs).
const hunks = (a: string[], b: string[]): Hunk[] | null => {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e);
  const y = b.slice(s, b.length - e);
  if (!x.length && !y.length) return [];
  if (x.length * y.length > MAX_CELLS) return [{ from: s, to: a.length - e, lines: y }];
  const L: Uint32Array[] = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  let cur: Hunk | null = null;
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      flush();
      i++;
      j++;
    } else if (j < y.length && (i >= x.length || L[i][j + 1] >= L[i + 1][j])) {
      cur ??= { from: s + i, to: s + i, lines: [] };
      cur.lines.push(y[j++]);
    } else {
      cur ??= { from: s + i, to: s + i, lines: [] };
      cur.to = s + ++i;
    }
  }
  flush();
  return out;
};

export const merge3 = (base: string, ours: string, theirs: string): string | null => {
  if (ours === theirs || theirs === base) return ours;
  if (ours === base) return theirs;
  const b = base.split("\n");
  const ho = hunks(b, ours.split("\n"));
  const ht = hunks(b, theirs.split("\n"));
  if (!ho || !ht) return null;
  // Two changes clash if they overlap, or if both insert different text in the same place.
  for (const p of ho)
    for (const q of ht) {
      const same = p.from === q.from && p.to === q.to && p.lines.join("\n") === q.lines.join("\n");
      if (same) continue;
      const overlap = p.from < q.to && q.from < p.to;
      const touch = p.from === q.from || (p.from === p.to && p.from > q.from && p.from < q.to) || (q.from === q.to && q.from > p.from && q.from < p.to);
      if (overlap || touch) return null;
    }
  const all = [...ho, ...ht.filter((q) => !ho.some((p) => p.from === q.from && p.to === q.to && p.lines.join("\n") === q.lines.join("\n")))].sort((p, q) => p.from - q.from || p.to - q.to);
  const out: string[] = [];
  let k = 0;
  for (const h of all) {
    out.push(...b.slice(k, h.from), ...h.lines);
    k = h.to;
  }
  out.push(...b.slice(k));
  return out.join("\n");
};

// A document with a header: the body is merged by lines, the header is the one of the current version and whoever saves
// stamps it again.
const FRONT = /^---\n[\s\S]*?\n---\n?/;
export const mergeDoc = (base: string, ours: string, theirs: string): string | null => {
  const split = (t: string) => {
    const m = t.match(FRONT);
    return m ? { front: m[0], body: t.slice(m[0].length) } : { front: "", body: t };
  };
  const b = split(base);
  const o = split(ours);
  const t = split(theirs);
  const body = merge3(b.body, o.body, t.body);
  return body === null ? null : t.front + body;
};
