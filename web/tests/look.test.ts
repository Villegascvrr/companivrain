import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SIDEBAR } from "../src/lib/brain/settings";

// The rules of the look that can be measured. A person still has to look at the screens.
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
// The site has its own look, and the graph has the one that was chosen for it.
const files = walk(SRC).map((p) => p.slice(SRC.length + 1)).filter((p) => !/^(site|graph)\//.test(p) && !/graph\.css$/.test(p));
const css = files.filter((p) => p.endsWith(".css")).map((p) => ({ p, text: read(p).replace(/\/\*[\s\S]*?\*\//g, "") }));
const tsx = files.filter((p) => p.endsWith(".tsx")).map((p) => ({ p, text: read(p) }));
const px = (re: RegExp) => css.flatMap(({ p, text }) => [...text.matchAll(re)].map((m) => ({ p, all: m[0], n: Number(m[1]) })));

test("no letter is smaller than 11.5 px", () => {
  assert.deepEqual(px(/font-size:\s*([\d.]+)px/g).filter((x) => x.n < 11.5), []);
  assert.deepEqual(px(/font:[^;}]*?\s([\d.]+)px/g).filter((x) => x.n < 11.5), []);
});

test("the colours are petrol, grey and white, and red and amber for what is late or a warning", () => {
  const odd = css.flatMap(({ p, text }) => [...text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})(?:[0-9a-f]{2}|[0-9a-f])?\b/gi)].flatMap((m) => {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    const chroma = max - min;
    if (chroma <= 48 && b >= r) return []; // greys, and the cold ones
    if (chroma <= 6) return [];
    const hue = (60 * (max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma) + 360) % 360;
    return hue <= 50 || hue >= 350 || (hue >= 175 && hue <= 205) ? [] : [`${p} ${m[0]}`];
  }));
  assert.deepEqual(odd, []);
});

test("no capitals for a label, no coloured gradient and no second typeface", () => {
  for (const { p, text } of css) {
    assert.doesNotMatch(text, /text-transform:\s*uppercase/, p);
    for (const m of text.matchAll(/([\w-]+):[^;{}]*gradient\([^;}]*/g)) assert.match(m[1], /mask/, `${p} ${m[0].slice(0, 80)}`);
    for (const m of text.matchAll(/font-family:\s*([^;}]+)/g)) assert.match(m[1], /^(inherit|var\(--(font|sans|mono)\b|"Geist)/, `${p} ${m[0]}`);
  }
  const main = read("main.tsx");
  assert.match(main, /geist/i);
  assert.doesNotMatch(main, /fontsource[^"]*\/inter/i);
});

test("on a phone what is touched is 40 px high, and a field has letters of 16 px so that the phone does not zoom", () => {
  const phone = read("components/frame/phone.css");
  assert.match(phone, /:is\(input:not\([^{]*textarea[^{]*\{ font-size: 16px; \}/);
  assert.match(phone, /:is\(button, \.btn, select, summary[^{]*\{ min-height: 40px; \}/);
  assert.match(phone, /::after \{[^}]*height: 40px/);
  assert.match(phone, /safe-area-inset-bottom/);
  assert.match(phone, /prefers-reduced-motion/);
  const imports = [...read("App.tsx").matchAll(/import "([^"]+\.css)"/g)].map((m) => m[1]);
  assert.equal(imports.at(-1), "./components/frame/phone.css", "it is the last one, or another sheet wins over it");
});

test("every sheet of styles is loaded by somebody", () => {
  const all = walk(SRC).filter((p) => /\.tsx?$/.test(p)).flatMap((p) => [...readFileSync(p, "utf8").matchAll(/import "(\.[^"]+\.css)"/g)].map((m) => join(dirname(p), m[1])));
  assert.deepEqual(walk(SRC).filter((p) => p.endsWith(".css") && !all.includes(p)).map((p) => p.slice(SRC.length + 1)), []);
});

test("the sidebar has at most 12 entries at first sight, and nothing is lost behind More", () => {
  const side = read("components/frame/Sidebar.tsx");
  const cut = side.indexOf("];", side.indexOf("const more = ["));
  const entries = (s: string) => [...s.matchAll(/\bnav\((?:"#\/app\/?([\w]*)"|fileHref\((\w+|"[^"]+")\))/g)].map((m) => m[1] ?? m[2]);
  const more = entries(side.slice(side.indexOf("const more = ["), cut));
  const first = entries(side.slice(cut));
  assert.ok(first.length <= 12, first.join(", "));
  // The tables of companies, people and contacts, and who we sell to, are tabs of one page.
  const tabs = [...read("screens/CrmTable.tsx").matchAll(/\["(\w+)", "/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ["companies", "people", "contacts", "market"]);
  const there = [...first, ...more, ...tabs].map((x) => (x === '"STATE.md"' ? "state" : x === "DECISIONS_PATH" ? "decisions" : x));
  assert.deepEqual(SIDEBAR.map(([id]) => id).filter((id) => !there.includes(id)), []);
});

test("one main button in the head of a page", () => {
  for (const { p, text } of tsx)
    for (const head of text.split("<PageHead").slice(1)) {
      const actions = head.slice(0, head.search(/\n\s*\/>|\/>;?\n|\/>\)/)).match(/actions=\{([\s\S]*)/)?.[1] ?? "";
      assert.ok((actions.match(/className="(?:btn )?primary"/g) ?? []).length <= 2, p); // two when it shows one or the other
    }
});

test("nothing that is hard to understand comes back", () => {
  const never = [/is in two that contradict/i, /They give about/, /nobody can tell/i, /Messages for one who is interested/i, /Nobody can count it/, /Something happened to them/, /\bin two that\b/i, /HeavyDeals/i];
  for (const { p, text } of tsx) for (const re of never) assert.doesNotMatch(text, re, p);
});
