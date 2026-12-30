// What was typed or saved outlives the page, whatever closes it, and a conflict loses nothing.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ExampleSource } from "../src/lib/brain/example";
import { clearLocal, nameOf, PREFIX, readLocal, setPlace, typedCount, writeLocal } from "../src/lib/screen/local";
import { addWho } from "../src/lib/crm/newcomers";
import { loadRescued, type Op, Saver } from "../src/lib/github/saver";
import { type Source, SourceError } from "../src/lib/github/source";
import { COMPANIES, opAdd, opEdit, PEOPLE } from "../src/lib/tables/tables";
import { diffOf, dropLeft, leftIn, openBox, opsOf, takeLeft } from "../src/lib/github/unsent";

class Box {
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as unknown as Record<string, string>)[k] : null; }
  setItem(k: string, v: string) { (this as unknown as Record<string, string>)[k] = v; }
  removeItem(k: string) { delete (this as unknown as Record<string, string>)[k]; }
}
beforeEach(() => {
  Object.assign(globalThis, { localStorage: new Box(), sessionStorage: new Box() });
  setPlace("");
});

const HEAD = COMPANIES.cols.join(",");
const TABLE = `${HEAD}\nC0001,One,,restaurant,,,,A,,\nC0002,Two,,restaurant,,,,B,,\n`;
const row = (id: string, name: string, fit: string) => ({ company_id: id, name, aliases: "", type: "restaurant", country: "", region: "", size: "", fit, source: "", notes: "" });
const people = `${PEOPLE.cols.join(",")}\n`;
const DOC = "---\ntitle: A\nupdated: 2027-03-01\nsource: x\nstatus: live\n---\n\n# A\n\none\n\ntwo\n\nthree\n";
const brain = () => {
  const source = new ExampleSource({ [COMPANIES.path]: TABLE, [PEOPLE.path]: people, "a.md": DOC, "x.json": "{}\n" }, () => "Somebody");
  const read = async (path: string) => source.textAt(await source.head(), path);
  const theirs = async (path: string, content: string) => source.move(await source.write(await source.head(), [{ path, content }], "Another person"));
  return { source, read, theirs, saver: (over: Partial<Source> = {}, box = openBox("acme/brain", "manolo")) => new Saver(Object.assign(Object.create(source) as Source, over), "manolo", read, async () => undefined, 1e6, box) };
};
const offline = { head: () => Promise.reject(new TypeError("Failed to fetch")) };

test("a page that is closed before it saves leaves its changes, and the next one sends them once", async () => {
  const { read, theirs, saver } = brain();
  const s = saver();
  await s.enqueue(opEdit(COMPANIES, row("C0001", "One", "A"), { fit: "C" }, "the fit of One"));
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "Three"));
  await s.enqueue({ path: "a.md", label: "the document", apply: (t) => t!.replace("one", "uno") });
  s.dispose(); // closed before the pause is over
  assert.equal(await read(COMPANIES.path), TABLE);
  await theirs(COMPANIES.path, `${TABLE}C0003,Theirs,,restaurant,,,,C,,\n`);
  await theirs("a.md", DOC.replace("three", "tres"));

  const left = leftIn("ACME/brain");
  assert.deepEqual(left[0].changes.map((c) => c.labels.join()), ["the fit of One", "Three", "the document"]);
  assert.equal(leftIn("other/brain").length, 0, "another brain does not take them");
  const next = saver();
  for (const c of left[0].changes) await next.enqueue(opsOf(c));
  await next.flush();
  const now = (await read(COMPANIES.path))!;
  assert.match(now, /C0001,One,,restaurant,,,,C/);
  assert.match(now, /C0003,Theirs/);
  assert.match(now, /C0004,Three/);
  const doc = (await read("a.md"))!;
  assert.ok(doc.includes("uno") && doc.includes("tres"));
  // The page could have been closed after it went out and before it was noted: a second time changes nothing.
  const again = saver();
  for (const c of left[0].changes) await again.enqueue(opsOf(c));
  await again.flush();
  assert.equal(await read(COMPANIES.path), now);
  dropLeft(left[0].key);
  assert.equal(leftIn("acme/brain").length, 0);
});

