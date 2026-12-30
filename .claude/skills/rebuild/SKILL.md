---
name: rebuild
description: Rebuilds on a new AI account what lived in the old one and not in this repository, which is the scheduled tasks, the settings, the connections and the list of key names. It works from routines/routines.json. Use it when an account is blocked, lost or changed, when a new machine or person starts, or when somebody says that the tasks have stopped running. Use it also to bring routines/routines.json up to date each time a task, a connection or a key changes.
---

# Rebuild the account

The repository survives anything. The scheduled tasks, the settings and the keys live in somebody's account, and an account can be blocked on any morning. Rebuilding them from memory takes a day, and something is always forgotten.

| What | Where it is written down |
|---|---|
| Scheduled tasks: name, hours, time zone, owner, skill, full prompt, and who has each one scheduled | `routines/routines.json`. What each run left is in `routines/routine-log.csv`, and what somebody settled in `routines/routine-settled.csv` |
| Hooks, permissions, skills | `.claude/`, already in the repository |
| Connections (mailbox, calendar, storage), servers, plugins, allowed hosts, variables and **names** of keys | `settings/environment.json`, and `context/accounts.md` for who can get us back in |
| Values of keys and passwords | The password manager. Never here |

`context/accounts.md` has the standard header and one table: name, what it is for, whose account, which tasks need it, how to check that it works, where the value is kept. If the file does not exist, make it today. The day you need it, it is too late.

## A. Rebuilding

Ask for everything that only a person can do **once, at the beginning**. A person who gets a new request every ten minutes leaves.

### 1. See what is there

Run `python3 scripts/environment.py list` for what has to exist, and `python3 scripts/environment.py check` for what this machine has. What it leaves as "only a person or the agent can tell" is yours to look at: try each connection with its sentence in `check`. Then list the tasks, the connections and the settings of this account. Compare them with `routines/routines.json` and `context/accounts.md`. Write three lists: there, missing, different.

If it is not clear whose account this is, ask. The tasks act in the name of that person.

### 2. One list for the person

Only what is missing, as a list to tick:

- access to the repository from the new account;
- each connection, **with the exact address it has to use**. A work task connected to a personal mailbox sends from the wrong one, and nobody notices until a customer answers;
- each key, by its name and where to find the value. They put it in the secrets of the environment. **It never goes through the chat**;
- if the old account still works, turn its tasks off, with the switch at the top of the page of each one in [claude.ai/code/routines](https://claude.ai/code/routines). Otherwise everything runs twice. A task belongs to the account that made it, and nobody else on the team can see it there.

Go on with what does not depend on it while they do it.

### 3. The settings

Clone the repository, run `bash scripts/setup.sh` (in a cloud environment, load that file as its setup script) and `python3 scripts/validate.py`, and check that a new session prints its summary at the start. If it does not, the hooks are not running, and the tasks will work blind.

### 4. The tasks

`python3 scripts/routines.py list` says which ones there are. Leave out the paused and the deleted ones. For each entry that is missing in the account:

1. In a terminal, signed in with the claude.ai account that will own it, create it with `/schedule`, with the name, the hours and the `prompt` **exactly as written**. In the app, the page of each routine has a button that copies this order, and the steps to do it by hand. `/schedule` does not work inside a cloud session, so there you leave the list for the person. If you want to improve a prompt, do it another day, in the file.
2. Give the hours with their zone: `CRON_TZ=Europe/Madrid 7 8 * * *`. Five fields alone are read in UTC, and a morning page that arrives at noon is useless. More often than once an hour is rejected. The documentation is in [code.claude.com/docs/en/routines](https://code.claude.com/docs/en/routines).
3. If the task can only run where the repository is, make sure that it opens there. A task with no access to it can finish in seconds and report success.
4. Leave only the connections that it needs. A new task has all of them on.
5. If a connection is missing, create the task, turn it off, and note it here: `python3 scripts/routines.py pause <id> --by <person> --why "The mailbox is not connected yet"`.
6. When it is there, say so: `python3 scripts/routines.py scheduled <id> --by <person> --where cloud`, or `desktop` if it lives in the app of a computer. From that moment somebody expects it, and if the text changes here later, `check` says that Claude Code still has the old one.

Do not create a task that is there already under another name. Compare the prompt.

### 5. Prove it

- Run each task once by hand, or wait for its first run, and look at **what it wrote** and not at whether it says "success".
- Read the sender of the last sent message in each mailbox, to know whose it is.
- One row in `crm/follow-ups.csv` for tomorrow: check the first run of every task.

A task counts as rebuilt when its result is in the repository. Until then it is created.

### 6. Write it down

`routines/routines.json` if an hour or a name changed. `context/accounts.md` with the new account. `context/lessons.md` with what was lost and what it cost, and what was missing from the lists. Then the skill `save`, and tell the person what works, what is paused and what depends on them.

## B. Keeping it up to date

The file is worth something only if it matches what is running. In the same turn in which somebody creates, changes, pauses or deletes a task in Claude Code, write it here, or do it in the app:

| What happened there | What you write here |
|---|---|
| New hours | `python3 scripts/routines.py hour <id> "17 12 * * *"`. It keeps the old hours for the days that have passed, so they do not look missed |
| New text or name | Change it in `routines/routines.json`, update the task, and then `routines.py scheduled <id> --by <person> --where cloud` again |
| Turned off for some time | `routines.py pause <id> --by <person> --why "..." --until <day>`, and later `resume <id>` |
| Deleted | `routines.py delete <id> --by <person> --why "..."`. The entry stays, so its runs keep their name |

A connection, a server, an address or the name of a key goes to `settings/environment.json` and `context/accounts.md`.

Each entry has `id`, `name`, `purpose`, `owner`, who looks at it when it fails, `when` in plain words, `cron`, `timezone`, `skill`, `reads`, `prompt`, `writes`, `stops_when` and `never`, which is what it may not do alone. Without `timezone` it takes the one of `brain.json`. `before`, `paused`, `pauses`, `scheduled` and `deleted` are written by the app and by the script. A prompt has to work alone: whoever reads it has seen nothing of this conversation.

Once a week, with the skill `week`, compare both lists, and look at `python3 scripts/routines.py check`. A task that runs and is not in the file will be lost. One that is in the file and does not run is a task everybody believes in.

## Never

- Write the value of a key in a file, a prompt or the chat.
- Delete the tasks of the old account. Pause them until the new ones have run.
- Get around a block with false data or somebody else's identity. This rebuilds the work in an account that is ours. The block is appealed through support.
- Turn on a task that writes to people outside because the old account had it. It needs a new yes.
