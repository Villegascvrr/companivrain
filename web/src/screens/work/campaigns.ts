import { config, memberName, type Stage } from "../../lib/brain/config";
import { parseRows, type Row } from "../../lib/tables/csv";
import type { Crm } from "../../lib/crm/crm";
import { addDays, daysBetween, isWeekend, today } from "../../lib/text/dates";
import { stageOf, where } from "../../lib/crm/deals";
import { type About, guard, type Rule, withSubject } from "../../lib/gtm/guard";
import { aboutCompany, isOver, stoppedBy } from "../../lib/gtm/guardAbout";
import { marketOf, type World as Market } from "../../lib/gtm/market";
import { Conflict } from "../../lib/github/saver";
import { opEdit, type Table } from "../../lib/tables/tables";
import { clock, dayOfWall, isZone, momentOf, teamZone, timeOfWall, type Wall, wall, wallIn } from "./clock";
import { sha256 } from "./sha256";

export { isOver, stoppedBy };
// Campaigns, with the rules of scripts/campaign.py. tests/work.test.ts compares both. The app only marks rows: who sends is a
// person, or the mail tool that a person operates.

export const DO_NOT_CONTACT = "crm/do-not-contact.csv";
export const AGAIN = 90; // days before a second campaign may write to the same people
export const ENOUGH = 20; // under this, a rate is a story
// brain.json can have a block "campaigns" with the numbers of this company and what a new campaign starts with.
// What it does not say comes from scripts/data/defaults.json, and Settings, Campaigns changes it.
export const own = () => config().campaigns;
export const recent = () => own().spoken_days; // days since we last spoke with them that make a cold message absurd
export const silence = () => own().silence_days; // days we wait for an answer before a silence counts as a silence
export const later = () => own().later_days; // when to come back to a "not now" that gave no date
export const PHASES = ["draft", "running", "paused", "finished"];
export const STATUSES = ["proposed", "approved", "sent", "replied", "stopped", "bounced", "skipped"];
export const ANSWERS = ["interested", "not-now", "no", "wrong-person"];
export const COLS = "queue_id,company_id,person_id,company,segment,reason,evidence,language,variant,status,step,next_date,approved_by,sent_at,outcome,notes,name,greeting,email,text_hash".split(",");
const SOURCE = /https?:\/\/\S+|[\p{L}\p{N}_/-]+\.(md|csv)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])[CPDIF]\d{4,}(?![\p{L}\p{N}_])/u;

// ---------- Reading ----------

export type Text = { meta: Record<string, string>; body: string };
// The header as the scripts read it. The fingerprint of a text depends on every character of it.
export const front = (text: string): Text => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  const pairs = m[1].split("\n").filter((l) => l.includes(":")).map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim().replace(/^"+|"+$/g, "")]);
  return { meta: Object.fromEntries(pairs), body: m[2] };
};

export type Campaign = {
  id: string;
  folder: string;
  queue: string;
  title: string;
  phase: string;
  channel: string;
  sender: string;
  limit: number;
  wait: number;
  hours: [string, string];
  // Each segment, with its country and its time zone.
  places: Map<string, string[]>;
  daysOff: Set<string>;
  stopIf: [string, number][];
  wrong: string[]; // what the header says and cannot be read. Nothing goes out while there is something
  rows: Row[];
  // By variant and number: "irish-west-1".
  messages: Map<string, Text>;
  // Who approves, when it is not anybody of the team.
  only: string;
  // The segment of playbooks/market.json that it is for. `places` are where they are, with their hour.
  market: string;
  // The header and the whole text of its page, and the texts of its messages as they are in the files, by path.
  meta: Record<string, string>;
  page: string;
  files: Record<string, string>;
  // Every message as it went out: sent.csv.
  gone: Row[];
};

const QUEUE = /^campaigns\/([^/]+)\/queue\.csv$/;
export const campaignIds = (paths: string[]) => paths.flatMap((p) => p.match(QUEUE)?.[1] ?? []).sort();
export const campaignFile = (path: string) => /^campaigns\/[^/]+\/(README\.md|queue\.csv|sent\.csv|messages\/[^/]+\.md)$/.test(path);

