// The recorder in a real Chromium, with its fake microphone and a fake ElevenLabs. Nothing goes out of this computer.
//   npm run build && npx vite preview --port 4823
//   node tools/check-recorder.cjs http://127.0.0.1:4823/ [folder for the pictures]
// It needs Playwright, which is not one of the packages of the app: npm install -g playwright, and NODE_PATH=$(npm root -g).
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const [base = "http://127.0.0.1:4823/", shots] = process.argv.slice(2);

const word = (text, start, end, voice) => ({ text, start, end, type: "word", speaker_id: `speaker_${voice}` });
const ANSWER = { language_code: "fra", text: "", audio_duration_secs: 5, words: [word("Bonjour ", 0.2, 0.5, 0), word("Marie, ", 0.5, 0.8, 0), word("c'est ", 0.8, 1, 0), word("Manolo.", 1, 1.4, 0), word("Bonjour ", 2, 2.4, 1), word("Manolo.", 2.4, 2.8, 1)] };

(async () => {
  const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--auto-select-tab-capture-source-by-title=compani", "--autoplay-policy=no-user-gesture-required"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const wrong = [], out = [];
  const asked = [];
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => {
    const q = r.request();
    if (!q.url().startsWith("https://api.elevenlabs.io/")) { out.push(q.url()); return r.abort(); }
    asked.push({ url: q.url(), key: q.headers()["xi-api-key"], body: q.postDataBuffer()?.length ?? 0 });
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (q.method() === "OPTIONS") return r.fulfill({ status: 200, headers: cors });
    return q.headers()["xi-api-key"] === "good" ? r.fulfill({ status: 200, headers: cors, json: ANSWER }) : r.fulfill({ status: 401, headers: cors, json: { detail: { status: "invalid_api_key", message: "Invalid API key" } } });
  });
  let example = false;
  const open = async () => {
    const p = await context.newPage();
    p.on("pageerror", (e) => wrong.push(e.message));
    p.on("console", (m) => m.type() === "error" && !/401/.test(m.text()) && wrong.push(m.text()));
    await p.goto(`${base}#/app/record`);
    await p.getByRole("heading", { name: "Record a call" }).waitFor();
    example ||= (await p.getByRole("button", { name: "Use the sample recording" }).count()) > 0;
    return p;
  };
  const shot = async (p, name) => {
    if (!shots) return;
    for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(150);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, `${name} is ${wide} wider than the screen of ${w}`);
      await p.screenshot({ path: `${shots}/${name}-${w}.png`, fullPage: true });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  const clock = async (p) => (await p.locator(".rec-clock").innerText()).match(/\d\d:\d\d/)[0];
  const record = async (p, how) => {
    await p.getByRole("button", { name: how }).click();
    assert.ok(await p.getByRole("button", { name: "Record", exact: true }).isDisabled(), "it records before anybody says that they were told");
    await p.getByLabel("Everybody has been told, and agrees").check();
    await p.getByRole("button", { name: "Record", exact: true }).click();
    await p.locator(".rec-clock").waitFor();
  };

  // The level moves, a pause stops the clock, and closing the tab loses nothing.
  let p = await open();
  await record(p, "In person");
  await p.waitForFunction(() => Number(document.querySelector("[role=meter]").getAttribute("aria-valuenow")) > 0, null, { timeout: 8000 });
  await p.getByLabel("Mark this moment").fill("the price");
  await p.getByRole("button", { name: "Mark this moment" }).click();
  await p.waitForTimeout(6000);
  await shot(p, "recording");
  await p.getByRole("button", { name: "Pause" }).click();
  const stood = await clock(p);
  await p.waitForTimeout(1600);
  assert.equal(await clock(p), stood, "the clock goes on in a pause");
  await p.getByRole("button", { name: "Go on" }).click();
  await p.waitForTimeout(1600);
  assert.notEqual(await clock(p), stood, "it does not go on after a pause");
  await p.evaluate(() => (location.hash = "#/app/meetings"));
  await p.locator(".rec-now").waitFor();
  await shot(p, "elsewhere");
  await p.close({ runBeforeUnload: false });
  p = await open();
  await p.getByText("cut short").waitFor({ timeout: 15000 });
  await shot(p, "kept");
  await p.getByRole("link", { name: "Go on with it" }).click();
  await p.locator("audio").waitFor();
  await shot(p, "to-text");
  await p.evaluate(() => void document.querySelector("audio").play());
  await p.waitForFunction(() => document.querySelector("audio").currentTime > 0.5, null, { timeout: 8000 });
  await p.evaluate(() => document.querySelector("audio").pause());

  // With the wrong key it says so and nothing is lost. With a good one, the turns, the names and what it saves.
  await p.getByLabel("Your key").fill("bad");
  await p.getByRole("button", { name: "Send it and turn it into text" }).click();
  await p.getByText("ElevenLabs does not accept that key").waitFor();
  await p.getByLabel("Your key").fill("good");
  await p.getByRole("button", { name: "Send it and turn it into text" }).click();
  await p.getByRole("heading", { name: /Who is who/ }).waitFor();
  assert.ok(asked.some((a) => a.key === "good" && a.body > 5000 && a.url === "https://api.elevenlabs.io/v1/speech-to-text"));
  assert.equal(await p.evaluate(() => [localStorage, sessionStorage].map((s) => JSON.stringify(s).includes("good")).join()), "false,true");
  const voices = p.locator(".rec-voice input");
  if (example) assert.equal(await voices.first().inputValue(), "Manolo");
  // In an empty brain nobody is known yet, so the names are written by hand.
  else for (let i = 0; i < (await voices.count()); i++) await voices.nth(i).fill(["Manolo", "Marie"][i]);
  await p.getByRole("combobox", { name: /Company/ }).or(p.getByPlaceholder(/^Type (its name|the name\. A new one is fine)/)).first().fill("Baie Neuve");
  await p.keyboard.press("Tab");
  await shot(p, "who-is-who");
  await p.getByRole("button", { name: "Save the transcript" }).click();
  await p.getByRole("heading", { name: "Saved" }).waitFor();
  await shot(p, "saved");
  await p.getByRole("link", { name: "The transcript" }).click();
  await p.locator(".call-turn").first().waitFor();
  assert.match(await p.locator(".page").innerText(), /the price/);
  await p.evaluate(() => (location.hash = "#/app/meetings"));
  await p.getByText("no notes yet").waitFor();
  await p.goBack(), await p.goBack();
  await p.getByRole("button", { name: "Delete it" }).click();
  await p.getByRole("button", { name: "Delete it" }).last().click();
  await p.getByRole("heading", { name: "Record a call" }).waitFor();
  assert.equal(await p.getByText("Only in this browser").count(), 0);

  // The sample of the example, until the notes.
  if (await p.getByRole("button", { name: "Use the sample recording" }).count()) {
    await p.getByRole("button", { name: "Use the sample recording" }).click();
    await p.getByRole("heading", { name: /Who is who/ }).waitFor();
    await shot(p, "sample-who");
    await p.getByRole("button", { name: "Save the transcript" }).click();
    await p.getByRole("button", { name: "See the notes" }).waitFor();
    await shot(p, "sample-saved");
    await p.getByRole("button", { name: "See the notes" }).click();
    await p.getByRole("link", { name: /The notes, in English/ }).waitFor();
    await shot(p, "sample-notes");
    await p.getByRole("link", { name: /The notes, in English/ }).click();
    await p.getByText("Même prix que Rozveur").first().waitFor();
    await shot(p, "sample-record");
  }
  // The round: a call that was prepared, its questions ticked while it records, a name corrected, and the search that goes to the minute.
  await p.goto(`${base}#/app/meetings`);
  await p.waitForTimeout(1500);
  const page = await p.evaluate(() => [...document.querySelectorAll('a[href*="meetings/"]')].map((a) => decodeURIComponent(a.getAttribute("href"))).find((h) => h.includes("after-the-board")));
  if (page) {
    const path = page.match(/meetings\/[^?#]*\.md/)[0];
    await p.goto(`${base}#/app/record?meeting=${path}`);
    await p.getByText("It is prepared.").waitFor();
    await record(p, "In person");
    await p.waitForTimeout(2200);
    await p.locator(".q-ticks input").first().check();
    await p.getByRole("link", { name: "Open the whole page" }).click();
    assert.ok(await p.locator(".q-ticks input").first().isChecked(), "a tick does not reach the page of the meeting");
    await shot(p, "prepared");
    await p.locator(".rec-now").click();
    await p.getByRole("button", { name: "Finish" }).click();
    const [a, b] = [{ text: "Bonjour Marie, c'est Manolo.", start: 0, end: 2, type: "word", speaker_id: "speaker_0" }, { text: "La coop de Penfool a dit oui.", start: 3, end: 5, type: "word", speaker_id: "speaker_1" }];
    await p.getByLabel("The text it made").setInputFiles({ name: "x.transcript.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "companivrain transcript", made_by: "a test", language: "fr", seconds: 5, words: [a, b] })) });
    await p.getByText("Written right: Penfool is Penfoul.").waitFor();
    await p.getByRole("button", { name: "A name came out wrong" }).click();
    await p.getByPlaceholder("As it came out").fill("a dit oui");
    await p.getByPlaceholder("As it is written").fill("A DIT OUI");
    await p.getByRole("button", { name: "Correct it" }).click();
    await p.getByText("La coop de Penfoul A DIT OUI.").first().waitFor();
    await p.getByRole("button", { name: "Save the transcript" }).click();
    await p.getByRole("heading", { name: "Saved" }).waitFor();
    await p.evaluate((h) => (location.hash = `#/app/doc/${h}`), path);
    await p.locator(".md li", { hasText: "Did the board say yes" }).filter({ hasText: /\(00:0\d\)/ }).waitFor();
    await p.evaluate(() => (location.hash = "#/app/said?company=C0003&q=january"));
    await shot(p, "said");
    await p.locator(".said-at", { hasText: "02:14" }).click();
    await p.locator(".call-turn.at", { hasText: "En janvier" }).waitFor();
  }
  await p.close();

  assert.deepEqual(wrong, []);
  assert.deepEqual(out, [], "it asked another server");
  await browser.close();
  console.log(`The recorder works: levels, pause, a closed tab, a wrong key, who is who and what it saves. ${page ? "Also the sample and the questions of a prepared call." : "This brain has no sample and no prepared call, so those were not looked at."}`);
})().catch((e) => { console.error(e); process.exit(1); });
