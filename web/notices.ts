// The page carries code and a typeface of other people, and their licences ask for their notice to go with every copy. The build
// looks at what really went in, writes their notices in third-party.txt, beside the page, and stops if one is missing.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

/** Packages that say their licence and bring no file with it: who it is of, as its repository said on 30 December 2026.
 *  @uiw is https://github.com/uiwjs/react-codemirror/blob/master/LICENSE */
const APART: Record<string, string> = { "@uiw/react-codemirror": "Copyright (c) 2021 uiw", "@uiw/codemirror-extensions-basic-setup": "Copyright (c) 2021 uiw" };

/** The folder of the package that a module comes from, or nothing if the module is ours. */
export function packageOf(id: string): string | undefined {
  // what Vite and its plugin for old modules put in by themselves
  if (id.startsWith("\0vite/") || id.includes("commonjsHelpers")) return "vite";
  return id.replace(/\\/g, "/").match(/.*\/node_modules\/((?:@[^/]+\/)?[^/?\0]+)/)?.[1];
}

export type Notice = { name: string; version: string; license: string; text: string };

/** What a package says of its licence. `modules` is the folder node_modules. The text is empty if there is none. */
export function noticeOf(name: string, modules: string): Notice {
  const dir = join(modules, name);
  const { version = "", license = "" } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version?: string; license?: string };
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)).sort();
  let text = files.map((f) => readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n");
  if (name === "vite") text = text.split("# Licenses of bundled dependencies")[0].trim() + "\n\nIts plugin for old modules, https://github.com/rollup/plugins, has the same licence:\nCopyright (c) 2019 RollupJS Plugin Contributors (https://github.com/rollup/plugins/graphs/contributors)";
  // Apache asks for a copy of the whole licence, and the short notice only links to it
  if (/^Apache/.test(license) && !/TERMS AND CONDITIONS/.test(text)) text = text && `${text}\n\n${readFileSync(join(modules, "typescript/LICENSE.txt"), "utf8").replace(/\r\n/g, "\n").trim()}`;
  // the words of MIT are always the same, so they are taken from Vite, which brings them
  if (!text && license === "MIT" && APART[name]) text = `MIT License\n\n${APART[name]}\n\n${noticeOf("vite", modules).text.match(/Permission is hereby granted[\s\S]*?SOFTWARE\./)![0]}`;
  return { name, version, license, text };
}

/** The whole file. The same text is written once, with everybody it is of. */
export function noticesText(names: Iterable<string>, modules: string): string {
  const all = [...new Set(names)].sort().map((n) => noticeOf(n, modules));
  const without = all.filter((n) => !n.text || !n.license);
  if (without.length) throw new Error(`No licence notice for ${without.map((n) => n.name).join(", ")}. Read its licence in its repository and write it in web/notices.ts`);
  const same = new Map<string, Notice[]>();
  for (const n of all) same.set(n.text, [...(same.get(n.text) ?? []), n]);
  const line = "=".repeat(80);
  return [
    "What this page carries that other people made, and their licences.",
    "It was written by the build, from what went into the page. The rest is under the MIT licence of compani vrain.",
    ...[...same].map(([text, who]) => `${line}\n${who.map((n) => `${n.name} ${n.version} (${n.license})`).join("\n")}\n${line}\n\n${text}`),
  ].join("\n\n") + "\n";
}

export const notices = (modules: string): Plugin => ({
  name: "notices",
  apply: "build",
  generateBundle(_, bundle) {
    const names = new Set<string>();
    for (const f of Object.values(bundle)) for (const id of f.type === "chunk" ? f.moduleIds : f.originalFileNames) {
      const name = packageOf(f.type === "chunk" ? id : `/${id}`);
      if (name) names.add(name);
    }
    this.emitFile({ type: "asset", fileName: "third-party.txt", source: noticesText(names, modules) });
  },
});