test("a token that ends does not throw away what was waiting", async () => {
  const { read, saver } = brain();
  const s = saver({ write: () => Promise.reject(new SourceError(401, "Bad credentials")) });
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "Three"));
  await s.flush();
  assert.ok(s.state.kind === "error" && /Connect again/.test(s.state.msg));
  assert.equal(s.unsent, 1);
  s.dispose();
  const next = saver();
  await next.enqueue(opsOf(leftIn("acme/brain")[0].changes[0]));
  await next.flush();
  assert.match((await read(COMPANIES.path))!, /C0003,Three/);
  next.forget();
});

test("a change that waited is not written over what somebody else did", async () => {
  const change = (from: string, to: string, path: string = COMPANIES.path) => ({ labels: ["x"], files: [diffOf(path, from, to)] });
  const apply = (ops: Op[], text: string) => ops.reduce((t, o) => o.apply(t), text);
  const edit = change(TABLE, TABLE.replace(",B,", ",C,"));
  assert.throws(() => apply(opsOf(edit), TABLE.replace(",B,", ",A,")), /Fit of C0002|fit of C0002/i);
  assert.match(apply(opsOf(edit, new Map(), true), TABLE.replace(",B,", ",A,")), /C0002,Two,,restaurant,,,,C/, "unless the person has seen it and says so");
  assert.throws(() => apply(opsOf(edit), TABLE.replace(/C0002.*\n/, "")), /no longer there/);
  const gone = change(TABLE, TABLE.replace(/C0002.*\n/, ""));
  assert.doesNotMatch(apply(opsOf(gone), TABLE), /C0002/);
  assert.throws(() => apply(opsOf(gone), TABLE.replace("Two", "Dos")), /Somebody else/);
  const json = change('{"a":1}\n', '{"a":2}\n', "x.json");
  assert.throws(() => apply(opsOf(json), '{"a":3}\n'), /same lines/);
});

test("two pages: only what a closed one left is taken", async () => {
  const a = openBox("acme/brain", "manolo"), b = openBox("acme/brain", "manolo");
  const old = { id: "g1", at: "2020-01-01T00:00:00Z", labels: ["old"], files: [] };
  a.keep([old]);
  b.keep([{ ...old, at: new Date().toISOString(), labels: ["of a page that could be open"] }]);
  const taken: string[] = [];
  await takeLeft("acme/brain", "", async (l) => void taken.push(...l.flatMap((x) => x.changes.flatMap((c) => c.labels))));
  assert.deepEqual(taken, ["old"]);
});

test("what is set aside is told by its name, and can be read and put in again", async () => {
  const { read, theirs, saver } = brain();
  setPlace("acme/brain");
  const s = saver();
  await s.enqueue(opEdit(COMPANIES, row("C0001", "One", "A"), { fit: "C" }, "the fit of One"));
  await s.enqueue(opEdit(COMPANIES, row("C0002", "Two", "B"), { fit: "A" }, "the fit of Two"));
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "Three"));
  await theirs(COMPANIES.path, TABLE.replace(",A,,\n", ",,,\n").replace(",B,,\n", ",C,,\n"));
  await s.flush();
  assert.match((await read(COMPANIES.path))!, /C0003,Three/, "the rest of the table goes in");
  const { state } = s;
  assert.ok(state.kind === "error" && state.conflict);
  assert.match(state.msg, /2 changes.*the fit of One.*the fit of Two/);
  const kept = loadRescued();
  assert.deepEqual(kept.map((r) => r.label), ["the fit of One", "the fit of Two"]);
  assert.equal(s.unsent, 0);
  await s.enqueue(opsOf({ labels: [kept[0].label], files: kept[0].files! }, new Map(), true));
  await s.flush();
  assert.match((await read(COMPANIES.path))!, /C0001,One,,restaurant,,,,C/);
  assert.match((await read(COMPANIES.path))!, /C0002,Two,,restaurant,,,,C/, "the other one stays as somebody else left it");
  s.discardRescued(kept[0].id);
  assert.equal(loadRescued().length, 1);
});

test("after a conflict, what is written next goes out by itself", async () => {
  const { read, theirs, saver } = brain();
  const s = saver();
  await s.enqueue(opEdit(COMPANIES, row("C0001", "One", "A"), { fit: "C" }, "one"));
  await theirs(COMPANIES.path, TABLE.replace(",A,", ",B,"));
  const going = s.flush();
  await s.enqueue(opAdd(COMPANIES, { name: "Later" }, "later"));
  await going;
  await s.flush();
  assert.match((await read(COMPANIES.path))!, /Later/);
});

