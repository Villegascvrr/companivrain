// The files a new brain is made of, as text. They load only on the pages that show or zip them.
const found = import.meta.glob<string>(
  [
    "../../../prompts/*.md",
    "../../../.claude/**/*.{py,json,md}",
    "../../../.agents/**/*.{json,md}",
    "../../../{.codex,.cursor}/hooks.json",
    "../../../scripts/*.{py,sh,md}",
    "../../../scripts/data/*.json",
    "../../../blank/**/*",
    "../../../tests/{,attacks/}*.{py,json,md}",
    "../../../scripts/tools/*.py",
    "../../../.github/workflows/test.yml",
    "../../../{.gitattributes,.gitignore,CLAUDE.md,AGENTS.md,SECURITY.md,LICENSE,VERSION,engine.json}",
    "../../../docs/*.md",
    "!../../../.claude/settings.local.json",
    "!../../../tests/skills/**",
  ],
  { query: "?raw", import: "default", eager: true, exhaustive: true },
);

export const engine: Record<string, string> = Object.fromEntries(Object.entries(found).map(([p, text]) => [p.replace("../../../", ""), text]));
