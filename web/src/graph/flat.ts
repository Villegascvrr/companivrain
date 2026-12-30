import { ARROW, HOLLOW, LINE, PAGE, type Painter, RINGED } from "./frame";

// The same picture with the 2D canvas. Each dot is stamped from a small picture that is made once.
export function flatPainter(canvas: HTMLCanvasElement, ground: string): Painter {
  const c = canvas.getContext("2d")!, stamps = new Map<number, HTMLCanvasElement>();
  let dpr = 1;
  const toward = (r: number, g: number, b: number, to: number, t: number) => `${(r + (to - r) * t) | 0},${(g + (to - g) * t) | 0},${(b + (to - b) * t) | 0}`;
  /** `soft` goes from 0 to 7, in eighths of the radius */
  const stamp = (form: number, r: number, g: number, b: number, size: number, soft: number) => {
    // sixteen steps of colour are enough for the eye, and few stamps
    const key = ((((r >> 3) * 32 + (g >> 3)) * 32 + (b >> 3)) * 8 + soft) * 4 + form + size * 2 ** 21, had = stamps.get(key);
    if (had) return had;
    const s = document.createElement("canvas"), side = Math.ceil((size * 1.75 + 2) * 2 * dpr), k = s.getContext("2d")!;
    s.width = s.height = side;
    k.translate(side / 2, side / 2);
    k.scale(size * dpr, size * dpr);
    const px = 1 / size;
    if (form === PAGE) {
      k.globalAlpha = 1 - soft * 0.05;
      k.shadowColor = "#0f3f4930";
      k.shadowBlur = size * 0.5 * dpr;
      k.shadowOffsetY = size * 0.14 * dpr;
      k.fillStyle = `rgb(${r},${g},${b})`;
      k.beginPath();
      k.roundRect(-0.78, -1, 1.56, 2, 0.16);
      k.fill();
      k.shadowColor = "transparent";
      k.lineWidth = Math.min(0.16, 0.9 * px);
      k.strokeStyle = "#7f8d95";
      k.stroke();
      if (size > 4.5) {
        k.beginPath();
        for (let q = 0; q < 4; q++) k.moveTo(-0.46, -0.52 + q * 0.35), k.lineTo(q === 3 ? 0.06 : 0.46, -0.52 + q * 0.35);
        k.lineWidth = Math.max(0.7 * px, 0.07);
        k.strokeStyle = "#bfcace";
        k.stroke();
      }
    } else if (form === HOLLOW) {
      k.fillStyle = ground;
      k.lineWidth = Math.max(1.4 * px, 0.26);
      k.strokeStyle = `rgb(${r},${g},${b})`;
      k.beginPath();
      k.arc(0, 0, 0.9, 0, 7);
      k.fill();
      k.stroke();
    } else {
      // the light comes from the top left, and it is soft
      const light = k.createRadialGradient(-0.3, -0.38, 0, -0.08, -0.1, 1.15);
      light.addColorStop(0, `rgb(${toward(r, g, b, 255, 0.2)})`);
      light.addColorStop(0.55, `rgb(${r},${g},${b})`);
      light.addColorStop(1, `rgb(${toward(r, g, b, 0, 0.12)})`);
      const w = soft / 8;
      if (soft) {
        const all = k.createRadialGradient(0, 0, Math.max(0, 1 - w), 0, 0, 1 + w * 0.7);
        for (let q = 0; q <= 4; q++) all.addColorStop(q / 4, `rgba(${r},${g},${b},${(1 - q / 4) ** 1.4})`);
        k.fillStyle = all;
      } else k.fillStyle = light;
      k.beginPath();
      k.arc(0, 0, soft ? 1 + w * 0.7 : 1, 0, 7);
      k.fill();
      if (form === RINGED) (k.strokeStyle = `rgb(${r},${g},${b})`), (k.lineWidth = Math.max(1.2 * px, 0.16)), k.beginPath(), k.arc(0, 0, 1.5, 0, 7), k.stroke();
    }
    if (stamps.size > 1400) stamps.clear();
    stamps.set(key, s);
    return s;
  };
  return {
    size(w, h, d) {
      if (d !== dpr) stamps.clear();
      dpr = d;
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    },
    paint(f) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalAlpha = 1;
      c.fillStyle = ground;
      c.fillRect(0, 0, f.w, f.h);
      // lines of one look go in one go
      const batches = new Map<string, number[]>(), L = f.lines;
      for (let q = 0; q < f.lineCount; q++) {
        const o = q * LINE, key = `${L[o + 4].toFixed(1)}|${(L[o + 5] * 255) | 0},${(L[o + 6] * 255) | 0},${(L[o + 7] * 255) | 0}|${Math.ceil(L[o + 8] * 14) / 14}|${L[o + 9]},${L[o + 10]}|${L[o + 11].toFixed(0)}`, list = batches.get(key);
        list ? list.push(o) : batches.set(key, [o]);
      }
      for (const [key, list] of batches) {
        const [wide, color, a, dash, flow] = key.split("|"), [on, off] = dash.split(",").map(Number);
        c.globalAlpha = +a;
        c.strokeStyle = `rgb(${color})`;
        c.lineWidth = +wide;
        c.setLineDash(on ? [on, off] : []);
        c.lineDashOffset = -flow;
        c.beginPath();
        for (const o of list) c.moveTo(L[o], L[o + 1]), c.lineTo(L[o + 2], L[o + 3]);
        c.stroke();
      }
      c.setLineDash([]);
      for (let q = 0; q < f.arrowCount; q++) {
        const [x, y, angle, size, r, g, b, a] = f.arrows.subarray(q * ARROW, q * ARROW + ARROW);
        c.globalAlpha = a;
        c.fillStyle = `rgb(${r * 255},${g * 255},${b * 255})`;
        c.beginPath();
        for (const [along, side] of [[0, 0], [-1, 0.42], [-0.74, 0], [-1, -0.42]]) c.lineTo(x + (Math.cos(angle) * along - Math.sin(angle) * side) * size, y + (Math.sin(angle) * along + Math.cos(angle) * side) * size);
        c.fill();
      }
      for (const i of f.order) {
        const r = Math.max(1, f.r[i] < 8 ? Math.round(f.r[i] * 2) / 2 : Math.round(f.r[i])), t = i * 3;
        const s = stamp(f.form[i], f.tint[t] & 248, f.tint[t + 1] & 248, f.tint[t + 2] & 248, r, Math.min(7, Math.round(f.soft[i] * 8))), k = (f.r[i] / r) * (s.width / dpr);
        // it is paler because it is far, and not because one sees through it
        if (r > 2.5 && f.seen[i] < 0.95 && f.soft[i] < 0.3) {
          c.globalAlpha = Math.min(1, f.seen[i] * 2.5);
          c.fillStyle = ground;
          c.beginPath();
          f.form[i] === PAGE ? c.rect(f.x[i] - r * 0.76, f.y[i] - r * 0.98, r * 1.52, r * 1.96) : c.arc(f.x[i], f.y[i], f.r[i] - 0.4, 0, 7);
          c.fill();
        }
        c.globalAlpha = Math.min(1, f.seen[i]);
        c.drawImage(s, f.x[i] - k / 2, f.y[i] - k / 2, k, k);
      }
      c.globalAlpha = 1;
    },
    dispose() { stamps.clear(); },
  };
}
