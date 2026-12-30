import type { Crm } from "../crm/crm";
import { config } from "../brain/config";
import { shortDate } from "./dates";
import { isOpenDeal, stageText } from "../crm/deals";
import { noAccents, plainText, sectionOf } from "../docs/docs";
import { DECISIONS_PATH, parseDecisions } from "../docs/learnings";
import type { Library } from "../docs/library";
import { companyById, companyName, once, searchable } from "../tables/lookup";
import type { Recent } from "../screen/recents";
import { around, closest, has, matched, type Term, termsOf, topicOf } from "./words";

// Two searches. The palette finds things by their name while somebody types. The search page finds words inside every text.
// Both understand a question: they look for the words that matter in it (lib/text/words.ts).

// `words` are other ways to ask for the same thing.
export type Found = { kind: string; title: string; sub?: string; words?: string; href?: string; run?: () => void };
export type DocName = { path: string; title: string; plain: string };

const SHOWN = 40;
const CUT = /[\s·,(]/;
const wordStarts = (t: string, x: string) => {
  for (let i = t.indexOf(x, 1); i > 0; i = t.indexOf(x, i + 1)) if (CUT.test(t[i - 1])) return true;
  return false;
};
const score = (t: string, terms: Term[]) => {
  if (!terms.length || terms.some((x) => !has(t, x))) return 0;
  return terms[0].some((w) => t.startsWith(w)) ? 3 : terms[0].some((w) => wordStarts(t, w)) ? 2 : 1;
};

export const decisionTitle = (d: { date: string; title: string }) => `Decided on ${shortDate(d.date)}: ${d.title}`;
const decisionHref = (d: { date: string; title: string }) => `#/app/doc/${DECISIONS_PATH}?h=${encodeURIComponent(`${d.date}. ${d.title}`)}`;

// The files say who with their id.
const named = (who: string) => config().people.reduce((t, p) => t.replace(new RegExp(`(^|[\\s,])${p.id}(?=$|[\\s,.])`, "g"), `$1${p.name.split(" ")[0]}`), who);

export const findByName = (q: string, crm: Crm | null, docs: DocName[], actions: Found[], recents: Recent[], hrefOf: (path: string) => string, decisions = "", others: Found[] = []): Found[] => {
  if (!q.trim()) return [...recents.slice(0, 6).map((r) => ({ kind: "Recent", title: r.title, sub: r.kind, href: r.href })), ...actions];
  const terms = termsOf(q);
  // What was opened lately goes up, because people go back to the same things.
  const seen = new Map(recents.map((r, i) => [r.href, 1.5 - i * 0.05]));
  const of = (t: string) => score(t, terms);
  const out: (Found & { s: number })[] = [];
  const put = (s: number, found: Found) => out.push({ ...found, s: s + (seen.get(found.href ?? "") ?? 0) });
  for (const a of actions) {
    // Its name first. What it does and its other names count too, a little less.
    const s = of(noAccents(a.title)) || (of(noAccents(`${a.title} ${a.words ?? ""}`)) && 1.5) || (of(noAccents(`${a.title} ${a.sub ?? ""} ${a.words ?? ""}`)) && 0.5);
    if (s) put(s + 2, a);
  }
  if (crm) {
    const companies = searchable(crm.companies);
    crm.companies.forEach((c, i) => {
      const s = of(companies[i]);
      if (s) put(s + 1, { kind: "Company", title: c.name, sub: [c.type, c.region, c.country].filter(Boolean).join(", "), href: `#/app/company/${c.company_id}` });
    });
    const deals = once(crm.deals, "palette", () => crm.deals.map((d) => [noAccents(d.name), noAccents(companyName(crm, d.company_id))]));
    crm.deals.forEach((d, i) => {
      const s = Math.max(...deals[i].map(of));
      if (s) put(s + (isOpenDeal(d) ? 2.5 : 0.5), { kind: "Deal", title: `${companyName(crm, d.company_id)}, ${d.name}`, sub: `${stageText(d.stage)}${isOpenDeal(d) && d.next_step ? ` · ${d.next_step}` : ""}`, href: `#/app/pipeline?d=${d.deal_id}` });
    });
    const people = searchable(crm.people);
    crm.people.forEach((p, i) => {
      const s = of(people[i]);
      const company = companyById(crm, p.company_id);
      if (s) put(s + 0.5, { kind: "Person", title: p.name, sub: [p.role, company?.name].filter(Boolean).join(" · "), href: company ? `#/app/company/${company.company_id}` : "#/app/people" });
    });
  }
  for (const o of others) {
    const s = of(noAccents(`${o.title} ${o.sub ?? ""}`));
    if (s) put(s, o);
  }
  // A decision answers to its own words, and to "decide" and "decision".
  const asksForOne = terms.some((t) => t.includes("decision"));
  for (const d of parseDecisions(decisions)) {
    const s = of(noAccents(`${d.title} ${asksForOne ? "decision" : ""}`)) || (asksForOne && terms.length > 1 && of(noAccents(`decision ${d.title} ${d.body}`)) && 0.5);
    if (s) put(s + (asksForOne && terms.length > 1 ? 4 : 0) - (d.reversed ? 1 : 0), { kind: "Decision", title: d.title, sub: `Decided on ${shortDate(d.date)}${d.who ? ` by ${named(d.who)}` : ""}${d.reversed ? ". Replaced by a newer one" : ""}`, href: decisionHref(d) });
  }
  for (const d of docs) {
    const s = of(d.plain);
    if (s) put(s + (d.path.startsWith("archive/") ? -1 : 0), { kind: "Document", title: d.title, sub: sectionOf(d.path), href: hrefOf(d.path) });
  }
  out.sort((a, b) => b.s - a.s || a.title.localeCompare(b.title));
  return [...out.slice(0, SHOWN), { kind: "Search", title: `Search "${q.trim()}" inside every text`, href: `#/app/search?q=${encodeURIComponent(q.trim())}` }];
};

// `anchor` is the heading where the words are, so that a long document opens there.
export type Hit = { path: string; title: string; archived: boolean; snippet: string; score: number; anchor?: string; decision?: boolean };
const count = (t: string, x: string) => {
  let n = 0;
  for (let i = t.indexOf(x); i >= 0 && n < 20; i = t.indexOf(x, i + x.length)) n++;
  return n;
};
type Part = { heading: string; text: string; plain: string };
// A document, by its headings. What comes before the first one has none.
const partsOf = (body: string): Part[] =>
  body.split(/^(?=#{2,3}\s)/m).map((s) => {
    const heading = s.match(/^#{2,3}\s+(.+)/)?.[1].trim() ?? "";
    const text = plainText((heading ? s.slice(s.indexOf("\n") + 1) : s).replace(/^[ |:-]+$/gm, "").replace(/\|/g, " "));
    return { heading, text, plain: noAccents(`${heading} ${text}`) };
  });
export const searchTexts = (lib: Library, q: string, archive = false, max = 60): Hit[] => {
  const terms = termsOf(q);
  if (!terms.length) return [];
  const read = once(lib, "parts", () => new Map(lib.docs.map((d) => [d.path, { title: noAccents(d.title), parts: partsOf(d.body) }])));
  const topic = topicOf(terms);
  const weight = (plain: string) => topic.reduce((s, t) => s + t.reduce((n, w) => n + count(plain, w), 0), 0);
  const rows: { hits: number; hit: Hit }[] = [];
  for (const d of lib.docs) {
    if (d.archived && !archive) continue;
    const { title, parts } = read.get(d.path)!;
    if (d.path === DECISIONS_PATH) {
      // Each decision is an answer by itself, and the first one to read.
      const all = parseDecisions(d.body);
      for (const p of parts) {
        const x = p.heading && all.find((a) => p.heading.includes(a.title) && p.heading.startsWith(a.date));
        const found = x ? matched(p.plain, topic) || (topic === terms ? 1 : 0) : 0;
        if (x && found) rows.push({ hits: found + (terms.length - topic.length), hit: { path: d.path, title: decisionTitle(x), archived: d.archived, decision: true, anchor: p.heading, snippet: around(p.text, topic), score: 100 + matched(noAccents(x.title), topic) * 50 + weight(p.plain) - (x.reversed ? 60 : 0) } });
      }
      continue;
    }
    const all = `${title} ${parts.map((p) => p.plain).join(" ")}`;
    const hits = matched(all, terms);
    if (!hits) continue;
    const best = parts.reduce((a, b) => (matched(b.plain, topic) > matched(a.plain, topic) ? b : a));
    rows.push({ hits, hit: { path: d.path, title: d.title, archived: d.archived, anchor: best.heading || undefined, snippet: around(best.text, topic), score: (weight(all) + matched(title, topic) * 25) * (d.archived ? 0.4 : 1) } });
  }
  return closest(rows).map((r) => r.hit).sort((a, b) => b.score - a.score).slice(0, max);
};
