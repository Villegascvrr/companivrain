import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Conflict } from "../src/lib/github/saver";
import { backTo, EXPLAINED, idFrom, inOrder, newTool, opAddTool, opEditTool, opRemoveTool, parseCheck, parseManifest, parseTools, secret, serversOf, SETTINGS, settingsOf, type Tool, toolProblems, TOOLS, wrongWithTool } from "../src/lib/brain/tools";
import { onExample, pythonSays, text, withCopy } from "./brain";

const good = (over: Record<string, unknown> = {}) => ({ id: "scanner", name: "Our scanner", kind: "recommended", for: "Paper to PDF", cost: "free", never: "Send anything", ...over });
const ASK = "import sys, json; sys.path.insert(0, 'scripts'); import environment as e; ";

test("what the app refuses, the script refuses, with the same words", async () => {
  const lists: unknown[] = [
    {}, "x", [1], [], [good()], [good(), good()], [good(), good({ name: "Another" })], [good({ id: "Ñu" })], [good({ id: null })], [{}], [good({ name: " ", for: 3, never: "" })],
    [good({ kind: "ours", cost: "cheap" })], [good({ link: "http://a.example" })], [good({ link: "https://a.example/b c" })], [good({ link: "https://a.example/b", key: "SOME_KEY2" })], [good({ key: "some key", link: null })],
    [good({ hosts: ["api.example.com", "*.example.com"], programs: ["node", "ff-mpeg.exe"] })], [good({ hosts: ["https://a.example"], programs: ["rm -rf"] })], [good({ hosts: "a.example", programs: null })],
    [good({ in_use: "yes" })], [good({ in_use: true, gate: null })], [good({ gate: {} })], [good({ gate: { on: true } })], [good({ gate: { on: true, tools: ["mcp__x__"] } })], [good({ gate: { on: false, tools: [""] } })], [good({ gate: { on: true, commands: ["a"] } })],
    [good({ notes: "Its key is Ab3kfUe92kLmQx71Zt0pWqRs" })], [good({ extra: { deep: ["api_key = hunter2hunter2"] } })], [good({ notes: "ñAb3kfUe92kLmQx71Zt0pWqRs" })],
  ];
  await withCopy((dir) => {
    writeFileSync(join(dir, "lists.json"), JSON.stringify(lists));
    const said = JSON.parse(pythonSays(["-c", `${ASK}print(json.dumps([e.tool_problems(x) for x in json.load(open('lists.json'))]))`], dir));
    lists.forEach((x, i) => assert.deepEqual(toolProblems(x), said[i], JSON.stringify(x)));
    assert.ok(said.flat().length > 25);
  });
});
test("a value of a key is found, and a name is not", async () => {
  const values = ["sk" + "-abcdefghijklmnopqrstuv12", "gh" + "p_abcdefghijklmnopqrstuvwxyz0123456789", "Ab3kfUe92kLmQx71Zt0pWqRs", "TOKEN=$SOME_KEY", "token = abcdef", "SOME_API_KEY", "https://docs.example.com/A1b2C3d4E5f6G7h8I9j0K1l2", "x/A1b2C3d4E5f6G7h8I9j0K1l2", "", "claude mcp add --transport http notion https://mcp.notion.com/mcp"];
  await withCopy((dir) => {
    writeFileSync(join(dir, "values.json"), JSON.stringify(values));
    assert.deepEqual(values.map(secret), JSON.parse(pythonSays(["-c", `${ASK}print(json.dumps([e.secret(x) for x in json.load(open('values.json'))]))`], dir)));
  });
  assert.deepEqual(values.map(secret).slice(0, 5), [true, true, true, false, true]);
});

