import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseConfig, setConfig } from "../src/lib/brain/config";
import { parseRows, type Row } from "../src/lib/tables/csv";
import { placeFile } from "../src/lib/docs/files";
import { converted, rateNote, rateOf, RATES, withRate } from "../src/lib/money/rates";
import { attachReceipt, inOrder, opAnswerAsked, opDropReceipt, opUnanswerAsked, opUndrop, receiptOf, sendReceipts } from "../src/lib/money/receipts";
import type { Op } from "../src/lib/github/saver";
import { EXPENSES, INBOX } from "../src/lib/tables/tables";
import { python, root, text, withCopy } from "./brain";

setConfig(parseConfig(JSON.stringify({ company: "Acme", today: "2027-03-16", currency: "EUR", people: [{ id: "ana", name: "Ana" }, { id: "luis", name: "Luis" }] })));
const photo = placeFile("IMG_2041.jpg", "webp", new Uint8Array([1, 2, 3, 250]));
const pdf = placeFile("Train ticket.pdf", "pdf", new Uint8Array([37, 80, 68, 70]));
type Files = Map<string, string | null>;
const apply = (files: Files, ops: Op[]) => { for (const o of ops) files.set(o.path, o.apply(files.get(o.path) ?? null)); return files; };
const inbox = (files: Files) => parseRows(files.get(INBOX.path) ?? "");

test("two files sent together are two rows with their files, and it can be undone", () => {
  const files: Files = new Map();
  const { ops, undo } = sendReceipts([photo, pdf], " Train to a client.\nI paid ", "ana");
  apply(files, ops);
  assert.deepEqual(inbox(files).map((r) => [r.receipt_id, r.by, r.status, r.note]), [["B0001", "ana", "new", "Train to a client. I paid"], ["B0002", "ana", "new", "Train to a client. I paid"]]);
  assert.equal(files.get(photo.path), photo.data);
  assert.throws(() => apply(new Map(files), sendReceipts([photo], "", "luis").ops), /Ana sent this same file/, "the same photo twice is not two expenses");
  assert.equal(inbox(apply(files, undo)).length, 0);
});

test("a question is answered in the app, and the receipt waits again", () => {
  const files = apply(new Map(), sendReceipts([photo], "Taxi", "ana").ops);
  files.set(INBOX.path, files.get(INBOX.path)!.replace("Taxi,new,,,,", "Taxi,asked,Which day was it?,agent,2027-03-16,"));
  const r = inbox(files)[0];
  assert.equal(r.status, "asked");
  const before = files.get(INBOX.path);
  apply(files, [opAnswerAsked(r, "On Monday")]);
  assert.deepEqual([inbox(files)[0].status, inbox(files)[0].note, inbox(files)[0].answer], ["new", "Taxi | On Monday", "Which day was it?"]);
  apply(files, [opUnanswerAsked(r, "On Monday")]);
  assert.equal(files.get(INBOX.path), before);
  assert.throws(() => apply(files, [opAnswerAsked(r, "Card 4111 1111 1111 1111")]), /number of the card/);
  apply(files, [opDropReceipt(r, "ana")]);
  assert.equal(inbox(files)[0].status, "dropped");
  apply(files, [opUndrop(r, "ana")]);
  assert.equal(files.get(INBOX.path), before);
});

test("a receipt added to an expense closes it, and the expense finds it", () => {
  const files: Files = new Map([[EXPENSES.path, `${EXPENSES.cols.join(",")}\nE0007,2027-03-09,Copper,Example Shop,hardware,31.00,EUR,31.00,ana,pending,missing,\n`]]);
  const start = files.get(EXPENSES.path);
  const e = parseRows(start!)[0];
  const { ops, undo } = attachReceipt(photo, e, "luis");
  apply(files, ops);
  assert.equal(parseRows(files.get(EXPENSES.path)!)[0].receipt, "yes");
  assert.equal(receiptOf(inbox(files), "E0007")?.file, photo.path);
  assert.equal(inbox(files)[0].status, "done", "nothing is left for the agent");
  apply(files, undo);
  assert.equal(files.get(EXPENSES.path), start);
  assert.equal(inbox(files).length, 0);
});

test("the question that is mine goes first", () => {
  const r = (receipt_id: string, by: string, status: string): Row => ({ receipt_id, by, status, date: "2027-03-15" });
  assert.deepEqual(inOrder([r("B0001", "ana", "done"), r("B0002", "ana", "new"), r("B0003", "luis", "asked"), r("B0004", "ana", "asked")], "ana").map((x) => x.receipt_id), ["B0004", "B0003", "B0002", "B0001"]);
});

test("what the app sends is what scripts/receipts.py reads", () => withCopy(async (dir) => {
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const files = apply(new Map([[INBOX.path, text(INBOX.path, dir)]]), sendReceipts([pdf], "Example train, with my card", "tom").ops);
  mkdirSync(join(dir, "files", "2027-03"), { recursive: true });
  for (const [p, t] of files) writeFileSync(join(dir, p), t!);
  for (const r of inbox(files)) writeFileSync(join(dir, r.file), "x");
  const listed = python(["scripts/receipts.py", "list"], "", dir);
  assert.match(listed, /Example train, with my card/);
  assert.match(listed, new RegExp(pdf.path));
}));

const service = (rates: Record<string, { date: string; rate: number }>, asked: string[] = []) => async (url: string) => {
  asked.push(url);
  const found = rates[url.slice(RATES.length)];
  return { ok: !!found, status: found ? 200 : 404, json: async () => found };
};
test("the rate is the official one of the day, and the notes say which", async () => {
  const asked: string[] = [];
  const r = await rateOf("USD", "EUR", "2026-12-26", service({ "/v2/providers/ecb/rate/usd/eur?date=2026-12-26": { date: "2026-12-24", rate: 0.93502 } }, asked));
  assert.deepEqual(r, { rate: 0.93502, day: "2026-12-24", who: "European Central Bank" });
  assert.deepEqual(asked, [`${RATES}/v2/providers/ecb/rate/usd/eur?date=2026-12-26`], "it sends two currencies and a day, and nothing else");
  assert.equal(converted("1,250.50", r), "1169.24");
  assert.equal(converted("a lot", r), null);
  const once = withRate("Two seats", rateNote("USD", "EUR", r));
  assert.equal(once, "Two seats Rate: 1 USD = 0.93502 EUR, European Central Bank on 2026-12-24.");
  assert.equal(withRate(once, rateNote("USD", "EUR", r)), once, "asking again does not write it twice");
});
test("without a rate for that day, the last one, and without any it says what to do", async () => {
  assert.equal((await rateOf("USD", "EUR", "2027-03-10", service({ "/v2/providers/ecb/rate/usd/eur": { date: "2026-12-24", rate: 0.93 } }))).day, "2026-12-24");
  assert.equal((await rateOf("AED", "EUR", "2026-12-24", service({ "/v2/rate/aed/eur?date=2026-12-24": { date: "2026-12-24", rate: 0.25 } }))).who, "average of several central banks");
  await assert.rejects(rateOf("XXA", "EUR", "2026-12-24", service({})), /by hand/);
  await assert.rejects(rateOf("USD", "EUR", "2026-12-24", async () => { throw new TypeError("Failed to fetch"); }), /does not answer/);
  await assert.rejects(rateOf("USD", "EUR", "", service({})), /day of the payment/);
});
test("the policy of the page lets it ask for the rate", () => {
  const policy = readFileSync(join(root, "web/vite.config.ts"), "utf8").match(/connect-src ([^;]+);/)![1].split(" ");
  assert.ok(policy.includes(RATES));
});