test("when the connection comes back it is sent, and with a token that cannot write it is not tried for ever", async () => {
  const { read, saver, source } = brain();
  let down = true;
  const s = saver({ head: () => (down ? offline.head() : source.head()) });
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "Three"));
  await s.flush();
  s.nudge();
  await s.flush();
  assert.doesNotMatch((await read(COMPANIES.path))!, /Three/);
  down = false;
  s.nudge();
  await s.flush();
  assert.match((await read(COMPANIES.path))!, /Three/);
  let tries = 0;
  const no = saver({ write: () => (tries++, Promise.reject(new SourceError(403, "no"))) });
  await no.enqueue(opAdd(COMPANIES, { name: "Four" }, "Four"));
  await no.flush();
  no.nudge();
  assert.equal(tries, 1);
});

test("after a limit of GitHub it goes on by itself", async () => {
  const { read, saver, source } = brain();
  const until = Date.now() + 200;
  const s = saver({ head: () => (Date.now() < until ? Promise.reject(new SourceError(429, "It starts again soon.", until)) : source.head()) });
  await s.enqueue(opAdd(COMPANIES, { name: "Three" }, "Three"));
  await s.flush();
  assert.ok(s.state.kind === "error" && /starts again soon/.test(s.state.msg));
  await new Promise((r) => setTimeout(r, 1600));
  assert.match((await read(COMPANIES.path))!, /Three/);
});

test("if somebody takes the id of a new company, its people and its documents name the new one", async () => {
  const { read, theirs, saver } = brain();
  const s = saver();
  const { ops, ids } = addWho({ company_id: "", person_id: "", company: { name: "Ours", source: "x" }, person: { name: "Ana" } });
  await s.enqueue(ops);
  assert.equal(ids.company_id, "C0003");
  await s.enqueue({ path: "meetings/2027-03-16-ours.md", label: "the meeting", apply: () => `# Ours\n\nOurs (${ids.company_id}).\n` });
  await s.enqueue(opAdd(PEOPLE, { name: "Eva", company_id: "C0003" }, "Eva"));
  await theirs(COMPANIES.path, `${TABLE}C0003,Theirs,,restaurant,,,,C,,\n`);
  await s.flush();
  assert.match((await read(COMPANIES.path))!, /C0003,Theirs.*\nC0004,Ours/);
  assert.match((await read(PEOPLE.path))!, /Ana,,C0004[^]*Eva,,C0004/);
  assert.match((await read("meetings/2027-03-16-ours.md"))!, /Ours \(C0004\)/);
});

test("leaving removes what is ours in this browser and nothing of the other pages of the address", () => {
  localStorage.setItem("theme", "dark");
  localStorage.setItem("brain-token", "of another page");
  sessionStorage.setItem("cart", "1");
  setPlace("acme/brain");
  writeLocal("kept-create-company", { name: "Half" });
  writeLocal("last-screen", "#/app/people");
  writeLocal("drafts", { "acme/brain:a.md": 1, "other/brain:a.md": 2 });
  assert.equal(typedCount(), 2);
  assert.ok(Object.keys(localStorage).filter((k) => !["theme", "brain-token"].includes(k)).every((k) => k.startsWith(PREFIX)));
  setPlace("other/brain");
  assert.equal(readLocal("kept-create-company", null), null, "a form of one brain does not open in another");
  writeLocal("last-screen", "#/app/deals");
  setPlace("acme/brain");
  clearLocal();
  writeLocal("last-screen", "a screen that is closing");
  assert.deepEqual(Object.keys(localStorage).sort(), ["brain-token", "companivrain-drafts", "companivrain-other/brain:last-screen", "theme"]);
  assert.deepEqual(JSON.parse(localStorage.getItem("companivrain-drafts")!), { "other/brain:a.md": 2 });
  assert.deepEqual(Object.keys(sessionStorage), ["cart"]);
});

test("a browser that does not remember keeps only what was typed", () => {
  setPlace("acme/brain", false);
  writeLocal("last-screen", "#/app/people");
  writeLocal("kept-create-company", { name: "Half" });
  assert.deepEqual(Object.keys(localStorage), [nameOf("kept-create-company")]);
  assert.deepEqual(Object.keys(sessionStorage), [nameOf("last-screen")]);
});
