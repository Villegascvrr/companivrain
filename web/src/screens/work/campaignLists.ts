import { config } from "../../lib/brain/config";
import type { Row } from "../../lib/tables/csv";
import { asTable, serializeRow, splitRecords, idOf } from "../../lib/tables/csvRows";
import { today } from "../../lib/text/dates";
import { cut, noAccents } from "../../lib/docs/docs";
import { Conflict, type Op } from "../../lib/github/saver";
import Papa from "papaparse";
import type { RowHit } from "../docs";
import { type Campaign, check, type CheckId, COLS, key, list, own, pairsOf, plain, type World } from "./campaigns";
import { header } from "./campaignWrites";

// Starting a campaign and filling its queue, as "campaign.py new", "find" and "add" do it.

// ---------- A new campaign ----------

export const slug = (name: string) => cut(plain(name).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
const COPIED = ["channel", "approved_by_only", "type", "pipeline", "daily_limit", "hours", "second_after", "segments", "days_off", "stop_if"];
export type Start = { name: string; sender: string; segment?: string; country?: string; zone?: string; language?: string; from?: Campaign; market?: string; taken?: string[] };

const page = (head: string, name: string, previous: string) => `---
${head}
---

# ${name}

## Who, and why now

Unknown. Which companies, and what happened that makes this the week to write to them.${previous}

## The one thing we ask

Unknown. One thing they can say yes to without a meeting.

## Where the list came from

Unknown.

## What we expect

Unknown. Write it before the first message goes out. Afterwards everybody expected what happened.

## When we stop

Unknown. The numbers go in \`stop_if\`, in the header, and the script obeys them. The rest goes here.

## What we will change if it fails

Unknown.
`;
export const newMessage = (m: { title: string; language: string; subject?: string; body?: string; source?: string }) =>
  `---\ntitle: ${m.title}\nupdated: ${today()}\nsource: ${m.source ?? "first draft"}\nstatus: live\nlanguage: ${m.language}\n${`subject: ${m.subject ? `"${m.subject}"` : ""}`.trimEnd()}\n---\n\n${m.body ? `${m.body.trim()}\n` : ""}`;

// An alphabet that is not the Latin one gives no letters for the id, so it is "campaign" and a number, and its title says the
// rest, as new_folder in scripts/campaign.py.
export const newId = (name: string, taken: string[] = []) => {
  const base = `${today()}-${slug(name) || "campaign"}`;
  for (let i = 1, id = base; ; id = `${base}-${++i}`) if (slug(name) || !taken.includes(id)) return id;
};
// From another campaign it takes the settings and the texts, and not the people.
export const newFiles = (s: Start): Record<string, string> => {
  const day = today();
  const folder = `campaigns/${newId(s.name, s.taken)}`;
  const segment = s.segment || "first-segment";
  const mine: Record<string, string> = {
    days_off: "",
    ...Object.fromEntries(Object.entries(own()).filter(([k]) => COPIED.includes(k)).map(([k, v]) => [k, String(v)])),
    segments: `${segment} = ${s.country || "Unknown"}, ${s.zone || config().timezone || "UTC"}`,
  };
  const old = s.from;
  const has = old
    ? {
        ...Object.fromEntries(COPIED.filter((k) => k in old.meta).map((k) => [k, old.meta[k]])),
        days_off: pairsOf(old.meta.days_off).map(([k, v]): [string, string[]] => [k, list(v).filter((d) => d >= day)]).filter(([, d]) => d.length).map(([k, d]) => `${k} = ${d.join(", ")}`).join("; "),
      } as Record<string, string>
    : mine;
  const title = s.name.trim().charAt(0).toUpperCase() + s.name.trim().slice(1);
  const head: Record<string, string> = { title, updated: day, source: `conversation with ${s.sender}, ${day}`, status: "live", phase: "draft", channel: has.channel ?? "email", sender: s.sender };
  for (const k of COPIED.slice(1)) if (k in has) head[k] = has[k];
  if (s.market) head.market = s.market;
  const files: Record<string, string> = {
    [`${folder}/README.md`]: page(Object.entries(head).map(([k, v]) => `${k}: ${v}`.trimEnd()).join("\n"), title, old ? `\n\nIt starts with the settings and the texts of [${old.title}](../${old.id}/README.md).` : ""),
    [`${folder}/queue.csv`]: `${COLS.join(",")}\n`,
  };
  if (old) for (const [path, text] of Object.entries(old.files)) files[folder + path.slice(old.folder.length)] = header(text, { updated: day, source: `copied from ${path}` });
  else for (const n of [1, 2]) files[`${folder}/messages/${segment}-${n}.md`] = newMessage({ title: `Message ${n}`, language: s.language || "English" });
  return files;
};
export const opNewFile = (path: string, text: string, label: string): Op => ({
  path,
  label,
  apply: (now) => {
    if (now !== null) throw new Conflict("There is already one with that name today. Give it another name.");
    return text;
  },
});

// ---------- Who goes in ----------

// How other programs call the same thing. Names are compared without capitals, spaces or dashes.
const CALLED: Record<string, string> = {
  company: "company companyname organisation organization organisationname organizationname account accountname business",
  name: "name fullname contact contactname person personname",
  first: "firstname givenname forename",
  last: "lastname surname familyname",
  greeting: "greeting salutation",
  email: "email emailaddress mail workemail businessemail",
  country: "country companycountry",
  segment: "segment list group",
  reason: "reason why whythem",
  evidence: "evidence source link url",
  language: "language lang",
  variant: "variant text template",
  notes: "notes note comment comments",
  next_date: "nextdate plannedday planned",
  company_id: "companyid",
  person_id: "personid",
};
export const FIELDS: [string, string][] = [
  ["company", "Company"], ["name", "Name"], ["first", "First name"], ["last", "Last name"], ["greeting", "Greeting"], ["email", "Address"], ["country", "Country"], ["segment", "Segment"],
  ["reason", "Why them"], ["evidence", "Evidence"], ["language", "Language"], ["variant", "Text"], ["notes", "Notes"], ["next_date", "Planned day"], ["company_id", "Id of the company in the CRM"], ["person_id", "Id of the person in the CRM"],
];
export const OURS = ["queue_id", "status", "approved_by", "sent_at", "text_hash"];
// Which column says each thing. The first one wins.
export const namedColumns = (heads: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const h of heads) {
    const field = Object.entries(CALLED).find(([, names]) => names.split(" ").includes(key(h)))?.[0];
    if (field && !(field in out)) out[field] = h;
  }
  return out;
};