// "a = 1; b = 2, 3" in the header of the page.
export const pairsOf = (value = "") => value.split(";").filter((p) => p.includes("=")).map((p): [string, string] => [p.slice(0, p.indexOf("=")).trim(), p.slice(p.indexOf("=") + 1).trim()]);
export const list = (v: string) => v.split(",").map((x) => x.trim());

const NUMBER = /^0*[1-9]\d*$/;
// What the header says and nobody can obey, like misread() in scripts/common.py. A stop rule that is not understood must stop,
// not be skipped.
export const misread = (meta: Row): string[] => {
  const out: string[] = [];
  for (const [key, what] of [["daily_limit", "messages"], ["second_after", "days"]]) if (meta[key] && !NUMBER.test(meta[key])) out.push(`${key} is "${meta[key]}". It is a number of ${what}`);
  if (meta.hours) {
    const two = meta.hours.match(/^((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d)$/);
    if (!two || two[1] >= two[2]) out.push(`hours is "${meta.hours}". It is like 09:00-17:00`);
  }
  for (const part of (meta.stop_if ?? "").split(";").map((p) => p.trim()).filter(Boolean)) if (!/^(bounced|interested|not-now|no|wrong-person)\s*=\s*0*[1-9]\d*$/.test(part)) out.push(`stop_if says "${part}". It is like bounced = 3; no = 4`);
  return out;
};

export const readCampaign = (id: string, texts: Record<string, string>): Campaign => {
  const folder = `campaigns/${id}`;
  const page = texts[`${folder}/README.md`] ?? "";
  const { meta } = front(page);
  const pairs = (key: string) => pairsOf(meta[key]);
  const wrong = misread(meta);
  // What cannot be read has its usual value here, and nothing goes out until it is corrected.
  const ok = (key: string, usual: string) => (meta[key] && !wrong.some((w) => w.startsWith(`${key} `)) ? meta[key] : usual);
  const [from, to] = ok("hours", own().hours).split("-");
  const messages = new Map<string, Text>();
  const files: Record<string, string> = {};
  for (const path of Object.keys(texts).filter((p) => p.startsWith(`${folder}/messages/`)).sort()) {
    files[path] = texts[path];
    messages.set(path.slice(folder.length + 10, -3), front(texts[path]));
  }
  return {
    id,
    folder,
    queue: `${folder}/queue.csv`,
    title: meta.title || id,
    phase: meta.phase || "draft",
    channel: meta.channel || "email",
    sender: meta.sender ?? "",
    limit: Number(ok("daily_limit", String(own().daily_limit))),
    wait: Number(ok("second_after", String(own().second_after))),
    hours: [from, to],
    places: new Map(pairs("segments").map(([k, v]) => [k, list(v)])),
    daysOff: new Set(pairs("days_off").flatMap(([k, v]) => list(v).map((d) => `${k} ${d}`))),
    stopIf: pairs("stop_if").filter(([, v]) => NUMBER.test(v)).map(([k, v]): [string, number] => [k, Number(v)]),
    wrong,
    rows: parseRows(texts[`${folder}/queue.csv`] ?? "").map((r) => ({ ...Object.fromEntries(COLS.map((c) => [c, ""])), ...r })),
    messages,
    only: meta.approved_by_only ?? "",
    market: meta.market ?? "",
    meta,
    page,
    files,
    gone: parseRows(texts[`${folder}/sent.csv`] ?? ""),
  };
};

export const stepOf = (row: Row) => Number(row.step) || 1;
// The number of the message that would go out next. A sent row is waiting for the following one.
export const coming = (row: Row) => stepOf(row) + (row.status === "sent" ? 1 : 0);
export const messageAt = (c: Campaign, variant: string, step: number) => c.messages.get(`${variant}-${step}`);
export const hasNext = (c: Campaign, row: Row) => !!messageAt(c, row.variant, stepOf(row) + 1);

// The text exactly as the reader would get it, and what is wrong with it.
export const render = (c: Campaign, row: Row, step = coming(row)): { subject: string; body: string; problems: string[] } => {
  const found = messageAt(c, row.variant, step);
  if (!found) return { subject: "", body: "", problems: [`there is no text in messages/${row.variant}-${step}.md`] };
  const holes = new Set<string>();
  const fill = (text: string) =>
    text
      .replace(/\{([\p{L}\p{N}_]+)\}/gu, (all, key: string) => {
        if (!row[key]) holes.add(key);
        return row[key] || all;
      })
      .trim();
  const subject = fill(found.meta.subject ?? "");
  const body = fill(found.body);
  const problems = [...holes].map((h) => `{${h}} is not filled in`);
  if ((found.meta.language ?? "") !== row.language) problems.push(`they read ${row.language || "we do not know what"} and the text is in ${found.meta.language || "we do not know what"}`);
  if (c.channel === "email" && !subject) problems.push("it has no subject");
  return { subject, body, problems };
};

// What the yes was for. One comma more and it is another text.
export const fingerprint = (c: Campaign, row: Row, step = coming(row)) => {
  const { subject, body } = render(c, row, step);
  return sha256(`${subject}\n\n${body}`).slice(0, 12);
};
export const altered = (c: Campaign, row: Row) => row.status === "approved" && fingerprint(c, row) !== row.text_hash;
// A person read it, wrote what is wrong, and it still says the same. It waits for whoever corrects it.
export const sentBack = (c: Campaign, row: Row) => (row.status === "proposed" || row.status === "sent") && row.notes.includes(", sent back by ") && !!row.text_hash && fingerprint(c, row) === row.text_hash;
// The number of the last message that went out. An approved one has not gone yet.
export const lastSent = (row: Row) => (row.sent_at ? stepOf(row) - (row.status === "approved" ? 1 : 0) : 0);

// What somebody got from us in each message, as it went out. Without a record, all we can say is whether the text is still the same.
export type Went = { step: number; date: string; subject: string; body: string; kept: boolean; changed: boolean };
export const wentOut = (c: Campaign, row: Row): Went[] => {
  const out: Went[] = [];
  for (let step = 1; step <= lastSent(row); step++) {
    const kept = c.gone.find((s) => s.sent_id === `${row.queue_id}-${step}`);
    if (kept) out.push({ step, date: kept.date, subject: kept.subject, body: kept.text, kept: true, changed: false });
    else {
      const last = step === lastSent(row);
      const { subject, body } = render(c, row, step);
      out.push({ step, date: last ? row.sent_at : "", subject, body, kept: false, changed: last && row.status !== "approved" && !!row.text_hash && fingerprint(c, row, step) !== row.text_hash });
    }
  }
  return out;
};

// ---------- Checking ----------

export const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
export const key = (s: string) => (plain(s).match(/[\p{L}\p{N}]+/gu) ?? []).join("");
export const same = (a: string, b: string) => !!a && key(a) === key(b);
export const ago = (day: string) => daysBetween(day, today());

// What the rest of the brain knows about the people in a queue.
export type World = { crm: Crm; closed: Set<string>; never: Map<string, Row>; queued: [string, Row][]; gone: [string, Row][]; rules: Rule[]; pages: Record<string, string>; market: Market };
export const worldOf = (crm: Crm, campaigns: Campaign[], never: Row[], rules: Rule[], stages: Stage[] = config().stages, pages: Record<string, string> = {}): World => ({
  crm,
  closed: new Set(stages.filter((s) => s.closed).map((s) => s.id)),
  never: new Map(never.map((r) => [(r.address ?? "").toLowerCase(), r])),
  queued: campaigns.flatMap((c) => c.rows.map((r): [string, Row] => [c.id, r])),
  gone: campaigns.flatMap((c) => c.gone.map((r): [string, Row] => [c.id, r])),
  rules,
  pages,
  market: marketOf(crm, today()),
});
// Its id in the CRM: the one of the row, or by any of its names, or by the address of one of its people.
export const companyIdOf = ({ crm }: World, row: Row): string =>
  row.company_id ||
  crm.companies.find((c) => [c.name, ...(c.aliases ?? "").split(";")].some((n) => same(n, row.company)))?.company_id ||
  crm.people.find((p) => p.email && p.email.toLowerCase() === row.email.toLowerCase())?.company_id ||
  "";

export const CHECKS = {
  text: "The text is whole and in their language",
  words: "It follows the rules for messages",
  place: "We know what time it is there",
  address: "It has an address",
  never: "They have not asked us to stop",
  reason: "A reason to write to them, with its source",
  twice: "Only once in this queue, with a reason of its own",
  other: "No other campaign has written to them lately",
  talking: "We are not talking to them already",
  deal: "No deal and not a customer",
  followUp: "Nobody has something open with them",
  known: "What it needs is known, and they fit who we sell to",
};
export type CheckId = keyof typeof CHECKS;
export type Problem = { check: CheckId; level: "block" | "warn"; text: string };

// What the rules for messages need to know of a row. The other checks of a campaign are below, so what they say is not repeated.
export const aboutRow = (c: Campaign, row: Row, world: World): About => {
  const id = companyIdOf(world, row);
  const of = aboutCompany(world.crm, id, world.rules, world.pages);
  const ours = [row.company, row.reason, row.evidence].join(" ");
  const country = c.places.get(row.segment)?.[0] ?? "";
  return {
    company: row.company, country, place: [of.place, country].filter(Boolean).join(" "), others: of.others!.filter((n) => !same(n, row.company)),
    names: [row.name, row.greeting].filter(Boolean), prefers: row.language, notes: `${ours} ${of.notes ?? ""}`,
    known: `${ours}\n${of.known ?? world.rules.flatMap((r) => r.files ?? []).map((f) => world.pages[f] ?? "").join("\n")}`,
    when: coming(row) === 1 ? "first" : "again", cold: true,
    sent: c.gone.filter((s) => s.queue_id === row.queue_id).map((s) => ({ date: s.date, text: s.text })),
  };
};

// Everything that is wrong with writing to this row today.
export const check = (c: Campaign, row: Row, world: World): Problem[] => {
  const out: Problem[] = [];
  const step = coming(row);
  const block = (id: CheckId, text: string) => void out.push({ check: id, level: "block", text });
  const warn = (id: CheckId, text: string) => void out.push({ check: id, level: "warn", text });
  const { subject, body, problems } = render(c, row);
  for (const p of problems) block("text", p);
  if (body)
    for (const p of guard(c.channel === "email" ? withSubject(subject, body) : body, c.channel, world.rules, aboutRow(c, row, world)))
      // A blank is said above, with its name.
      if (p.id !== "placeholder" || !problems.length) out.push({ check: "words", level: p.level, text: `${p.id}, found "${p.found}". ${[p.why, p.do].filter(Boolean).join(" ")}` });
  if (!c.places.has(row.segment)) block("place", `the header of the README.md does not say where "${row.segment}" is, so nobody knows what time it is there`);
  else if (!isZone(c.places.get(row.segment)!.at(-1)!)) block("place", `there is no time zone "${c.places.get(row.segment)!.at(-1)}". They look like Europe/Madrid`);
  const email = row.email.toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && c.channel === "email") block("address", email ? `${row.email} is not an address` : "no address");
  for (const { level, text } of stoppedBy(world.never, email)) out.push({ check: "never", level, text });
  if (!row.reason || !row.evidence) block("reason", "nothing says why them. It needs a reason and its evidence");
  else if (!SOURCE.test(row.evidence)) block("reason", "the evidence does not say where it comes from. A link, a file or an id");

  const twins: string[] = [];
  const at = c.rows.findIndex((r) => r.queue_id === row.queue_id);
  for (const r of at < 0 ? c.rows : c.rows.slice(0, at)) {
    if (r.status === "skipped") continue;
    if ((email && r.email.toLowerCase() === email) || same(r.company, row.company)) block("twice", `already in this queue, ${r.queue_id}`);
    else if (r.segment === row.segment && plain(r.reason) === plain(row.reason) && step === 1) twins.push(r.queue_id);
  }
  if (twins.length) warn("twice", `the same reason as ${twins.join(", ")}. If it is true for all, it may be true for anybody`);
  for (const [other, r] of world.queued) {
    if (other === c.id || !r.sent_at || !((email && r.email.toLowerCase() === email) || same(r.company, row.company))) continue;
    (ago(r.sent_at) < AGAIN ? block : warn)("other", `${other} wrote to them ${ago(r.sent_at)} days ago (${r.queue_id}, ${r.outcome || r.status})`);
  }

  const id = companyIdOf(world, row);
  if (!id) return out;
  const contacts = world.crm.interactions.filter((i) => i.company_id === id && i.direction !== "draft");
  const last = contacts.reduce((d, i) => (i.date > d ? i.date : d), "");
  if (step > 1) {
    const since = contacts.filter((i) => i.direction !== "out" && i.date >= row.sent_at).at(-1);
    if (since) block("talking", `they have spoken to us since our message (${since.interaction_id})`);
  } else if (last && ago(last) < recent()) block("talking", `we spoke with them ${ago(last)} days ago. This is not a cold message any more`);
  for (const d of world.crm.deals) {
    if (d.company_id !== id) continue;
    if (!world.closed.has(d.stage)) block("deal", `in conversation already, ${d.deal_id} in ${where(d.stage)}`);
    else if (d.lost_reason) warn("deal", `we lost them before. ${d.lost_reason}`);
    else block("deal", `they are a customer (${d.deal_id})`);
  }
  const waiting = world.crm.followUps.find((f) => f.company_id === id && (f.status === "open" || f.status === "waiting"));
  if (waiting && step === 1) block("followUp", `somebody has an open follow-up with them (${waiting.followup_id})`);
  for (const { level, text } of world.market.beforeWriting(id, row.person_id, email, c.market)) out.push({ check: "known", level, text });
  return out;
};
export const isBlocked = (problems: Problem[]) => problems.some((p) => p.level === "block");

