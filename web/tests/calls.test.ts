import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { knownFor, leavesOf, SAMPLE, sampleHeard, sampleNotes, sampleWho, type Work } from "../src/lib/meetings/calls";
import { clock } from "../src/lib/meetings/callsHere";
import { type Config, setConfig, withDefaults } from "../src/lib/brain/config";
import { CONSENT } from "../src/lib/meetings/consent";
import { isDraft, messageOf, newInteraction, opEditDraft, opNewInteraction, translationOf } from "../src/lib/crm/interactions";
import { MEETING, readMeeting } from "../src/lib/meetings/meetings";
import { leftOpen, notesPrompt, opAnswered, openWith, preparedFor, questionsOf } from "../src/lib/meetings/questions";
import { opBack, opNoSpelling, opRewrite, opSpelling, spelled, spellingsOf, spellTurns } from "../src/lib/meetings/spellings";
import { briefOf } from "../src/lib/crm/brief";
import { everythingSaid, saidWith } from "../src/lib/crm/said";
import type { Doc, Library } from "../src/lib/docs/library";
import { splitFront } from "../src/lib/docs/docs";
import { formOf, HOST, MODEL, priceOf, troubleOf } from "../src/lib/meetings/scribe";
import { meetingDoc } from "../src/lib/docs/templates";
import { fromScribe, fromSubtitles, guessNames, linesOf, readHeard, sideBySide, sidesOf, termsOf, transcriptDoc, turnsOf, voicesOf, whenOf, type Word } from "../src/lib/meetings/transcript";
import { languageSeen, translateDoc, translateHere } from "../src/lib/meetings/translate";
import { citedIn, familyOf, languageCode, languageOf, recordedCalls, twinOf } from "../src/lib/docs/twins";
import { crmOf, onExample, python, pythonSays, root, text, useExample, withCopy } from "./brain";

const word = (text: string, start: number, end: number, voice = 0): Word => ({ text, start, end, type: "word", speaker_id: `speaker_${voice}` });
// The shape of https://elevenlabs.io/docs/api-reference/speech-to-text/convert, made by hand. Nobody was asked.
const ANSWER = {
  language_code: "fra",
  language_probability: 0.98,
  text: "Bonjour Marie, c'est Manolo. Bonjour Manolo.",
  audio_duration_secs: 9.4,
  words: [
    word("Bonjour", 0.5, 0.9), { text: " ", start: 0.9, end: 1, type: "spacing", speaker_id: "speaker_0" }, word("Marie,", 1, 1.4), { text: " ", type: "spacing", speaker_id: "speaker_0" },
    word("c'est", 1.5, 1.7), { text: " ", type: "spacing", speaker_id: "speaker_0" }, word("Manolo.", 1.7, 2.1),
    { text: "(laughs)", start: 2.2, end: 2.6, type: "audio_event", speaker_id: "speaker_1" },
    word("Bonjour", 3, 3.4, 1), { text: " ", type: "spacing", speaker_id: "speaker_1" }, word("Manolo.", 3.4, 3.8, 1),
    word("Bien", 8.9, 9.1, 1),
  ],
};
const KNOWN = [{ id: "manolo", name: "Manolo", ours: true }, { id: "sara", name: "Sara Kim", ours: true }, { id: "P1", name: "Marie Le Goff", ours: false }];

const acme = (more: object = {}) => setConfig(withDefaults({ company: "Acme", ...more } as Partial<Config>));
before(() => acme());

test("the answer of the service becomes turns, and a long silence opens another one", () => {
  const heard = fromScribe(ANSWER, MODEL);
  assert.equal(heard.language, "fr");
  assert.equal(heard.seconds, 9.4);
  const turns = turnsOf(heard.words);
  assert.deepEqual(turns.map((t) => [t.voice, t.text]), [["speaker_0", "Bonjour Marie, c'est Manolo."], ["speaker_1", "Bonjour Manolo."], ["speaker_1", "Bien"]]);
  assert.deepEqual(voicesOf(turns).map((v) => v.voice), ["speaker_0", "speaker_1"]);
  assert.deepEqual(turnsOf(fromScribe({ text: "Only text" }, MODEL).words).map((t) => t.text), ["Only text"]);
});

