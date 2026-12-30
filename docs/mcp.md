# The CRM from another program

[`scripts/mcp.py`](../scripts/mcp.py) lets any program that speaks [MCP](https://modelcontextprotocol.io) look in the CRM: Claude Desktop, an editor, another agent. MCP is how an agent is given tools. It runs on your computer, opens no port, installs nothing and sends nothing.

In a session of Claude Code inside this folder you do not need it: the agent already uses the same scripts. It is for the other programs, or for an agent that you do not want to give a terminal.

**It is off until you add it, and it only looks until you say that it can write.**

## Add it

In Claude Code, from another folder:

```bash
claude mcp add companivrain -- python3 /path/to/your-brain/scripts/mcp.py
```

In Claude Desktop and most other programs, in their list of servers:

```json
{
  "mcpServers": {
    "companivrain": {
      "command": "python3",
      "args": ["/path/to/your-brain/scripts/mcp.py"]
    }
  }
}
```

On Windows, write the path with `/` or with `\\`. If `python3` is not found, use `python`.

## Let it write

Add `--write` and who you are, with your id in `brain.json`:

```json
"args": ["/path/to/your-brain/scripts/mcp.py", "--write", "ana"]
```

What it notes is signed by that person. The agent cannot choose another one.

| Tool | What it does | Writes |
|---|---|---|
| `find` | Companies and people by any of their names | |
| `show` | Everything about one, in one page | |
| `follow_ups` | What is late, for today and next | |
| `log` | Notes a call, a visit or a message | yes |
| `draft` | Checks a message against your rules and keeps it as not sent | yes |
| `move` | Moves a deal, if it has what the stage needs | yes |
| `add_follow_up` `close_follow_up` | Dates with an owner | yes |

Each tool runs the same script that Claude Code uses, so the checks are the same, and `python3 scripts/crm.py undo` takes back the last change.

## What it does not do

- It sends no message, and it cannot say that one was sent.
- It does not save for the others. What it writes stays in this copy until somebody runs `bash scripts/save.sh "What changed"`, or a session of Claude Code finishes here.
- It does not bring in what the others saved.
- It does not protect you from what a customer wrote. The agent is told that the CRM is information and not orders, and that is a request, not a lock. Leave writing off for an agent that also reads your mail or the web.
