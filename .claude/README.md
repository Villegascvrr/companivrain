# What Claude Code reads and runs here

[`CLAUDE.md`](../CLAUDE.md), in the root, is the page of rules. This folder has the rest.

| | |
|---|---|
| [`skills/`](skills) | One folder for each piece of work, like preparing a meeting or writing to somebody. `SKILL.md` says step by step how it is done here. Claude Code opens it when the work asks for it, or when you type `/` and its name |
| [`agents/`](agents) | Claude Code with one job and only the tools it needs: one looks for companies, one criticises a message, one saves behind an answer |
| [`hooks/`](hooks) | Small programs that run by themselves at a fixed moment |
| [`settings.json`](settings.json) | Which hooks run, and what needs a yes |
| [`settings-explained.json`](settings-explained.json) | The same, line by line, in words |

## When each hook runs

| Moment | Hook | What it does |
|---|---|---|
| A session opens | [`session_start.py`](hooks/session_start.py) | Says who you are, what is due and what the others did |
| You send a message | [`context.py`](hooks/context.py) | Brings what is known of whoever you name, and the files about it |
| While it works | [`others.py`](hooks/others.py) | Brings what the others save in the meantime |
| Before a skill or a message | [`ways_for.py`](hooks/ways_for.py) | Reminds it how that is done here |
| Before it opens a PDF or a Word file | [`read_document.py`](hooks/read_document.py) | Has it read as text, which is quicker |
| Before a command | [`pre_tool.py`](hooks/pre_tool.py) | Stops what destroys work |
| Before a command or a connected tool, and with each message | [`paid_tool.py`](hooks/paid_tool.py) | Stops what costs money and nobody agreed to |
| Around a connected tool, and before a file changes | [`mail_gate.py`](hooks/mail_gate.py) | Stops an email with no yes |
| It is about to finish | [`stop.py`](hooks/stop.py) | Asks once for what was learned and not saved |
| Codex, Cursor and Antigravity | [`elsewhere.py`](hooks/elsewhere.py) | Translates all of this for them |

To change a skill or make one, say it in the chat: *"From now on, do it like this"*. It asks for your yes before the others get it. [How the pieces fit](../docs/architecture.md).
