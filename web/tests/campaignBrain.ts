// The campaigns of the example from the disk, and copies of them that a test can spoil.
import { cpSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseRows } from "../src/lib/tables/csv";
import { parseRules } from "../src/lib/gtm/guard";
import { type Campaign, campaignIds, readCampaign, type World, worldOf } from "../src/screens/work/campaigns";
import { commit, crmOf, root, useExample, withCopy } from "./brain";

// Every file of a brain, by path.
export const filesOf = (dir: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(e.parentPath, e.name).slice(dir.length + 1);
    if (e.isFile() && /\.(md|csv|json)$/.test(path) && !/(^|\/)(node_modules|web|blank|dist|\.git|prompts)\//.test(path)) out[path] = readFileSync(join(dir, path), "utf8");
  }
  return out;
};
export type Loaded = { files: Record<string, string>; campaigns: Campaign[]; world: World };
export const load = async (dir = root): Promise<Loaded> => {
  useExample(dir);
  const files = filesOf(dir);
  const campaigns = campaignIds(Object.keys(files)).map((id) => readCampaign(id, files));
  return { files, campaigns, world: worldOf(await crmOf(dir), campaigns, parseRows(files["crm/do-not-contact.csv"]), parseRules(files["playbooks/guard.json"])) };
};
const COPIED = ["campaigns", "crm/do-not-contact.csv", "routines/routines.json", "routines/routine-log.csv", "money", "notes", "context"];
export const spoiled = (work: (dir: string) => Promise<void> | void) =>
  withCopy(async (dir) => {
    for (const p of COPIED) if (existsSync(join(root, p))) cpSync(join(root, p), join(dir, p), { recursive: true });
    commit(dir);
    await work(dir);
  });

