import { cells, type Repo } from "./repo";
import type { Diff } from "./sessions";
import { parseTable } from "../lib/tables/csvRows";

// What a conversation leaves written, said for somebody who has never opened a table. The lines are the ones that git kept: here
// the numbers of the rows become names and what did not change is left out.
export type Change = { what: string; was?: string; now: string; mark?: "new" | "done" | "gone" };
export type Changes = { path: string; list: Change[] };
type Row = Record<string, string>;

const row = (d: Diff, line: string): Row => Object.fromEntries(cells(line.slice(1)).map((x, i) => [d.header![i], x ?? ""]));
export const dayOf = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

/** The pieces of a sentence that are not the same in the two. The words around them stay to be read. */
export function apart(was: string, now: string): [string, string, string, string] {
  const a = was.split(" "), b = now.split(" ");
  let i = 0, j = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return [a.slice(0, i).join(" "), a.slice(i, a.length - j).join(" "), b.slice(i, b.length - j).join(" "), j ? a.slice(-j).join(" ") : ""];
}
const AROUND = 14;
/** The same, without the paragraph that a small change can be inside of. */
export function near(was: string, now: string): [string, string, string, string] {
  const [a, old, fresh, z] = apart(was, now), before = a.split(" "), after = z.split(" ");
  return [before.length > AROUND ? `… ${before.slice(-AROUND).join(" ")}` : a, old, fresh, after.length > AROUND ? `${after.slice(0, AROUND).join(" ")} …` : z];
}

