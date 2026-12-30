import { asHeading, fromHeading, stampFront } from "./docs";
import { DECISIONS_PATH } from "./learnings";
import { Conflict, type Op } from "../github/saver";

// A decision written from the app. It goes on top of decisions.md, in the way that the document already writes them, and
// the one that it replaces says so, because both stay.

export type NewDecision = { date: string; title: string; who: string; why: string; replaces: string }; // `replaces`: the heading of the old one
const line = (s: string) => s.replace(/\s+/g, " ").trim();
// A text that somebody typed cannot open a heading in the middle of the document.
const prose = (s: string) => s.trim().replace(/^#+\s*/gm, "").replace(/\n{3,}/g, "\n\n");
const dot = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

export const headingOf = (d: Pick<NewDecision, "date" | "title">) => `${d.date}. ${asHeading(line(d.title).replace(/\.$/, ""))}`;
const oldTitle = (heading: string) => heading.replace(/^\d{4}-\d{2}-\d{2}[.:]?\s*/, "");

export const opNewDecision = (d: NewDecision, by: string): { add: Op; undo: Op } => {
  const heading = headingOf(d);
  const mark = `**Replaced on ${d.date}** by "${oldTitle(heading)}".`;
  const entry = (bullets: boolean) => {
    const old = d.replaces ? dot(asHeading(fromHeading(oldTitle(line(d.replaces))))) : "";
    return bullets
      ? `## ${heading}\n\n- **Who:** ${dot(line(d.who))}\n- **Why:** ${dot(prose(d.why).replace(/\n+/g, "\n  "))}\n- **Replaces:** ${old || "nothing."}\n\n`
      : `## ${heading}\n\n**Who:** ${dot(line(d.who))}${old ? ` **Replaces:** ${old}` : ""}\n${dot(prose(d.why))}\n\n`;
  };
  const isBullets = (text: string) => /^- \*\*Who:\*\*/m.test(text) && !/^\*\*Who:\*\*/m.test(text);
  return {
    add: {
      path: DECISIONS_PATH,
      label: `decision "${line(d.title)}"`,
      apply: (now) => {
        const text = now ?? `---\ntitle: Decisions\nupdated: ${d.date}\nsource: written in the web by ${by}, ${d.date}\nstatus: live\n---\n\n# Decisions\n\nNewest first. Each one says who decided, why, and what it replaces.\n`;
        if (text.split("\n").some((l) => l.trim() === `## ${heading}`)) throw new Conflict("That decision is already written.");
        const bullets = isBullets(text);
        let out = text;
        if (d.replaces) {
          const at = out.split("\n").findIndex((l) => fromHeading(l.trim()) === `## ${fromHeading(d.replaces)}`);
          if (at < 0) throw new Conflict("The decision that it replaces is no longer there. Choose it again.");
          const lines = out.split("\n");
          lines.splice(at + 1, 0, "", `${bullets ? "- " : ""}${mark}`);
          if (lines[at + 3]?.trim() === "" && bullets) lines.splice(at + 3, 1);
          out = lines.join("\n");
        }
        // Above the first one. In a document without any, at the end.
        const first = out.search(/^## \d{4}-\d{2}-\d{2}/m);
        out = first < 0 ? `${out.trimEnd()}\n\n${entry(bullets).trimEnd()}\n` : out.slice(0, first) + entry(bullets) + out.slice(first);
        return now === null ? out : stampFront(out, by);
      },
    },
    undo: {
      path: DECISIONS_PATH,
      label: `take back the decision "${line(d.title)}"`,
      apply: (now) => {
        const text = now ?? "";
        const bullets = isBullets(text.replace(entry(false), ""));
        const own = text.includes(entry(bullets)) ? entry(bullets) : entry(bullets).trimEnd();
        if (!text.includes(own)) throw new Conflict("That decision has changed since. Edit the document to take it back.");
        return text.replace(own, "").replace(bullets ? `\n- ${mark}` : `\n\n${mark}`, "");
      },
    },
  };
};
