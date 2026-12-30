// What comes from a file is an address only if it can do no harm, and validate.py thinks the same.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { badScheme, decode, isScreen, mailHref, safeHref, telHref } from "../src/lib/text/address";
import { openIn } from "../src/lib/gtm/messages";
import { Conflict } from "../src/lib/github/saver";
import { opNewView } from "../src/lib/brain/views";
import { onExample, python, pythonAnswers, withCopy } from "./brain";

const ADDRESSES = ["https://example.com", "HTTP://example.com", "mailto:ana@example.com", "tel:+353", "notes/a.md", "../a.md#b", "#/app/people", "//example.com", "",
  "javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "java\nscript:alert(1)", "java\tscript:alert(1)", "\u0001javascript:alert(1)", "data:text/html,<script>", "vbscript:x", "file:///etc/passwd", "blob:x"];

test("the app and Python refuse the same addresses", () => {
  const theirs = JSON.parse(python(["-c", "import sys,json;sys.path.insert(0,'scripts');from common import bad_address;print(json.dumps([bool(bad_address(a)) for a in json.load(sys.stdin)]))"], JSON.stringify(ADDRESSES)));
  assert.deepEqual(ADDRESSES.map((a) => badScheme(a) !== null), theirs);
  assert.equal(ADDRESSES.filter((a) => badScheme(a)).length, 10);
  assert.equal(safeHref("javascript:alert(1)"), undefined);
  assert.equal(safeHref("https://example.com"), "https://example.com");
});

test("a view only opens a screen of the app", () => {
  for (const l of ["#/app", "#/app/people?q=a", "#/app?x=1"]) assert.ok(isScreen(l), l);
  for (const l of ["javascript:alert(1)//#/app", "#/apple", "https://example.com/#/app", "#/", "", undefined]) assert.ok(!isScreen(l), String(l));
  assert.throws(() => opNewView("x", "javascript:alert(1)", "").apply(null), Conflict);
});

onExample("validate.py refuses a view and a document that would run something", () =>
  withCopy((dir) => {
    writeFileSync(join(dir, "crm/views.csv"), 'view_id,name,link,owner,created\nV0001,Bad,javascript:alert(1),,2027-03-16\n');
    writeFileSync(join(dir, "playbooks/x.md"), "---\ntitle: X\nupdated: 2027-03-16\nsource: x\nstatus: live\n---\n[a](javascript:alert(1))\n");
    const says = pythonAnswers(["scripts/validate.py"], dir);
    assert.match(says, /V0001 has a link that does not open a screen/);
    assert.match(says, /x\.md has a link that starts with javascript/);
  }));

test("an email in a table cannot add somebody else to the message", () => {
  assert.equal(mailHref("ana+b@example.com"), "mailto:ana+b@example.com");
  assert.equal(mailHref("a@example.com?bcc=b@example.com", { subject: "Hi & bye" }), "mailto:a@example.com%3Fbcc%3Db@example.com?subject=Hi%20%26%20bye");
  assert.equal(openIn("email", "one\ntwo", { email: "a@example.com" })!.href, "mailto:a@example.com?body=one%0D%0Atwo");
  assert.equal(telHref("+353 (87) 1-2"), "tel:+353 87 1-2".replace(/[ -]/g, ""));
});

test("a % in the address of the page is only a %", () => {
  assert.equal(decode("100%"), "100%");
  assert.equal(decode("a%20b"), "a b");
});
