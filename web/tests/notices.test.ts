import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { noticeOf, noticesText, packageOf } from "../notices";
import { root } from "./brain";

const web = join(root, "web"), modules = join(web, "node_modules");

test("everything of others that can go in the page brings its notice", () => {
  const lock = JSON.parse(readFileSync(join(web, "package-lock.json"), "utf8")) as { packages: Record<string, { dev?: boolean }> };
  const names = Object.entries(lock.packages).filter(([path, p]) => path && !p.dev && existsSync(join(web, path))).map(([path]) => path.replace(/^node_modules\//, ""));
  assert.ok(names.length > 100, "npm install has not been run");
  const without = [...names, "vite"].map((n) => noticeOf(n, modules)).filter((n) => !n.license || !/copyright|\(c\)/i.test(n.text)).map((n) => n.name);
  assert.deepEqual(without, [], "read their licence in their repository and write it in web/notices.ts");
});

test("the build stops if something has no notice, and writes each one whole", () => {
  const empty = mkdtempSync(join(tmpdir(), "notices-"));
  mkdirSync(join(empty, "bare"));
  writeFileSync(join(empty, "bare/package.json"), '{"name": "bare", "version": "1.0.0", "license": "MIT"}');
  assert.throws(() => noticesText(["bare"], empty), /No licence notice for bare/);
  rmSync(empty, { recursive: true });
  const text = noticesText(["react", "react-dom", "idb-keyval", "@fontsource-variable/geist", "@uiw/react-codemirror", "vite"], modules);
  for (const says of [/Permission is hereby granted/, /Facebook|Meta Platforms/, /Copyright 2016, Jake Archibald/, /TERMS AND CONDITIONS FOR USE/, /SIL OPEN FONT LICENSE/, /Copyright \(c\) 2021 uiw/, /VoidZero|Evan You/]) assert.match(text, says);
  assert.match(text, /react [\d.]+ \(MIT\)\nreact-dom [\d.]+ \(MIT\)/, "the same text is written once");
  assert.doesNotMatch(text, /Licenses of bundled dependencies/);
});

test("a module says which package it is of", () => {
  assert.equal(packageOf("/x/web/node_modules/@tiptap/core/dist/index.js"), "@tiptap/core");
  assert.equal(packageOf("\0/x/node_modules/react/index.js?commonjs-module"), "react");
  assert.equal(packageOf("C:\\x\\node_modules\\marked\\lib\\marked.js"), "marked");
  assert.equal(packageOf("\0vite/preload-helper.js"), "vite");
  assert.equal(packageOf("/x/web/src/main.tsx"), undefined);
});