// ---------- When ----------

const isDue = (r: Row) => r.status === "sent" && !!r.next_date && r.next_date <= today();
export const secondDue = (c: Campaign) => c.rows.filter((r) => isDue(r) && hasNext(c, r));
// The last message had no answer, and the wait is over.
export const finished = (c: Campaign) => c.rows.filter((r) => isDue(r) && !hasNext(c, r));

// Why a row needs a person to read it, or null.
export type Ask = "first" | "second" | "again";
export const askOf = (c: Campaign, r: Row): Ask | null =>
  sentBack(c, r) ? null : r.status === "proposed" ? (coming(r) > 1 ? "second" : "first") : isDue(r) && hasNext(c, r) ? "second" : altered(c, r) ? "again" : null;

const workday = (c: Campaign, segment: string, day: string) => !isWeekend(day) && !c.daysOff.has(`${segment} ${day}`);
// Some days from one, and on until they work.
export const after = (c: Campaign, row: Row, days: number, start = today()) => {
  let day = addDays(start, days);
  while (!workday(c, row.segment, day)) day = addDays(day, 1);
  return day;
};
export type Hour = { when: "now" | "later" | "closed"; theirs: Wall; opens: Wall | null };
// A message at five in the morning is a message nobody planned.
export const hourOf = (c: Campaign, row: Row, moment: number): Hour => {
  const zone = c.places.get(row.segment)?.at(-1) || teamZone();
  const theirs = wallIn(zone, moment);
  const [first, last] = c.hours.map((h) => wall(dayOfWall(theirs), h));
  if (!workday(c, row.segment, dayOfWall(theirs)) || theirs > last) return { when: "closed", theirs, opens: null };
  return { when: theirs >= first ? "now" : "later", theirs, opens: wallIn(teamZone(), momentOf(first, zone)) };
};

