// How close we are to somebody, from what is written in the log. Run: npm --prefix web test
import assert from "node:assert/strict";
import { test } from "node:test";
import { relationOf } from "../src/lib/crm/relation";

const day = "2027-03-16";
const c = (date: string, direction: string, channel = "email") => ({ interaction_id: `I${date}`, date, direction, channel, by: "" });

test("one first call is not a strong relation, and the second time we hear from them it is", () => {
  const level = (...rows: ReturnType<typeof c>[]) => relationOf(rows, day).label;
  assert.equal(level(), "No contact");
  assert.equal(level(c("2027-03-15", "out")), "No answer");
  assert.equal(level(c("2027-03-15", "both", "call")), "Active");
  assert.equal(level(c("2027-03-01", "out"), c("2027-03-15", "both", "call")), "Active", "what we wrote is not something they said");
  assert.equal(level(c("2027-02-20", "both", "call"), c("2027-03-15", "both", "visit")), "Strong");
  assert.equal(level(c("2027-02-20", "in"), c("2027-03-15", "both", "call")), "Strong");
  assert.equal(level(c("2027-02-20", "in"), c("2027-03-01", "in"), c("2027-03-15", "in")), "Strong");
  assert.equal(level(c("2026-12-01", "both", "call")), "Cold");
});
