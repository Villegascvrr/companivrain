---
title: Tools, environment and settings
updated: 2027-03-15
source: conversation with Manolo and Bea, 2027-03-15, and the documentation of Claude Code
status: live
---

# Tools, environment and settings

Where the brain runs, what helps it and what each setting does. The lists are in files, and this page says how to use them.

| Question | Where |
|---|---|
| Which tools are there, and when is each one used? | [settings/tools.json](../settings/tools.json) |
| What does not live in git, and has to come back if we lose an account or a computer? | [settings/environment.json](../settings/environment.json) and [accounts](accounts.md) |
| What does this machine have, and what does it lack? | `python3 scripts/environment.py check` |
| What does each line of the settings do? | `python3 scripts/environment.py settings` |

The page Tools of the app shows the four. With `check --save` it also shows what was found on each machine.

## Three kinds of tools

- **Inside.** They come with the brain and need nothing else.
- **Optional.** A script of this repository installs them, outside the repository, on each machine that wants them. `python3 scripts/tools/install.py` says which ones are ready. If one is missing, it says so in one sentence and the rest works the same.
- **Recommended.** Products of others. We only say what they are for and link to their page.

Start with none. Add one when a task has been slow or impossible twice, and write here what it changed.

## Where it runs

| | Your computer | A cloud session |
|---|---|---|
| The files | A copy of the repository in a folder | A new copy each time, on a machine that is deleted later |
| Hooks | They run when you say that you trust the folder | They run if the session started with this repository alone, and not in the threads of a project |
| Permissions of the shared file | `allow`, `ask` and `deny`. The first one counts when you say that you trust the folder | `ask` and `deny`, when the hooks run. On the machines of Anthropic [`allow` is not read](https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup) |
| Your own settings and plugins, and the servers you added only for you | Yes | No. Only what is in the repository |
| Connectors of your Claude account | Yes, if you signed in with it | Yes |
| Optional tools | `bash scripts/setup.sh`, once | Load `scripts/setup.sh` as the setup script of the environment |
| Keys | In your own environment, never in a file here | As a **network secret**. The variables of the environment can be read by anybody who uses it |

A cloud environment also has a list of addresses that it can reach. The ones we need are in `hosts`, in settings/environment.json. The connectors do not need to be on it.

## What is lost, and how it comes back

The repository survives. An account can be blocked and a laptop can be stolen, and with them go the connections, the scheduled tasks, the keys and the optional tools. `settings/environment.json` has the list, with names and never with values. The skill `rebuild` goes through it with you.

Change it in the same turn in which somebody connects a tool, creates a key or adds a server.

## The settings file

`.claude/settings.json` has two parts.

- **Hooks** are programs that Claude Code runs at a fixed moment. The agent does not decide if they run, and that is their point.
- **Permissions** say which commands run without asking. On your computer, what is not on the list asks you first.

It is strict JSON: no comments and no comma at the end. That is why the reasons are in `.claude/settings-explained.json`.

### Shared or yours

| File | Whose | What goes in it |
|---|---|---|
| `.claude/settings.json` | Everybody's. It is in git | The hooks, the commands that run without asking, the ones that always ask and the ones that never run |
| `.claude/settings.local.json` | Only yours, on this machine. It is not in git | What you are trying, and what only you want to allow |
| `~/.claude/settings.json` | Yours, in all your projects | Your taste: the theme, the model |

When you answer "Yes, and don't ask again", Claude Code writes the rule in your local file. If two files disagree, the local one wins over the shared one, and both over the one of your user. The lists of permissions are added together. A `deny` always wins.

### Add a permission

Ask your agent, or type `/permissions`. A rule has the name of the tool and what it covers: `Bash(python3 scripts/crm.py:*)` is that script with anything after it. Before you add one, ask what is the worst that the command can do with any words after it. That is why `campaign.py approve` and reading a website still ask. `ask` is for a command that asks even when a wider line allows it, like the ones that change the rules of writing.

