// The rules for messages in playbooks/guard.json, with the meaning they have in scripts/guard.py. tests/guard.test.ts
// compares both on the same messages, and on every person of the example.

export const GUARD_PATH = "playbooks/guard.json";
export type Level = "block" | "warn";
export type Rule = {
  id: string; level: Level; why: string; do?: string; off?: boolean;
  // Where it applies: the channels, the moment (first, again, reply, known, cold) and the part of the message (subject, opening).
  channels?: string[]; when?: string[]; part?: string;
  // What it looks for. `also` has the same in other languages, and `allow` what somebody said is fine.
  pattern?: string; also?: Record<string, string>; allow?: string[]; case?: boolean; words?: string[];
  max_words?: number; max_letters?: number; max_questions?: number; max_requests?: number; asks?: string; max_same_starts?: number;
  count?: string; against?: string; at_least?: number; times?: number; both?: [string, string]; needs?: string; says?: string; always?: string;
  // What needs to know who it is for.
  check?: string; greetings?: string; languages?: Record<string, string>; ways?: Record<string, string>; share?: number; days?: number; max?: number;
  unless?: string; files?: string[]; except_types?: string[]; days_off?: Record<string, string[]>;
  // Its examples, and whose words it comes from.
  bad?: string; good?: string; link?: string; said?: string; by?: string; date?: string; replaces?: string[]; replaced_by?: string;
};
export type Problem = { id: string; level: Level; found: string; why: string; do?: string };
type Text = { date: string; text: string };
// What the checks know of whoever gets it. lib/gtm/guardAbout.ts makes it from the CRM.
export type About = {
  day?: string; names?: string[]; colleagues?: string[]; prefers?: string; company?: string; country?: string; place?: string; notes?: string; known?: string; others?: string[];
  when?: string; cold?: boolean; last_channel?: string; silent?: number; last_out?: { date: string; by: string };
  sent?: Text[]; twins?: (Text & { name: string })[]; waiting?: { id: string; text: string }[]; never?: { level: Level; text: string }[]; files?: string[];
};

// The rules of the file, or the one that stops everything if they cannot be used. scripts/guard.py refuses to check then too.
export const parseRules = (text: string): Rule[] => {
  if (!text.trim()) return [notChecked("are not there")];
  try {
    const rules = JSON.parse(text.replace(/^\ufeff/, "")) as Rule[];
    if (!Array.isArray(rules)) return [notChecked("cannot be read")];
    for (const r of rules) for (const p of [r.pattern, r.greetings, r.asks, r.count, r.against, r.needs, r.unless, ...Object.values(r.also ?? {}), ...(r.both ?? []), ...Object.values(r.ways ?? {})]) if (p) toRegExp(p);
    return rules;
  } catch {
    return [notChecked("cannot be read")];
  }
};
export const NOT_CHECKED = "not-checked";
export const notChecked = (how = "could not be read"): Rule => ({ id: NOT_CHECKED, level: "block", always: `the rules for messages ${how}`, why: "So this has not been checked, and nobody knows if it can go out.", do: `Try again in a moment. If it goes on, your agent can bring ${GUARD_PATH} back.` });

// Python's words include letters with accents, and \A and \Z do not exist here.
const WORD = "[\\p{L}\\p{N}_]";
const translated = new Map<string, RegExp>();
export const toRegExp = (pattern: string, flags = "imu"): RegExp => {
  const key = flags + pattern;
  let r = translated.get(key);
  if (r) return r;
  let out = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") {
      const n = pattern[++i];
      if (n === "b" && !inClass) out += `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`;
      else if (n === "w") out += inClass ? "\\p{L}\\p{N}_" : WORD;
      else if (n === "d") out += "\\p{Nd}";
      else if (n === "A") out += "(?<![\\s\\S])";
      else if (n === "Z") out += "(?![\\s\\S])";
      // With the flag u, an escape that JavaScript does not know is an error.
      else out += /[\^$\\.*+?()[\]{}|/\-sSDWBntrfvpPu0-9k]/.test(n) ? `\\${n}` : n;
      continue;
    }
    if (c === "[" && !inClass) inClass = true;
    else if (c === "]" && inClass) inClass = false;
    // A brace that does not count anything is a letter in Python and an error here.
    const times = c === "{" && !inClass ? pattern.slice(i).match(/^\{\d+(,\d*)?\}/)?.[0] : undefined;
    if (times) i += times.length - 1;
    out += times ?? (/[{}]/.test(c) && !inClass ? `\\${c}` : c);
  }
  translated.set(key, (r = new RegExp(out, flags)));
  return r;
};

