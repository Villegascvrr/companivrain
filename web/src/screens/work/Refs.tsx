import React from "react";
import type { Crm } from "../../lib/crm/crm";
import { companyHref, fileHref } from "../../store";

// Ids and files inside a text, as links to where they are seen in the app.

// Where an id opens, if this brain has it.
export const idHref = (crm: Crm, id: string): string | null => {
  const company = (row?: Record<string, string>) => (row?.company_id ? companyHref(row.company_id) : null);
  switch (id[0]) {
    case "C": return company(crm.companies.find((r) => r.company_id === id));
    case "P": return company(crm.people.find((r) => r.person_id === id));
    case "I": return company(crm.interactions.find((r) => r.interaction_id === id));
    case "D": return crm.deals.some((r) => r.deal_id === id) ? `#/app/pipeline?d=${id}` : null;
    case "F": {
      const row = crm.followUps.find((r) => r.followup_id === id);
      return row ? (company(row) ?? `#/app/todo?of=${row.owner || "nobody"}&f=${id}`) : null;
    }
    case "E":
    case "S": return "#/app/money";
    default: return null;
  }
};
// What an id is about, for the tip of its link.
export const idTitle = (crm: Crm, id: string): string => {
  const name = (row?: Record<string, string>) => crm.companies.find((c) => c.company_id === row?.company_id)?.name;
  const row = crm.interactions.find((r) => r.interaction_id === id);
  const todo = crm.followUps.find((r) => r.followup_id === id);
  const deal = crm.deals.find((r) => r.deal_id === id);
  return [name(row ?? todo ?? deal ?? crm.people.find((r) => r.person_id === id) ?? { company_id: id }), row?.summary ?? todo?.what ?? deal?.name].filter(Boolean).join(" · ");
};
// A queue opens as its campaign, and everything else as a document.
export const pathHref = (path: string) => {
  const queue = path.match(/^campaigns\/([^/]+)\/queue\.csv$/);
  return queue ? `#/app/campaign/${queue[1]}` : fileHref(path);
};

const TOKEN = /https?:\/\/[^\s<>)"]*[^\s<>)".,;:]|(?<![\w/])(?:[\w-]+\/)*[\w.-]+\.(?:md|csv)\b|\bcampaigns\/[\w-]+(?:, Q\d{4,})?|\b[CPDIF]\d{4,}\b/g;
export const Refs: React.FC<{ text: string; crm: Crm; has: (path: string) => boolean }> = ({ text, crm, has }) => {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const t = m[0];
    const [folder, row] = t.split(", ");
    const href = /^https?:/.test(t) ? t : /^[A-Z]\d{4,}$/.test(t) ? idHref(crm, t) : t.startsWith("campaigns/") && !/\.\w+$/.test(t) ? `#/app/campaign/${folder.slice(10)}${row ? `?row=${row}` : ""}` : has(t) ? pathHref(t) : null;
    if (!href) continue;
    out.push(text.slice(last, m.index), <a key={m.index} href={href} title={/^[A-Z]\d{4,}$/.test(t) ? idTitle(crm, t) : undefined} {...(/^https?:/.test(t) ? { target: "_blank", rel: "noreferrer" } : {})}>{t}</a>);
    last = m.index + t.length;
  }
  return <>{out}{text.slice(last)}</>;
};