// The rule that says that this campaign must not go on, if there is one.
export const whyStopped = (c: Campaign): string | null => {
  const count = (k: string) => c.rows.filter((r) => (k === "bounced" ? r.status : r.outcome) === k).length;
  const hit = c.stopIf.find(([k, n]) => count(k) >= n);
  return hit ? `${count(hit[0])} ${hit[0]}, and the limit is ${hit[1]}` : null;
};

// When somebody read the reason of a row, as its evidence says, or nothing.
const readOn = (r: Row) => [...r.evidence.matchAll(/\bread (?:on|in|by)?\s*(20\d\d-\d\d-\d\d)/g)].at(-1)?.[1] ?? "";
const manyDays = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export const STALE = 60; // days after which somebody looks again if a reason is still true
// The place of a row in the queue of today, and what gives it that place. The smallest key goes first. Second messages,
// because that conversation has begun, the most late first. Then the new ones: who fits us best, and among those the reason
// that somebody read last. A tie keeps the order of the list.
export const turnOf = (row: Row, world: World): { key: [number, number, number]; because: string } => {
  if (stepOf(row) > 1) {
    const late = row.next_date ? ago(row.next_date) : 0;
    return { key: [0, -late, 0], because: `second message, due ${late < 1 ? "today" : late === 1 ? "yesterday" : `${manyDays(late)} ago`}` };
  }
  const fits = config().fits.map((f) => f.id);
  const id = companyIdOf(world, row);
  const fit = (id && world.crm.companies.find((x) => x.company_id === id)?.fit) || "";
  const day = readOn(row);
  const old = day ? ago(day) : null;
  const known = fits.includes(fit);
  const say = ["new", ...(known ? [`fit ${fit}`] : []), old === null ? "nobody wrote when the reason was read" : `the reason was read ${old < 1 ? "today" : old === 1 ? "yesterday" : `${manyDays(old)} ago`}${old > STALE ? ". Look if it is still true" : ""}`];
  return { key: [1, known ? fits.indexOf(fit) : fits.length, old === null ? 1e6 : Math.max(old, 0)], because: say.join(", ") };
};
// Why it cannot go out at this hour of the reader.
const notNow = (c: Campaign, row: Row, h: Hour) => {
  const day = dayOfWall(h.theirs);
  if (isWeekend(day)) return `it is ${new Date(`${day}T00:00:00Z`).getUTCDay() ? "Saturday" : "Sunday"} there`;
  return workday(c, row.segment, day) ? `it is ${timeOfWall(h.theirs)} for them, and we write until ${c.hours[1]}` : "it is a day off there";
};
// The rows whose people wrote to us and have nothing of ours after it. They go before any message to a stranger.
export const toAnswer = (c: Campaign, world: World): { row: Row; last: Row }[] =>
  c.rows.filter((r) => r.status === "replied" && ["interested", "wrong-person"].includes(r.outcome) && r.company_id).flatMap((row) => {
    const last = world.crm.interactions.filter((i) => i.company_id === row.company_id && i.direction !== "draft").sort((a, b) => (a.date + a.interaction_id < b.date + b.interaction_id ? -1 : 1)).at(-1);
    return last?.direction === "in" ? [{ row, last }] : [];
  });
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
// Minutes between two messages, so that the ones of today are spread over the hours that are left. Never a burst.
const paceOf = (c: Campaign, rows: Going[]) => (rows.length < 2 ? 0 : Math.max(3, Math.min(30, Math.floor(Math.min(...rows.map((g) => minutes(c.hours[1]) - minutes(timeOfWall(g.hour.theirs)))) / rows.length))));