// ---------- The parts of a message ----------

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const tokens = (s: string) => plain(s).match(/[a-z0-9]+/g) ?? [];
const pieces = (s: string) => s.split(/\s+/).filter(Boolean);
const TITLES = new Set("mr mrs ms miss dr don dona senor senora sr sra m mme madame monsieur herr frau signor signora".split(" "));
const ANYBODY = new Set("all both everyone everybody team there again todos todas equipo chef a tous toutes".split(" "));
const SMALL = new Set("de del la las los y and e et i van von der den le da do dos".split(" "));

type Parts = { whole: string; subject: string | null; text: string; opening: string; who: string[] };
const START = new Map<string, RegExp>();
const greetings = (rules: Rule[]) => {
  const said = rules.find((r) => r.greetings)?.greetings ?? "hi|hello|dear";
  let r = START.get(said);
  if (!r) START.set(said, (r = toRegExp(`\\A\\s*(?:${said})(?!\\w)`, "iu")));
  return r;
};
const SUBJECT = /^(?:subject|asunto|objet|assunto|betreff|oggetto|onderwerp)[ \t]*:[ \t]*([^\n]*)\n?/i;
export const partsOf = (message: string, channel: string, rules: Rule[]): Parts => {
  const hello = greetings(rules);
  let text = message.trim();
  let subject: string | null = null;
  if (channel === "email") {
    const m = text.match(SUBJECT);
    const cut = text.indexOf("\n\n");
    const [first, rest] = cut < 0 ? [text, ""] : [text.slice(0, cut), text.slice(cut + 2)];
    if (m) [subject, text] = [m[1].trim(), text.slice(m[0].length).trim()];
    else if (rest && !first.includes("\n") && !hello.test(first) && hello.test(rest)) [subject, text] = [first.trim(), rest.trim()];
  }
  let opening = text;
  let who: string[] = [];
  const m = text.match(hello);
  if (m) {
    const tail = text.slice(m[0].length);
    const next = tail.startsWith("\n") ? "" : tail.replace(/^[,!\s]+/, "");
    const chunk = next.split(/[,:!\n]|\.\s/)[0];
    const words = pieces(chunk);
    if (words.length > 0 && words.length <= 6 && words.every((w) => w[0] !== w[0].toLowerCase() || SMALL.has(w.toLowerCase()) || ANYBODY.has(w.toLowerCase()))) {
      who = words;
      opening = next.slice(next.match(/^[^,:!\n]*?(?=[,:!\n]|\.\s|\.?$(?![\s\S]))/)![0].length).replace(/^[,:!.\s]+/, "");
    } else opening = tail.replace(/^[,:!.\s]+/, "");
  }
  return { whole: message.trim(), subject, text, opening, who };
};

const sentences = (text: string) => text.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const shingles = (text: string) => {
  const t = tokens(text);
  return new Set(t.slice(0, Math.max(0, t.length - 2)).map((_, i) => t.slice(i, i + 3).join(" ")));
};
// How much of the new one is in the old one, from 0 to 1. A note of five words is not a message.
const alike = (fresh: string, old: string) => {
  const [a, b] = [shingles(fresh), shingles(old)];
  return a.size >= 5 && b.size >= 5 ? [...a].filter((x) => b.has(x)).length / a.size : 0;
};
// Which of these languages it is in, or nothing if it is not clear.
const languageOf = (text: string, known: Record<string, string>) => {
  const said = text.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
  const score = Object.entries(known).map(([name, words]) => { const set = new Set(words.split(" ")); return [said.filter((w) => set.has(w)).length, name] as const; }).sort((a, b) => b[0] - a[0] || (a[1] < b[1] ? -1 : 1));
  return score.length && score[0][0] >= 3 && score[0][0] >= 1.25 * (score[1]?.[0] ?? 0) ? score[0][1] : "";
};
// 1,900.00 and 1.900 are the same figure.
const numberOf = (text: string) => {
  const n = text.match(/\d[\d.,]*/)?.[0];
  return n ? n.replace(/[.,]+$/, "").replace(/[.,]0?0$/, "").replace(/\D/g, "") : plain(text);
};
const short = (text: string, n = 80) => {
  const t = pieces(text).join(" ");
  return t.length <= n ? t : `${t.slice(0, n).trimEnd()}...`;
};
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const at = (day: string) => new Date(`${day}T00:00:00Z`);

// ---------- What needs to know who it is for. Each one gives back what it found, or nothing ----------

