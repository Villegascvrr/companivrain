import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ExampleSource } from "../src/lib/brain/example";
import { Conflict, loadRescued, type Op, Saver } from "../src/lib/github/saver";
import { type Source, SourceError } from "../src/lib/github/source";
import { COMPANIES, opAdd, opEdit } from "../src/lib/tables/tables";

const kept = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
beforeEach(() => kept.clear());

const TABLE = `${COMPANIES.cols.join(",")}\nC0001,One,,restaurant,,,,A,,\nC0002,Two,,restaurant,,,,B,,\n`;
const ROW = { company_id: "C0001", name: "One", aliases: "", type: "restaurant", country: "", region: "", size: "", fit: "A", source: "", notes: "" };
const start = () => {
  const source = new ExampleSource({ [COMPANIES.path]: TABLE, "a.md": "one\n", "b.md": "two\n" }, () => "Somebody");
  const read = async (path: string) => source.textAt(await source.head(), path);
  return { source, read, saver: (over: Partial<Source> = {}) => new Saver(Object.assign(Object.create(source) as Source, over), "manolo", read, async () => undefined, 1e6) };
};
const set = (path: string, from: string, to: string): Op => ({
  path,
  label: `${from} to ${to}`,
  apply: (t) => {
    if (!t?.includes(from)) throw new Conflict("Somebody changed it.");
    return t.replace(from, to);
  },
});
const somebodyElse = async (source: ExampleSource, path: string, content: string) => source.move(await source.write(await source.head(), [{ path, content }], "Another person"));

test("several changes go out in one commit, signed", async () => {
  const { source, read, saver } = start();
  const s = saver();
  await s.enqueue(opEdit(COMPANIES, ROW, { fit: "B" }, "one"));
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "two"));
  await s.enqueue(set("a.md", "one", "uno"));
  assert.match(s.overlay.get(COMPANIES.path)!, /C0003,Three/, "what is saved is on the screen at once");
  assert.equal(await read("a.md"), "one\n");
  await s.flush();
  const [commit, ...rest] = await source.commits(10);
  assert.equal(rest.length, 0);
  assert.equal(commit.message, "Web (manolo): one; two; one to uno");
  assert.equal(s.state.kind, "saved");
  assert.equal(s.log[0].files.length, 2);
  assert.equal(await read("a.md"), "uno\n");
});

test("if somebody saved in between, the changes are done again on top of theirs", async () => {
  const { source, read, saver } = start();
  let first = true;
  const s = saver({
    move: async (commit) => {
      if (first) {
        first = false;
        await somebodyElse(source, COMPANIES.path, `${TABLE}C0003,Theirs,,restaurant,,,,C,,\n`);
      }
      return source.move(commit);
    },
  });
  await s.enqueue(opEdit(COMPANIES, ROW, { fit: "B" }, "edit"));
  await s.enqueue(opAdd(COMPANIES, { name: "Ours" }, "add"));
  await s.flush();
  const now = (await read(COMPANIES.path))!;
  assert.match(now, /C0001,One,,restaurant,,,,B/);
  assert.match(now, /C0003,Theirs/);
  assert.match(now, /C0004,Ours/, "the new row takes the next free id");
  assert.equal(s.state.kind, "saved");
});

test("a conflict in one file leaves the others alone, and what was written is kept", async () => {
  const { source, read, saver } = start();
  const s = saver();
  await s.enqueue(set("a.md", "one", "mine"));
  await s.enqueue(set("b.md", "two", "dos"));
  await somebodyElse(source, "a.md", "theirs\n");
  await s.flush();
  assert.equal(await read("a.md"), "theirs\n");
  assert.equal(await read("b.md"), "dos\n");
  assert.equal(s.state.kind, "error");
  assert.deepEqual(loadRescued().map((r) => [r.path, r.text]), [["a.md", "mine\n"]]);
  assert.equal(s.overlay.has("a.md"), false, "the screen goes back to what everybody sees");
  s.discardRescued("a.md");
  assert.equal(loadRescued().length, 0);
});

test("a change that cannot be made is refused at once", async () => {
  const s = start().saver();
  await assert.rejects(s.enqueue(set("a.md", "nothing", "x")), Conflict);
  assert.equal(s.busy, false);
});

test("without a connection nothing is lost, and trying again sends it once", async () => {
  const { source, read, saver } = start();
  let down = true;
  const s = saver({ head: async () => (down ? Promise.reject(new TypeError("Failed to fetch")) : source.head()) });
  await s.enqueue(set("a.md", "one", "uno"));
  await s.flush();
  assert.equal(s.state.kind, "error");
  assert.ok(s.busy);
  down = false;
  await s.flush();
  assert.equal(await read("a.md"), "uno\n");
  assert.equal((await source.commits(10)).length, 1);
});

test("if the answer of a save is lost, it is not repeated", async () => {
  const { source, saver } = start();
  let lost = 1;
  let blind = false;
  const s = saver({
    move: async (c) => {
      await source.move(c);
      if (lost-- > 0) {
        blind = true;
        throw new TypeError("Failed to fetch");
      }
    },
    head: async () => {
      if (!blind) return source.head();
      blind = false;
      throw new TypeError("Failed to fetch");
    },
  });
  await s.enqueue(opAdd(COMPANIES, { name: "Once" }, "add"));
  await s.flush();
  assert.equal(s.state.kind, "error");
  await s.flush();
  assert.equal((await source.commits(10)).length, 1);
  assert.equal(s.log.length, 1);
  assert.equal(s.busy, false);
});

test("a token that cannot write says so", async () => {
  const s = start().saver({ write: async () => Promise.reject(new SourceError(403, "no")) });
  await s.enqueue(set("a.md", "one", "uno"));
  await s.flush();
  assert.ok(s.state.kind === "error" && /cannot write/.test(s.state.msg));
});

test("a change in several files is done whole or not at all", async () => {
  const { source, read, saver } = start();
  const s = saver();
  await assert.rejects(s.enqueue([set("a.md", "one", "mine"), set("b.md", "nothing", "x")]), Conflict);
  assert.equal(s.overlay.size, 0, "the first half is not left on the screen");
  await s.enqueue([opEdit(COMPANIES, ROW, { fit: "C" }, "one"), set("b.md", "two", "dos")]);
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "another thing"));
  await somebodyElse(source, "b.md", "theirs\n");
  await s.flush();
  const now = (await read(COMPANIES.path))!;
  assert.match(now, /C0001,One,,restaurant,,,,A/, "the half in the table goes back with the half in the document");
  assert.match(now, /C0003,Three/, "what was saved apart goes on");
  assert.equal(await read("b.md"), "theirs\n");
  assert.equal(s.state.kind, "error");
});

test("in a table, a cell that somebody else changed does not take the other rows with it", async () => {
  const { source, read, saver } = start();
  const s = saver();
  const two = { ...ROW, company_id: "C0002", name: "Two", fit: "B" };
  await s.enqueue(opEdit(COMPANIES, ROW, { fit: "C" }, "one"));
  await s.enqueue(opEdit(COMPANIES, two, { fit: "A" }, "two"));
  await somebodyElse(source, COMPANIES.path, TABLE.replace("C0001,One,,restaurant,,,,A", "C0001,One,,restaurant,,,,B"));
  await s.flush();
  const now = (await read(COMPANIES.path))!;
  assert.match(now, /C0001,One,,restaurant,,,,B/);
  assert.match(now, /C0002,Two,,restaurant,,,,A/);
  assert.equal(s.overlay.get(COMPANIES.path), now, "the screen shows what was saved");
});
