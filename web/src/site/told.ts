// The rules of playbooks/messages.md, as the public page tells them.
import type { Rule } from "../lib/gtm/guard";

// The numbers of the page that has all of them.
export const BEST: [string, number[]][] = [
  ["Before you write", [2, 3, 4, 6]],
  ["The first message", [10, 11, 12, 14, 20]],
  ["Short, and one question", [22, 25, 29]],
  ["After it", [34, 35, 37, 38, 44]],
  ["Any message", [49, 52, 57]],
];
export type Told = { n: number; title: string; why: string; bad: string; good: string; from: string };
const big = (s: string) => s && s[0].toUpperCase() + s.slice(1);
/** The rules of the page of the brain, so that they are written once. */
export function toldRules(page: string, rules: Rule[]): Told[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  return [...page.matchAll(/^(\d+)\. \*\*(.+?)\*\* (.*)$/gm)].map(([, n, title, rest]) => {
    const names = [...rest.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]).filter((id) => byId.has(id));
    const pair = rest.match(/Instead of "(.+?)", (?:write|name) (?:"(.+?)"|(.+?)\.)/);
    const rule = byId.get(names[0]);
    const why = rest.replace(/Instead of ".*?(?:"(?=\s|\.|$)\.?|\.$)(?=\s*(?:`|\*|$))/, "").replace(/`[^`]*`/g, "").replace(/\*[^*]+\*/g, "").replace(/\s+/g, " ").trim();
    return { n: +n, title: title.replace(/\.$/, ""), why, bad: big(pair?.[1] ?? rule?.bad ?? ""), good: big(pair?.[2] ?? pair?.[3] ?? rule?.good ?? ""), from: `${names.length ? "Checked by the script" : "For a person to look at"}, ${/\*[^*]*Our choice/.test(rest) ? "our choice" : "from experience"}` };
  });
}
