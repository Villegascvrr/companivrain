// What there is in the graph and how each thing looks. In the picture nearly all are round dots, each kind in its colour. The
// marks below are for the legend, the lists and who comes close, and there each kind has its own.
export type Kind = "company" | "person" | "deal" | "campaign" | "contact" | "meeting" | "todo" | "decision" | "lesson" | "doc" | "routine" | "agent" | "skill";
export type Family = "who" | "sell" | "talk" | "todo" | "know" | "work";

export const PAINT = {
  ground: "#f7f7f8", ink: "#18181c", soft: "#5f5f69", company: "#1f6472",
  /** the edge of what is pale */
  slate: "#74838f",
  /** the app marks what is late in red. The public page has no red */
  late: "#c0362c",
};

// Each kind has its own colour. They were looked for together, so that no two are nearly the same, also for somebody who
// does not see red or green (tests/graph.test.ts).
export const KINDS: { id: Kind; one: string; many: string; family: Family; color: string; size: number }[] = [
  { id: "company", one: "Company", many: "Companies", family: "who", color: "#1f6472", size: 4.6 },
  { id: "person", one: "Person", many: "People", family: "who", color: "#4fbec4", size: 2.9 },
  { id: "deal", one: "Deal", many: "Deals", family: "sell", color: "#1d74e5", size: 3.7 },
  { id: "campaign", one: "Campaign", many: "Campaigns", family: "sell", color: "#8698e9", size: 5 },
  { id: "contact", one: "Call or message", many: "Calls and messages", family: "talk", color: "#cbd3d6", size: 1.8 },
  { id: "meeting", one: "Meeting", many: "Meetings", family: "talk", color: "#72838d", size: 2.6 },
  { id: "todo", one: "Follow-up", many: "Follow-ups", family: "todo", color: "#be7504", size: 2.2 },
  { id: "decision", one: "Decision", many: "Decisions", family: "know", color: "#5f2b80", size: 3.1 },
  { id: "lesson", one: "Lesson", many: "Lessons", family: "know", color: "#dca4f6", size: 3.1 },
  { id: "doc", one: "Document", many: "Documents", family: "know", color: "#ffffff", size: 3.2 },
  { id: "routine", one: "Routine", many: "Routines", family: "work", color: "#15161a", size: 2.9 },
  { id: "agent", one: "Agent", many: "Agents", family: "work", color: "#473a32", size: 3.2 },
  { id: "skill", one: "Skill", many: "Skills", family: "work", color: "#bea487", size: 2.6 },
];
const BY_ID = Object.fromEntries(KINDS.map((k) => [k.id, k])) as Record<Kind, (typeof KINDS)[number]>;
export const kindOf = (k: Kind) => BY_ID[k];

// ---------- Shapes ----------

export type Ring = [number, number][];
/** the outline is closed polygons around 0,0 in a box from -1 to 1, with y down as in a page */
export type Shape = { rings: Ring[]; /** strokes over it, in the same box */ mark: string; markWidth?: number };

const arc = (cx: number, cy: number, r: number, from = 0, to = Math.PI * 2, n = 28): Ring => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (Math.abs(to - from) > 6.28 ? n : n - 1); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
// The corners of a polygon, each one rounded by its own amount.
const round = (points: [number, number, number?][], by: number): Ring =>
  points.flatMap(([x, y, own], i): Ring => {
    const [px, py] = points.at(i - 1)!, [nx, ny] = points[(i + 1) % points.length], r = own ?? by;
    if (!r) return [[x, y]];
    const toward = (tx: number, ty: number): [number, number] => { const d = Math.hypot(tx - x, ty - y), k = Math.min(0.48, r / d); return [x + (tx - x) * k, y + (ty - y) * k]; };
    const a = toward(px, py), b = toward(nx, ny);
    return Array.from({ length: 5 }, (_, q): [number, number] => { const t = q / 4; return [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * x + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * y + t * t * b[1]]; });
  });
const cog = (teeth: number): Ring => round(Array.from({ length: teeth * 4 }, (_, i): [number, number] => { const a = ((Math.floor(i / 4) + [-0.29, -0.17, 0.17, 0.29][i % 4]) / teeth) * Math.PI * 2, r = i % 4 === 0 || i % 4 === 3 ? 0.72 : 1; return [Math.sin(a) * r, -Math.cos(a) * r]; }), 0.08);
const hexagon = round(Array.from({ length: 6 }, (_, i): [number, number] => [Math.sin((i * Math.PI) / 3) * 1.02, -Math.cos((i * Math.PI) / 3) * 1.02]), 0.22);