const list = (...t: object[]) => `${JSON.stringify(t, null, 2)}\n`;
test("one entry changes and the rest stays as it was, byte by byte", () => {
  const odd = '[\n  { "id": "a", "name": "A \\"[{\\" b", "kind": "inside", "for": "x", "cost": "free", "never": "y", "odd": 1.0 },\n\n  { "id": "b", "name": "B", "kind": "inside", "for": "x", "cost": "free", "never": "y" , "more": [1, {"z": "]"}]}\n]';
  const [a, b] = parseTools(odd)!;
  const after = opEditTool(b, { notes: "Ana uses it" }).apply(odd);
  assert.equal(after.slice(0, odd.indexOf('{ "id": "b"')), odd.slice(0, odd.indexOf('{ "id": "b"')));
  assert.deepEqual(parseTools(after)![1], { ...b, notes: "Ana uses it" });
  assert.deepEqual(parseTools(after)![0], a);
  const undone = opEditTool({ ...b, notes: "Ana uses it" }, backTo(b, { notes: "" })).apply(after);
  assert.deepEqual(parseTools(undone), [a, b]);
});
test("adding and taking back leave the file as it was", () => {
  const t = newTool({ id: "scanner", name: "Our scanner", for: "Paper", never: "Send" });
  for (const before of [list(good({ id: "a" }), good({ id: "b" })), list(good({ id: "a" })), "[]\n"]) {
    const after = opAddTool(t).apply(before);
    assert.deepEqual(parseTools(after)!.at(-1), t);
    assert.equal(opRemoveTool(t).apply(after), before);
  }
  assert.equal(opAddTool(t).apply(null), list(t));
  assert.equal(opAddTool(t).apply(list(good({ id: "a" }))), list(good({ id: "a" }), t));  // the format of the file
  assert.equal(opRemoveTool(good({ id: "a" }) as Tool).apply(list(good({ id: "a" }), t)), list(t));
});
test("two people at once", () => {
  const t = good() as Tool, theirs = list({ ...t, notes: "Theirs" });
  assert.equal(parseTools(opEditTool(t, { for: "Paper to text" }).apply(theirs))![0].notes, "Theirs");
  assert.throws(() => opEditTool(t, { notes: "Mine" }).apply(theirs), Conflict);
  assert.throws(() => opEditTool(t, { notes: "Mine" }).apply("[]"), Conflict);
  assert.throws(() => opAddTool(t).apply(theirs), Conflict);
  assert.throws(() => opEditTool(t, { notes: "x" }).apply("[{"), Conflict);
  assert.throws(() => opEditTool(t, { key: "Ab3kfUe92kLmQx71Zt0pWqRs" }).apply(list(t)), Conflict);
  assert.equal(parseTools(opEditTool(good({ id: "a" }) as Tool, { notes: "x" }).apply(list(good({ id: "a" }), good({ id: "b", cost: "cheap" }))))!.length, 2);  // a mistake that was there does not stop another change
});
test("the form", () => {
  assert.equal(idFrom("  Café & Scanner 2 "), "cafe-scanner-2");
  assert.match(wrongWithTool(newTool(), [])!, /name/);
  assert.match(wrongWithTool({ ...(good() as Tool), id: idFrom("日本") }, [])!, /letters or numbers/);
  assert.match(wrongWithTool({ ...(good() as Tool), key: "my key" }, [])!, /^This tool has a key/);
  assert.match(wrongWithTool(good() as Tool, [good() as Tool])!, /already/);
  assert.equal(wrongWithTool(good() as Tool, []), null);
});
test("files that are not there, or are broken", () => {
  assert.deepEqual([parseTools(null), parseTools("x"), parseTools("{}")], [[], null, null]);
  assert.equal(parseManifest("["), null);
  assert.deepEqual(parseManifest(null)!.connectors, []);
  assert.deepEqual([serversOf(null), serversOf("{"), serversOf('{"mcpServers":{"notion":{}}}')], [[], null, ["notion"]]);
  assert.equal(parseCheck("{}"), null);
  assert.equal(settingsOf(null, null), null);
  assert.deepEqual(settingsOf('{"hooks":{"Stop":[{"hooks":[{"command":"say hello"}]}]},"permissions":{"deny":["Read(x)"]}}', null), { hooks: [{ event: "Stop", on: "", file: "say hello", seconds: undefined, when: undefined, does: undefined, why: undefined, without: undefined }], rules: [{ list: "deny", rule: "Read(x)", short: "Read(x)", does: undefined, why: undefined }] });
  const c = (person: string, date: string) => ({ person, where: "computer", date, time: "09:00", items: [] });
  assert.deepEqual(inOrder([c("ana", "2027-01-01"), c("ben", "2027-01-03"), c("ana", "2027-01-02")], "ana").map((x) => x.person + x.date.slice(-1)), ["ana2", "ana1", "ben3"]);
});
onExample("the files of the example", () => {
  assert.deepEqual(toolProblems(JSON.parse(text(TOOLS))), []);
  const s = settingsOf(text(SETTINGS), text(EXPLAINED))!;
  assert.equal(s.hooks.filter((h) => !h.does || !h.when || !h.without).length + s.rules.filter((r) => !r.does).length, 0);
  assert.ok(s.rules.some((r) => r.short === "python3 scripts/crm.py"));
  // One script, two moments: it stops an email, and it stops a yes written by hand. Each one says its own.
  const gate = s.hooks.filter((h) => h.event === "PreToolUse" && h.file.endsWith("mail_gate.py"));
  assert.deepEqual(gate.map((h) => [h.on.includes("Edit"), /Refuses the email/.test(h.does!), /is approved/.test(h.does!)]), [[false, true, false], [true, false, true]]);
  const told = pythonSays(["scripts/environment.py", "settings"]);
  for (const h of gate) assert.ok(told.includes(`${h.event} on ${h.on}: ${h.file}\n  Does: ${h.does}`), h.on);
});
