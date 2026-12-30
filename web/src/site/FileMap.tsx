import { visible } from "../lib/docs/docs";
import type { Repo } from "./repo";

const FOLDERS: [string, string][] = [
  ["", "Every session reads this"],
  ["crm", "Customers"],
  ["campaigns", "Campaigns"],
  ["meetings", "Meetings"],
  ["context", "Who we are"],
  ["playbooks", "How we do things"],
  ["money", "Money"],
  ["notes", "Research"],
  ["archive", "No longer true"],
];

export function openHref(repo: Repo, path: string): string | undefined {
  const tables: Record<string, string> = {
    "crm/companies.csv": "companies", "crm/people.csv": "people", "crm/deals.csv": "pipeline", "crm/interactions.csv": "contacts",
    "crm/follow-ups.csv": "todo", "money/expenses.csv": "money", "money/subscriptions.csv": "money", "money/inbox.csv": "money",
  };
  if (tables[path]) return `#/app/${tables[path]}`;
  return [...repo.docs, ...repo.sheets].some((d) => d.path === path) && visible(path) && /\.(md|csv)$/.test(path) ? `#/app/doc/${encodeURI(path)}` : undefined;
}

// Every file of the example, as a sheet of paper. A click opens it in the app.
export function FileMap({ repo, reads }: { repo: Repo; reads?: Set<string> }) {
  return (
    <div className="map">
      {FOLDERS.map(([folder, label]) => {
        const inside = repo.sheets.filter((s) => (folder ? s.path.startsWith(folder + "/") : !s.path.includes("/")));
        if (!inside.length) return null;
        return (
          <div key={label}>
            <div>
              {inside.map((s) => (
                <button
                  key={s.path}
                  className={["sheet", s.table && "table", reads?.has(s.path) && "r"].filter(Boolean).join(" ")}
                  style={{ height: Math.round(Math.min(52, 18 + Math.sqrt(s.size) / 3.4)) }}
                  title={`${s.path}. ${s.about}`}
                  aria-label={s.path}
                  onClick={() => {
                    const to = openHref(repo, s.path);
                    if (to) location.hash = to;
                  }}
                />
              ))}
            </div>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}