export type Going = { row: Row; hour: Hour; because: string; notToday?: string };
export type Today = { why: string | null; done: number; room: number; now: Going[]; later: Going[]; rest: Going[]; held: { row: Row; why: string[] }[]; answers: { row: Row; last: Row }[]; pace: number };
// What can go out today, within the limit and the hours of the reader.
export const goingOf = (c: Campaign, world: World, moment = clock()): Today => {
  const day = today();
  const done = c.rows.filter((r) => r.sent_at === day).length;
  const out: Today = { why: null, done, room: Math.max(0, c.limit - done), now: [], later: [], rest: [], held: [], answers: [], pace: 0 };
  const stop = whyStopped(c);
  if (c.phase !== "running") return { ...out, why: `This campaign is ${c.phase}. The header of its page says so.` };
  if (c.wrong.length) return { ...out, why: `Its settings say something that nobody can obey. ${c.wrong.join(". ")}.` };
  if (stop) return { ...out, why: `Stopped by its own rule. ${stop}.` };
  const ready = c.rows.filter((r) => r.status === "approved" && (r.next_date || day) <= day).map((row) => ({ row, ...turnOf(row, world) })).sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2]);
  const closed: Going[] = [];
  const open: Going[] = [];
  for (const { row, because } of ready) {
    const why = check(c, row, world).filter((p) => p.level === "block").map((p) => p.text);
    if (altered(c, row)) why.unshift(`the text changed after ${row.approved_by} approved it. It needs a new yes`);
    const hour = hourOf(c, row, moment);
    if (why.length) out.held.push({ row, why });
    else (hour.when === "closed" ? closed : open).push({ row, hour, because });
  }
  const order = [...open.filter((g) => g.hour.when === "now"), ...open.filter((g) => g.hour.when === "later")];
  const fit = order.slice(0, out.room);
  const now = fit.filter((g) => g.hour.when === "now");
  const full = `the limit is ${c.limit} a day${fit.length ? `, and ${fit.length} go before` : ""}`;
  const rest = [...order.slice(out.room).map((g) => ({ ...g, notToday: full })), ...closed.map((g) => ({ ...g, notToday: notNow(c, g.row, g.hour) }))];
  return { ...out, now, later: fit.filter((g) => g.hour.when === "later"), rest, answers: toAnswer(c, world), pace: paceOf(c, now) };
};
export const opensAt = (h: Hour) => (h.opens === null ? "" : timeOfWall(h.opens));