// A table with commas, semicolons or tabs, which is what a spreadsheet leaves when it is copied.
export const readList = (pasted: string): { heads: string[]; rows: string[][] } => {
  const text = pasted.replace(/^\ufeff/, "");
  const first = text.split("\n", 1)[0];
  const count = (m: string) => first.split(m).length - 1;
  const mark = [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a));
  const [heads = [], ...rows] = Papa.parse<string[]>(text, { delimiter: mark }).data.filter((r) => r.some((x) => x.trim()));
  return { heads: heads.map((h) => h.trim()), rows };
};

// A row for the queue from what a list says. What it does not say comes from the campaign when there is only one answer.
export const newRow = (c: Campaign, given: Record<string, string | undefined>, segment = "", evidence = ""): Row => {
  const v = (k: string) => (given[k] ?? "").split(/\s+/).filter(Boolean).join(" ");
  const name = v("name") || [v("first"), v("last")].filter(Boolean).join(" ");
  let where = v("segment") || segment;
  if (!where && v("country")) {
    const fits = [...c.places].filter(([, p]) => plain(p[0]) === plain(v("country")));
    where = fits.length === 1 ? fits[0][0] : "";
  }
  if (!where && c.places.size === 1) where = [...c.places.keys()][0];
  const firsts = [...c.messages.keys()].filter((m) => m.endsWith("-1")).map((m) => m.slice(0, -2));
  const variant = v("variant") || (firsts.includes(where) || firsts.length !== 1 ? where : firsts[0]);
  const row: Row = {
    company_id: v("company_id"), person_id: v("person_id"), company: v("company"), segment: where, reason: v("reason"), evidence: v("evidence") || evidence,
    language: v("language") || (c.messages.get(`${variant}-1`)?.meta.language ?? ""), variant, status: "proposed", step: "1", next_date: v("next_date"), notes: v("notes"), name,
    greeting: v("greeting") || v("first") || name.split(" ")[0], email: v("email").toLowerCase(),
  };
  return Object.fromEntries(COLS.map((k) => [k, row[k] ?? ""]));
};

