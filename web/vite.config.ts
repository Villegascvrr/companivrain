import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { notices } from "./notices";

const root = fileURLToPath(new URL("..", import.meta.url));
const { example } = JSON.parse(readFileSync(`${root}/brain.json`, "utf8")) as { example?: boolean };

// What LinkedIn or WhatsApp show when somebody shares the public page. The app of a private brain says nothing.
const ADDRESS = "https://companivrain.heavy-deals.com/";
const card = {
  "og:type": "website",
  "og:url": ADDRESS,
  "og:title": "compani vrain, a go-to-market system that never forgets a customer",
  "og:description": "Open source. Campaigns, pipeline, quotes and follow-ups, run by agents from one memory the whole company shares. Open the example and take it.",
  "og:image": `${ADDRESS}shots/share.png`,
};
const shared = [
  ...Object.entries(card).map(([property, content]) => ({ tag: "meta", attrs: { property, content }, injectTo: "head" as const })),
  { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" as const },
];

// Only our own code runs, and it can only speak to GitHub, and to ElevenLabs for whoever turns a recording into text with their
// own key (web/src/lib/meetings/scribe.ts), and to a public service of exchange rates (web/src/lib/money/rates.ts). No picture comes from anywhere else, because asking for a picture is a way of sending something
// out. What is stolen with GitHub itself is not stopped here. See SECURITY.md.
const safe = {
  tag: "meta",
  attrs: {
    "http-equiv": "Content-Security-Policy",
    content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.github.com https://api.elevenlabs.io https://api.frankfurter.dev; media-src 'self' blob:; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  injectTo: "head-prepend" as const,
};
const quiet = { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head-prepend" as const };

// What src/sw.js keeps to open with no signal: the code of the app, and not the public site.
const offline: Plugin = {
  name: "offline",
  apply: "build",
  generateBundle(_, bundle) {
    const files = new Set<string>();
    const follow = (name: string) => {
      const chunk = bundle[name];
      if (files.has(name) || chunk?.type !== "chunk" || chunk.moduleIds.some((m) => m.includes("/src/site/"))) return;
      files.add(name);
      for (const f of [...chunk.viteMetadata!.importedCss, ...chunk.viteMetadata!.importedAssets]) if (!f.endsWith(".woff2") || f.includes("-latin-")) files.add(f);
      [...chunk.imports, ...chunk.dynamicImports].forEach(follow);
    };
    for (const f of Object.values(bundle)) if (f.type === "chunk" && f.isEntry) follow(f.fileName);
    const source = readFileSync(`${root}/web/src/sw.js`, "utf8").replace("const FILES = [];", `const FILES = ${JSON.stringify(["favicon.svg", "manifest.webmanifest", ...[...files].sort()])};`);
    this.emitFile({ type: "asset", fileName: "sw.js", source });
  },
};

export default defineConfig({
  base: "./",
  plugins: [react(), offline, notices(`${root}/web/node_modules`), { name: "head", apply: "build", transformIndexHtml: () => [safe, quiet, ...(example === true ? shared : [])] }],
  // The example goes inside the page, so it opens with no account. A brain of your own never does: the page may be public,
  // and it reads the brain from GitHub with a token. BRAIN_INSIDE=1 puts it in, to look at it on your computer.
  define: { __BRAIN_INSIDE__: JSON.stringify(example === true || process.env.BRAIN_INSIDE === "1") },
  server: { fs: { allow: [root] } },
});
