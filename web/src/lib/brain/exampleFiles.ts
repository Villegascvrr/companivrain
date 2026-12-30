// The repository around this folder, put into the page when it is built.
const found = import.meta.glob<string>(
  [
    "../../../../*.{md,csv,json}",
    "../../../../{context,crm,meetings,notes,playbooks,campaigns,money,routines,settings,archive,templates,tables}/**/*.{md,csv,json}",
    "../../../../brand/**/*.svg",
    "../../../../.claude/{skills,agents}/**/*.md",
    "../../../../.claude/{settings,settings-explained}.json",
    "../../../../.mcp.json",
  ],
  { query: "?raw", import: "default", eager: true, exhaustive: true },
);
// The pictures and files of its documents. What the app gets is their address, not what is inside.
const kept = import.meta.glob<string>("../../../../files/**/*.{png,jpg,jpeg,webp,gif,pdf,docx,xlsx,pptx,odt,ods}", { query: "?url", import: "default", eager: true });
export const exampleFiles: Record<string, string> = Object.fromEntries(Object.entries({ ...found, ...kept }).map(([p, text]) => [p.replace("../../../../", ""), text]));