/** A line of a page without its marks. A row of a table in it becomes a sentence. */
const plain = (line: string) => {
  const text = line.replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/ \((?:[A-Z]\d{4}(?:, )?)+\)/g, "").trim();
  return text.startsWith("|") ? text.split("|").map((x) => x.trim()).filter(Boolean).join(". ").replace(/([.?!]"?)\. /g, "$1 ") : text.replace(/^(#+|-|>|\d+\.) /, "");
};
const alike = (a: string, b: string) => {
  const has = new Set(a.toLowerCase().split(/\W+/)), all = b.toLowerCase().split(/\W+/);
  return all.filter((w) => has.has(w)).length / Math.max(1, all.length);
};
/** Each new line with the old one that it takes the place of, if there is one. */
function pairs(was: string[], now: string[]): [string | undefined, string | undefined][] {
  const left = [...was];
  const both = now.map((n): [string | undefined, string | undefined] => {
    const best = left.map((w) => alike(w, n)).reduce((b, x, i, all) => (x > (all[b] ?? 0.45) ? i : b), -1);
    return [best < 0 ? undefined : left.splice(best, 1)[0], n];
  });
  return [...both, ...left.map((w): [string, undefined] => [w, undefined])];
}

/** Says the rows of a table and the lines of a page. `extra` are the rows that the same conversation wrote before. */
export function sayer(repo: Repo, extra: Diff[] = []) {
  const people = repo.config.people;
  const euro = (v: string) => Number(v).toLocaleString("en-GB", { style: "currency", currency: repo.config.currency, maximumFractionDigits: 0 });
  const who = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? id;
  const stage = (id: string) => repo.config.stages.find((s) => s.id === id)?.name ?? id;
  const added = (path: string) => extra.filter((d) => d.path === path).flatMap((d) => d.lines.filter((l) => l[0] === "+").map((l) => row(d, l)));
  const company = (id: string) => repo.companies.find((c) => c.company_id === id)?.name ?? "";
  const person = (id: string) => [...repo.people, ...added("crm/people.csv")].find((p) => p.person_id === id)?.name ?? "";
  const deals = parseTable(repo.files["crm/deals.csv"]).data as Row[];
  /** The text of a page as it is said aloud: names for the numbers, days for the dates, and nothing about how we keep it. */
  const aloud = (text: string) =>
    text.split(/(?<=[.?!]"?) /).filter((x) => !/\bW\d{4}\b/.test(x)).join(" ")
      .replace(/\bD\d{4}\b/g, (id) => company(deals.find((d) => d.deal_id === id)?.company_id ?? "") || "a deal")
      .replace(/\b\d{4}-\d\d-\d\d\b/g, (iso) => new Date(`${iso}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" }))
      .replace(new RegExp(`\\b(${people.map((p) => p.id).join("|")})\\b`, "g"), who);
  const table: Record<string, (r: Row, old: Row | undefined) => Change[]> = {
    "crm/interactions.csv": (r, old) => {
      if (old && old.summary === r.summary) return [];
      const name = person(r.person_id) || company(r.company_id), how = r.channel === "call" ? "Call" : r.channel === "email" ? "Email" : r.channel === "visit" ? "Visit" : "Message";
      return [{ what: r.direction === "draft" ? `${how} for ${name}, ready and not sent` : `${how} with ${name}`, now: r.summary.replace(/ \/ /g, "\n"), mark: "new" }];
    },
    "crm/people.csv": (r) => [{ what: `Somebody new at ${company(r.company_id)}`, now: [r.name, r.role].filter(Boolean).join(". "), mark: "new" }],
    "crm/deals.csv": (r, old) => {
      const of = company(r.company_id), say = (what: string, key: string, as = (v: string) => v): Change[] => (old && old[key] !== r[key] ? [{ what, was: as(old[key]) || "Nobody had said", now: as(r[key]) }] : []);
      return [
        ...say("What they want", "name"), ...say("Stage", "stage", stage), ...say("First year", "value_eur", euro),
        ...say("Who decides", "decision_maker", (v) => v.replace(" (inferred)", ", we supposed")),
        ...say("Next step", "next_step"), ...say("By", "next_date", (v) => v && dayOf(v)),
      ].map((c) => ({ ...c, what: c.what === "Stage" ? `Stage of ${of}` : c.what }));
    },
    "crm/follow-ups.csv": (r, old) => {
      const what = `${who(r.owner)}, ${dayOf(r.due)}`;
      if (r.status === "done") return [{ what: "Done", now: r.what, mark: "done" }];
      if (r.status !== "open" && r.status !== "waiting") return [{ what: "No longer needed", now: r.what, mark: "gone" }];
      if (!old) return [{ what, now: r.what, mark: "new" }];
      if (alike(old.what, r.what) < 0.4) return [{ what, now: r.what, mark: "new" }]; // the number was of another row
      return old.what === r.what ? (old.due === r.due ? [] : [{ what: r.what, was: dayOf(old.due), now: dayOf(r.due) }]) : [{ what, was: old.what, now: r.what }];
    },
    "crm/stage-history.csv": (r) => [{ what: "The day it moved", now: `From ${stage(r.from)} to ${stage(r.to)}, ${who(r.by)}, ${dayOf(r.date)}`, mark: "new" }],
    "playbooks/ways.csv": (r, old) =>
      !old ? [{ what: `${who(r.by)} decides`, now: `${r.rule}. ${r.why}`, mark: "new" }]
      : old.status !== r.status && r.status === "replaced" ? [{ what: "Not any more", now: old.rule, mark: "gone" }]
      : [],
  };
  const rows = (d: Diff): Change[] => {
    const say = table[d.path], was = d.lines.filter((l) => l[0] === "-").map((l) => row(d, l)), now = d.lines.filter((l) => l[0] === "+").map((l) => row(d, l)), key = d.header![0];
    if (d.path === "playbooks/ways-seen.csv") return [{ what: "Already told", now: `${who(now[0].who)} has heard ${now.length === 1 ? "one of our rules" : `${now.length} of our rules`}, so they do not come out again tomorrow`, mark: "new" }];
    return now.flatMap((r) => (say ? say(r, was.find((x) => x[key] === r[key])) : []));
  };
  /** A check that stops a message: what it stops, and why. */
  const checks = (d: Diff): Change[] => {
    const read = (sign: string) => d.lines.filter((l) => l[0] === sign).flatMap((l) => { try { return [JSON.parse(l.slice(1).trim().replace(/,$/, "")) as { id: string; why: string; words?: string[] }]; } catch { return []; } });
    const was = read("-");
    return read("+").flatMap((c): Change[] => {
      const old = was.find((x) => x.id === c.id);
      if (!old) return [{ what: "Stops a message that says", now: (c.words ?? [c.id]).map((w) => `"${w}"`).join(", "), mark: "new" }];
      return old.why === c.why ? [] : [{ what: "Stops a message, because", was: old.why, now: c.why }];
    });
  };
  const page = (d: Diff): Change[] => {
    const read = (sign: string) => d.lines.filter((l) => l[0] === sign).map((l) => l.slice(1)).filter((l) => l.trim() && !/^updated:/.test(l)).map((l) => aloud(plain(l)));
    const all = pairs(read("-"), read("+")).filter(([was, now]) => was !== now), added = all.filter(([was]) => !was).map(([, now]) => now);
    return [
      ...all.filter(([was, now]) => was && now).map(([was, now]) => ({ what: "It says now", was, now: now! })),
      ...(added.length ? [{ what: "Added", now: added.join("\n"), mark: "new" as const }] : []),
      ...all.filter(([, now]) => !now).map(([was]) => ({ what: "Taken out", now: was!, mark: "gone" as const })),
    ];
  };
  const one = (d: Diff) => (d.header ? rows(d) : d.path.endsWith("guard.json") ? checks(d) : page(d));
  /** One entry for each file, in the order in which they were touched. What was written twice is said once. */
  return (diffs: Diff[]): Changes[] => {
    const all = new Map<string, Change[]>();
    for (const d of diffs) {
      const list = all.get(d.path) ?? [], known = new Set(list.map((c) => c.what + c.now));
      all.set(d.path, [...list, ...one(d).filter((c) => !known.has(c.what + c.now))]);
    }
    return [...all].map(([path, list]) => ({ path, list })).filter((x) => x.list.length);
  };
}
