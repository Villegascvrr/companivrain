import type { Node } from "./data";
import { type Kind, kindOf, KINDS, MARKS, PAINT, SHAPES } from "./kinds";

// What there is to paint at one moment, in pixels. view.ts works it out once, and one of two painters puts it on the page:
// gl.ts with the graphics card, or flat.ts with the 2D canvas, for the first moment and for a machine without one.
export const LINE = 12, ARROW = 8;
export type Frame = {
  w: number;
  h: number;
  nodes: Node[];
  x: Float32Array;
  y: Float32Array;
  /** 0 is by the eye and 1 is as far as one can see */
  z: Float32Array;
  r: Float32Array;
  /** 0 is not there, and in between it goes into the ground, as things do in the mist */
  seen: Float32Array;
  /** how soft its edge is, as a part of its radius: what is far is out of focus */
  soft: Float32Array;
  tint: Float32Array;
  form: Uint8Array;
  /** the dots, from the furthest to the nearest */
  order: Uint32Array;
  /** x y of each end, then width, colour (3), opacity, stroke, gap, flow */
  lines: Float32Array;
  lineCount: number;
  /** x y angle size colour (3) opacity */
  arrows: Float32Array;
  arrowCount: number;
};
export type Painter = { paint(f: Frame): void; size(w: number, h: number, dpr: number): void; dispose(): void };

const known = new Map<string, [number, number, number]>();
export const rgb = (hex: string): [number, number, number] => {
  let c = known.get(hex);
  if (!c) known.set(hex, (c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));
  return c;
};
export const mix = (a: string, b: string, t: number) => `#${rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t).toString(16).padStart(2, "0")).join("")}`;

// ---------- Forms ----------

/** Nearly all are round. A page is a page, and what is late has a ring, so that it is seen without its colour. */
export const DOT = 0, PAGE = 1, HOLLOW = 2, RINGED = 3;
/** The public page has fewer colours than the app, and nothing in red. */
export type Tone = { late: string; of?: Partial<Record<Kind, string>>; /** kinds that are drawn as a page */ pages: Kind[]; /** one colour for every line */ line?: string; /** what is behind, for the mist */ ground?: string };
export const APP: Tone = { late: PAINT.late, pages: ["doc"] };
export const SITE: Tone = {
  late: "#2b2b31", line: "#71828b", pages: ["doc", "decision", "lesson"],
  of: { company: "#1f6472", deal: "#2b2b31", campaign: "#5b9aa7", person: "#84b7c2", contact: "#b7c0c6", meeting: "#b7c0c6", todo: "#a3aab1", decision: "#ffffff", lesson: "#ffffff", routine: "#a3adb4", agent: "#a3adb4", skill: "#a3adb4" },
};
/** the light that goes along a line */
export const GLOW = "#2f8a9b";
export const formOf = (n: Node, tone: Tone) => (tone.pages.includes(n.kind) ? PAGE : n.kind === "todo" && n.state === "late" ? (tone.of ? HOLLOW : RINGED) : DOT);
export const colorOf = (n: Node, tone: Tone): string => {
  const ground = tone.ground ?? PAINT.ground;
  const own = tone.of?.[n.kind] ?? kindOf(n.kind).color;
  if (n.kind === "deal") return n.state === "open" ? own : n.state === "won" ? mix(own, "#0a1420", 0.45) : mix(own, ground, 0.62);
  if (n.kind === "todo") return n.state === "late" ? tone.late : n.state === "done" ? mix(own, ground, 0.5) : own;
  if (tone.pages.includes(n.kind)) return n.state === "old" ? "#f2f3f5" : own;
  return n.state === "old" ? mix(own, ground, 0.55) : own;
};
export const pale = (k: Kind) => k === "doc" || k === "contact";

// ---------- The marks on the dots, for who comes close and for the legend ----------

const NAMES = new Set([...KINDS.map((k) => k.id as string), ...Object.keys(MARKS)]);
export const markOf = (n: Node): string => {
  const m = n.kind === "todo" ? (n.state === "done" ? "tick" : n.state === "late" ? "late" : "open") : n.kind === "deal" ? (n.state === "won" || n.state === "lost" ? n.state : "money") : n.kind;
  return m === "money" || NAMES.has(m) ? m : n.kind;
};
/** Draws a mark in a box from -1 to 1. */
export function drawMark(c: CanvasRenderingContext2D, name: string, sign: string) {
  c.lineCap = "round";
  c.lineJoin = "round";
  if (name === "money") {
    c.font = `600 1.25px "Geist Variable", sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    return c.fillText(sign, 0, 0.09);
  }
  if (name === "open") return c.beginPath(), c.arc(0, 0, 0.42, 0, 7), c.fill();
  const shape = SHAPES[name as Kind], path = MARKS[name] ?? shape?.mark;
  if (!path) return;
  c.lineWidth = MARKS[name] ? 0.24 : shape.markWidth ?? 0.14;
  c.stroke(new Path2D(path));
}
export const signOf = (currency = "EUR") => ({ EUR: "€", USD: "$", GBP: "£", JPY: "¥", CNY: "¥", INR: "₹" })[currency] ?? currency.slice(0, 1);