**A line in `allow` only helps on a computer.** There, a routine that needs a command without a line stops and waits for somebody. In the cloud of Anthropic [the `allow` of the repository is not read](https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup): a scheduled task [begins in auto mode](https://code.claude.com/docs/en/routines#permission-prompts-during-a-run), where another model lets each command run or stops it, and `ask` and `deny` still count. So one more line there changes nothing.

`deny` has a short list of commands that Claude may not run, each with its reason in the other file. They match the text of the command, so they stop a slip and not somebody who writes it in another way. To take one out, delete its line in both files and save. `tests/test_permissions.py` fails if a skill asks for one of them.

### Add a hook

1. Write a small program in `.claude/hooks/`. It gets what is happening as JSON and answers with text, or with nothing.
2. It must never break the session: if it fails, it says so and lets the work go on.
3. Keep what it prints under 10,000 characters. Claude Code cuts the rest.
4. Add it to `.claude/settings.json` with a `timeout`, and explain it in `.claude/settings-explained.json`.
5. Look at `/hooks`, and try it once with something it should stop and once with something it should let through.

Read a hook that comes from somebody else before you use it. It runs with your permissions.

### Connect a server for everybody

A tool that speaks MCP can be shared in a file called `.mcp.json`, in the main folder. There is none yet. This is what one looks like:

```json
{
  "mcpServers": {
    "notion": { "type": "http", "url": "https://mcp.notion.com/mcp" },
    "firecrawl": {
      "type": "http",
      "url": "https://mcp.firecrawl.dev/v2/mcp",
      "headers": { "Authorization": "Bearer ${FIRECRAWL_API_KEY}" }
    }
  }
}
```

The value of the key is not in the file. Claude Code takes it from a variable with that name, on each machine. The first time, it asks each person if they trust the server. `/mcp` says if it answers. A server for you alone does not go in this file: add it with `claude mcp add`.

## When the brain gets slow

It should not. With 20,000 companies, 6,000 people, 8,000 contacts and 1,500 documents, the search that goes with each message takes 0.2 to 0.9 seconds, opening a session 0.1, and saving a row about 2. Measure before you change anything:

```
time echo '{"prompt": "what do we charge?"}' | python3 .claude/hooks/context.py     here, what goes with each message
python3 scripts/tools/measure.py make ../big                                        an invented brain of that size, outside this one
python3 scripts/tools/measure.py time ../big                                        how long each thing takes on it
```

| What is slow | Look at |
|---|---|
| Every message | The line of `context.py`. What it works out is kept in `.git/brain-*.json` and made again only for the files that changed. If it is slow twice in a row, that folder cannot be written |
| Every message, by some two seconds | The search by meaning, if it is installed. It loads its model each time. `"meaning_minutes": 60` in settings/environment.json keeps it loaded until nobody has asked for an hour: from 2 seconds to 0.3, for some 650 MB of memory. It is off unless you write it |
| Your answers, when somebody is waiting | What the agent does before it answers. It is one look, the text and its check, and the notes go behind (`CLAUDE.md` says how). If it reads six files first, that is the seconds |
| Saving | The size of the table. One row makes git write the whole file again |
| The app, the first time | It brings every document once. With "Remember it" the next times bring only what changed |

Whoever writes code here has one rule about this: **a row or a table of the CRM is never changed in place. Make a copy.** The scripts and the app read each table once and share it, and what they work out from it is kept next to it. A row changed in place leaves the others with a wrong answer.

## Never

- The value of a key in a file, a prompt or the chat. `scripts/keys.py` refuses many kinds, and it cannot know all of them.
- A paid tool used to pass a wall of a website, or to do what a free one does.
- A tool that nobody uses. Take it out: each one is one more door.

Read in the documentation of Claude Code: [settings](https://code.claude.com/docs/en/settings), [permissions](https://code.claude.com/docs/en/permissions), [hooks](https://code.claude.com/docs/en/hooks), [MCP](https://code.claude.com/docs/en/mcp), [cloud environments](https://code.claude.com/docs/en/cloud-environments), [skills](https://code.claude.com/docs/en/skills), [plugins](https://code.claude.com/docs/en/plugins/install), [routines](https://code.claude.com/docs/en/routines).
