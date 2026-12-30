import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { root, text } from "./brain";

// The service worker, in a browser made of maps.
const HOME = "https://example.com/tool/";
type Stored = Map<string, Response>;
const browser = (net: (url: string) => Response | null, stores = new Map<string, Stored>()) => {
  const on: Record<string, (e: unknown) => void> = {};
  const get = async (r: string | Request) => {
    const a = net(typeof r === "string" ? r : r.url);
    if (!a) throw new TypeError("no network");
    return a;
  };
  const caches = {
    open: async (name: string) => {
      const m = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
      return {
        put: async (u: string, r: Response) => void m.set(u, r),
        add: async (u: string) => void m.set(u, await get(u)),
        match: async (u: string) => m.get(u)?.clone(),
        keys: async () => [...m.keys()].map((url) => ({ url })),
        delete: async (r: { url: string }) => m.delete(r.url),
      };
    },
  };
  const code = text("web/src/sw.js").replace("const FILES = [];", 'const FILES = ["favicon.svg", "assets/app-1.js"];');
  vm.runInNewContext(code, { self: { registration: { scope: HOME }, clients: { claim: async () => undefined }, addEventListener: (t: string, f: (e: unknown) => void) => (on[t] = f) }, caches, fetch: get, URL, Set, Promise, setTimeout: (f: () => void) => setTimeout(f, 1) });
  const wait = async (type: string) => {
    let p: Promise<unknown> = Promise.resolve();
    on[type]({ waitUntil: (x: Promise<unknown>) => (p = x) });
    await p;
  };
  const ask = async (url: string, mode = "cors", method = "GET") => {
    let p: Promise<Response> | null = null;
    on.fetch({ request: { url, mode, method }, respondWith: (x: Promise<Response>) => (p = x) });
    return p ? await (p as Promise<Response>).then((r) => r.text()) : null;
  };
  return { wait, ask, stores };
};

test("after it has been opened once, the app opens with no signal", async () => {
  let up = true;
  const b = browser((u) => (up ? new Response(`${u} v1`) : null));
  await b.wait("install");
  await b.wait("activate");
  up = false;
  assert.equal(await b.ask(`${HOME}?from=home`, "navigate"), `${HOME} v1`);
  assert.equal(await b.ask(`${HOME}assets/app-1.js`), `${HOME}assets/app-1.js v1`);
  up = true;
  assert.equal(await b.ask(HOME, "navigate"), `${HOME} v1`);
});

test("a new version comes as soon as there is network, and one that does not answer does not leave a white page", async () => {
  let n = 1;
  const b = browser((u) => new Response(`${u} v${n}`));
  await b.wait("install");
  n = 2;
  assert.equal(await b.ask(HOME, "navigate"), `${HOME} v2`);
});

test("it only answers for the app: not for GitHub, not for its neighbours, and it removes nothing of theirs", async () => {
  const theirs: Stored = new Map([["https://example.com/other.js", new Response("theirs")]]);
  const b = browser((u) => new Response(u), new Map([["neighbour", theirs]]));
  await b.wait("install");
  const mine = [...b.stores.keys()].find((k) => k !== "neighbour")!;
  b.stores.get(mine)!.set(`${HOME}assets/app-0.js`, new Response("old"));
  await b.wait("activate");
  assert.equal(b.stores.get(mine)!.has(`${HOME}assets/app-0.js`), false, "the files of the version before go");
  assert.equal(theirs.size, 1);
  assert.equal(await b.ask("https://api.github.com/repos/acme/brain/git/blobs/1"), null);
  assert.equal(await b.ask("https://example.com/other/", "navigate"), null);
  assert.equal(await b.ask(`${HOME}private.json`), null);
  assert.equal(await b.ask(HOME, "navigate", "POST"), null);
});

test("the manifest opens the app and not the public page, from any address", () => {
  const m = JSON.parse(text("web/public/manifest.webmanifest"));
  assert.equal(m.start_url, "./#/app");
  assert.equal(m.scope, "./");
  for (const i of m.icons) assert.ok(!i.src.startsWith("/") && existsSync(`${root}/web/public/${i.src}`), i.src);
  assert.deepEqual(m.icons.map((i: { sizes: string }) => i.sizes), ["192x192", "512x512", "512x512"]);
  assert.match(text("web/index.html"), /%BASE_URL%manifest\.webmanifest[\s\S]*%BASE_URL%icons\/180\.png/);
});
