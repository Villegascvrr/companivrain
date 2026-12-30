import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { applyPatch, shaOf } from "../src/lib/github/gitText";

// The smallest browser database and the smallest GitHub that the source needs, so what it asks for can be counted.

const disk = new Map<string, unknown>();
const answer = <T,>(result: T) => {
  const r = { result } as { result: T; onsuccess?: () => void };
  setTimeout(() => r.onsuccess?.(), 0);
  return r;
};
const table = {
  getAll: () => answer([...disk.values()]),
  getAllKeys: () => answer([...disk.keys()]),
  put: (v: unknown, k: string) => void disk.set(k, structuredClone(v)),
  delete: (k: string) => void disk.delete(k),
  clear: () => void disk.clear(),
  get transaction() {
    return answer(undefined);
  },
};
Object.assign(globalThis, { indexedDB: { open: () => answer({ transaction: () => ({ objectStore: () => table }) }) } });
const { forgetFiles, GitHubSource } = await import("../src/lib/github/github");

const gitSha = (t: string) => createHash("sha1").update(`blob ${Buffer.byteLength(t)}\0${t}`).digest("hex");
type Files = Record<string, string>;
const commits: Files[] = [];
const asked: string[] = [];
const broken = { graphql: false, patch: "", cut: false, wait: 0 };
const at = (c: string) => commits[Number(c.slice(1))];
const text = (s: string) => commits.flatMap((c) => Object.values(c)).find((t) => gitSha(t) === s)!;
const save = (change: Files) => void commits.push({ ...commits.at(-1), ...change });
const respond = (url: string, body: string | undefined, raw: boolean): Response => {
  const path = url.replace("https://api.github.com", "").replace("/repos/acme/brain", "");
  asked.push(path.replace(/\/[0-9a-f]{40}$/, ""));
  let m: RegExpMatchArray | null;
  if (path === "/git/ref/heads/main") return Response.json({ object: { sha: `c${commits.length - 1}` } });
  if ((m = path.match(/^\/git\/trees\/(c\d+)/))) return Response.json({ truncated: false, tree: Object.entries(at(m[1])).map(([p, t]) => ({ path: p, type: "blob", sha: gitSha(t), size: Buffer.byteLength(t) })) });
  if ((m = path.match(/^\/git\/blobs\/(\w+)/)) && !raw) return Response.json({ content: Buffer.from(text(m[1])).toString("base64") });
  if (m) return new Response(broken.cut ? text(m[1]).slice(0, 10) : text(m[1]));
  if ((m = path.match(/^\/compare\/(c\d+)\.\.\.(c\d+)/))) return Response.json({ files: [{ filename: BIG, status: "modified", patch: broken.patch }] });
  if (path === "/graphql" && !broken.graphql) {
    const ids = [...(JSON.parse(body!) as { query: string }).query.matchAll(/(f\d+):object\(oid:"(\w+)"\)/g)];
    return Response.json({ data: { repository: Object.fromEntries(ids.map(([, name, id]) => [name, { text: text(id) }])) } });
  }
  return Response.json({ message: "no" }, { status: 404 });
};
globalThis.fetch = (async (url: string, init: RequestInit) => {
  await new Promise((ok) => setTimeout(ok, url.includes("/compare/") ? broken.wait : 0));
  init.signal?.throwIfAborted();
  return respond(url, init.body as string | undefined, new Headers(init.headers).get("accept")?.includes("raw") ?? false);
}) as typeof fetch;

const BIG = "crm/companies.csv";
const row = (i: number, name = `Company ${i}`) => `C${String(i).padStart(4, "0")},${name},a long enough note about it`;
const big = (names: Record<number, string> = {}) => `${["company_id,name,notes", ...Array.from({ length: 9000 }, (_, i) => row(i + 1, names[i + 1]))].join("\n")}\n`;
const patch = (i: number, name: string) => `@@ -${i},3 +${i},3 @@ company_id,name,notes\n ${row(i - 1)}\n-${row(i)}\n+${row(i, name)}\n ${row(i + 1)}`;
const docs = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`context/doc-${i}.md`, `# Document ${i}\n`]));
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const open: { close(): void }[] = [];
const source = (remember = true) => {
  const s = new GitHubSource("acme/brain", "tok", remember);
  open.push(s);
  return s;
};
const readAll = async (s: InstanceType<typeof GitHubSource>) => {
  const items = await s.tree(await s.head());
  return Object.fromEntries(await Promise.all(items.map(async (i) => [i.path, await s.blob(i.sha)])));
};
beforeEach(() => {
  disk.clear();
  commits.length = 0;
  save({ "brain.json": "{}", [BIG]: big(), ...docs });
  asked.length = 0;
  Object.assign(broken, { graphql: false, patch: "", cut: false, wait: 0 });
});
afterEach(() => open.splice(0).forEach((s) => s.close()));