// ---------- What came of it ----------

// Wilson. With few cases it is wide, and that is the message.
export const interval = (k: number, n: number, z = 1.96): [number, number] => {
  const p = k / n;
  const d = 1 + (z * z) / n;
  const middle = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, middle - half), Math.min(1, middle + half)];
};
export type Line = { name: string; arrived: number; answered: number; interested: number; trust: string };
export type Results = { queued: number; approved: number; wrote: number; bounced: number; arrived: number; answered: number; outcomes: [string, number][]; early: number; segments: Line[]; variants: Line[]; all: Line; byStep: [string, number][] };
export const resultsOf = (c: Campaign): Results => {
  const wrote = c.rows.filter((r) => r.sent_at);
  const arrived = wrote.filter((r) => r.status !== "bounced");
  const answered = arrived.filter((r) => r.status === "replied");
  const line = (name: string, rows: Row[]): Line => {
    const k = rows.filter((r) => r.status === "replied").length;
    const [from, to] = interval(k, rows.length || 1).map((x) => (100 * x).toFixed(0));
    return { name, arrived: rows.length, answered: k, interested: rows.filter((r) => r.outcome === "interested").length, trust: rows.length < ENOUGH ? "too few to tell" : `${from}% to ${to}%` };
  };
  const by = (col: string) => [...new Set(arrived.map((r) => r[col]))].map((name) => line(name, arrived.filter((r) => r[col] === name)));
  const steps = new Map<string, number>();
  for (const r of answered) steps.set(r.step, (steps.get(r.step) ?? 0) + 1);
  return {
    queued: c.rows.length,
    approved: c.rows.filter((r) => r.approved_by).length,
    wrote: wrote.length,
    bounced: wrote.length - arrived.length,
    arrived: arrived.length,
    answered: answered.length,
    outcomes: ANSWERS.map((o) => [o, answered.filter((r) => r.outcome === o).length]),
    early: arrived.filter((r) => (r.status === "sent" || r.status === "approved") && ago(r.sent_at) < silence()).length,
    segments: by("segment"),
    variants: by("variant"),
    all: line("All", arrived),
    byStep: [...steps].sort(([a], [b]) => a.localeCompare(b)),
  };
};
// How many rows of each segment are in each state.
export const statesOf = (c: Campaign): { name: string; n: number[] }[] => {
  const count = (name: string, rows: Row[]) => ({ name, n: STATUSES.map((s) => rows.filter((r) => r.status === s).length) });
  return [...[...new Set(c.rows.map((r) => r.segment))].map((s) => count(s, c.rows.filter((r) => r.segment === s))), count("All", c.rows)];
};

