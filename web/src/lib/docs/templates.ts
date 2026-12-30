import { readable, today } from "../text/dates";
import { asHeading, newFront, slugify, splitFront, titleOf } from "./docs";
import { placeOf, relocated } from "./pages";

// The documents that the app creates, with the sections that the skills of the brain expect. What nobody knows says
// "pending". It is never made up.

const longDay = (d: string) => readable(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const cell = (v: string) => v.trim().replace(/\s*\n\s*/g, " ").replace(/\|/g, "/") || "pending";

export type NewMeeting = { kind: "prepare" | "notes"; company: string; companyId: string; person: string; topic: string; date: string; time: string; place: string; ours: string; goal?: string; known?: string; questions?: string[]; spokenIn?: string };
export type NewDoc = { path: string; text: string };

export const meetingDoc = (m: NewMeeting, by: string): NewDoc => {
  const who = [m.person.trim(), m.company.trim()].filter(Boolean).join(", ");
  const topic = m.topic.trim() || (m.kind === "prepare" ? "meeting" : "notes");
  const title = `${who || "Meeting"}, ${topic}`;
  const path = `meetings/${m.date}-${slugify(`${m.company || m.person || "meeting"} ${topic}`)}.md`;
  const front = newFront(title, `written in the web by ${by}, ${today()}`);
  const head = `${m.spokenIn ? front.replace("status: live\n", `status: live\nspoken_in: ${m.spokenIn}\n`) : front}\n# ${asHeading(title)}\n\n`;
  const when = `${longDay(m.date)}${m.time ? `, ${m.time}` : ", time pending"}. ${cell(m.place)}. We go: ${cell(m.ours)}.${m.companyId ? ` ${asHeading(m.company)} (${m.companyId}).` : ""}`;
  if (m.kind === "prepare")
    return {
      path,
      text: `${head}## When\n\n${when}\n\n## Goal\n\n${m.goal?.trim().replace(/^#+\s*/gm, "") || "pending"}\n\n${m.known ? `## What we know\n\nTaken from the CRM on ${longDay(today())}.\n\n${m.known}\n\n` : ""}## What we offer them\n\n| How they do it today | What we would do | What they gain |\n|---|---|---|\n| pending | pending | pending |\n\n## Questions\n\n${(m.questions?.length ? m.questions : ["pending"]).map((q) => `- [ ] ${q}`).join("\n")}\n\n## Listen for\n\n- pending\n\n## Not to be said\n\n- pending\n\n## Words\n\n- pending\n\n## What was said\n`,
    };
  return {
    path,
    text: `${head}## Facts\n\n${when}\n\n## What this changes\n\npending\n\n## What was said\n\npending\n\n## Agreed\n\n| What | Who | By when |\n|---|---|---|\n| pending | pending | pending |\n\n## Not answered\n\n- pending\n`,
  };
};

export const FOLDERS_FOR_NEW = ["notes", "context", "playbooks"] as const;
export const blankDoc = (title: string, folder: string, by: string): NewDoc => ({
  path: placeOf(title, folder),
  text: `${newFront(title, `written in the web by ${by}, ${today()}`)}\n# ${asHeading(title)}\n\n`,
});

// ---------- Templates ----------
// A template is a document of templates/. It has the header of any other, what it is for in "about" and where its pages go in
// "folder". scripts/pages.py makes the same page from it.
export type Template = { id: string; path: string; title: string; about: string; folder: string; body: string; asksCompany: boolean };
export const isTemplate = (path: string) => /^templates\/[^/]+\.md$/.test(path);
export const readTemplate = (path: string, text: string): Template => {
  const { fields, body } = splitFront(text);
  return { id: path.replace(/^templates\/|\.md$/g, ""), path, title: titleOf(path, text), about: fields.about ?? "", folder: fields.folder || "notes", body, asksCompany: /\{\{\s*company(_id)?\s*\}\}/.test(body) };
};
const fill = (text: string, values: Record<string, string>) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => (k in values ? values[k] || "pending" : all));
export const fromTemplate = (t: Template, a: { title: string; folder: string; company?: { id: string; name: string } }, author: string, by: string): NewDoc => {
  const path = placeOf(a.title, a.folder);
  const values = { title: asHeading(a.title), date: today(), author, company: a.company ? asHeading(a.company.name) : "", company_id: a.company?.id ?? "" };
  return { path, text: `${newFront(a.title, `template ${t.id}, written in the web by ${by}, ${today()}`)}${fill(relocated(t.body, t.path, path), values)}` };
};
// A page as a template: the same text, with the place of its title open.
export const asTemplate = (path: string, text: string, by: string): NewDoc => {
  const title = titleOf(path, text);
  const to = `templates/${slugify(title)}.md`;
  const { body } = splitFront(relocated(text, path, to));
  const front = newFront(title, `made from ${path} by ${by}, ${today()}`).replace(/---\n$/, `about: Like "${title.replace(/"/g, "'")}"\nfolder: ${path.includes("/") ? path.split("/").slice(0, -1).join("/") : "notes"}\n---\n`);
  return { path: to, text: front + body.replace(/^#[ \t]+.+$/m, "# {{title}}") };
};