test("a name is proposed only with a reason", () => {
  const turns = turnsOf(ANSWER.words);
  const g = guessNames(turns, KNOWN);
  assert.equal(g.speaker_0.name, "Manolo");
  assert.equal(g.speaker_1.name, "Marie Le Goff");
  assert.match(g.speaker_0.why, /Says so at 00:01|Says so/);
  // Two people with the same first name: nobody is proposed.
  assert.equal(guessNames(turns, [...KNOWN, { id: "P2", name: "Manolo Smith", ours: false }]).speaker_0?.id === "manolo", false);
  // Nothing that says it, and nothing is said.
  assert.deepEqual(guessNames([{ voice: "a", start: 0, end: 1, text: "Yes" }, { voice: "b", start: 1, end: 2, text: "No" }], KNOWN), {});
  // The two channels of a recorded call say which side each voice was on.
  const levels = { step: 1, mic: [0.3, 0.3, 0, 0], call: [0, 0, 0.3, 0.3] };
  const two = [{ voice: "a", start: 0, end: 2, text: "Yes" }, { voice: "b", start: 2, end: 4, text: "No" }];
  assert.deepEqual(sidesOf(two, levels), { a: "us", b: "them" });
  const by = guessNames(two, [KNOWN[0], KNOWN[2]], { levels });
  assert.equal(by.a.id, "manolo");
  assert.equal(by.b.id, "P1");
});

test("the day is read from the name that each program gives, and never made up", () => {
  for (const [name, date, time] of [
    ["2027-03-16 10-02-11.mkv", "2027-03-16", "10:02"],
    ["GMT20270316-100211_Recording.mp4", "2027-03-16", "10:02"],
    ["PTT-20270316-WA0001.opus", "2027-03-16", ""],
    ["WhatsApp Audio 2027-03-16 at 10.02.11.ogg", "2027-03-16", "10:02"],
    ["call-2027-03-16-coop.webm", "2027-03-16", ""],
  ])
    assert.deepEqual(whenOf(name), { date, time }, name);
  for (const name of ["New Recording 12.m4a", "20271399.wav", "call.webm"]) assert.equal(whenOf(name), null, name);
});

test("the text that a meeting tool gives keeps its names", () => {
  const vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.500\nMarie Le Goff: Good morning.\n\n2\n00:00:04.000 --> 00:00:06.000\n<v Manolo>Hello Marie</v>\n";
  const heard = fromSubtitles(vtt)!;
  assert.deepEqual(turnsOf(heard.words).map((t) => [t.voice, t.start, t.text]), [["Marie Le Goff", 1, "Good morning."], ["Manolo", 4, "Hello Marie"]]);
  assert.equal(guessNames(turnsOf(heard.words), KNOWN, heard)["Marie Le Goff"].id, "P1");
  assert.equal((readHeard("a.srt", "1\n00:01:02,500 --> 00:01:04,000\nYes") as { words: Word[] }).words[0].start, 62.5);
  assert.match(readHeard("a.json", "{}") as string, /not a transcript/);
  assert.match(readHeard("a.json", "{") as string, /cannot be read/);
  assert.match(readHeard("a.vtt", "nothing") as string, /no text/);
});

test("what goes to the service, what it costs and what it says when it fails", () => {
  const f = formOf(new File(["x"], "a.webm", { type: "audio/webm" }), { language: "fr", speakers: 2, terms: ["Coop de Penfoul"] });
  assert.equal(f.get("model_id"), "scribe_v3");
  assert.equal(f.get("diarize"), "true");
  assert.equal(f.get("num_speakers"), "2");
  assert.equal(f.get("language_code"), "fr");
  assert.deepEqual(f.getAll("keyterms"), ["Coop de Penfoul"]);
  assert.equal(formOf(new File(["x"], "a"), {}).get("language_code"), null);
  assert.equal(priceOf(3600, false), 0.2);
  assert.equal(priceOf(3600, true), 0.25);
  assert.match(troubleOf(401, JSON.stringify({ detail: { status: "missing_permissions", message: "The API key is missing the permission speech_to_text" } })), /Speech to Text allowed/);
  assert.match(troubleOf(401, JSON.stringify({ detail: { message: "This request exceeds your quota" } })), /no credits/);
  assert.match(troubleOf(401, "nonsense"), /does not accept that key/);
  assert.match(troubleOf(422, JSON.stringify({ detail: [{ msg: "file is empty" }] })), /file is empty/);
  assert.match(troubleOf(503, ""), /still here/);
  assert.deepEqual(termsOf(["Coop de Penfoul;Penfoul", "C0003", "a", "x".repeat(60), "one two three four five six"]), ["Coop de Penfoul", "Penfoul"]);
});