// ---------- Marking a row ----------

export const tableOf = (c: Campaign): Table => ({ path: c.queue, letter: "Q", cols: COLS });
export const opRow = (c: Campaign, before: Row, changes: Row, label: string) =>
  opEdit(tableOf(c), before, changes, label, (_, was) => (was.status === before.status ? null : `${before.queue_id} is ${was.status} now. Somebody has changed it.`));
export const undoRow = (c: Campaign, before: Row, changes: Row, label: string) =>
  opRow(c, { ...before, ...changes }, Object.fromEntries(Object.keys(changes).map((k) => [k, before[k] ?? ""])), label);

// A person says yes to the text of a row as it is now.
export const approval = (c: Campaign, row: Row, world: World, by: string): Row => {
  if (c.only && by !== c.only) throw new Conflict(`In this campaign only ${memberName(c.only)} approves.`);
  if (!askOf(c, row) && !sentBack(c, row)) throw new Conflict(`${row.queue_id} is ${row.status}, and nothing of it waits for a yes.`);
  if (isBlocked(check(c, row, world))) throw new Conflict(`${row.queue_id} cannot be approved. Correct what stops it first.`);
  return { step: String(coming(row)), status: "approved", approved_by: by, text_hash: fingerprint(c, row) };
};
// It is not going out. A row that has had a message stops, and one that has not is skipped.
export const leaving = (row: Row, why: string): Row => {
  const status = row.sent_at ? "stopped" : "skipped";
  return { status, outcome: status === "stopped" && !row.outcome ? "no-answer" : row.outcome, next_date: "", step: row.sent_at ? String(lastSent(row)) : row.step, notes: moreNotes(row, why.replace(/\s+/g, " ").trim()) };
};
export const moreNotes = (row: Row, text: string) => (row.notes ? `${row.notes} ` : "") + text;

