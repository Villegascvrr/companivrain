import { clock } from "./callsHere";
import type { Row } from "../tables/csv";
import { today } from "../text/dates";
import { noAccents, splitFront } from "../docs/docs";
import { type Spelling, speltNote } from "./spellings";
import { languageCode } from "../docs/twins";

export { clock };
// From what was heard to a document of archive/: who speaks in each turn, a name for each voice, and the text that is saved.
// scripts/recordings.py writes the same document, and a test compares them.

export type Word = { text: string; start?: number | null; end?: number | null; type?: string; speaker_id?: string | null };
// How loud our microphone and the call were, every `step` seconds.
export type Levels = { step: number; mic: number[]; call: number[] };
export type Heard = { made_by: string; language: string; seconds: number; words: Word[]; levels?: Levels; names?: Record<string, string> };
export type Turn = { voice: string; start: number; end: number; text: string };
export type Mark = { at: number; note: string };

export const PAUSE = 4; // seconds of silence that open another turn of the same voice

export const turnsOf = (words: Word[]): Turn[] => {
  const out: Turn[] = [];
  for (const w of words) {
    if (w.type === "audio_event") continue;
    const voice = w.speaker_id || "speaker_0";
    const last = out[out.length - 1] as Turn | undefined;
    if (w.type === "spacing") {
      if (last?.voice === voice) last.text += w.text;
      continue;
    }
    const start = w.start ?? last?.end ?? 0;
    const end = w.end ?? start;
    if (last?.voice === voice && start - last.end <= PAUSE) {
      last.text += w.text;
      last.end = end;
    } else out.push({ voice, start, end, text: w.text });
  }
  return out.map((t) => ({ ...t, text: t.text.replace(/\s+/g, " ").trim() })).filter((t) => t.text);
};
// The voices in the order they speak, and how long each one talks.
export const voicesOf = (turns: Turn[]): { voice: string; seconds: number }[] => {
  const out = new Map<string, number>();
  for (const t of turns) out.set(t.voice, (out.get(t.voice) ?? 0) + t.end - t.start);
  return [...out].map(([voice, seconds]) => ({ voice, seconds }));
};

// The day, and the hour if it has one, that a recording says in its name: "2027-03-16 10-02-11.mkv",
// GMT20270316-100211_Recording.mp4, PTT-20270316-WA0001.opus, "WhatsApp Audio 2027-03-16 at 10.02.11.ogg".
export const whenOf = (name: string): { date: string; time: string } | null => {
  const m = name.match(/(20\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)(?:(?: at |[ _T-]+)([01]\d|2[0-3])[-_.:h]?([0-5]\d))?/);
  return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ? `${m[4]}:${m[5]}` : "" } : null;
};

// ---- What comes in

