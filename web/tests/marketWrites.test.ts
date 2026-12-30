import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { today } from "../src/lib/text/dates";
import { marketOf, World } from "../src/lib/gtm/market";
import { acceptPlan, factPlan, fitPlan, type Plan, profilePlan, segmentPlan, settlePlan, tagPlan } from "../src/lib/gtm/marketWrites";
import { crmOf, onExample, python, text, useExample, withCopy } from "./brain";

// What the app writes against what the scripts write, one action after another on two copies of the example.
const FILES = ["playbooks/market.json", "crm/facts.csv", "crm/companies.csv", "crm/people.csv"];
const all = (dir: string) => Object.fromEntries(FILES.map((p) => [p, existsSync(join(dir, p)) ? readFileSync(join(dir, p), "utf8") : null]));
type Step = [string, (w: World, columns: string[]) => Plan, string[]];
const compare = (steps: Step[]) =>
  withCopy((ours) =>
    withCopy(async (theirs) => {
      for (const [what, plan, args] of steps) {
        useExample(ours);
        const before = all(ours);
        const { ops, undo } = plan(marketOf(await crmOf(ours), today()), text("crm/companies.csv", ours).split("\n")[0].split(","));
        const after = { ...before };
        for (const o of ops) after[o.path] = o.apply(after[o.path]);
        const back = { ...after };
        for (const o of undo) back[o.path] = o.apply(back[o.path]);
        // A column that was added for the first time stays, empty.
        const bare = (t: string | null) => t?.replace(/,segments$/m, "").replace(/,$/gm, "");
        for (const p of FILES) assert.equal(bare(back[p]), bare(before[p]), `undo of ${what}, ${p}`);
        for (const [p, t] of Object.entries(after)) if (t !== null) writeFileSync(join(ours, p), t);
        python(["scripts/" + args[0], ...args.slice(1)], "", theirs);
        for (const p of FILES) assert.equal(after[p], all(theirs)[p], `${what}, ${p}`);
      }
    }));
const row = (w: World, id: string) => (id.startsWith("P") ? w.tables.people.find((p) => p.person_id === id)! : w.rowOf.get(id)!);

onExample("segments: new, renamed, divided, joined, by hand and gone", () =>
  compare([
    ["add", (w, c) => segmentPlan(w, c, { act: "add", name: "Bars", by: "what", rule: "size <= 5", say: "Two a week" }), ["market.py", "segment", "add", "Bars", "--in", "what", "--rule", "size <= 5", "--say", "Two a week"]],
    ["rename", (w, c) => segmentPlan(w, c, { act: "change", id: "Bars".toLowerCase(), name: "Small bars", rule: "size <= 5", say: "Two a week" }), ["market.py", "segment", "rename", "bars", "Small bars"]],
    ["split", (w, c) => segmentPlan(w, c, { act: "split", id: "often", name: "Every week", rule: "nights >= 20", say: "" }), ["market.py", "segment", "split", "often", "Every week", "--rule", "nights >= 20"]],
    ["by hand", (w) => tagPlan(w, row(w, "C0007"), "bars", "in"), ["market.py", "segment", "tag", "C0007", "bars"]],
    ["and another", (w) => tagPlan(w, row(w, "C0007"), "every_week", "out"), ["market.py", "segment", "tag", "C0007", "no-every_week"]],
    ["merge", (w, c) => segmentPlan(w, c, { act: "merge", id: "groups", with: "bars" }), ["market.py", "segment", "merge", "groups", "bars"]],
    ["merge two that are counted", (w, c) => segmentPlan(w, c, { act: "merge", id: "houses", with: "rooms", name: "Restaurants", rule: "type = restaurant" }), ["market.py", "segment", "merge", "houses", "rooms", "Restaurants", "--rule", "type = restaurant"]],
    ["remove", (w, c) => segmentPlan(w, c, { act: "remove", id: "every_week" }), ["market.py", "segment", "remove", "every_week"]],
  ]));

onExample("the profile has a version that says who changes tier", () =>
  compare([
    ["another rule", (w, c) => profilePlan(w, c, { ...w.market, criteria: w.market.criteria.map((x) => (x.id === "van" ? { ...x, kind: "adds" } : x)) }, "manolo", "There is a van now"), ["market.py", "criterion", "van", "kind=adds", "--by", "manolo", "--why", "There is a van now", "--write"]],
    ["one less", (w, c) => profilePlan(w, c, { ...w.market, criteria: w.market.criteria.filter((x) => x.id !== "alone") }, "tom", "Two of them pay"), ["market.py", "criterion", "alone", "--remove", "--by", "tom", "--why", "Two of them pay", "--write"]],
    ["the table takes the tiers", (w) => fitPlan(w), ["market.py", "fit", "--write"]],
  ]));

onExample("facts: a new one, one that nobody had, one that does not agree, a guess", () =>
  compare([
    ["a condition", (w) => factPlan(w, row(w, "C0024"), "van", { value: "yes", sure: "told", source: "I0127", by: "tom" }), ["facts.py", "add", "C0024", "van", "yes", "--sure", "told", "--source", "I0127", "--by", "tom"]],
    ["it was empty", (w) => factPlan(w, row(w, "C0024"), "size", { value: "9", sure: "told", source: "I0127", by: "tom", quote: "Nine, she says" }), ["facts.py", "add", "C0024", "size", "9", "--sure", "told", "--source", "I0127", "--by", "tom", "--quote", "Nine, she says"]],
    ["it does not agree", (w) => factPlan(w, row(w, "C0024"), "size", { value: "40", sure: "published", source: "Their website", by: "tom" }), ["facts.py", "add", "C0024", "size", "40", "--sure", "published", "--source", "Their website", "--by", "tom"]],
    ["somebody settles it", (w) => {
      const f = w.facts.now("C0024", "size", 730, 20)!;
      return settlePlan(w, row(w, "C0024"), "size", w.facts.one(f.against[0]), "tom", "The page is of the group");
    }, ["facts.py", "settle", "K0072", "--by", "tom", "--why", "The page is of the group"]],
    ["nothing there", (w) => factPlan(w, row(w, "C0021"), "website", { value: "", sure: "nothing", source: "search", by: "tom" }), ["facts.py", "nothing", "C0021", "website", "--source", "search", "--by", "tom"]],
    ["a guess that can be used", (w) => {
      const f = w.facts.now("P0049", "email")!;
      return acceptPlan(row(w, "P0049"), f, "email", "manolo");
    }, ["facts.py", "accept", "K0067", "--by", "manolo"]],
  ]));
