// What changes between two versions of a text, line by line, for the versions of a document and for Changes.

export type DiffLine = { kind: "same" | "add" | "del"; text: string; before?: number; after?: number };

const LIMIT = 4_000_000; // cells of the table. Above it, the middle is shown as replaced.
export const diffLines = (before: string, after: string): DiffLine[] => {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e);
  const y = b.slice(s, b.length - e);
  const out: DiffLine[] = a.slice(0, s).map((text, i) => ({ kind: "same", text, before: i + 1, after: i + 1 }));
  let i = 0;
  let j = 0;
  const del = () => out.push({ kind: "del", text: x[i], before: s + ++i });
  const add = () => out.push({ kind: "add", text: y[j], after: s + ++j });
  if (x.length * y.length <= LIMIT) {
    const w = y.length + 1;
    const common = new Uint32Array((x.length + 1) * w);
    for (let p = x.length - 1; p >= 0; p--) for (let q = y.length - 1; q >= 0; q--) common[p * w + q] = x[p] === y[q] ? common[(p + 1) * w + q + 1] + 1 : Math.max(common[(p + 1) * w + q], common[p * w + q + 1]);
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) out.push({ kind: "same", text: x[i], before: s + ++i, after: s + ++j });
      else if (common[(i + 1) * w + j] >= common[i * w + j + 1]) del();
      else add();
    }
  }
  while (i < x.length) del();
  while (j < y.length) add();
  for (let k = 0; k < e; k++) out.push({ kind: "same", text: a[a.length - e + k], before: a.length - e + k + 1, after: b.length - e + k + 1 });
  return out;
};

// Only the lines that change, with some around. A gap says how many are not shown.
export type Hunk = DiffLine | { kind: "gap"; n: number };
export const hunksOf = (lines: DiffLine[], around = 2): Hunk[] => {
  const near = new Set<number>();
  lines.forEach((l, i) => {
    if (l.kind !== "same") for (let k = i - around; k <= i + around; k++) near.add(k);
  });
  const out: Hunk[] = [];
  lines.forEach((l, i) => {
    const last = out[out.length - 1];
    if (near.has(i)) out.push(l);
    else if (last?.kind === "gap") last.n++;
    else out.push({ kind: "gap", n: 1 });
  });
  return out;
};
export const countChanges = (lines: DiffLine[]) => ({ added: lines.filter((l) => l.kind === "add").length, removed: lines.filter((l) => l.kind === "del").length });