export const SHAPES: Record<Kind, Shape> = {
  company: { rings: [arc(0, 0, 1, 0, Math.PI * 2, 40)], mark: "M-.34 .42V-.42H.1V.42M.1-.1H.38V.42M-.5 .42H.5M-.16-.18V-.17M-.16 .1V.11", markWidth: 0.12 },
  person: { rings: [arc(0, -0.5, 0.46), round([[-0.86, 0.96], [-0.86, 0.55], [-0.5, 0.1], [0.5, 0.1], [0.86, 0.55], [0.86, 0.96]], 0.24)], mark: "M-.26-.3A.26 .26 0 1 0 .26-.3A.26 .26 0 1 0-.26-.3M-.56 .56A.56 .5 0 0 1 .56 .56", markWidth: 0.17 },
  deal: { rings: [round([[0, -1.08], [1.08, 0], [0, 1.08], [-1.08, 0]], 0.2)], mark: "money", markWidth: 0.14 },
  campaign: { rings: [round([[-1, -0.12], [1, -0.92], [0.42, 0.92], [-0.12, 0.3]], 0.13)], mark: "M-.12 .3L.66-.6", markWidth: 0.1 },
  contact: { rings: [round([[-1, -0.82], [1, -0.82], [1, 0.5], [0.02, 0.5, 0.05], [-0.52, 0.98, 0.08], [-0.5, 0.5, 0.05], [-1, 0.5]], 0.34)], mark: "M-.52-.36H.52M-.52 .04H.16", markWidth: 0.16 },
  meeting: { rings: [round([[-0.92, -0.78], [-0.56, -0.78, 0], [-0.56, -1, 0.06], [-0.32, -1, 0.06], [-0.32, -0.78, 0], [0.32, -0.78, 0], [0.32, -1, 0.06], [0.56, -1, 0.06], [0.56, -0.78, 0], [0.92, -0.78], [0.92, 0.92], [-0.92, 0.92]], 0.2)], mark: "M-.9-.34H.9M-.42 .06V.07M0 .06V.07M.42 .06V.07M-.42 .48V.49M0 .48V.49", markWidth: 0.18 },
  todo: { rings: [arc(0, 0, 1)], mark: "tick", markWidth: 0.24 },
  decision: { rings: [hexagon], mark: "M0 .58V.12L-.42-.32M0 .12L.42-.32M-.42-.02V-.36H-.1M.42-.02V-.36H.1", markWidth: 0.15 },
  lesson: { rings: [round([[-0.72, -1], [0.72, -1], [0.72, 1, 0.1], [0, 0.52, 0.12], [-0.72, 1, 0.1]], 0.2)], mark: "M0-.62V-.06M0 .22V.23", markWidth: 0.22 },
  doc: { rings: [round([[-0.76, -1], [0.3, -1, 0.06], [0.78, -0.5, 0.06], [0.78, 1], [-0.76, 1]], 0.12)], mark: "M-.42-.42H.12M-.42-.06H.44M-.42 .28H.44M-.42 .62H.1", markWidth: 0.11 },
  routine: { rings: [arc(0, 0, 1)], mark: "M0-.52V.06L.4 .3M-.74 0A.74 .74 0 1 0 .74 0A.74 .74 0 1 0-.74 0", markWidth: 0.13 },
  agent: { rings: [round([[-0.92, -0.56], [-0.12, -0.56, 0], [-0.12, -0.98, 0.07], [0.12, -0.98, 0.07], [0.12, -0.56, 0], [0.92, -0.56], [0.92, 0.9], [-0.92, 0.9]], 0.3)], mark: "M-.62-.28H.62V.58H-.62ZM0-.3V-.66M-.24 .06V.2M.24 .06V.2", markWidth: 0.16 },
  skill: { rings: [cog(7)], mark: "M-.3 0A.3 .3 0 1 0 .3 0A.3 .3 0 1 0-.3 0", markWidth: 0.16 },
};
/** The mark of a dot, which in some kinds says its state. */
export const MARKS: Record<string, string> = {
  tick: "M-.44 .02L-.12 .34L.46-.32",
  late: "M0-.5V.1M0 .44V.45",
  open: "",
  won: "M-.4 .02L-.12 .3L.42-.28",
  lost: "M-.28-.28L.28 .28M.28-.28L-.28 .28",
};
const svg = (rings: Ring[]) => rings.map((r) => `M${r.map(([x, y]) => `${+x.toFixed(3)} ${+y.toFixed(3)}`).join("L")}Z`).join("");
export const OUTLINE = Object.fromEntries(Object.entries(SHAPES).map(([k, s]) => [k, svg(s.rings)])) as Record<Kind, string>;
