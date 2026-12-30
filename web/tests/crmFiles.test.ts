import assert from "node:assert/strict";
import { test } from "node:test";
import { inCrm, loadCrm } from "../src/lib/crm/crm";
import { text } from "./brain";

test("the app is not up to date until every file that the CRM reads has arrived", async () => {
  const seen: string[] = [];
  await loadCrm(async (p) => (seen.push(p), p.startsWith("meetings/") ? "# A meeting\n" : text(p)), () => true, ["meetings/2027-01-20-a.md"]);
  assert.ok(seen.length > 8);
  assert.deepEqual(seen.filter((p) => !p.startsWith("meetings/") && !inCrm(p)), []);
  assert.ok(inCrm("tables/visits.csv"), "and the tables that the company made");
  assert.ok(!inCrm("context/tools.md"));
});
