import { type Graph, type Node, other } from "./data";
import { flatPainter } from "./flat";
import { APP, ARROW, colorOf, drawMark, formOf, type Frame, GLOW, LINE, markOf, PAGE, type Painter, pale, rgb, type Tone } from "./frame";
import { PAINT } from "./kinds";
import { type Layout, layout, sizeOf } from "./layout";
import { bondOf, type Relation, relationOf, wordOf } from "./relations";

export type Look = {
  /** 0 is not there, 1 is fully there */
  a: number;
  color?: string;
  /** times its usual size */
  r?: number;
  label?: string | boolean;
  /** a second line under the label */
  under?: string;
  /** the most pixels that its words take */
  wide?: number;
  /** a fixed place on the page, in units of the picture (0,0 is the middle, 1 is the radius) */
  at?: [number, number];
  ring?: boolean;
};
/** pixels at each side of the canvas: left, top, right, bottom */
export type Sides = [number, number, number, number];
export type Camera = {
  /** where the middle of what it looks at goes, as a part of the canvas */
  x: number;
  y: number;
  /** 1 fits the whole graph in the canvas. More than 1 goes in */
  zoom: number;
  /** the dot it looks at, or a place, or the middle of everything */
  focus?: string;
  target?: [number, number, number];
  /** turns per minute */
  spin?: number;
  /** how high the eye is, in radians: 0 is level with the graph and 1.5 is right above */
  tilt?: number;
  /** opacity of the lines */
  lines?: number;
  /** what the words of the page keep for themselves. Nothing of the graph is ever drawn there, not even the end of a line */
  keep?: Sides;
  /** seen from right above and with no depth */
  flat?: boolean;
};
/** words on the picture, at parts of the canvas, with a line over them */
export type Mark = { x: number; y: number; text: string; small?: string; long?: number };
export type Scene = { camera: Camera; look: (n: Node, i: number) => Look; marks?: Mark[]; /** the relations that are not drawn */ without?: Set<Relation>; /** lines that are lit, as places in the list of the graph */ way?: number[] };
type Pulse = { from: number | [number, number]; to: number; start: number; long: number; color: string; back: boolean; /** it goes along a line that is there */ along?: boolean };
export type Options = {
  /** no movement that nobody asked for */
  calm?: boolean;
  /** the wheel and two fingers go in and out */
  hands?: boolean;
  /** the dots come out of the middle */
  intro?: boolean;
  tone?: Tone;
  currency?: string;
  /** seconds that it goes on moving when nobody touches it. A public page never comes to rest while it is seen */
  rest?: number;
  /** lights go along the lines now and then, as if a call had come in, and the picture follows the pointer a little */
  alive?: boolean;
  /** the marks of each kind on the dots that are close */
  marks?: boolean;
  /** the most names at a time */
  names?: number;
};

const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
const TILT: [number, number] = [-1.3, 1.5];
const FONT = `"Geist Variable", sans-serif`;
const HIGH = 0.3;
/** how far, in pixels, the dots notice the pointer */
const NEAR = 170;

/** Shows the graph and moves it. Everything that changes eases from where it was, so a scene can be cut at any moment. */
export class GraphView {
  readonly plan: Layout;
  /** its colours, with those of the page that it is on */
  private look: Tone;
  private base: HTMLCanvasElement;
  private over: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private painter: Painter;
  /** true when the graphics card paints */
  solid = false;
  /** true when the machine has no WebGL at all */
  bare = false;
  private f: Frame;
  private w = 1;
  private h = 1;
  private fine = 1;
  private slow = 0;
  /** milliseconds from one picture to the next, and how many in a row */
  private gap = 16;
  private row = 0;
  private looks: Look[];
  private alpha: Float32Array;
  private grow: Float32Array;
  private tint: Float32Array;
  private pin: Float32Array;
  private place: Float32Array;
  private size: Float32Array;
  private wait: Float32Array;
  /** the names on the picture. They come and go little by little, and one that is there stays while it can */
  private shown = new Map<number, { text: string; font: string; size: number; wide: number; side: number; under?: string; color: number; a: number }>();
  private fading = false;
  private few: boolean[];
  /** how much the light that came to a dot is still there */
  private glow: Float32Array;
  /** seconds of movement at rest. It stops when nothing has to move */
  private clock = 0;
  private life = 0;
  private laid = false;
  private lastFit?: [Iterable<string> | undefined, number, number];
  private ptr = { x: 0, y: 0, px: 0, py: 0, on: 0, to: 0, leanX: 0, leanY: 0, toX: 0, toY: 0 };
  private nextLight = 1.6;
  private lights = 0;
  private cam = { x: 0.5, y: 0.5, zoom: 0.8, tx: 0, ty: 0, tz: 0, yaw: 0.4, tilt: HIGH, lines: 0, flat: 0, spin: 0 };
  private keep: Sides = [0, 0, 0, 0];
  private clip = "";
  private scene: Scene;
  private marks: Mark[] = [];
  private marked = 0;
  private pulses: Pulse[] = [];
  private raf = 0;
  private last = 0;
  private birth = -1;
  private whirl = { yaw: 0, tilt: 0 };
  private fingers = new Map<number, { x: number; y: number }>();
  private drag: { node: number; x: number; y: number; moved: boolean; slide: boolean } | null = null;
  /** where each line that is lit was drawn, for its word */
  private drawn = new Map<number, number>();
  hover = -1;
  pinned = -1;
  onHover?: (n: Node | null, x: number, y: number) => void;
  onPick?: (n: Node | null, e: PointerEvent) => void;
  /** a double click on a dot */
  onOpen?: (n: Node) => void;
  fontSize = 13;
  /** pixels at each side that something else covers */
  inset = { left: 0, top: 0, right: 0, bottom: 0 };
  /** what was measured, for the tests of speed */
  stats = { frames: 0, work: 0 };
  private until = 0;
  private touched = 0;
  private picked = { i: -1, at: 0, x: 0, y: 0 };
  private visible = true;
  private watch: IntersectionObserver;
  private sized: ResizeObserver;