test("the page may talk to that host and to no other new one", () => {
  const csp = text("web/vite.config.ts").match(/connect-src([^;`"]*)/)![1];
  assert.ok(csp.includes(HOST));
  assert.equal(csp.match(/elevenlabs/g)!.length, 1);
  assert.doesNotMatch(csp, /https:\/\/\*|\s\*/);
});

test("the app and the Python script write the same transcript", () => {
  const turns = turnsOf(ANSWER.words);
  const s = { title: "Coop, prices", date: "2027-03-05", made_by: "turned into text by a test", names: { speaker_0: "Manolo" }, company: "C0003", people: ["manolo", "P0003"], language: "fr", seconds: 3725.4, marks: [{ at: 62, note: "price" }, { at: 3700, note: "" }], by: "Manolo" };
  const code = `import sys,json; sys.path.insert(0,"scripts"); import recordings as r; w,s=json.load(sys.stdin); t=r.turns_of(w); print(json.dumps([t, r.document(t,s["title"],s["date"],s["made_by"],s["names"],s["company"],s["people"],s["language"],s["seconds"],s["marks"],s["by"]), r.document(t,"x","2027-03-05","m")]))`;
  acme({ today: JSON.parse(text("brain.json")).today });
  const [theirs, doc, bare] = JSON.parse(python(["-c", code], JSON.stringify([ANSWER.words, s])));
  assert.deepEqual(theirs, turns);
  assert.equal(transcriptDoc(turns, s), doc);
  assert.equal(transcriptDoc(turns, { title: "x", date: "2027-03-05", made_by: "m" }), bare);
  assert.deepEqual(linesOf(doc).map((l) => [l.at, l.name]), [["00:01", "Manolo"], ["00:03", "Voice 2"], ["00:09", "Voice 2"]]);
  assert.equal(clock(3725.4), "1:02:05");
});

test("a document and its translation go together", () => {
  const paths = ["archive/2027-03-05-transcript-coop.md", "archive/2027-03-05-transcript-coop.en.md", "meetings/2027-03-05-a.md", "meetings/2027-03-05-a.fr.md", "notes/x.de.md"];
  const has = (p: string) => paths.includes(p);
  assert.deepEqual(twinOf(paths[1], has), { original: paths[0], language: "en" });
  assert.equal(twinOf("notes/x.de.md", has), null); // there is no notes/x.md
  assert.deepEqual(familyOf(paths[3], paths), { original: paths[2], twins: [{ path: paths[3], language: "fr" }] });
  assert.equal(MEETING.test(paths[2]), true);
  assert.equal(MEETING.test(paths[3]), false);
  assert.deepEqual(citedIn("See ../archive/2027-03-05-transcript-coop.en.md and 2027-03-05-transcript-coop.md"), [paths[0]]);
  const rows = sideBySide([{ at: "00:01", name: "a", text: "un" }, { at: "00:01", name: "b", text: "deux" }, { at: "00:09", name: "a", text: "trois" }], [{ at: "00:01", name: "a", text: "one" }, { at: "00:01", name: "b", text: "two" }]);
  assert.deepEqual(rows.map((r) => r.twin?.text ?? null), ["one", "two", null]);
});

test("the language of somebody, of a text and of a meeting", () => {
  assert.equal(languageCode("French"), "fr");
  assert.equal(languageCode("fra"), "fr");
  assert.equal(languageCode("whatever"), "");
  assert.equal(languageOf({ written_in: "fr", prefers: "email" }), "fr");
  assert.equal(languageOf({ prefers: "phone, mornings, in French" }), "fr");
  assert.equal(languageOf({ prefers: "email, in the mornings" }), "");
  assert.equal(languageSeen("Bonjour, est-ce que vous pouvez nous envoyer les prix pour la semaine prochaine ?"), "fr");
  assert.equal(languageSeen("Good morning, could you send us the prices for the next week?"), "en");
  assert.equal(languageSeen("Buenos días, nos puede enviar los precios para la semana que viene?"), "es");
  assert.equal(languageSeen("Guten Morgen, können Sie uns die Preise für die nächste Woche schicken?"), "de");
  assert.equal(languageSeen("Ok 12"), "");
  for (const [l, t] of Object.entries(CONSENT)) if (l !== "gl") assert.equal(languageSeen(t), l, l);
  acme({ today: "2027-03-16" });
  const doc = meetingDoc({ kind: "prepare", company: "Coop", companyId: "", person: "Marie", topic: "trial", date: "2027-03-20", time: "", place: "", ours: "Manolo", spokenIn: "fr" }, "manolo");
  assert.equal(readMeeting(doc.path, doc.text).spokenIn, "fr");
  assert.doesNotMatch(meetingDoc({ kind: "notes", company: "Coop", companyId: "", person: "", topic: "", date: "2027-03-20", time: "", place: "", ours: "" }, "manolo").text, /spoken_in/);
});

test("the translator of the browser, when there is one, keeps the headings and the tables", async () => {
  await assert.rejects(translateHere(["x"], "fr", "en"), /no translator/);
  const g = globalThis as { Translator?: unknown };
  g.Translator = { availability: async (o: { sourceLanguage: string }) => (o.sourceLanguage === "gl" ? "unavailable" : "available"), create: async () => ({ translate: async (t: string) => t.toUpperCase(), destroy: () => undefined }) };
  try {
    assert.deepEqual(await translateHere(["un\n\ndeux"], "fr", "en"), ["UN\n\nDEUX"]);
    assert.equal(await translateDoc("# titre\n\n- un\n1. deux\n\n| a | b |\n|---|---|\n\n```\ncode\n```", "fr", "en"), "# TITRE\n\n- UN\n1. DEUX\n\n| A | B |\n|---|---|\n\n```\ncode\n```");
    await assert.rejects(translateHere(["x"], "gl", "en"), /does not have Galician to English/);
  } finally {
    delete g.Translator;
  }
});

const workOf = (over: Partial<Work> = {}): Work => ({ heard: sampleHeard(), names: { speaker_0: "Solenn Vern", speaker_1: "Manolo" }, who: { company_id: "C0024", person_id: "P0024", company: "", person: "", role: "" }, language: "fr", title: SAMPLE.title, date: SAMPLE.date, time: "", summary: SAMPLE.summary, owner: "manolo", due: SAMPLE.date, ...over });
// A copy of the example that the app writes in, as it does in the browser.
const writer = async (dir: string) => {
  const touched = new Set<string>();
  const read = (p: string) => (existsSync(join(dir, p)) ? text(p, dir) : null);
  const run = (ops: { path: string; apply: (t: string | null) => string }[]) => {
    for (const o of ops) {
      const out = o.apply(read(o.path));
      if (out) writeFileSync(join(dir, o.path), out);
      else python(["-c", "import os,sys; os.remove(sys.argv[1])", join(dir, o.path)]);
      touched.add(o.path);
    }
  };
  return { read, run, touched };
};

onExample("a recording leaves its text, its contact and the follow-up, and it all comes back", () =>
  withCopy(async (dir) => {
    useExample();
    python(["-c", "import os,sys; os.makedirs(sys.argv[1], exist_ok=True)", join(dir, "archive")]);
    const crm = await crmOf(dir);
    const { read, run, touched } = await writer(dir);
    const was = Object.fromEntries(["crm/interactions.csv", "crm/follow-ups.csv", "crm/companies.csv", "crm/people.csv", "crm/deals.csv"].map((p) => [p, read(p)]));
    const known = knownFor(crm, sampleWho(crm), "manolo");
    const guess = guessNames(turnsOf(sampleHeard().words), known);
    assert.equal(guess.speaker_1.name, "Manolo");
    assert.equal(guess.speaker_0.id, "P0024");

    const one = leavesOf(workOf(), "sample", [], crm, "manolo", (p) => !!read(p));
    run(one.ops);
    assert.match(one.path, /^archive\/2027-03-16-transcript-[a-z-]+\.md$/);
    assert.match(read(one.path)!, /the sample call of the example/);
    const after = await crmOf(dir);
    const contact = after.interactions[after.interactions.length - 1];
    assert.equal(contact.channel, "call");
    assert.ok(contact.summary.endsWith(one.path));
    const todo = after.followUps.find((f) => f.source === one.path)!;
    assert.equal(todo.status, "open");
    assert.deepEqual(recordedCalls([one.path], after).map((r) => [r.company?.company_id, r.notes]), [["C0024", []]]);

    const two = sampleNotes(one.path, read(one.path)!, after);
    run(two.ops);
    const done = await crmOf(dir);
    assert.equal(done.deals.find((d) => d.deal_id === SAMPLE.deal_id)!.stage, SAMPLE.deal.stage);
    assert.equal(done.followUps.find((f) => f.source === one.path)!.status, "done");
    assert.equal(done.followUps.filter((f) => f.source === SAMPLE.notes_path).length, 2);
    assert.deepEqual(recordedCalls([one.path], done)[0].notes, [SAMPLE.notes_path]);
    const twin = read(one.path.replace(".md", ".en.md"))!;
    assert.deepEqual(linesOf(twin).map((l) => l.at), linesOf(read(one.path)!).map((l) => l.at));
    assert.doesNotMatch(twin + read(one.path), /\{company\}/);
    // The deal had a step that was late, and it is not any more. Nothing else changes in what the checks say.
    const late = (d?: string) => pythonSays(["scripts/crm.py", "check"], d).trim().split("\n");
    const [now, then] = [late(dir), late()];
    assert.deepEqual(then.filter((l) => !now.includes(l)).map((l) => l.match(/\((\w+)\)$/)![1]), [SAMPLE.deal_id]);
    assert.deepEqual(now.filter((l) => !then.includes(l)), []);

    run(two.undo);
    run(one.undo);
    for (const [p, t] of Object.entries(was)) assert.equal(read(p), t, p);
    assert.equal(read(one.path), null);
    assert.ok(touched.size >= 7);
  }));

onExample("a call with somebody new adds them first, and two calls of one day do not collide", () =>
  withCopy(async (dir) => {
    useExample();
    python(["-c", "import os,sys; os.makedirs(sys.argv[1], exist_ok=True)", join(dir, "archive")]);
    const crm = await crmOf(dir);
    const { read, run } = await writer(dir);
    const w = workOf({ who: { company_id: "", person_id: "", company: "Ría Nova", person: "Uxía Rey", role: "Owner" }, names: { speaker_0: "Uxía Rey", speaker_1: "Manolo" }, language: "gl", title: "" });
    const a = leavesOf(w, "file", [{ at: 5, note: "price" }], crm, "manolo", (p) => !!read(p));
    run(a.ops);
    assert.equal(a.path, "archive/2027-03-16-transcript-ria-nova.md");
    const after = await crmOf(dir);
    const c = after.companies.find((x) => x.name === "Ría Nova")!;
    const p = after.people.find((x) => x.name === "Uxía Rey")!;
    assert.match(read(a.path)!, new RegExp(`company: ${c.company_id}\\npeople: manolo, ${p.person_id}`));
    assert.match(read(a.path)!, /## Marked during the call\n\n- 00:05 price/);
    assert.equal(leavesOf(w, "file", [], after, "manolo", (x) => !!read(x)).path, "archive/2027-03-16-transcript-ria-nova-2.md");
    assert.throws(() => run([leavesOf(w, "file", [], crm, "manolo", () => false).ops.find((o) => o.path === a.path)!]), /already/);
  }));

onExample("a translation is kept apart from the message, and goes when the message changes", () =>
  withCopy(async (dir) => {
    useExample();
    const crm = await crmOf(dir);
    const { run } = await writer(dir);
    const row = newInteraction({ company_id: "C0024", person_id: "P0024", channel: "email", direction: "draft", summary: "Bonjour Solenn,\n\nVoici les prix.", translation: "Good morning Solenn,\n\nHere are the prices." }, "manolo");
    run([opNewInteraction(row, "x")]);
    const mine = (await crmOf(dir)).interactions.at(-1)!;
    assert.ok(isDraft(mine));
    assert.equal(messageOf(mine), "Bonjour Solenn,\nVoici les prix.");
    assert.equal(translationOf(mine), "Good morning Solenn,\nHere are the prices.");
    assert.match(pythonSays(["scripts/crm.py", "show", "Solenn Vern"], dir), /Translated: «Good morning Solenn/);
    run([opEditDraft(mine, "Bonjour,")]);
    assert.equal(translationOf((await crmOf(dir)).interactions.at(-1)!), "");
    assert.match(pythonSays(["scripts/validate.py"], dir), /OK|^(?!.*translation).*$/s);
    void crm;
  }));

onExample("the call of the example is listed with its notes", async () => {
  useExample();
  const crm = await crmOf();
  const list = python(["-c", "import os; print('\\n'.join('archive/'+f for f in os.listdir('archive')))"]).trim().split("\n");
  const [r] = recordedCalls(list, crm);
  assert.equal(r.company?.company_id, "C0003");
  // Its notes, and the page of the next call that begins from it.
  assert.deepEqual(r.notes, ["meetings/2027-03-05-coop-de-penfoul-shared-tasting.md"]);
  assert.deepEqual(r.twins.map((t) => t.language), ["en"]);
  const lines = linesOf(readFileSync(join(root, r.path), "utf8"));
  assert.ok(sideBySide(lines, linesOf(readFileSync(join(root, r.twins[0].path), "utf8"))).every((x) => x.twin && x.twin.text !== x.line.text));
});

const PAGE = `---
title: T
updated: 2027-01-01
source: x
status: live
---

# T

## Questions

- [ ] Did the board say yes?
  If it is short: what is missing?
- How many would you want?
- [x] Who decides? (01:39)

## Not answered

- pending
- Who the others are.

## What was said
`;

test("what somebody ticked during a call goes into its page, and comes out again", () => {
  const was = questionsOf(PAGE);
  assert.deepEqual(was.map((q) => [q.text, q.box, q.done, q.at]), [["Did the board say yes?", true, false, ""], ["How many would you want?", false, false, ""], ["Who decides?", true, true, "01:39"]]);
  assert.deepEqual(leftOpen(PAGE), ["Did the board say yes?", "Who the others are."]);
  const done = opAnswered("meetings/x.md", was, { 0: "00:41" }, "ana").apply(PAGE)!;
  assert.match(done, /^- \[x\] Did the board say yes\? \(00:41\)\n {2}If it is short/m);
  assert.match(done, /^- \[ \] How many would you want\?$/m);
  assert.deepEqual(leftOpen(done), ["How many would you want?", "Who the others are."]);
  const back = opAnswered("meetings/x.md", was, { 0: "00:41" }, "ana", true).apply(done)!;
  assert.match(back, /^- \[ \] Did the board say yes\?$/m);
  assert.throws(() => opAnswered("meetings/x.md", was, { 0: "" }, "ana").apply(PAGE.replace("Did the board", "Will the board")), /changed the questions/);
});

test("a name is corrected once, in this call and in the next ones", () => {
  const list = [{ heard: "Penfool", right: "Penfoul" }, { heard: "coop de Penfool", right: "Coop de Penfoul" }];
  assert.equal(spelled("The coop  de penfool and PENFOOL, not Penfoolish", list), "The Coop de Penfoul and Penfoul, not Penfoolish");
  const turns = [{ voice: "a", start: 0, end: 1, text: "Nothing here" }];
  assert.deepEqual(spellTurns(turns, list), { turns, used: [] });
  const one = opSpelling({ heard: " Smith,  and son ", right: "Smythe" }, "ana").apply(null)!;
  assert.deepEqual(spellingsOf(one).map((s) => [s.heard, s.right, s.by]), [["Smith, and son", "Smythe", "ana"]]);
  assert.throws(() => opSpelling({ heard: "smith, and son", right: "Other" }, "ana").apply(one), /already written/);
  assert.equal(opNoSpelling("Smith, and son").apply(one), "heard,right,by,date\n");
  const doc = "# T\n\nAna, 1 min.\n\n## Turn by turn\n\n**[00:01] Ana:** Penfool.\n";
  const op = opRewrite("archive/x.md", list[0], "x");
  const now = op.apply(doc)!;
  assert.equal(now, "# T\n\nAna, 1 min.\n\nWritten right from context/spellings.csv: \"Penfool\" is Penfoul.\n\n## Turn by turn\n\n**[00:01] Ana:** Penfoul.\n");
  assert.match(opRewrite("archive/x.md", { heard: "Ana", right: "Anna" }, "x").apply(now)!, /csv: "Penfool" is Penfoul, "Ana" is Anna\.\n/);
  assert.equal(opBack(op, doc).apply(now), doc);
});

test("the prompt for the notes names the page that was prepared", () => {
  assert.match(notesPrompt("archive/a.md", "fr", "meetings/b.md"), /prepared in meetings\/b\.md, so complete that page.*It is in French\. First write its translation into English in archive\/a\.en\.md/);
  assert.doesNotMatch(notesPrompt("archive/a.md", "en"), /translation|prepared/);
  assert.match(notesPrompt("archive/a.md", null), /If it is not in English, first write/);
});

const SAYS = `
import json, sys
sys.path.insert(0, "scripts")
import recordings as r
print(json.dumps({
  "open": r.left_open(sys.argv[1]),
  "with": r.open_with("C0003"),
  "said": sorted([s["path"], s["at"], s["who"], s["side"], s["company"]] for s in r.everything()),
  "spelt": r.document(*[r.spelled([{"voice": "a", "start": 1, "end": 70, "text": "Coop de penfool, and Rosveur"}])[0], "T", "2027-03-01", "made by x"], spelt=r.spelled([{"voice": "a", "start": 1, "end": 70, "text": "Coop de penfool, and Rosveur"}])[1]),
}))`;
onExample("the app and scripts/recordings.py read the same round of a call", async () => {
  useExample();
  const crm = await crmOf();
  const theirs = JSON.parse(python(["-c", SAYS, PAGE])) as { open: string[]; with: [string, string[]]; said: string[][]; spelt: string };
  assert.deepEqual(leftOpen(PAGE), theirs.open);
  const last = openWith(crm, "C0003")!;
  assert.deepEqual([last.from.path, last.open], theirs.with);
  const paths = python(["-c", "import sys; sys.path.insert(0,'scripts'); import common; print('\\n'.join(p for p, _, _ in common.documents()))"]).trim().split("\n");
  const lib = { docs: [], byPath: new Map(paths.map((p) => [p, { path: p, body: splitFront(readFileSync(join(root, p), "utf8")).body } as Doc])) } as Library;
  const all = everythingSaid(crm, lib, paths);
  assert.deepEqual(all.map((s) => [s.path, s.at, s.who, s.side, s.company]).sort(), theirs.said.sort());
  const { turns, used } = spellTurns([{ voice: "a", start: 1, end: 70, text: "Coop de penfool, and Rosveur" }], spellingsOf(readFileSync(join(root, "context/spellings.csv"), "utf8")));
  assert.equal(transcriptDoc(turns, { title: "T", date: "2027-03-01", made_by: "made by x", spelt: used }), theirs.spelt);
  // Found by its translation, with the minute.
  const [hit] = saidWith(all, { company: "C0003", q: "january put off", them: true });
  assert.deepEqual([hit.kind, hit.at, hit.who], ["call", "02:14", "Marie Le Goff"]);
  assert.ok(saidWith(all, { questions: true }).every((s) => s.side === "them" && s.text.includes("?")));
});

onExample("the next preparation begins with what the last call left open", async () => {
  useExample();
  const crm = await crmOf();
  const b = briefOf(crm, "C0003", "P0003", []);
  assert.match(b.known, /Left open last time\.\*\*\n {2}- Who the other two restaurants are\./);
  assert.match(b.known, /word for word\]\(\.\.\/archive\/2027-03-05-transcript-coop-de-penfoul\.md\)/);
  assert.equal(b.questions[0], "Still open: Who the other two restaurants are.");
  const page = preparedFor(crm, "C0003")!;
  assert.equal(page.path, "meetings/2027-03-19-coop-de-penfoul-after-the-board.md");
  assert.equal(questionsOf(page.body).length, 5);
  assert.equal(preparedFor(crm, "C0001"), null);
  // The page in the other language has the same questions, in the same order.
  assert.equal(questionsOf(readFileSync(join(root, page.path.replace(".md", ".fr.md")), "utf8")).length, 5);
});
