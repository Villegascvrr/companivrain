import { languageName } from "../docs/twins";

// The translator that some browsers have inside. It works on this computer and sends nothing. The first time with a language
// the browser downloads its model. What it gives is only to read now: what stays in the brain is written by the agent.
// https://developer.mozilla.org/docs/Web/API/Translator

type State = "unavailable" | "downloadable" | "downloading" | "available";
type Made = { translate: (text: string) => Promise<string>; destroy: () => void };
type Api = {
  availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<State>;
  create: (o: { sourceLanguage: string; targetLanguage: string; monitor?: (m: EventTarget) => void }) => Promise<Made>;
};
const api = () => (globalThis as { Translator?: Api }).Translator;
export const hasTranslator = () => !!api();
export const NO_TRANSLATOR = "This browser has no translator inside. Chrome and Edge on a computer have one. The agent can translate it for you in any browser.";

// Some browsers say that they have a translator and never answer. After a while without news it is said.
const SILENCE = 25_000;
const soon = <T>(work: Promise<T>, last?: () => number): Promise<T> => {
  const from = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setInterval(() => Date.now() - Math.max(from, last?.() ?? 0) > SILENCE && no(new Error("The translator of this browser does not answer. The agent can translate it for you.")), 1000);
  });
  return Promise.race([work, late]).finally(() => clearInterval(timer));
};
const made = new Map<string, Promise<Made>>();
// Has to be called from a click, because the browser may have to download the language.
export const translateHere = async (texts: string[], from: string, to: string, progress?: (part: number) => void): Promise<string[]> => {
  const t = api();
  if (!t) throw new Error(NO_TRANSLATOR);
  let moved = Date.now();
  const pair = { sourceLanguage: from, targetLanguage: to };
  const key = `${from}-${to}`;
  if (!made.has(key)) {
    const work = (async () => {
      if ((await t.availability(pair)) === "unavailable") throw new Error(`The translator of this browser does not have ${languageName(from)} to ${languageName(to)}. The agent can do it.`);
      return t.create({ ...pair, monitor: (m) => m.addEventListener("downloadprogress", (e) => {
        moved = Date.now();
        progress?.((e as Event & { loaded: number }).loaded);
      }) });
    })();
    made.set(key, work);
    work.catch(() => made.delete(key));
  }
  const one = await soon(made.get(key)!, () => moved);
  const out: string[] = [];
  for (const text of texts) out.push((await Promise.all(text.split("\n").map((l) => (l.trim() ? soon(one.translate(l)) : l)))).join("\n"));
  return out;
};

// Which language a text seems to be in, by its small words. Only used to offer a translation, so it says "" when it is not sure.
const SMALL: Record<string, string> = {
  en: "the and you we is are to of for that with have this will it not our your can what from",
  es: "el los las de que en un una por con para no se lo es del al nos muy pero como hay está qué si solo este esta más nada todo me al",
  fr: "le les des et est vous nous je une pour que pas dans sur avec ce du au qui mais votre notre si",
  de: "der die das und ist nicht wir sie ein eine mit für auf den dem zu von haben auch ich es",
  it: "il gli che di per non un una con sono è del della le ci si anche ma vi nel",
  pt: "o os as que não um uma para com em do da no na por se é mas você nos muito a e só são estão isso todos",
  nl: "de het een en van is dat niet wij we je op te voor met zijn ook aan er",
};
const WORDS = Object.entries(SMALL).map(([l, w]) => [l, new Set(w.split(" "))] as const);
export const languageSeen = (text: string): string => {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < 5) return "";
  const [first, second] = WORDS.map(([l, set]) => ({ l, n: words.filter((w) => set.has(w)).length })).sort((a, b) => b.n - a.n);
  return first.n >= 2 && first.n >= words.length * 0.12 && first.n > second.n * 1.2 ? first.l : "";
};

// A document in Markdown, line by line, so that its headings, lists and tables stay as they are.
export const translateDoc = async (body: string, from: string, to: string, progress?: (part: number) => void): Promise<string> => {
  const plan: (string | { n: number })[][] = [];
  const texts: string[] = [];
  let code = false;
  const put = (t: string): string | { n: number } => (/\p{L}/u.test(t) ? { n: texts.push(t) - 1 } : t);
  for (const line of body.split("\n")) {
    if (/^\s*```/.test(line)) code = !code;
    if (code || /^\s*(```|$)/.test(line)) plan.push([line]);
    else if (/^\s*\|/.test(line)) plan.push(line.split("|").flatMap((c, i) => (i ? ["|", ...cell(c, put)] : cell(c, put))));
    else {
      const [, head, rest] = line.match(/^(\s*(?:(?:[-*>]|#{1,6}|\d+\.)\s+)*)(.*)$/)!;
      plan.push([head, put(rest)]);
    }
  }
  const done = await translateHere(texts, from, to, progress);
  return plan.map((l) => l.map((x) => (typeof x === "string" ? x : done[x.n])).join("")).join("\n");
};
const cell = (c: string, put: (t: string) => string | { n: number }) => {
  const [, a, t, b] = c.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  return [a, put(t), b];
};