  constructor(private host: HTMLElement, readonly g: Graph, scene: Scene, private options: Options = {}) {
    const n = g.nodes.length;
    this.plan = layout(g);
    const paper = getComputedStyle(host).getPropertyValue("--paper").trim();
    this.look = { ...(options.tone ?? APP), ground: /^#[0-9a-f]{6}$/i.test(paper) ? paper : PAINT.ground };
    this.base = this.canvas();
    this.over = this.canvas();
    this.c = this.over.getContext("2d")!;
    this.painter = flatPainter(this.base, this.look.ground!);
    const many = (k: number) => new Float32Array(n * k);
    this.alpha = many(1);
    this.grow = many(1).fill(1);
    this.pin = many(1);
    this.place = many(2);
    this.tint = many(3);
    this.size = Float32Array.from(g.nodes, sizeOf);
    this.glow = many(1);
    // The middle is there first, and what is far comes later.
    const { p, reach } = this.plan;
    this.wait = Float32Array.from(g.nodes, (_, i) => (Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) / reach) * 0.5 + (((i * 37) % 100) / 100) * 0.45);
    g.nodes.forEach((x, i) => this.tint.set(rgb(this.paint(x)), i * 3));
    this.f = {
      w: 1, h: 1, nodes: g.nodes, x: many(1), y: many(1), z: many(1), r: many(1), seen: many(1), soft: many(1), tint: this.tint, form: Uint8Array.from(g.nodes, (x) => formOf(x, this.tone)), order: new Uint32Array(0),
      lines: new Float32Array(g.links.length * LINE), lineCount: 0, arrows: new Float32Array(g.links.length * ARROW), arrowCount: 0,
    };
    // One colour for every line needs fewer of them: of what goes from one place to another, a few for each dot.
    const far = new Uint16Array(n), most = 4;
    this.few = g.links.map((l) => {
      const a = g.nodes[l.a], b = g.nodes[l.b];
      if (g.index.get(a.home ?? "") === l.b || g.index.get(b.home ?? "") === l.a || (a.home && a.home === b.home)) return true;
      return far[l.a]++ < most && far[l.b]++ < most;
    });
    this.scene = scene;
    this.looks = g.nodes.map(scene.look);
    this.keep = [...(scene.camera.keep ?? [0, 0, 0, 0])];
    if (!options.intro) this.plan.work(), (this.laid = true), this.settle();
    this.measure();
    this.touched = performance.now();
    host.addEventListener("pointerdown", this.down);
    host.addEventListener("pointermove", this.move);
    host.addEventListener("pointerup", this.up);
    host.addEventListener("pointercancel", this.cancel);
    host.addEventListener("pointerleave", this.leave);
    // the page goes up or down and the pointer is still: it is not on the same dot any more
    addEventListener("scroll", this.leave, { passive: true });
    if (options.alive && !options.calm) addEventListener("pointermove", this.follow, { passive: true });
    if (options.hands) host.addEventListener("wheel", this.wheel, { passive: false });
    this.sized = new ResizeObserver(() => (this.measure(), this.wake()));
    this.sized.observe(host);
    // Out of the page it does nothing.
    this.watch = new IntersectionObserver(([e]) => ((this.visible = e.isIntersecting), this.visible && this.wake()));
    this.watch.observe(host);
    // the names are written again when the letters of the page are here
    void document.fonts?.ready.then(() => this.raf !== -1 && this.wake(100));
    this.frame(performance.now());
  }
  private canvas() {
    const c = document.createElement("canvas");
    Object.assign(c.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block", pointerEvents: "none", clipPath: this.clip });
    c.setAttribute("aria-hidden", "true");
    return this.host.appendChild(c);
  }
  private get tone() {
    return this.look;
  }
  private paint(n: Node) {
    return colorOf(n, this.tone);
  }

  /** Changes to the graphics card when it is ready. Until then, and where there is none, the 2D canvas does it. */
  async solids(load: () => Promise<typeof import("./gl")>) {
    const { glPainter } = await load();
    if (!this.host.isConnected || this.solid) return;
    const canvas = this.canvas(), made = glPainter(canvas, this.look.ground!, () => this.flatAgain());
    if (!made) {
      canvas.remove();
      const test = document.createElement("canvas").getContext("webgl2");
      this.bare = !test;
      return test?.getExtension("WEBGL_lose_context")?.loseContext();
    }
    this.swap(canvas, made);
    this.solid = true;
  }
  private swap(canvas: HTMLCanvasElement, painter: Painter) {
    const old = this.base;
    this.host.insertBefore(canvas, this.over);
    this.painter.dispose();
    this.painter = painter;
    this.base = canvas;
    this.fine = 1;
    this.slow = 0;
    painter.size(this.w, this.h, this.dpr());
    painter.paint(this.f);
    old.remove();
    this.wake();
  }
  private flatAgain() {
    if (!this.solid) return;
    this.solid = false;
    const canvas = this.canvas();
    this.swap(canvas, flatPainter(canvas, this.look.ground!));
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.raf = -1;
    this.sized.disconnect();
    this.watch.disconnect();
    this.painter.dispose();
    this.host.removeEventListener("pointerdown", this.down);
    this.host.removeEventListener("pointermove", this.move);
    this.host.removeEventListener("pointerup", this.up);
    this.host.removeEventListener("pointercancel", this.cancel);
    this.host.removeEventListener("pointerleave", this.leave);
    removeEventListener("scroll", this.leave);
    removeEventListener("pointermove", this.follow);
    this.host.removeEventListener("wheel", this.wheel);
    this.base.remove();
    this.over.remove();
  }

  /** draws for a moment more. When nothing changes it stops, and uses nothing */
  wake(ms = 200) {
    this.until = Math.max(this.until, performance.now() + ms);
    if (!this.raf && this.visible) (this.last = performance.now()), (this.raf = requestAnimationFrame(this.frame));
  }
  /** somebody is here, so it can go on turning */
  touch() {
    this.touched = performance.now();
    this.wake();
  }
  /** moves the camera so that these dots, or all the ones that are there, are inside the part that nothing covers */
  fit(ids?: Iterable<string>, most = 7, more = 1) {
    const { w, h, inset, cam } = this, { camera } = this.scene;
    this.lastFit = [ids && [...ids], most, more];
    ids = this.lastFit[0];
    let which = ids ? [...ids].map((id) => this.g.index.get(id) ?? -1).filter((i) => i >= 0) : this.g.nodes.map((_, i) => i).filter((i) => this.looks[i].a > 0);
    if (!which.length) return;
    // Of everything, the few loose threads that go furthest can go out of the picture.
    if (!ids && which.length > 60) which = which.map((i) => [i, Math.hypot(...this.world(i))]).sort((a, b) => a[1] - b[1]).slice(0, Math.ceil(which.length * 0.96)).map(([i]) => i);
    const at = which.map((i) => this.world(i)), low = [0, 1, 2].map((k) => at.reduce((m, p) => Math.min(m, p[k]), Infinity)), high = [0, 1, 2].map((k) => at.reduce((m, p) => Math.max(m, p[k]), -Infinity));
    const target = [0, 1, 2].map((k) => (low[k] + high[k]) / 2) as [number, number, number];
    const wide = Math.max(60, w - inset.left - inset.right), tall = Math.max(60, h - inset.top - inset.bottom);
    const tilt = camera.flat ? Math.PI / 2 : camera.tilt ?? cam.tilt, cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    let zoom = most, box = [0, 0, 0, 0];
    // The eye comes closer when it goes in, so the right amount is looked for.
    for (let step = 0; step < 40; step++) {
      const far = this.eye(zoom), unit = this.unit(zoom);
      box = [Infinity, -Infinity, Infinity, -Infinity];
      let behind = false;
      at.forEach(([x0, y0, z0], q) => {
        const x = x0 - target[0], y = y0 - target[1], z = z0 - target[2], z1 = x * sy + z * cy, z2 = y * st + z1 * ct, p = camera.flat ? 1 : far / Math.max(1, far + z2), r = this.radius(which[q], p, zoom) + 8;
        if (!camera.flat && z2 < -far * 0.7) behind = true;
        const px = (x * cy - z * sy) * unit * p, py = (y * ct - z1 * st) * unit * p;
        box = [Math.min(box[0], px - r), Math.max(box[1], px + r), Math.min(box[2], py - r), Math.max(box[3], py + r)];
      });
      if (!behind && box[1] - box[0] <= (wide - 40) * more && box[3] - box[2] <= (tall - 40) * more) break;
      zoom *= 0.92;
    }
    Object.assign(camera, { focus: undefined, target, zoom, x: (inset.left + wide / 2 - (box[0] + box[1]) / 2) / w, y: (inset.top + tall / 2 - (box[2] + box[3]) / 2) / h });
    if (this.options.calm) this.settle();
    this.wake();
  }
  /** nearer or further, by the middle of what is seen or by a place of the canvas */
  zoom(by: number, at?: readonly [number, number]) {
    const { camera } = this.scene, was = camera.zoom, now = Math.max(0.35, Math.min(14, was * by)), k = now / was;
    if (at) (camera.x = (at[0] - (at[0] - camera.x * this.w) * k) / this.w), (camera.y = (at[1] - (at[1] - camera.y * this.h) * k) / this.h);
    camera.zoom = now;
    this.lastFit = undefined;
    if (this.options.calm) this.settle();
    this.touch();
  }
  turn(yaw: number, tilt = 0) {
    this.whirl.yaw += yaw;
    this.whirl.tilt += tilt;
    this.touch();
  }

  show(scene: Scene) {
    this.scene = scene;
    this.looks = this.g.nodes.map(scene.look);
    if (this.options.calm) this.settle();
    this.wake();
  }
  /** straight to where the scene ends */
  private settle() {
    const { camera } = this.scene, to = this.target(camera);
    Object.assign(this.cam, { x: camera.x, y: camera.y, zoom: camera.zoom, lines: camera.lines ?? 1, flat: camera.flat ? 1 : 0, tilt: camera.tilt ?? this.cam.tilt, tx: to[0], ty: to[1], tz: to[2] });
    this.keep = [...(camera.keep ?? [0, 0, 0, 0])];
    this.looks.forEach((l, i) => {
      this.alpha[i] = l.a;
      this.grow[i] = l.r ?? 1;
      this.pin[i] = l.at ? 1 : 0;
      if (l.at) this.place.set(l.at, i * 2);
      this.tint.set(rgb(l.color ?? this.paint(this.g.nodes[i])), i * 3);
    });
    this.birth = -1e9;
  }
  /** a signal along a curve, from a dot or from a point of the canvas (parts of its size) */
  send(from: string | [number, number], to: string, color: string, wait = 0, back = false) {
    const j = this.g.index.get(to), i = typeof from === "string" ? this.g.index.get(from) : from;
    if (j === undefined || i === undefined || this.options.calm) return;
    this.pulses.push({ from: i, to: j, start: performance.now() + wait, long: 850, color, back });
    this.wake();
  }
  /** shows what one dot touches, as if the pointer were on it. A list next to the picture uses it */
  point(id?: string) {
    this.hover = (id && this.g.index.get(id)) || (id && this.g.nodes[0]?.id === id ? 0 : -1);
    this.wake(300);
  }
  quiet() {
    this.pulses = [];
  }
  /** where a dot is now, in pixels of the canvas */
  where(id: string): [number, number] | null {
    const i = this.g.index.get(id);
    return i === undefined ? null : [this.f.x[i], this.f.y[i]];
  }

  // ---------- Space ----------

  private unit(zoom: number) {
    return (Math.min(this.w, this.h * 1.25) / 2 / (this.plan.reach * 1.16)) * zoom;
  }
  /** how far the eye is. It comes nearer as it goes in, so that things pass by */
  private eye(zoom: number) {
    return (this.plan.reach * 1.8) / Math.max(1, zoom) ** 0.62;
  }
  /** Going in, the space opens more than the dots grow, so there is room between them and their names fit. */
  private radius(i: number, persp: number, zoom: number) {
    const page = this.w < 600 ? 0.62 : Math.max(0.78, Math.min(1.4, Math.min(this.w, this.h) / 800)), kind = this.g.nodes[i].kind, near = Math.min(kind === "company" ? 2.6 : kind === "contact" || kind === "todo" ? 1.7 : 2, persp ** 1.45);
    return this.size[i] * (this.f.form[i] === PAGE ? 1.22 : 1) * page * Math.max(0.8, Math.min(3, zoom ** 0.52)) * near;
  }
  private world(i: number): [number, number, number] {
    const p = this.scene.camera.flat ? this.plan.flat() : this.plan.p;
    return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  }
  private target(camera: Camera): [number, number, number] {
    const i = camera.focus === undefined ? undefined : this.g.index.get(camera.focus);
    return i === undefined ? camera.target ?? [0, 0, 0] : this.world(i);
  }

  // ---------- Hands ----------

  private measure() {
    const box = this.host.getBoundingClientRect();
    if (!box.width || !box.height) return;
    this.w = box.width;
    this.h = box.height;
    this.sizes();
  }
  private dpr() {
    return Math.max(1, Math.min(2, devicePixelRatio || 1) * this.fine);
  }
  private sizes() {
    this.painter.size(this.w, this.h, this.dpr());
    const top = Math.min(2, devicePixelRatio || 1);
    this.over.width = Math.round(this.w * top);
    this.over.height = Math.round(this.h * top);
    this.c.setTransform(top, 0, 0, top, 0, 0);
  }
  private at(e: { clientX: number; clientY: number }) {
    const box = this.host.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top] as const;
  }
  private find(x: number, y: number, slack = 9) {
    let best = -1, near = slack + 4;
    for (let i = 0; i < this.g.nodes.length; i++) {
      if (this.f.seen[i] < 0.06 || this.looks[i].a < 0.06) continue;
      const d = Math.hypot(this.f.x[i] - x, this.f.y[i] - y) - this.f.r[i];
      // between two that are under the pointer, the one in front
      const score = Math.max(d, 0) + this.f.z[i] * 3 - (this.looks[i].a > 0.5 ? 1 : 0);
      if (d < slack && score < near) (near = score), (best = i);
    }
    return best;
  }
  private down = (e: PointerEvent) => {
    const [x, y] = this.at(e);
    this.fingers.set(e.pointerId, { x, y });
    this.touch();
    if (this.fingers.size > 1) return void (this.drag && (this.drag.moved = true));
    this.drag = { node: this.find(x, y, e.pointerType === "touch" ? 18 : 9), x, y, moved: false, slide: e.shiftKey || e.button === 2 };
    this.whirl.yaw = this.whirl.tilt = 0;
  };
  private move = (e: PointerEvent) => {
    const [x, y] = this.at(e), d = this.drag, finger = this.fingers.get(e.pointerId);
    if (finger && this.fingers.size === 2 && this.options.hands) {
      const [a, b] = [...this.fingers.values()], before = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      (finger.x = x), (finger.y = y);
      const after = Math.hypot(a.x - b.x, a.y - b.y), nx = (a.x + b.x) / 2, ny = (a.y + b.y) / 2, { camera } = this.scene;
      this.zoom(after / Math.max(1, before), [nx, ny]);
      (camera.x += (nx - mx) / this.w), (camera.y += (ny - my) / this.h);
      return;
    }
    if (finger && d) {
      const dx = x - finger.x, dy = y - finger.y;
      if (!d.moved && Math.hypot(x - d.x, y - d.y) < (e.pointerType === "touch" ? 8 : 4)) return;
      if (!d.moved) (d.moved = true), (this.lastFit = undefined), this.host.setPointerCapture(e.pointerId), this.leave();
      (finger.x = x), (finger.y = y);
      const { camera } = this.scene;
      if (d.slide || camera.flat) (camera.x += dx / this.w), (camera.y += dy / this.h), (this.cam.x += dx / this.w), (this.cam.y += dy / this.h);
      else {
        // It follows the hand, and goes on a little when it is let go.
        this.cam.yaw += dx * 0.0058;
        this.whirl.yaw = dx * 0.0058;
        if (e.pointerType !== "touch" || this.options.hands) camera.tilt = this.cam.tilt = Math.max(TILT[0], Math.min(TILT[1], (camera.tilt ?? this.cam.tilt) + dy * 0.0042));
      }
      return this.touch();
    }
    if (e.pointerType === "touch") return;
    const on = this.find(x, y);
    if (on !== this.hover) (this.hover = on), this.wake(300);
    this.host.style.cursor = on >= 0 ? "pointer" : "grab";
    this.onHover?.(on >= 0 ? this.g.nodes[on] : null, x, y);
  };
  /** The pointer anywhere on the page: the dots near it notice, and the picture leans a little to its side. */
  private follow = (e: PointerEvent) => {
    if (e.pointerType === "touch" || !this.visible) return;
    const [x, y] = this.at(e), { ptr } = this;
    if (!ptr.to) (ptr.x = x), (ptr.y = y);
    Object.assign(ptr, { px: x, py: y, to: x > 0 && y > 0 && x < this.w && y < this.h ? 1 : 0, toX: (x / this.w - 0.5) * 0.2, toY: (y / this.h - 0.5) * -0.13 });
  };
  private leave = () => {
    if (this.hover >= 0) this.wake(300);
    this.hover = -1;
    this.onHover?.(null, 0, 0);
  };
  private cancel = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId);
    this.drag = null;
  };
  private up = (e: PointerEvent) => {
    const had = this.fingers.delete(e.pointerId), d = this.drag;
    if (!had || !d || this.fingers.size) return;
    this.drag = null;
    this.touch();
    if (d.moved) return;
    // The second click opens the same dot, even if the picture has moved under the pointer.
    const now = performance.now(), before = this.picked;
    if (this.onOpen && before.i >= 0 && now - before.at < 380 && Math.hypot(d.x - before.x, d.y - before.y) < 8) return this.onOpen(this.g.nodes[before.i]);
    this.picked = { i: d.node, at: now, x: d.x, y: d.y };
    this.onPick?.(d.node >= 0 ? this.g.nodes[d.node] : null, e);
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0015)), this.at(e));
  };

  // ---------- One moment ----------

  private frame = (now: number) => {
    if (this.raf === -1) return;
    this.raf = 0;
    const began = performance.now();
    if (this.last && now - this.last < 250) (this.gap = this.gap * 0.94 + (now - this.last) * 0.06), this.row++;
    else (this.gap = 16), (this.row = 0);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000) || 0.016);
    this.last = now;
    if (this.birth === -1) this.birth = now;
    // The web goes on finding its place while it is already on the page.
    if (!this.laid && !this.plan.work(5)) (this.laid = true), this.lastFit && this.fit(...this.lastFit);
    const age = (now - this.birth) / 1000, still = this.step(now, dt);
    if (this.options.alive && !this.options.calm && age > 1.2) this.light(now, dt);
    this.project(age);
    this.f.w = this.w;
    this.f.h = this.h;
    this.painter.paint(this.f);
    this.write(now);
    const took = performance.now() - began;
    this.stats.frames++;
    this.stats.work += took;
    // A slow machine gets fewer points before it gets fewer pictures, and then no solids. What the graphics card takes does
    // not show in the time of the script, so the time between two pictures counts too.
    this.slow = this.slow * 0.9 + took * 0.1;
    if (this.row > 40 && (this.slow > 15 || this.gap > 26)) {
      this.row = this.slow = 0;
      this.gap = 16;
      if (this.dpr() > 1) (this.fine *= 0.75), this.painter.size(this.w, this.h, this.dpr()), this.painter.paint(this.f);
      else if (this.solid) this.flatAgain();
    }
    const busy = !still || !this.laid || this.fading || age < 2.6 || now < this.until || this.pulses.length > 0 || !!this.drag;
    if (busy && this.visible) this.raf = requestAnimationFrame(this.frame);
  };

  /** Everything goes a little towards where the scene wants it. True when it has arrived. */
  private step(now: number, dt: number): boolean {
    const { g, cam } = this, { camera } = this.scene, n = g.nodes.length;
    const k = 1 - Math.exp(-dt * 3.2), quick = 1 - Math.exp(-dt * 6);
    let change = 0;
    const go = (key: keyof typeof cam, to: number, scale = 1) => {
      const d = (to - cam[key]) * k;
      cam[key] += d;
      change = Math.max(change, Math.abs(d) * scale);
    };
    const to = this.target(camera), size = 1 / this.plan.reach;
    go("x", camera.x), go("y", camera.y), go("lines", camera.lines ?? 1), go("flat", camera.flat ? 1 : 0);
    // in and out, as much for each step whatever the size
    const z = Math.log(camera.zoom / cam.zoom) * k;
    cam.zoom *= Math.exp(z);
    change = Math.max(change, Math.abs(z));
    go("tx", to[0], size), go("ty", to[1], size), go("tz", to[2], size);
    if (camera.tilt !== undefined) go("tilt", camera.tilt);
    // What the words need is theirs at once, and what they leave comes back little by little.
    const keep = camera.keep ?? [0, 0, 0, 0];
    this.keep = this.keep.map((was, i) => (keep[i] >= was || was - keep[i] < 0.5 ? keep[i] : was + (keep[i] - was) * k)) as Sides;
    if (this.keep.some((x, i) => x !== keep[i])) change = 1;
    const clip = this.keep.some((x) => x > 0) ? `inset(${[1, 2, 3, 0].map((i) => `${this.keep[i].toFixed(1)}px`).join(" ")})` : "";
    if (clip !== this.clip) this.base.style.clipPath = this.over.style.clipPath = this.clip = clip;
    // It turns slowly while somebody is here, and it comes to rest.
    const left = (this.options.rest ?? 8) - (now - this.touched) / 1000;
    const awake = this.options.calm ? 0 : ease(left / 2.5), spin = this.drag || this.hover >= 0 ? 0 : (camera.spin ?? 0.5) * awake;
    this.life += (awake * (this.hover >= 0 ? 0.25 : 1) - this.life) * k;
    if (this.life < 0.004) this.life = 0;
    this.clock += dt * this.life;
    const { ptr } = this, soon = 1 - Math.exp(-dt * 9);
    ptr.on += (ptr.to - ptr.on) * quick;
    ptr.x += (ptr.px - ptr.x) * soon;
    ptr.y += (ptr.py - ptr.y) * soon;
    ptr.leanX += (ptr.toX - ptr.leanX) * (1 - Math.exp(-dt * 2));
    ptr.leanY += (ptr.toY - ptr.leanY) * (1 - Math.exp(-dt * 2));
    cam.spin += (spin - cam.spin) * k;
    if (Math.abs(cam.spin) < 0.002) cam.spin = 0;
    const turn = (cam.spin * Math.PI * 2 * dt) / 60;
    cam.yaw += turn;
    if (!this.drag) (cam.yaw += this.whirl.yaw), (cam.tilt = Math.max(TILT[0], Math.min(TILT[1], cam.tilt + this.whirl.tilt)));
    if (this.whirl.tilt) camera.tilt = cam.tilt;
    const slower = Math.exp(-dt * 5);
    this.whirl.yaw *= slower;
    this.whirl.tilt *= slower;
    if (cam.spin || this.life || Math.abs(this.whirl.yaw) + Math.abs(this.whirl.tilt) > 1e-4) change = 1;

    for (let i = 0; i < n; i++) {
      const l = this.looks[i], a = (l.a - this.alpha[i]) * quick, r = ((l.r ?? 1) - this.grow[i]) * quick, p = ((l.at ? 1 : 0) - this.pin[i]) * k;
      this.alpha[i] += a;
      this.grow[i] += r;
      this.pin[i] += p;
      if (l.at) for (let j = 0; j < 2; j++) { const d = (l.at[j] - this.place[i * 2 + j]) * (this.pin[i] < 0.05 ? 1 : quick); (this.place[i * 2 + j] += d), (change = Math.max(change, Math.abs(d))); }
      const c = rgb(l.color ?? this.paint(g.nodes[i]));
      for (let j = 0; j < 3; j++) this.tint[i * 3 + j] += (c[j] - this.tint[i * 3 + j]) * quick;
      change = Math.max(change, Math.abs(a), Math.abs(r), Math.abs(p));
    }
    const marked = ((this.scene.marks ? 1 : 0) - this.marked) * k;
    this.marked += marked;
    return change < 4e-4 && Math.abs(marked) < 1e-3;
  }
  /** 1 inside, and 0 before it gets to where the words are */
  private inside(x: number, y: number, r: number) {
    const [l, t, rt, b] = this.keep;
    const side = (d: number, on: number, long = 34) => (on > 0 ? ease((d - r) / long) : 1);
    return side(x - l, l, this.options.alive ? Math.min(110, this.w * 0.09) : 34) * side(y - t, t) * side(this.w - rt - x, rt) * side(this.h - b - y, b, this.options.alive ? 90 : 34);
  }

  private project(age: number) {
    const { g, cam, f, w, h, plan, clock: t, ptr } = this, n = g.nodes.length, { p, reach } = plan, level = ease(cam.flat), deep = 1 - level, floor = level > 0 ? plan.flat() : p;
    // The camera breathes too: a little to the sides, up and down, in and out.
    const yaw = cam.yaw + (ptr.leanX + 0.05 * Math.sin(t * 0.31)) * deep, tilt = cam.tilt + (ptr.leanY + 0.06 * Math.sin(t * 0.23 + 1)) * deep, zoom = cam.zoom * (1 + 0.025 * Math.sin(t * 0.27) * deep);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), high = tilt + (Math.PI / 2 - tilt) * level, ct = Math.cos(high), st = Math.sin(high);
    const unit = this.unit(zoom), far = this.eye(zoom), ox = cam.x * w, oy = cam.y * h, half = Math.min(w, h * 1.25) / 2, wave = reach * 0.024 * (0.35 + 0.65 * deep);
    // going in, what it looks at is clear
    const order: number[] = [], clear = 0.62 / Math.max(1, zoom) ** 1.1, small = Math.max(0.8, half / 480);
    for (let i = 0; i < n; i++) {
      const a = i * 3, born = ease((age - this.wait[i]) / 1.1), out = 0.25 + 0.75 * ease((age - this.wait[i] * 0.8) / 1.5);
      const x0 = p[a] + (floor[a] - p[a]) * level, y0 = p[a + 1] + (floor[a + 1] - p[a + 1]) * level, z0 = p[a + 2] + (floor[a + 2] - p[a + 2]) * level;
      // Every dot floats: a slow wave that goes through all of them, a breath from the middle, and a bit of its own.
      const own = i * 2.39996, swell = 1 + 0.018 * Math.sin(t * 0.7 - Math.hypot(x0, y0, z0) * 0.014) * deep, k = 0.55 + (i % 7) * 0.13;
      const wx = Math.sin(t * 0.62 + y0 * 0.017 + z0 * 0.008) + 0.55 * Math.sin(t * k + own), wy = Math.sin(t * 0.53 + x0 * 0.015 + 2) + 0.55 * Math.cos(t * k * 0.9 + own), wz = Math.sin(t * 0.47 + y0 * 0.013 + 4);
      const x1 = (x0 * swell + wx * wave) * out - cam.tx, y1 = (y0 * swell + wy * wave * deep) * out - cam.ty, z1 = (z0 * swell + wz * wave) * out - cam.tz;
      const x = x1 * cy - z1 * sy, side = x1 * sy + z1 * cy, y = y1 * ct - side * st, z = y1 * st + side * ct;
      const persp = 1 + (far / Math.max(far * 0.16, far + z) - 1) * deep, q = this.pin[i];
      let px = ox + x * unit * persp, py = oy + y * unit * persp, r = this.radius(i, persp, zoom) * (1 - q) + this.size[i] * small * 1.1 * q;
      px += (ox + this.place[i * 2] * half - px) * q;
      py += (oy + this.place[i * 2 + 1] * half - py) * q;
      r *= this.grow[i] * (0.3 + 0.7 * born) * (this.alpha[i] < 0.02 ? 0 : Math.min(1, 0.35 + this.alpha[i] * 1.3)) * (1 + 0.22 * this.glow[i]);
      // What is far goes into the ground and out of focus, and what is too near lets see what is behind.
      const back = Math.max(0, Math.min(1, (z / reach + clear) / 1.75)) * deep * (1 - q), front = deep > 0.5 ? ease((z + far * 0.8) / (far * 0.16)) : 1;
      let seen = (1 - (this.tone.line ? 0.84 : 0.88) * back ** 0.8) * (front + (1 - front) * q);
      if (this.looks[i].ring || i === this.hover || i === this.pinned) seen = Math.max(seen, 0.95);
      if (ptr.on > 0.01) {
        const dx = ptr.x - px, dy = ptr.y - py, d = Math.hypot(dx, dy);
        if (d < NEAR) {
          const pull = (1 - d / NEAR) ** 2 * ptr.on * (1 - q) * (1 - back);
          px += dx * 0.13 * pull;
          py += dy * 0.13 * pull;
          r *= 1 + 0.3 * pull;
          seen = Math.min(1, seen + 0.45 * pull);
        }
      }
      const inside = this.inside(px, py, r);
      r *= 0.45 + 0.55 * inside; // it goes away small, and does not leave a stain by the words
      f.x[i] = px;
      f.y[i] = py;
      f.r[i] = r;
      f.z[i] = Math.max(0.0005, Math.min(0.9995, (z + far) / (reach * 2.6 + far))) * (1 - q) + 0.05 * q;
      f.soft[i] = Math.max(0, Math.min(0.85, (back - 0.52) * 1.7));
      f.seen[i] = Math.min(1, seen + 0.4 * this.glow[i]) * this.alpha[i] * inside * born;
      if (f.seen[i] > 0.015 && r > 0.2 && px > -r * 2 && py > -r * 2 && px < w + r * 2 && py < h + r * 2) order.push(i);
    }
    f.order = Uint32Array.from(order).sort((a, b) => f.z[b] - f.z[a]);
    this.strokes();
  }

  private strokes() {
    const { g, cam, f, w, h } = this, { without, way } = this.scene, now = performance.now(), plain = this.tone.line;
    const chosen = this.hover >= 0 ? this.hover : this.pinned, lit = new Set(way ?? (chosen >= 0 ? g.near[chosen] : []));
    f.lineCount = f.arrowCount = 0;
    // What is joined to nearly all says little with each of its lines. A customer is not of those.
    const thin = w < 600 ? 0.6 : 0.8, crowd = (i: number) => (g.nodes[i].kind === "company" ? 0 : g.nodes[i].degree);
    this.drawn.clear();
    if (this.hover >= 0 && this.hover !== this.pinned && !way) this.stepBack(this.hover);
    g.links.forEach((l, q) => {
      if (without?.has(l.kind)) return;
      const { a, b } = l, on = lit.has(q), r = relationOf(l.kind), bond = bondOf(l.kind);
      if (!on && (r.quiet || (plain && !this.few[q]))) return;
      if (f.seen[a] < 0.02 || f.seen[b] < 0.02) return;
      const x0 = f.x[a], y0 = f.y[a], x1 = f.x[b], y1 = f.y[b], long = Math.hypot(x1 - x0, y1 - y0);
      if (long < f.r[a] + f.r[b] || Math.max(x0, x1) < 0 || Math.max(y0, y1) < 0 || Math.min(x0, x1) > w || Math.min(y0, y1) > h) return;
      // Thin and quiet. The short ones that hold a customer together are a little stronger than the long ones.
      let v = Math.min(f.seen[a], f.seen[b]) * cam.lines * (on ? 1 : (plain ? 0.8 : this.few[q] ? 0.5 : 0.2) * (0.5 + 0.5 * Math.min(1, 90 / long)) * Math.min(1, (14 / Math.max(1, crowd(a), crowd(b))) ** 0.8)) * (lit.size && !on ? 0.4 : 1);
      if (on) v = Math.max(0.5, Math.min(1, v * 1.3)) * Math.min(1, cam.lines * 1.4);
      if (v < 0.02) return;
      const [cr, cg, cb] = rgb(on || !plain ? (on && plain ? PAINT.company : bond.color) : plain), o = f.lineCount++ * LINE, stroke = plain || !on ? undefined : bond.stroke, put = f.lines;
      if (on) this.drawn.set(q, o);
      put[o] = x0; put[o + 1] = y0; put[o + 2] = x1; put[o + 3] = y1;
      put[o + 4] = on ? (plain ? 1.3 : bond.width * 1.4) : plain ? thin : 0.55 + bond.width * 0.28; put[o + 5] = cr / 255; put[o + 6] = cg / 255; put[o + 7] = cb / 255; put[o + 8] = v;
      put[o + 9] = stroke ? stroke[0] : 0; put[o + 10] = stroke ? stroke[1] : 0; put[o + 11] = stroke && !this.options.calm ? (now * 0.018) % (stroke[0] + stroke[1]) : 0;
      if (r.arrow && on && !plain) {
        // the point stops at the edge of the dot
        const dx = (x1 - x0) / long, dy = (y1 - y0) / long, gap = f.r[b] + 3;
        f.arrows.set([x1 - dx * gap, y1 - dy * gap, Math.atan2(dy, dx), 10, cr / 255, cg / 255, cb / 255, v], f.arrowCount++ * ARROW);
      }
    });
  }
  /** Now and then a call or a message comes in: its dot lights up, and the light goes along real lines to who it was with and to what it changed. */
  private light(now: number, dt: number) {
    const { g, f, w, h } = this;
    for (let i = 0; i < this.glow.length; i++) if (this.glow[i]) this.glow[i] = this.glow[i] < 0.01 ? 0 : this.glow[i] * Math.exp(-dt * 1.9);
    this.nextLight -= dt * Math.min(1, this.cam.lines * 1.2);
    if (this.nextLight > 0 || this.hover >= 0 || this.scene.way) return;
    const seen = (i: number, least = 0.42) => f.seen[i] > least && f.x[i] > 0 && f.x[i] < w && f.y[i] > 0 && f.y[i] < h;
    const start = g.nodes.flatMap((n, i) => (n.kind === "contact" && seen(i) ? [i] : []));
    this.nextLight = 1.1 + ((this.lights * 37) % 10) / 14;
    if (!start.length) return;
    let here = start[(++this.lights * 7919) % start.length], at = now + 120;
    const been = new Set([here]);
    this.glow[here] = 1;
    for (let hop = 0; hop < 3; hop++) {
      const on = g.near[here].filter((q) => !relationOf(g.links[q].kind).quiet).map((q) => other(g.links[q], here)).filter((i) => !been.has(i) && seen(i, 0.25) && (hop || g.nodes[i].kind !== "doc") && g.nodes[i].kind !== "contact" && g.nodes[i].state !== "team");
      if (!on.length) break;
      const to = on[(this.lights * 31 + hop * 17) % on.length], long = 420 + Math.min(700, Math.hypot(f.x[to] - f.x[here], f.y[to] - f.y[here]) * 2.4);
      this.pulses.push({ from: here, to, start: at, long, color: GLOW, back: false, along: true });
      at += long * 0.93;
      been.add((here = to));
    }
  }
  /** What the dot under the pointer does not touch steps back. */
  private stepBack(on: number) {
    const mine = this.beside(on);
    for (let i = 0; i < this.g.nodes.length; i++) if (!mine.has(i)) this.f.seen[i] *= 0.34;
  }
  private beside(i: number) {
    const { without } = this.scene;
    return new Set([i, ...this.g.near[i].filter((q) => !without?.has(this.g.links[q].kind)).map((q) => other(this.g.links[q], i))]);
  }

  // ---------- Words ----------

  private write(now: number) {
    const { c, w, h, f, g } = this;
    c.clearRect(0, 0, w, h);
    const chosen = this.hover >= 0 ? this.hover : this.pinned;
    for (let i = 0; i < g.nodes.length; i++) {
      if (!(this.looks[i].ring || i === chosen) || f.seen[i] < 0.05) continue;
      c.globalAlpha = Math.min(1, f.seen[i] * 1.3);
      c.lineWidth = i === chosen ? 2 : 1.4;
      c.strokeStyle = PAINT.ink;
      c.beginPath();
      c.arc(f.x[i], f.y[i], f.r[i] + 4.5, 0, 6.2832);
      c.stroke();
    }

    this.pulses = this.pulses.filter((p) => now < p.start + p.long + 400);
    // where a light has just been: a soft ring that opens
    for (let i = 0; i < g.nodes.length; i++) {
      const v = this.glow[i];
      if (v < 0.03 || f.seen[i] < 0.1) continue;
      const r = f.r[i] + 5 + (1 - v) * 16;
      c.globalAlpha = v * v * 0.5 * Math.min(1, f.seen[i] * 1.6);
      c.lineWidth = 1.2;
      c.strokeStyle = GLOW;
      c.beginPath();
      c.arc(f.x[i], f.y[i], r, 0, 6.2832);
      c.stroke();
    }
    for (const p of this.pulses) {
      const t = (now - p.start) / p.long;
      if (t < 0) continue;
      const x0 = typeof p.from === "number" ? f.x[p.from] : p.from[0] * w, y0 = typeof p.from === "number" ? f.y[p.from] : p.from[1] * h;
      const x2 = f.x[p.to], y2 = f.y[p.to], bend = p.along ? 0 : (p.to % 2 ? 1 : -1) * 0.16;
      const x1 = (x0 + x2) / 2 - (y2 - y0) * bend, y1 = (y0 + y2) / 2 + (x2 - x0) * bend;
      const point = (q: number): [number, number] => [(1 - q) ** 2 * x0 + 2 * (1 - q) * q * x1 + q * q * x2, (1 - q) ** 2 * y0 + 2 * (1 - q) * q * y1 + q * q * y2];
      const head = ease(Math.min(1, t)), tail = ease(Math.max(0, t - 0.32) / 1.05), much = p.along ? Math.min(1, (typeof p.from === "number" ? Math.min(f.seen[p.from], f.seen[p.to]) : 1) * 1.7) : 1;
      if (p.along && t >= 1 && !(this.glow[p.to] > 0.9) && t < 1.2) this.glow[p.to] = Math.max(this.glow[p.to], 1 - (t - 1) * 2);
      // a tail that goes from nothing to the light
      c.strokeStyle = p.color;
      c.lineCap = "round";
      const steps = 7, strong = Math.max(0, Math.min(1, 1.5 - t)) * much;
      for (let q = 0; q < steps; q++) {
        c.globalAlpha = strong * ((q + 1) / steps) ** 1.6 * 0.9;
        c.lineWidth = 0.8 + ((q + 1) / steps) * 1.3;
        c.beginPath();
        const a = tail + ((head - tail) * q) / steps, b = tail + ((head - tail) * (q + 1)) / steps;
        c.moveTo(...point(p.back ? 1 - a : a));
        c.lineTo(...point(p.back ? 1 - b : b));
        c.stroke();
      }
      if (t < 1) {
        const [x, y] = point(p.back ? 1 - head : head), r = p.along ? 11 : 15, glow = c.createRadialGradient(x, y, 0, x, y, r), [cr, cg, cb] = rgb(p.color);
        [[0, 0.75], [0.3, 0.32], [1, 0]].forEach(([at, a]) => glow.addColorStop(at, `rgba(${cr},${cg},${cb},${a})`));
        c.globalAlpha = much;
        c.fillStyle = glow;
        c.beginPath();
        c.arc(x, y, r, 0, 6.2832);
        c.fill();
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(x, y, p.along ? 1.9 : 2.8, 0, 6.2832);
        c.fill();
      }
    }
    // Who comes close sees on each dot what it is.
    if (this.options.marks)
      for (const i of f.order) {
        const r = f.r[i], a = ease((r - 12.5) / 3) * f.seen[i];
        if (a < 0.05 || f.form[i] === PAGE || this.pin[i] > 0.5) continue;
        c.save();
        c.globalAlpha = a;
        c.fillStyle = c.strokeStyle = pale(g.nodes[i].kind) ? "#4a5966" : "#ffffff";
        c.translate(f.x[i], f.y[i]);
        c.scale(r * 0.66, r * 0.66);
        drawMark(c, markOf(g.nodes[i]), this.options.currency ?? "€");
        c.restore();
      }
    if (this.scene.marks) this.marks = this.scene.marks;
    if (this.marked > 0.02)
      for (const m of this.marks) {
        const x = m.x * w, y = m.y * h;
        c.globalAlpha = this.marked * 0.5;
        c.fillStyle = PAINT.slate;
        if (m.long) c.fillRect(x, y - 14, m.long * w, 1);
        c.globalAlpha = this.marked;
        c.textBaseline = "middle";
        c.fillStyle = PAINT.ink;
        c.font = `600 ${this.fontSize + 2}px ${FONT}`;
        c.fillText(m.text, x, y + 2);
        const after = m.long && m.long > 0.5 ? c.measureText(m.text).width + 10 : 0;
        if (m.small) (c.fillStyle = PAINT.soft), (c.font = `400 ${this.fontSize}px ${FONT}`), c.fillText(m.small, x + after, y + (after ? 2 : 21));
      }
    this.names(chosen);
    c.globalAlpha = 1;
  }

  private names(chosen: number) {
    const { c, g, f, w, h, keep, inset } = this, taken: [number, number, number, number][] = [], { way } = this.scene;
    const mine = way ? new Set(way.flatMap((q) => [g.links[q].a, g.links[q].b])) : chosen >= 0 ? this.beside(chosen) : null;
    // Nothing is written behind the title and the search of a phone.
    const wanted: [number, string, number][] = [], roof = inset.top > 40 ? inset.top : 0;
    for (let i = 0; i < g.nodes.length; i++) {
      const n = g.nodes[i], v = f.seen[i], l = this.looks[i].label, r = f.r[i];
      if (v < 0.26 || f.x[i] < inset.left - 20 || f.x[i] > w + 20 || f.y[i] < roof + 12 || f.y[i] > h - 12) continue;
      const name = n.many ? `${n.many} ${n.name}` : n.kind === "deal" ? n.about : n.name;
      if (i === chosen) wanted.push([i, typeof l === "string" ? l : name, 1e6]);
      else if (mine?.has(i)) { if (n.kind !== "contact" || way || r > 11) wanted.push([i, typeof l === "string" ? l : name, 1e4 + n.degree + r * 3]); }
      else if (l === false || (mine && !l)) continue;
      else if (l) wanted.push([i, l === true ? name : l, 1e5 + n.degree]);
      // the nearer it is, the more names there are
      else if (this.options.names ? (n.kind === "company" || n.kind === "campaign" || (n.kind === "doc" && n.degree > 14)) && v > 0.62 : n.kind === "company" ? r > 7.5 : n.state === "team" || n.kind === "campaign" ? r > 6 : r > (n.kind === "contact" || n.kind === "todo" ? 15 : 11)) wanted.push([i, name, r * v * (n.kind === "company" ? 2 : 1)]);
    }
    for (const x of wanted) if (this.shown.has(x[0]) && x[2] < 1e4) x[2] *= 1.7;
    wanted.sort((a, b) => b[2] - a[2]);
    const now = new Set<number>();
    c.textBaseline = "middle";
    c.lineJoin = "round";
    const room = this.options.names && !mine && !wanted.some((x) => x[2] >= 1e5) ? this.options.names : Math.max(10, Math.min(46, ((w - keep[0] - keep[2]) * (h - keep[1] - keep[3])) / 26000));
    const left = Math.max(inset.left, keep[0]) + 4, right = w - Math.max(inset.right, keep[2]) - 6;
    type Box = [number, number, number, number];
    // At the right of its dot, or at the left, under it or over it when that is taken. Where it fits on no side, it is not written.
    const spots = (i: number, wide: number, size: number): [number, number][] => {
      const x = f.x[i], y = f.y[i], r = f.r[i] + 6, down = f.r[i] + size * 0.8 + 2;
      return [[x + r, y], [x - r - wide, y], [x - wide / 2, y + down], [x - wide / 2, y - down], [x - wide - r * 0.5, y - down * 0.9], [x + r * 0.5, y - down * 0.9], [x - wide - r * 0.5, y + down * 0.9], [x + r * 0.5, y + down * 0.9]];
    };
    for (const [i, full, weight] of wanted) {
      if (taken.length > room) break;
      const most = weight >= 1e4 ? 40 : 26, big = weight >= 1e5 || g.nodes[i].kind === "company";
      const size = Math.round((this.fontSize + (big ? Math.max(-1, Math.min(2.5, (f.r[i] - 13) * 0.2)) : -1)) * 2) / 2;
      c.font = `${big ? 550 : 450} ${size}px ${FONT}`;
      const limit = this.looks[i].wide;
      let text = full.length > most ? `${full.slice(0, most - 1).trimEnd()}…` : full;
      if (limit) for (let n = text.length; n > 3 && c.measureText(text).width > limit; ) text = `${full.slice(0, --n).trimEnd()}…`;
      const wide = c.measureText(text).width, all = spots(i, wide, size);
      const boxAt = ([x, y]: [number, number]): Box => [x - 3, y - size * 0.72, x + wide + 3, y + size * 0.72];
      const hit = (b: Box) => taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
      const before = this.shown.get(i), ways = this.looks[i].under ? 1 : weight >= 1e4 ? 8 : 2, first = before && before.side < ways ? before.side : 0;
      const sides = [first, ...Array.from(all.keys()).slice(0, ways).filter((q) => q !== first)].filter((q) => all[q][0] >= left && all[q][0] + wide <= right), much = big ? 0.45 : 0.8;
      const spot = sides.find((q) => !hit(boxAt(all[q])) && !this.covers(i, boxAt(all[q]), much)) ?? (weight < 1e4 ? undefined : sides.find((q) => !hit(boxAt(all[q])) && !this.covers(i, boxAt(all[q]), 0.6, 15)) ?? (weight >= 1e6 ? sides[0] : undefined));
      if (spot === undefined) continue;
      taken.push(boxAt(all[spot]));
      now.add(i);
      this.shown.set(i, { text, font: c.font, size, wide, side: spot, under: this.looks[i].under, color: weight >= 1e4 ? 1.5 : 1.1, a: before && before.side === spot ? before.a : 0 });
    }
    this.fading = false;
    for (const [i, s] of this.shown) {
      const to = now.has(i) ? 1 : 0;
      s.a = this.options.calm ? to : s.a + (to - s.a) * (to ? 0.14 : 0.35);
      if (Math.abs(to - s.a) > 0.02) this.fading = true;
      else s.a = to;
      if (!s.a) { this.shown.delete(i); continue; }
      const [x, y] = spots(i, s.wide, s.size)[s.side], up = s.under ? 8 : 0;
      c.font = s.font;
      c.globalAlpha = Math.min(1, f.seen[i] * s.color) * s.a;
      this.halo(s.text, x, y - up, PAINT.ink);
      if (s.under) (c.font = `400 ${this.fontSize}px ${FONT}`), this.halo(s.under, x, y + 9, PAINT.soft);
    }
    // The word of each line that is lit, where there is room for it
    if (!this.drawn.size || this.drawn.size > 60) return;
    c.font = `500 ${this.fontSize - 1.5}px ${FONT}`;
    let said = 0;
    for (const [q, o] of this.drawn) {
      const l = g.links[q], long = Math.hypot(f.x[l.a] - f.x[l.b], f.y[l.a] - f.y[l.b]), text = wordOf(g, l), wide = c.measureText(text).width;
      if (said > 14 || long - f.r[l.a] - f.r[l.b] < wide * (way ? 0.5 : 0.95)) continue;
      const L = f.lines, at = [0.5, 0.36, 0.64].flatMap((t): [number, number, [number, number, number, number]][] => {
        const x = L[o] + (L[o + 2] - L[o]) * t - wide / 2, y = L[o + 1] + (L[o + 3] - L[o + 1]) * t, box: [number, number, number, number] = [x - 2, y - 7, x + wide + 2, y + 7];
        return box[1] < roof || this.covers(-1, box, 0.9) || taken.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1]) ? [] : [[x, y, box]];
      })[0];
      if (!at) continue;
      const [x, y, box] = at;
      taken.push(box);
      said++;
      c.globalAlpha = 1;
      this.halo(text, x, y, this.tone.line ? PAINT.soft : bondOf(l.kind).color);
    }
  }
  private covers(own: number, [x0, y0, x1, y1]: [number, number, number, number], much: number, from = 5) {
    const { x, y, r, seen, nodes } = this.f;
    for (let i = 0; i < nodes.length; i++) if (i !== own && r[i] > from && seen[i] > 0.3 && x[i] + r[i] * much > x0 && x[i] - r[i] * much < x1 && y[i] + r[i] * much > y0 && y[i] - r[i] * much < y1) return true;
    return false;
  }
  private halo(text: string, x: number, y: number, color: string) {
    const { c } = this;
    c.strokeStyle = this.look.ground!;
    // paper under the word, soft at its edge, so that no line crosses it
    const much = c.globalAlpha;
    c.lineWidth = 11;
    c.globalAlpha = much * 0.72;
    c.strokeText(text, x, y);
    c.lineWidth = 6;
    c.globalAlpha = much;
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
}
