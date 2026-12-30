# In Codex, Cursor and Antigravity

The brain is made for Claude Code, and that is what we recommend. If you or a colleague use another tool, the same folder works there with the differences of this table. Two people with two tools can share one brain, because what they share is the repository.

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Knows the rules and the skills | Yes | Yes | Yes | Yes |
| Opens knowing who you are and what is due | Yes | Yes | Yes, in the desktop app | Yes |
| Each message brings what is known about it | Yes | Yes | With the first thing the agent does | Yes |
| Refuses the commands that destroy work | Yes | Yes | Yes | Yes |
| Reminds the agent to save | Yes | Yes | Yes | Yes |
| Sends an email after your yes | If you turn it on, with a press | If you turn it on, and you type it | If you turn it on, and you type it | If you turn it on, and you type it |
| Jobs at an hour, with nobody there | Yes | Not from here | Not from here | Not from here |
| What you do once | Trust the folder | Trust the folder, then the hooks with /hooks | Trust the folder | Trust the folder |

We wrote the part of the other three from the documentation of each tool, read on 30 December 2026, and our tests give the hooks what that documentation says. Nobody has opened the brain inside those tools yet. If you do, [tell us what happened](https://github.com/Villegascvrr/companivrain/issues).

## If you have the Claude Code extension

In Cursor, VS Code or another editor that takes it, the [Claude Code extension](https://code.claude.com/docs/en/vs-code) is Claude Code. It uses the same hooks, settings and permissions, so nothing on this page is for you. This page is for the agent that each tool brings of its own. The documentation of Cursor calls it Grok Build.

## To start

1. Open the folder of your brain with the tool, and say that you trust it.
2. In Codex, write `/hooks`, read what they run and trust them. Codex skips a hook that nobody trusted, and asks again when one changes.
3. Ask *"What is for today?"* The answer has to start from your follow-ups. If it does not know who you are, the hooks are off. The agent can still do the same by hand with `python3 scripts/elsewhere.py start`.

Saving needs the network and the `.git` folder. If the tool keeps its agent in a closed box, it asks you before it runs `scripts/save.sh`. Say yes to that command.

## How it works

- **One text of each thing.** `AGENTS.md` is `CLAUDE.md` with one page before it that says what the words mean in another tool. Each file of `.agents/skills` opens the skill of `.claude/skills`. [`scripts/elsewhere.py`](../scripts/elsewhere.py) makes them, and `save.sh` calls it, so change the ones of Claude Code and the others follow. What is changed in the app reaches the others with the next save from a session. A skill of your own in `.agents/skills` is not touched.
- **One list of hooks.** `.codex/hooks.json`, `.cursor/hooks.json` and `.agents/hooks.json` all call [`elsewhere.py`](../.claude/hooks/elsewhere.py). It turns what the tool says into the words of Claude Code, runs the hooks of `.claude/settings.json` and turns the answer back. What that file forbids is refused there too.
- **To send, you type your yes.** Claude Code opens a window and waits. Codex goes on when a hook says "ask", and Cursor does in some cases, so a window is not enough there. Our hook refuses the email, shows its whole text and gives a word and a number, like `send 4821`. When you type it, that email goes: once, within an hour, to that person and with that text. If one letter changes, it needs another yes. For this, sending has to be turned on in Settings, as in Claude Code. If not, you send it yourself. A yes counts only in the conversation that asked for it.
- **What changes the repository on GitHub without `save.sh`** is refused, and you do it.

## What is weaker there

- **Who reads your data.** What the agent reads goes to the company of that tool and of the model you choose there, with their conditions. If one of you uses another tool, your contacts go to two companies and not to one.
- **The record of what you type.** To count your yes, Claude Code's own record of the session is read. The other tools keep theirs each in its way, so our hook writes down what the tool says that you typed. [SECURITY.md](../SECURITY.md#in-another-tool) says what that is worth.
- **A hook that fails.** These tools go on when a hook breaks or is late. So the check of the connected tools is a line of its own that refuses when it cannot run, and it answers before the time is over. Everything else goes on, so that you can repair it.
- **The cloud agents of Cursor.** Not every hook for connected tools runs there. Ours refuses what sends when it is called, and Cursor's documentation does not promise that it always is. Do not connect a mailbox to one.
- **Windows.** Cursor and Antigravity call `python3`. The [Python install manager](https://docs.python.org/3/using/windows.html) gives it that name, and other installers do not. Without it there are no hooks.
- **Searches on the web in Codex** do not go through hooks, so a paid tool with a gate is only stopped in the terminal and in the connected tools.
- **The skills in a long list.** Codex and Antigravity may show the agent only the names of the skills. If it does not open the one you need, say its name.
- **`grok`, the terminal of Cursor's maker,** can refuse a command, and its documentation does not say that it takes the text that opens a session. There, ask the agent to run `python3 scripts/elsewhere.py start`.
