// The example company from the disk, for the tests that need its data.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseConfig, setConfig } from "../src/lib/brain/config";
import { loadCrm } from "../src/lib/crm/crm";
import { MEETING } from "../src/lib/meetings/meetings";

export const root = join(import.meta.dirname, "../..");
const env = { ...process.env, PYTHONDONTWRITEBYTECODE: "1" };

export const text = (path: string, from = root) => readFileSync(join(from, path), "utf8");
// These tests know the example company, so in a brain of your own they are skipped.
export const onExample = (name: string, work: () => Promise<void> | void) =>
  test(name, { skip: !(JSON.parse(text("brain.json")) as { example?: boolean }).example }, async () => work());
export const useExample = (from = root) => setConfig(parseConfig(text("brain.json", from)));
export const crmOf = (from = root) => {
  const folder = join(from, "meetings");
  const meetings = (existsSync(folder) ? readdirSync(folder) : []).map((f) => `meetings/${f}`).filter((p) => MEETING.test(p));
  return loadCrm(async (p) => text(p, from), (p) => existsSync(join(from, p)), meetings);
};
// When a script asks for the yes of a person, here somebody of the example says it, and the script runs again (scripts/yes.py).
const YES = `import sys; sys.path.insert(0, "scripts"); import yes
v = yes.load(); v["given"].append({**v["asked"].pop(), "by": sys.argv[1], "heard": 0, "sure": True}); yes.store(v)`;
export const python = (args: string[], input = "", from = root) => {
  const run = (a: string[]) => execFileSync("python3", a, { cwd: from, input, encoding: "utf8", env });
  const said = run(args);
  if (from === root || !/they type: {2}\w+ \d{4}/.test(said)) return said;
  run(["-c", YES, args[args.indexOf("--by") + 1] || "manolo"]);
  return run(args);
};
// The same, for the scripts that end with an error when they find something.
export const pythonSays = (args: string[], from = root) => spawnSync("python3", args, { cwd: from, encoding: "utf8", env }).stdout;
// And with what it says when it refuses.
export const pythonAnswers = (args: string[], from = root) => { const r = spawnSync("python3", args, { cwd: from, encoding: "utf8", env }); return r.stdout + r.stderr; };

// What is in main counts as approved by whoever it says, so what a test writes by hand has to be there.
export const commit = (dir: string) => {
  for (const a of [["init", "-q", "-b", "main"], ["add", "-A"], ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "The example", "--allow-empty"]])
    execFileSync("git", a, { cwd: dir, env });
};

// A copy of the example that a test can spoil.
export const withCopy = async (work: (dir: string) => Promise<void> | void) => {
  const dir = mkdtempSync(join(tmpdir(), "brain-"));
  try {
    for (const p of ["scripts", "crm", "routines", "settings", "meetings", "money", "playbooks", "tables", "files", "brain.json", "brand"]) if (existsSync(join(root, p))) cpSync(join(root, p), join(dir, p), { recursive: true });
    await work(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
