# The tools, and what each computer needs

| | |
|---|---|
| `tools.json` | Each tool: when to use it, what it costs and what it may never do |
| `environment.json` | What git cannot keep: connections, scheduled tasks and the names of the keys. Never the value of a key |

`python3 scripts/environment.py check` says what is missing on this computer. The company, its people and its pipelines are in [`brain.json`](../brain.json), and what Claude Code may do without asking is in [`.claude/settings.json`](../.claude/settings.json).