const CHECKS: Record<string, (r: Rule, m: Parts, about: About & { channel: string }) => string> = {
  name: (_, m, about) => {
    if (!about.names?.length || !m.who.length) return "";
    const theirs = about.names.flatMap(tokens);
    const said = m.who.flatMap(tokens).filter((t) => !TITLES.has(t) && !ANYBODY.has(t) && !SMALL.has(t));
    const ok = !said.length || said.some((s) => theirs.some((t) => s === t || (s.length >= 3 && t.length >= 3 && s.slice(0, 3) === t.slice(0, 3))));
    return ok ? "" : `${m.who.join(" ")}, and this is for ${about.names[0]}`;
  },
  language: (r, m, about) => {
    const wants = Object.keys(r.languages!).filter((n) => toRegExp(`(?<!\\w)${n.toLowerCase()}(?!\\w)`).test((about.prefers ?? "").toLowerCase()));
    const found = wants.length ? languageOf(m.text, r.languages!) : "";
    return found && !wants.includes(found) ? `it is in ${found}, and they read ${wants.join(" or ")}` : "";
  },
  channel: (r, _, about) => {
    const said = (about.prefers ?? "").toLowerCase().replace(/(?<![\p{L}\p{N}_])(never|not|no|nunca)( by| on| por)? [\p{L}\p{N}_-]+/gu, "");
    const wants = Object.entries(r.ways!).filter(([, how]) => toRegExp(how).test(said)).map(([c]) => c);
    if (!wants.length || wants.includes(about.channel) || (about.when === "reply" && about.last_channel === about.channel)) return "";
    return `they prefer ${short(about.prefers!, 60)}`;
  },
  same: (r, m, about) => {
    const hit = about.sent?.find((s) => alike(m.text, s.text) >= (r.share ?? 0.8));
    return hit ? `it went out on ${hit.date}` : "";
  },
  said: (r, m, about) => {
    const sent = (about.sent ?? []).filter((s) => alike(m.text, s.text) < 0.8);
    for (const s of sentences(m.text)) {
      const t = tokens(s);
      if (t.length < (s.endsWith("?") ? 5 : (r.at_least ?? 8)) || (r.unless && toRegExp(r.unless, "iu").test(s))) continue;
      const old = sent.find((o) => ` ${tokens(o.text).join(" ")} `.includes(` ${t.join(" ")} `));
      if (old) return `${short(s)} (${old.date})`;
    }
    return "";
  },
  waiting: (_, m, about) => (about.waiting ?? []).filter((w) => alike(m.text, w.text) < 0.95).map((w) => w.id).join(", "),
  soon: (r, _, about) => {
    const last = about.last_out;
    if (!last || !about.day) return "";
    const limit = r.days ?? 2;
    const day = at(last.date);
    const now = at(about.day);
    let n = 0;
    while (day < now && n <= limit) {
      day.setUTCDate(day.getUTCDate() + 1);
      if (day.getUTCDay() % 6) n++;
    }
    return n < limit ? `${last.by || "somebody of ours"} wrote to them on ${last.date}` : "";
  },
  silent: (r, _, about) => ((about.silent ?? 0) >= (r.max ?? 2) ? `${about.silent} messages without an answer` : ""),
  twins: (r, m, about) => {
    const hit = about.twins?.find((t) => alike(m.text, t.text) >= (r.share ?? 0.6));
    return hit ? `${hit.name} got it on ${hit.date}` : "";
  },
  others: (_, m, about) => {
    const whole = [m.subject, m.text].filter(Boolean).join(" ");
    const known = plain(about.known ?? "");
    const hits = (about.others ?? []).filter((n) => whole.includes(n) && !known.includes(plain(n)) && toRegExp(`(?<!\\w)${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "u").test(whole));
    return hits.slice(0, 3).join(", ");
  },
  figures: (r, m, about) => {
    if (about.known === undefined) return "";
    const have = new Set([...(about.known.match(/\d[\d.,]*/g) ?? []).map(numberOf), ...(about.known.match(/[\p{L}\p{N}_]+ [\p{L}\p{N}_]+/gu) ?? []).map(plain)]);
    const out = [...m.text.matchAll(toRegExp(r.pattern!, "gimu"))].map((f) => f[0]).filter((f) => !have.has(numberOf(f))).map((f) => f.trim());
    return [...new Set(out.slice(0, 3))].join(", ");
  },
  // Something that is only of this company: its name, its place, a colleague, or a word of what we know about it.
  theirs: (_, m, about) => {
    const mine = tokens(`${about.company ?? ""} ${about.place ?? ""} ${(about.colleagues ?? []).join(" ")}`).filter((t) => t.length > 3);
    const notes = tokens(about.notes ?? "").filter((t) => t.length > 5);
    if (notes.length < 4) return "";
    const said = new Set(tokens([m.subject, m.opening].filter(Boolean).join(" ")));
    return [...mine, ...notes].some((t) => said.has(t)) || /\d/.test(m.opening) ? "" : "nothing of what we know about them";
  },
  day: (r, _, about) => {
    if (!about.day) return "";
    const day = at(about.day);
    if (day.getUTCDay() % 6 === 0) return `today is ${DAYS[day.getUTCDay()]}`;
    const off = r.days_off ?? {};
    if (![...(off["*"] ?? []), ...(off[about.country ?? ""] ?? [])].includes(about.day.slice(5))) return "";
    return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}, a holiday${about.country ? ` in ${about.country}` : ""}`;
  },
  files: (r, m, about) => (about.files?.length ? about.files.join(", ") : matched(r, m.whole)),
};

// ---------- The check ----------

// The first thing that the rule finds and that nobody has allowed.
const matched = (r: Rule, text: string): string => {
  const allowed = (r.allow ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean);
  for (const pattern of [r.pattern, ...Object.values(r.also ?? {})]) {
    if (!pattern) continue;
    for (const m of text.matchAll(toRegExp(pattern, r.case ? "gmu" : "gimu"))) if (m[0].trim() && !allowed.some((a) => m[0].toLowerCase().includes(a))) return m[0].trim();
  }
  return "";
};
const applies = (r: Rule, channel: string, about: About) =>
  !r.off && !(r.channels?.length && !r.channels.includes(channel)) && (!r.when?.length || r.when.includes(about.when ?? "") || (!!about.cold && r.when.includes("cold")));

const find = (r: Rule, m: Parts, about: About & { channel: string }, rules: Rule[]): string => {
  const text = r.part === "subject" ? (m.subject ?? "") : r.part === "opening" ? m.opening : m.whole;
  const over = (n: number, max: number, what: string) => (n > max ? `${n} ${what}` : "");
  if (r.check) return CHECKS[r.check]?.(r, m, about) ?? "";
  if (r.always !== undefined) return r.always;
  if (r.max_words !== undefined) return over(pieces(r.part ? text : m.text).length, r.max_words, "words");
  if (r.max_letters !== undefined) return over([...m.text].length, r.max_letters, "letters");
  if (r.max_questions !== undefined) return over(m.text.match(/\?(?=\s|$)/g)?.length ?? 0, r.max_questions, "questions");
  if (r.max_requests !== undefined) return over(sentences(m.text).filter((s) => s.endsWith("?") || toRegExp(r.asks!, "iu").test(s)).length, r.max_requests, "things asked");
  if (r.max_same_starts !== undefined) {
    let [last, n] = ["", 0];
    for (const s of sentences(m.opening)) {
      const word = tokens(s)[0] ?? "";
      [last, n] = [word, word === last ? n + 1 : 1];
      if (word && n > r.max_same_starts) return `${n} sentences in a row start with '${pieces(s)[0]}'`;
    }
    return "";
  }
  if (r.count !== undefined) {
    const [ours, yours] = [r.count, r.against!].map((p) => [...m.text.matchAll(toRegExp(p, "giu"))].length);
    return ours >= (r.at_least ?? 1) && ours > (r.times ?? 1) * yours ? `${ours} times about us, ${yours} about them` : "";
  }
  if (r.both) {
    const hits = r.both.map((p) => m.text.match(toRegExp(p))?.[0]);
    return hits.every((h) => h !== undefined) ? hits.map((h) => `'${h}'`).join(", ") : "";
  }
  if (r.needs !== undefined) {
    const known = rules.find((x) => x.languages)?.languages;
    // Nobody has said how it is said in that language.
    if (known && !["", "English", ...Object.keys(r.also ?? {})].includes(languageOf(m.text, known))) return "";
    return matched({ ...r, pattern: r.needs }, m.text) ? "" : (r.says ?? "something is missing");
  }
  return text ? matched(r, text) : "";
};

export const guard = (message: string, channel: string, rules: Rule[], given: About = {}): Problem[] => {
  if (!message.trim()) return [{ id: "empty", level: "block", found: "", why: "There is no message to check." }];
  const about = { ...given, channel };
  const m = partsOf(message, channel, rules);
  const out: Problem[] = [];
  for (const r of rules) {
    if (!applies(r, channel, about)) continue;
    // Each entry of the list of people we do not write to has its own level: one whose date has passed only warns.
    const hits: [Level, string][] = r.check === "never"
      ? (["block", "warn"] as const).map((l) => [l, (about.never ?? []).filter((n) => n.level === l).map((n) => n.text).join("; ")])
      : [[r.level, find(r, m, about, rules)]];
    for (const [level, found] of hits) if (found) out.push({ id: r.id, level, found, why: r.why, ...(r.do ? { do: r.do } : {}) });
  }
  return out;
};
export const blocks = (problems: Problem[]) => problems.some((p) => p.level === "block");

// An email as one text, the way guard() reads it, and back.
export const withSubject = (subject: string, body: string) => (subject.trim() ? `Subject: ${subject.trim()}\n\n${body}` : body);
export const splitSubject = (text: string): { subject: string; body: string } => {
  const m = text.trimStart().match(SUBJECT);
  return m ? { subject: m[1].trim(), body: text.trimStart().slice(m[0].length).replace(/^\n+/, "") } : { subject: "", body: text };
};