// The answer of ElevenLabs Speech to Text.
type Scribe = { language_code?: string; words?: Word[]; text?: string; audio_duration_secs?: number; speaker_names?: Record<string, string> | null };
export const fromScribe = (r: Scribe, model: string): Heard => {
  const words = r.words?.length ? r.words : r.text ? [{ text: r.text, start: 0, end: r.audio_duration_secs ?? 0 }] : [];
  return { made_by: `ElevenLabs ${model}`, language: languageCode(r.language_code ?? ""), seconds: r.audio_duration_secs ?? words[words.length - 1]?.end ?? 0, words, names: r.speaker_names ?? undefined };
};
const seconds = (t: string) => t.replace(",", ".").split(":").reduce((n, x) => n * 60 + Number(x), 0);
// The transcript that Zoom, Teams or Meet leave: .vtt or .srt, with the name of who speaks before the text or in <v Name>.
export const fromSubtitles = (text: string): Heard | null => {
  const words: Word[] = [];
  const names: Record<string, string> = {};
  let who = "";
  for (const block of text.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const [from, to] = lines[at].split("-->").map((x) => x.trim().split(/\s/)[0]);
    const said = lines.slice(at + 1).join(" ").trim();
    const named = said.match(/^<v(?:\.\S+)?\s+([^>]+)>/)?.[1] ?? said.match(/^([\p{L}][\p{L}\p{M}.'’()\- ]{1,40}):\s/u)?.[1];
    if (named) who = named.trim();
    const plain = said.replace(/<[^>]+>/g, "").replace(named ? `${named}:` : /^$/, "").trim();
    if (!plain) continue;
    const voice = who || "speaker_0";
    if (who) names[voice] = who;
    words.push({ text: ` ${plain}`, start: seconds(from), end: seconds(to), speaker_id: voice });
  }
  return words.length ? { made_by: "the program that recorded the call", language: "", seconds: words[words.length - 1].end ?? 0, words, names } : null;
};
// A file with the text already made: what scripts/tools/transcribe.py leaves, or subtitles. Says what is wrong with it.
export const readHeard = (name: string, text: string): Heard | string => {
  if (/\.(vtt|srt)$/i.test(name)) return fromSubtitles(text) ?? "There is no text with its times in that file.";
  try {
    const x = JSON.parse(text) as Partial<Heard> & { format?: string };
    if (x.format !== "companivrain transcript" || !Array.isArray(x.words) || !x.words.length) return "That file is not a transcript made by scripts/tools/transcribe.py.";
    return { made_by: x.made_by || "this computer", language: languageCode(x.language ?? ""), seconds: Number(x.seconds) || 0, words: x.words, levels: x.levels };
  } catch {
    return "That file cannot be read. It may have been cut short.";
  }
};

// ---- Who is who

export type Known = { id: string; name: string; ours: boolean };
export type Guess = { name: string; id: string; why: string };
const HELLO = "good morning|good afternoon|good evening|hello|hi|hey|thank you|thanks|bonjour|bonsoir|salut|merci|hola|buenos días|buenas tardes|gracias|guten morgen|guten tag|hallo|danke|buongiorno|ciao|grazie|bom dia|boa tarde|olá|obrigado|obrigada|goedemorgen";
const I_AM = "this is|i am|i'm|my name is|speaking is|je suis|je m'appelle|c'est|ici|soy|me llamo|le habla|ich bin|mein name ist|hier ist|sono|mi chiamo|sou|chamo-me|ik ben|met";
const plain = (s: string) => ` ${noAccents(s).replace(/’/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim()} `;
const said = (text: string, before: string, name: string) => before.split("|").some((b) => plain(text).includes(` ${plain(b).trim()} ${name} `));

// Our side and theirs, when the recording kept both apart. Null for a voice that is on neither.
export const sidesOf = (turns: Turn[], levels?: Levels): Record<string, "us" | "them" | null> => {
  if (!levels) return {};
  const sum: Record<string, [number, number]> = {};
  for (const t of turns)
    for (let i = Math.floor(t.start / levels.step); i < Math.min(t.end / levels.step, levels.mic.length); i++) {
      const s = (sum[t.voice] ??= [0, 0]);
      s[0] += levels.mic[i] ?? 0;
      s[1] += levels.call[i] ?? 0;
    }
  return Object.fromEntries(Object.entries(sum).map(([v, [mic, call]]) => [v, mic > call * 1.4 ? "us" : call > mic * 1.4 ? "them" : null]));
};

// A name for each voice, and why. It only proposes people that it knows about, and leaves the rest empty.
export const guessNames = (turns: Turn[], known: Known[], heard: Pick<Heard, "levels" | "names"> = {}): Record<string, Guess> => {
  const out: Record<string, Guess> = {};
  const voices = voicesOf(turns).map((v) => v.voice);
  const free = () => known.filter((k) => !Object.values(out).some((g) => g.id === k.id));
  const put = (voice: string, k: Known | undefined, why: string) => {
    if (k && !out[voice]) out[voice] = { name: k.name, id: k.id, why };
  };
  const calls = (k: Known) => [plain(k.name).trim(), plain(k.name.split(" ")[0]).trim()];
  const only = (first: string) => known.filter((k) => calls(k)[1] === first).length === 1;
  for (const v of voices) {
    const name = heard.names?.[v];
    if (!name) continue;
    const k = free().find((x) => plain(x.name) === plain(name)) ?? free().find((x) => calls(x)[1] === plain(name).trim().split(" ")[0] && only(calls(x)[1]));
    if (k) put(v, k, "The transcript gives this name");
    else out[v] = { name, id: "", why: "The transcript gives this name" };
  }
  const early = turns.slice(0, 12);
  for (const t of early) put(t.voice, free().find((k) => calls(k).some((n) => said(t.text, I_AM, n) && (n.includes(" ") || only(n)))), `Says so at ${clock(t.start)}`);
  early.forEach((t, i) => {
    const next = early[i + 1] ?? turns[i + 1];
    const spoken = free().find((k) => calls(k).some((n) => said(t.text, HELLO, n) && (n.includes(" ") || only(n))));
    // "Good morning Marie" is said to the other one. With more than two voices nobody knows to which.
    if (spoken && next && next.voice !== t.voice && voices.length === 2) put(next.voice, spoken, `Is greeted by name at ${clock(t.start)}`);
  });
  const sides = sidesOf(turns, heard.levels);
  for (const ours of [true, false]) {
    const side = voices.filter((v) => !out[v] && sides[v] === (ours ? "us" : "them"));
    const people = free().filter((k) => k.ours === ours);
    if (side.length === 1 && people.length === 1) put(side[0], people[0], ours ? "Was at your microphone" : "Was on the other end of the call");
  }
  const left = voices.filter((v) => !out[v]);
  if (left.length === 1 && free().length === 1 && voices.length > 1) put(left[0], free()[0], "Is the only one left");
  return out;
};

// Names and words that come up, so that they are written well. The service takes a thousand, of 50 letters and five words at most.
export const termsOf = (texts: string[]) =>
  [...new Set(texts.flatMap((t) => t.split(";")).map((t) => t.replace(/[<>{}[\]\\]/g, "").trim()))].filter((t) => t.length > 1 && t.length <= 50 && t.split(/\s+/).length <= 5 && !/^[A-Z]\d{4,}$/.test(t)).slice(0, 100);

// ---- The document

export type Saved = { title: string; date: string; made_by: string; names?: Record<string, string>; company?: string; people?: string[]; language?: string; seconds?: number; marks?: Mark[]; by?: string; sample?: boolean; spelt?: Spelling[] };
export const transcriptDoc = (turns: Turn[], s: Saved): string => {
  const voices = voicesOf(turns);
  const name = new Map(voices.map((v, i) => [v.voice, s.names?.[v.voice]?.replace(/[*\n]/g, " ").trim() || `Voice ${i + 1}`]));
  const head: [string, string][] = [
    ["title", `Transcript, ${s.title}`],
    ["updated", today()],
    ["source", s.sample ? "the sample call of the example" : `"recording of ${s.date}, ${s.made_by}.${s.by ? ` Voices named by ${s.by}` : " Nobody has said who each voice is"}"`],
    ["status", "archived"],
    ["company", s.company ?? ""],
    ["people", (s.people ?? []).join(", ")],
    ["language", s.language ?? ""],
    ["recorded", s.date],
    ["seconds", s.seconds ? String(Math.floor(s.seconds + 0.5)) : ""],
  ];
  return `${[
    "---",
    ...head.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    "---",
    "",
    `# Transcript, ${s.title}`,
    "",
    s.sample ? "This is the sample call, to see what a recorded call leaves. In your brain this line says how the text was made, and the notes are made from here with the skill `meeting`." : "This is the text as it was made from the recording, and nobody has corrected it. Names and numbers can be wrong. The notes are made from here with the skill `meeting`.",
    "",
    voices.map((v) => `${name.get(v.voice)}, ${Math.max(1, Math.floor(v.seconds / 60 + 0.5))} min.`).join(" "),
    "",
    ...(s.spelt?.length ? [speltNote(s.spelt), ""] : []),
    ...(s.marks?.length ? ["## Marked during the call", "", ...s.marks.map((m) => `- ${clock(m.at)}${m.note ? ` ${m.note}` : ""}`), ""] : []),
    "## Turn by turn",
    ...turns.map((t) => `\n**[${clock(t.start)}] ${name.get(t.voice)}:** ${t.text}`),
  ].join("\n")}\n`;
};

export type Line = { at: string; name: string; text: string };
const TURN = /^\*\*\[((?:\d+:)?\d{2}:\d{2})\] ([^*\n]+?):\*\* *(.*)$/gm;
export const linesOf = (text: string): Line[] => [...splitFront(text).body.matchAll(TURN)].map((m) => ({ at: m[1], name: m[2], text: m[3] }));
// What a transcript says before its turns.
export const beforeTurns = (text: string) => splitFront(text).body.split(/^## Turn by turn\s*$/m)[0].replace(/^\s*#\s+.*$/m, "").trim();
// Each turn next to its translation. They go together by their minute, because a translation keeps it.
export const sideBySide = (one: Line[], other: Line[]): { line: Line; twin: Line | null }[] => {
  const byTime = new Map<string, Line[]>();
  for (const l of other) byTime.set(l.at, [...(byTime.get(l.at) ?? []), l]);
  return one.map((line) => ({ line, twin: byTime.get(line.at)?.shift() ?? null }));
};
export const peopleKnown = (ours: { id: string; name: string }[], theirs: Row[]): Known[] => [...ours.map((p) => ({ id: p.id, name: p.name, ours: true })), ...theirs.map((p) => ({ id: p.person_id, name: p.name, ours: false }))];