// The row of somebody who is in the CRM. The reason to write to them now is for a person or an agent to find.
export const fromCrm = (c: Campaign, world: World, person: Row, segment = ""): Row => {
  const company = world.crm.companies.find((x) => x.company_id === person.company_id);
  // A guess comes too, and check() stops it until a person knows.
  const known = world.market.facts.now(person.person_id, "email", 0, 0, person.email);
  return newRow(c, {
    company_id: person.company_id, person_id: person.person_id, company: company?.name, name: person.name, email: person.email || known?.value, country: company?.country,
    language: person.prefers.match(/\bin ([A-Z][a-z]+)/)?.[1], evidence: [person.company_id, person.person_id].filter(Boolean).join(", "),
  }, segment);
};

// What makes it wrong to write to somebody, whatever the text says.
const WHO: CheckId[] = ["address", "never", "twice", "other", "talking", "deal", "followUp", "known"];
export const cannot = (c: Campaign, row: Row, world: World) => check(c, row, world).filter((p) => p.level === "block" && WHO.includes(p.check)).map((p) => p.text);
// The rows of a list as they would be in the queue, each one with what stops it. The ones above it count too.
export const previewOf = (c: Campaign, rows: Row[], world: World) => {
  const numbered = rows.map((r, i) => ({ ...r, queue_id: `new ${i + 1}` }));
  const all = { ...c, rows: [...c.rows, ...numbered] };
  return numbered.map((row, i) => ({ row: rows[i], problems: check(all, row, world), stops: cannot(all, row, world) }));
};

const number = (id: string) => Number(id.match(/^Q(\d+)$/)?.[1] ?? 0);
// New rows at the end of the queue. Their numbers go on from the highest of all the campaigns, so that Q0012 is one company.
export const addPlan = (c: Campaign, rows: Row[], world: World): { ops: Op[]; undo: Op[]; ids: () => string[] } => {
  const top = Math.max(0, ...world.queued.map(([, r]) => number(r.queue_id)));
  const label = `${rows.length === 1 ? rows[0].company || rows[0].email : `${rows.length} companies`} into ${c.title}`;
  let ids: string[] = [];
  return {
    ids: () => ids,
    ops: [{
      path: c.queue,
      label,
      apply: (text) => {
        const now = asTable(text || `${COLS.join(",")}\n`);
        const { header: head, records } = splitRecords(now);
        let n = Math.max(top, ...records.map((r) => number(idOf(r))));
        const lines = rows.map((r) => serializeRow(head.split(","), { ...r, queue_id: `Q${String(++n).padStart(4, "0")}` }));
        ids = lines.map(idOf);
        return `${now}${now.endsWith("\n") ? "" : "\n"}${lines.join("\n")}\n`;
      },
    }],
    undo: [{
      path: c.queue,
      label: `undo. ${label}`,
      apply: (text) => {
        const lines = asTable(text ?? "").split("\n");
        const mine = new Map(rows.map((r, i) => [ids[i], serializeRow(COLS, { ...r, queue_id: ids[i] })]));
        const left = lines.filter((l) => mine.get(idOf(l)) !== l);
        if (lines.length - left.length !== rows.length) throw new Conflict("Somebody has changed one of those rows, so they stay. Skip the ones you do not want.");
        return left.join("\n");
      },
    }],
  };
};

// ---------- Finding a row from anywhere ----------

export type Queued = { id: string; row: Row };
export const queuedHref = (q: Queued) => `#/app/campaign/${q.id}?row=${q.row.queue_id}`;
// Words in the rows of the campaigns, which are not in the CRM until they answer.
export const searchQueued = (queued: Queued[], q: string): RowHit[] => {
  const terms = noAccents(q).split(/\s+/).filter((t) => t.length > 1);
  if (!terms.length) return [];
  return queued.filter(({ row }) => {
    const text = noAccents([row.company, row.name, row.email, row.reason, row.evidence, row.notes, row.queue_id].join(" "));
    return terms.every((t) => text.includes(t));
  }).map((x) => ({ kind: "Campaign", title: [x.row.name, x.row.company].filter(Boolean).join(", "), text: [x.row.queue_id, x.row.status[0].toUpperCase() + x.row.status.slice(1), x.row.reason].filter(Boolean).join(". "), date: x.row.sent_at, href: queuedHref(x) }));
};
