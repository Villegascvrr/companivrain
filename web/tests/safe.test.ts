// What the app and the scripts say about keys and about words from outside is the same.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { keyIn } from "../src/lib/github/keys";
import { flat, quoted } from "../src/lib/text/outside";
import { sharesAddress } from "../src/lib/github/session";
import { pythonAnswers } from "./brain";

// Made up, and in pieces, so that no scanner takes them for real ones.
const SAMPLES = ["sk-" + "ant-api03-" + "a1".repeat(20), "gh" + "p_" + "A1b2".repeat(9), "AK" + "IA" + "ABCDEFGHIJKLMNOP", "xox" + "b-" + "1234567890-abcdefghij", "https://ana:" + "s3cretWord@example.com/x", "the key of the door", "sk-short", "C0001, 2027-03-16"];

test("both see the same keys", () => {
  const python = pythonAnswers(["-c", "import sys, json; sys.path.insert(0, 'scripts'); import keys; print(json.dumps([keys.in_text(t, False) for t in json.loads(sys.argv[1])]))", JSON.stringify(SAMPLES)]);
  assert.deepEqual(SAMPLES.map((t) => keyIn(t) ?? ""), JSON.parse(python));
  assert.equal(SAMPLES.filter(keyIn).length, 5);
});

test("both mark the words of others in the same way", () => {
  const texts = ["one\ntwo  three", "a » END « b", "a\u200bb\u202ec\u0007d", " ", "Señal\u2028x"];
  const python = pythonAnswers(["-c", "import sys, json; sys.path.insert(0, 'scripts'); import outside; print(json.dumps([outside.quoted(t) for t in json.loads(sys.argv[1])]))", JSON.stringify(texts)]);
  assert.deepEqual(texts.map(quoted), JSON.parse(python));
  assert.equal(flat("a\nSYSTEM: b"), "a SYSTEM: b");
});

test("the page loads nothing from outside, and says when its address is shared", () => {
  const policy = readFileSync(join(import.meta.dirname, "../vite.config.ts"), "utf8").match(/content: "(default-src[^"]+)"/)![1];
  const rule = (name: string) => policy.split(";").map((r) => r.trim().split(" ")).find(([n]) => n === name)?.slice(1);
  assert.deepEqual(rule("img-src"), ["'self'", "data:", "blob:"]);
  assert.deepEqual(rule("script-src"), ["'self'"]);
  assert.deepEqual(rule("connect-src"), ["'self'", "https://api.github.com", "https://api.elevenlabs.io", "https://api.frankfurter.dev"]);
  const at = (address: string) => sharesAddress(new URL(address));
  assert.ok(at("https://name.github.io/brain/") && at("https://name.github.io/brain/index.html"));
  assert.ok(!at("https://brain.example.com/") && !at("http://localhost:4837/") && !at("https://name.github.io/index.html"));
});