// ---------- Before it starts, and after it ends ----------

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// What a page says under one of its headings, or nothing if it still says Unknown.
export const section = (text: string, title: string) => {
  const m = text.match(new RegExp(`^## ${escape(title)}[^\\n]*\\n`, "m"));
  if (!m) return "";
  const rest = text.slice(m.index! + m[0].length);
  const end = rest.search(/^## /m);
  const said = (end < 0 ? rest : rest.slice(0, end)).trim();
  return said.startsWith("Unknown") ? "" : said;
};
// What is missing before anything can go out.
export const notReady = (c: Campaign): string[] => {
  const out: string[] = [];
  if (!config().people.some((p) => p.id === c.sender)) out.push("nobody of the team sends it");
  if (!c.rows.length) out.push("the queue is empty");
  const live = c.rows.filter((r) => ["proposed", "approved", "sent"].includes(r.status));
  for (const s of new Set(live.map((r) => r.segment))) if (!c.places.has(s)) out.push(`nobody knows where "${s}" is, and what time it is there`);
  for (const v of new Set(live.map((r) => r.variant))) if (!messageAt(c, v, 1)?.body.trim()) out.push(`there is no text in messages/${v}-1.md`);
  out.push(...c.wrong);
  if (!c.meta.stop_if) out.push("no rule says when it stops");
  if (c.phase === "draft" && !section(c.page, "What we expect")) out.push("nobody has written what we expect");
  return out;
};

export const inNumbers = (r: Results) =>
  `${r.queued} in the queue, ${r.wrote} written to, ${r.bounced} bounced, ${r.arrived} arrived.\n${r.answered} answered: ${r.outcomes.map(([o, n]) => `${n} ${o.replace("-", " ")}`).join(", ")}.`;

// The deals of whoever answered, opened after our first message.
export type Deal = { deal: Row; row: Row; end: "won" | "open" | "lost"; value: number };
export const afterwards = (c: Campaign, world: World): Deal[] =>
  world.crm.deals.flatMap((deal): Deal[] => {
    const row = c.rows.find((r) => r.status === "replied" && r.company_id && r.company_id === deal.company_id);
    if (!row) return [];
    const first = [row.sent_at, ...c.gone.filter((s) => s.queue_id === row.queue_id).map((s) => s.date)].sort()[0];
    if (deal.opened && deal.opened < first) return [];
    const end = stageOf(deal.stage)?.result ?? "open";
    return [{ deal, row, end, value: Number(deal.value_eur) || 0 }];
  });
