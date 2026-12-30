// Every public picture, with one command, after a change in the app, in the example or in the first screen:
//   node web/src/site/tools/shots.cjs            all of them (needs playwright, which is not a dependency of the page)
//   node web/src/site/tools/shots.cjs share      only those whose name has this word
//   node web/src/site/tools/shots.cjs --out dir  leaves them somewhere else, to look at them before
// It builds the page in a temporary folder, serves it on this computer, takes the pictures and stops. It leaves in web/public/shots
// <page>.png for a computer, <page>-phone.png for a phone, and share.png, the one that LinkedIn and WhatsApp show.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, statSync } = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const web = path.join(__dirname, "../../..");
const args = process.argv.slice(2);
const at = args.indexOf("--out");
const out = at < 0 ? path.join(web, "public/shots") : path.resolve(args.splice(at, 2)[1]);
const only = args[0] ?? "";
const customer = /customer: "(\w+)"/.exec(readFileSync(path.join(__dirname, "../example.ts"), "utf8"))[1];
// the same names as APP in Start.tsx
const pages = { today: "app", pipeline: "app/pipeline", company: `app/company/${customer}`, graph: "app/graph", campaign: "app/campaigns", routines: "app/routines" };
const sizes = [["", { width: 1360, height: 850 }], ["-phone", { width: 390, height: 560 }]];
// With 256 colours a picture weighs a third and looks the same. It takes Pillow, a library of Python, and without it they stay as they are.
const LIGHT = `import sys
from PIL import Image
for f in sys.argv[1:]:
    Image.open(f).convert("RGB").quantize(256, method=Image.Quantize.MAXCOVERAGE, kmeans=3, dither=Image.Dither.FLOYDSTEINBERG).save(f, optimize=True)`;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

const serve = (folder) => new Promise((ready) => {
  const server = http.createServer((ask, answer) => {
    const file = path.join(folder, path.normalize(decodeURIComponent(new URL(ask.url, "http://x").pathname)));
    const real = existsSync(file) && statSync(file).isFile() ? file : path.join(folder, "index.html");
    answer.writeHead(200, { "Content-Type": TYPES[path.extname(real)] ?? "application/octet-stream" }).end(readFileSync(real));
  });
  server.listen(0, "127.0.0.1", () => ready(server));
});

(async () => {
  const start = Date.now(), seconds = () => `${((Date.now() - start) / 1000).toFixed(0)} s`;
  const folder = mkdtempSync(path.join(os.tmpdir(), "shots-"));
  execFileSync("npx", ["vite", "build", "--base=/", "--outDir", folder, "--emptyOutDir"], { cwd: web, stdio: ["ignore", "ignore", "inherit"] });
  console.log(`built, ${seconds()}`);
  const server = await serve(folder);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  let wrong = 0;
  const taken = [];
  const shoot = async (name, hash, viewport, scale, wait, css) => {
    if (!name.includes(only)) return;
    const page = await browser.newPage({ viewport, deviceScaleFactor: scale });
    page.on("pageerror", (e) => { wrong++; console.log(`WRONG in ${name}: ${e.message}`); });
    await page.goto(`${base}/#/${hash}`);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    if (css) await page.addStyleTag({ content: css });
    await page.waitForTimeout(wait);
    taken.push(path.join(out, `${name}.png`));
    await page.screenshot({ path: taken.at(-1) });
    await page.close();
  };
  try {
    mkdirSync(out, { recursive: true });
    // at the same time, but for the graph, which moves until it finds its place
    await Promise.all(sizes.flatMap(([end, viewport]) => Object.entries(pages).filter(([n]) => n !== "graph").map(([name, hash]) => shoot(name + end, hash, viewport, 2, 1200))));
    for (const [end, viewport] of sizes) await shoot(`graph${end}`, pages.graph, viewport, 2, 5000);
    await shoot("share", "", { width: 1200, height: 630 }, 1, 6000, SHARE);
  } finally {
    await browser.close();
    server.close();
    rmSync(folder, { recursive: true, force: true });
  }
  try {
    execFileSync("python3", ["-c", LIGHT, ...taken], { stdio: ["ignore", "ignore", "pipe"] });
  } catch {
    console.log("They are heavy, because Python has no Pillow here: pip install pillow, and again");
  }
  console.log(`pictures in ${out}, ${seconds()} in all`);
  if (wrong) process.exit(1);
})();

// The picture for sharing is the first screen without what cannot be pressed in a picture.
const SHARE = ".s-head nav, .s-more-menu, .s-head .go, .story .s-actions { display: none !important; }";