test("a patch gives the same text as git, and never a wrong one", async () => {
  assert.equal(await shaOf("héllo\n"), gitSha("héllo\n"));
  assert.equal(applyPatch("a\nb\nc\n", "@@ -1,3 +1,4 @@\n a\n-b\n+B\n+b2\n c"), "a\nB\nb2\nc\n");
  assert.equal(applyPatch("a\nb", "@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+c"), "a\nc\n");
  assert.equal(applyPatch("a\nb\n", "@@ -1,2 +1,2 @@\n a\n-b\n+c\n\\ No newline at end of file"), "a\nc");
  assert.equal(applyPatch("a\nb\n", "@@ -2,0 +3 @@\n+c"), "a\nb\nc\n");
  assert.equal(applyPatch("a\nother\n", "@@ -1,2 +1,2 @@\n a\n-b\n+c"), null, "it is of another text");
  assert.equal(applyPatch("a\nb\n", "@@ -1,2 +1,2 @@\n a\n-b"), null, "it is cut");
});

test("many small files come in one question, and one by one if that fails", async () => {
  assert.deepEqual(await readAll(source()), commits[0]);
  assert.deepEqual(asked.sort(), ["/git/blobs", "/git/ref/heads/main", "/git/trees/c0?recursive=1", "/graphql"]);
  broken.graphql = true;
  assert.deepEqual(await readAll(source(false)), commits[0]);
});

test("half an answer never passes for a file", async () => {
  broken.cut = true;
  const s = source();
  await s.tree(await s.head());
  await assert.rejects(s.blob(gitSha(commits[0][BIG])), /incomplete/);
});

test("opening again shows what was here, and asks only what changed", async () => {
  await readAll(source());
  await sleep(150);
  asked.length = 0;
  const s = source();
  const had = (await s.last())!;
  assert.equal(had.commit, "c0");
  assert.ok(Date.now() - had.at.getTime() < 5000);
  const texts = await Promise.all(had.items.map((i) => s.blob(i.sha)));
  assert.equal(texts.length, 32);
  assert.deepEqual(asked, [], "nothing is asked for to show it");
  save({ "context/doc-3.md": "# Another title\n" });
  assert.deepEqual(await readAll(s), commits[1]);
  assert.deepEqual(asked, ["/git/ref/heads/main", "/git/trees/c1?recursive=1", "/git/blobs"]);
});

test("of a big table only its changes travel, unless they do not give exactly the file of main", async () => {
  await readAll(source());
  await sleep(150);
  for (const [given, whole] of [[patch(500, "New name"), false], [patch(500, "Wrong name"), true], ["", true], [patch(400, "New name"), true]] as const) {
    commits.length = 1;
    save({ [BIG]: big({ 500: "New name" }) });
    broken.patch = given;
    const s = source();
    await s.last();
    asked.length = 0;
    assert.equal((await readAll(s))[BIG], commits[1][BIG]);
    assert.equal(asked.includes("/git/blobs"), whole);
    s.close();
  }
});

test("what the browser had counts even if GitHub answers before it has been read", async () => {
  await readAll(source());
  await sleep(150);
  save({ [BIG]: big({ 500: "New name" }) });
  broken.patch = patch(500, "New name");
  asked.length = 0;
  const s = source();
  s.ask();
  await s.tree("c1");
  assert.equal((await s.last())?.commit, "c0");
  assert.equal((await readAll(s))[BIG], commits[1][BIG]);
  assert.ok(!asked.includes("/git/blobs"), "the table does not travel whole again");
});

test("if the changes are slow, the whole file does not wait for them", async () => {
  await readAll(source());
  await sleep(150);
  save({ [BIG]: big({ 500: "New name" }) });
  Object.assign(broken, { patch: patch(500, "New name"), wait: 5000 });
  const s = source();
  await s.last();
  const t = Date.now();
  assert.equal((await readAll(s))[BIG], commits[1][BIG]);
  assert.ok(Date.now() - t < 2500);
});

test("a picture is kept, and its address is never taken for its text", async () => {
  const drawing = "<svg xmlns='http://www.w3.org/2000/svg'/>";
  save({ "notes/plan.svg": drawing });
  const first = source();
  const sha = (await first.tree(await first.head())).find((i) => i.path === "notes/plan.svg")!.sha;
  const address = await first.image(sha, "notes/plan.svg");
  assert.match(address, /^data:image\/svg\+xml;base64,/);
  assert.equal(await first.blob(sha), drawing);
  await sleep(150);
  asked.length = 0;
  const s = source();
  await s.last();
  assert.equal(await s.image(sha, "notes/plan.svg"), address);
  assert.equal(await s.blob(sha), drawing);
  assert.deepEqual(asked, []);
});

test("who did not ask to be remembered leaves nothing, and leaving erases everything", async () => {
  await readAll(source(false));
  await sleep(150);
  assert.equal(disk.size, 0);
  const s = source();
  await readAll(s);
  await sleep(150);
  assert.ok(disk.size > 30);
  assert.equal(await source(false).last(), null, "what another session kept is not read either");
  save({ "context/late.md": "late\n" });
  const late = readAll(s);
  await forgetFiles();
  await late;
  await sleep(150);
  assert.equal(disk.size, 0, "a download that ends late does not come back");
});

test("saving does not ask for a table that is already here, and what is written does not come back", async () => {
  const s = source();
  await readAll(s);
  asked.length = 0;
  assert.equal(await s.textAt(await s.head(), BIG), commits[0][BIG]);
  assert.equal(await s.textAt("c0", "not/there.md"), null);
  assert.deepEqual(asked, ["/git/ref/heads/main"]);
  save({ [BIG]: big({ 500: "Of another person" }) });
  assert.equal(await s.textAt(await s.head(), BIG), commits[1][BIG], "what somebody else saved a moment ago is what it is written on");
});
