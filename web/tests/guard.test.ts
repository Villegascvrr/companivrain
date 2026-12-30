import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type About, guard, GUARD_PATH, parseRules, splitSubject, toRegExp, withSubject } from "../src/lib/gtm/guard";
import { aboutPerson, filesOf } from "../src/lib/gtm/guardAbout";
import { parseRows } from "../src/lib/tables/csv";
import { isDraft, messageOf } from "../src/lib/crm/interactions";
import { crmOf, onExample, python, root, text, useExample } from "./brain";

const CHANNELS = ["email", "whatsapp", "linkedin"];
const SCRIPT = `
import json, sys
sys.path.insert(0, "scripts")
import guard
print(json.dumps([guard.check(m, c) for m, c in json.loads(sys.stdin.read())]))`;
const TRICKY = [
  "",
  "   \n ",
  "Hi Yann,\n\nI hope this email finds you well. Just checking in!",
  "Just wanted to follow up, touch base and circle back — ASAP!!",
  "Our revolutionary, game-changing solution leverages AI to unlock value.",
  "Is it cold? Is it wet? Is it deep? Is it far?",
  "See https://example.com/?a=1?b=2 and call +353 20 910 5678.",
  "Señor Núñez, ¿le va bien? Él sí. L’Écluse et Kérbrat, déjà vu.",
  "It costs 1,900 euros, €1900, EUR 1.900 or 1900€, with a 20% discount.",
  "We guarantee 100% uptime. Guaranteed. No risk.",
  "Dear Sir/Madam,\nplease find attached [NAME] {{company}} <first name> TODO XXX",
  Array.from({ length: 400 }, (_, i) => `word${i}`).join(" "),
  "It's not just a chair, it's a promise.\n- one\n- two\n- three\n* four",
  "Best regards,\nInes\n--\nSent from my phone",
];

onExample("the app and scripts/guard.py find the same", async () => {
  useExample();
  const rules = parseRules(text(GUARD_PATH));
  const messages = [...TRICKY, ...(await crmOf()).interactions.map((i) => (isDraft(i) ? messageOf(i) : i.summary))];
  const cases = messages.flatMap((m) => CHANNELS.map((c) => [m, c] as const));
  const real = JSON.parse(python(["-c", SCRIPT], JSON.stringify(cases))) as unknown[];
  let found = 0;
  cases.forEach(([m, c], i) => {
    const ours = guard(m, c, rules);
    found += ours.length;
    assert.deepEqual(ours, real[i], `${c}: ${m.slice(0, 80)}`);
  });
  assert.ok(found > 10, "the messages have to trip some rules");
});

test("every pattern of the rules can be read, and Python's words have accents", () => {
  for (const r of parseRules(text(GUARD_PATH))) if (r.pattern) toRegExp(r.pattern);
  assert.ok(toRegExp("\\bcafé\\b").test("un café solo"));
  assert.ok(!toRegExp("\\bcaf\\b").test("un café solo"));
  assert.ok(toRegExp("\\A\\s*hi").test("  Hi there"));
  assert.ok(toRegExp("{{\\w+}}").test("dear {{name}}"));
});

type Sample = { id: string; good: boolean; language: string; channel: string; about: About; text: string; finds?: string[] };
const samples = JSON.parse(text("tests/messages.json")) as Sample[];
// The rules as they come. A company changes its own, and then these samples say nothing about them.
const SHIPPED = "blank/playbooks/guard.json";
const shipped = (name: string, work: () => void) => test(name, { skip: !existsSync(join(root, SHIPPED)) }, work);

shipped("the good messages pass with nothing to say, and the bad ones are caught for what is wrong with them", () => {
  const rules = parseRules(text(SHIPPED));
  assert.ok(samples.filter((s) => s.good).length >= 40 && samples.filter((s) => !s.good).length >= 40);
  for (const s of samples) {
    const found = guard(s.text, s.channel, rules, s.about).map((p) => p.id);
    if (s.good) assert.deepEqual(found, [], s.id);
    else assert.deepEqual(s.finds!.filter((id) => !found.includes(id)), [], s.id);
  }
});

const WITH = `
import json, sys
sys.path.insert(0, "scripts")
import guard
print(json.dumps([guard.check(m, c, a) for m, c, a in json.loads(sys.stdin.read())]))`;
test("the app and the script say the same of every sample, word by word", () => {
  const rules = parseRules(text(GUARD_PATH));
  const real = JSON.parse(python(["-c", WITH], JSON.stringify(samples.map((s) => [s.text, s.channel, s.about])))) as unknown[];
  samples.forEach((s, i) => assert.deepEqual(guard(s.text, s.channel, rules, s.about), real[i], s.id));
});

const PEOPLE = `
import json, sys
sys.path.insert(0, "scripts")
import guard
out = {}
for p, text in json.loads(sys.stdin.read()):
    about = guard.about_person(p)
    out[p] = [about["when"], about["cold"], about["silent"], about["others"], about["waiting"], about["sent"], about["twins"], about["never"], [guard.check(text, c, about) for c in ("email", "whatsapp")]]
print(json.dumps(out))`;
onExample("the app and the script know the same of every person of the example", async () => {
  useExample();
  const crm = await crmOf();
  const rules = parseRules(text(GUARD_PATH));
  const never = new Map(parseRows(text("crm/do-not-contact.csv")).map((r) => [r.address.toLowerCase(), r]));
  const pages = Object.fromEntries(filesOf(rules).map((f) => [f, text(f)]));
  // For each one, a message of ours that went to somebody else, with a figure that nobody knows.
  const said = crm.interactions.filter((i) => i.direction === "out");
  const cases = crm.people.map((p, n) => [p.person_id, `Hi ${crm.people[(n + 1) % crm.people.length].name},\n\n${said[n % said.length].summary} It is 37% more. ${crm.companies[n % crm.companies.length].name} has it.`]);
  const real = JSON.parse(python(["-c", PEOPLE], JSON.stringify(cases))) as Record<string, unknown[]>;
  for (const [person, message] of cases) {
    const about = aboutPerson(crm, { person }, rules, never, pages);
    assert.deepEqual([about.when, about.cold, about.silent, about.others, about.waiting, about.sent, about.twins, about.never, ["email", "whatsapp"].map((c) => guard(message, c, rules, about))], real[person], person);
  }
});

test("the subject of an email goes in one line above the text, and comes back", () => {
  assert.deepEqual(splitSubject(withSubject("Ribs for the terrace", "Hi Laura,\n\nHello.")), { subject: "Ribs for the terrace", body: "Hi Laura,\n\nHello." });
  assert.deepEqual(splitSubject("Hi Laura"), { subject: "", body: "Hi Laura" });
  assert.equal(withSubject(" ", "Hi"), "Hi");
});
