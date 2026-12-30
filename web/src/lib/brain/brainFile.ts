import { type Config, parseConfig } from "./config";

// brain.json as it comes from a repository, where anybody can have broken it. What is wrong is said in words that help to
// correct it, and not in the ones of the browser.
export class BrokenBrain extends Error {}
const LISTS = ["people", "stages", "pipelines"];

// The line where a text stops being JSON. Each browser says it in its own way, and some of them do not.
const lineOf = (text: string) => {
  let at = 0;
  const take = (what: RegExp) => {
    what.lastIndex = at;
    const m = what.exec(text);
    if (m) at += m[0].length;
    return !!m;
  };
  const string = () => take(/\s*"(?:[^"\\\n]|\\.)*"/y);
  const value = (): boolean => {
    const list = take(/\s*\[/y);
    if (!list && !take(/\s*\{/y)) return string() || take(/\s*(?:-?\d[\d.eE+-]*|true|false|null)/y);
    const end = list ? /\s*\]/y : /\s*\}/y;
    if (take(end)) return true;
    do if (!(list || (string() && take(/\s*:/y))) || !value()) return false;
    while (take(/\s*,/y));
    return take(end);
  };
  value();
  take(/\s*/y);
  return text.slice(0, at).split("\n").length;
};

export const openConfig = (text: string): Config => {
  let c: unknown;
  try {
    c = JSON.parse(text.replace(/^\ufeff/, ""));
  } catch {
    const line = lineOf(text.replace(/^\ufeff/, ""));
    const where = !text.trim() ? "It is empty." : `Look at line ${line}${line > 1 ? " and the one above it" : ""}, for a comma, a quote or a bracket that is missing.`;
    throw new BrokenBrain(`brain.json cannot be read. ${where} Your agent can correct it if you ask.`);
  }
  if (!c || typeof c !== "object" || Array.isArray(c)) throw new BrokenBrain("brain.json has to start with { and end with }. Your agent can correct it if you ask.");
  for (const k of LISTS) {
    const v = (c as Record<string, unknown>)[k];
    if (v !== undefined && v !== null && !Array.isArray(v)) throw new BrokenBrain(`"${k}" in brain.json has to be a list, between [ and ]. Your agent can correct it if you ask.`);
  }
  try {
    return parseConfig(JSON.stringify(c));
  } catch {
    throw new BrokenBrain("Something in brain.json is not written as the app expects it. Run python3 scripts/validate.py, or ask your agent to correct it.");
  }
};
