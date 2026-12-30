# How it is built

compani vrain is a git repository. The memory of the company is text files in it, and the engine is a set of Python scripts next to them that Claude Code runs. There is no server, no database and no service of ours in the middle.

This page says how the pieces fit, what is trusted, what happens with one message, what happens when two people save, where it stops being a good idea, and why it is like this. The formats are in [schema.md](schema.md).

## The pieces

```mermaid
flowchart TB
  subgraph one["The computer of each person"]
    person([Person]) <--> claude[Claude Code]
    claude <-->|hooks: before a message,<br>before a command, at the end| engine
    subgraph copy["A copy of the repository"]
      engine["Engine<br>.claude/ scripts/ web/"] <--> memory["Memory<br>CSV, Markdown, JSON"]
    end
  end
  browser([The app, in a browser]) <-->|with a token of that person| github
  engine <-->|save.sh: check, merge, push| github[("GitHub<br>branch main")]
  claude <-->|what it reads and writes| model["Anthropic, or the company<br>of another tool"]
```

| Piece | What it is | Where |
|---|---|---|
| Memory | Tables in CSV, documents in Markdown, settings in JSON, pictures and papers as they come | `crm/` `campaigns/` `money/` `context/` `notes/` `tables/` `files/` … |
| Hooks | Scripts that Claude Code runs by itself at a fixed moment | [`.claude/hooks/`](../.claude/hooks) |
| Scripts | The only place with the rules: the CRM, the campaigns, the checks, the merge, the save | [`scripts/`](../scripts) |
| Skills and agents | Pages of instructions. They call the scripts | `.claude/skills/` `.claude/agents/` |
| Other tools | `AGENTS.md`, the skills by their names and one hook that translates. [What works in each one](other-tools.md) | `.agents/` `.codex/` `.cursor/` |
| The app | A page with no server. It reads and writes the same files through the API of GitHub | `web/`, in the public repository. A brain can have no app of its own |

Memory and engine are in one repository and do not travel the same way. [`engine.json`](../engine.json) is the list that says which is which.

## Who is trusted with what

| Border | What crosses it | What is checked there |
|---|---|---|
| From outside to the memory | Mails, web pages, documents, calls | What a stranger wrote is marked as such wherever an agent reads it ([`outside.py`](../scripts/outside.py)), and the agent that reads the mailbox can do the least. That helps, and it does not make a model immune. So what goes out needs a person |
| From the agent to the world | Messages, commands, paid tools | Hooks: [`pre_tool.py`](../.claude/hooks/pre_tool.py), [`mail_gate.py`](../.claude/hooks/mail_gate.py), [`paid_tool.py`](../.claude/hooks/paid_tool.py). They stop mistakes, and they are not a wall |
| From one copy to `main` | Every change | [`validate.py`](../scripts/validate.py): formats, ids that exist, links that go somewhere, stages with their data, texts that look like a key |
| From `main` to the other copies | What the others saved | Data comes in at once. What runs or instructs, who is on the team, how emails leave and what may be spent, which is the list in [`engine.json`](../engine.json), waits for a yes twice: of whoever changed it, to leave, and of each person, to work on their computer ([`apart.py`](../scripts/apart.py)) |
| From the agent to a yes | An approval, a file that runs | A person types a word and a number in the chat, for that exact text ([`yes.py`](../scripts/yes.py)). It is a brake against mistakes and tricks. An agent with a terminal could forge it on purpose |
| From the browser to GitHub | The token of that person | It stays in the browser, and a security policy of the page lets it talk only to GitHub, and to ElevenLabs for a recording, with your own key, and to a public service of exchange rates when you ask it for one |

[SECURITY.md](../SECURITY.md) says what is stopped, what is not, and how it is tested.

## One message, from end to end

```mermaid
sequenceDiagram
  actor J as Ana
  participant C as Claude Code
  participant H as Hooks
  participant S as Scripts
  participant M as main
  J->>C: Marta wants eight, and a quote by Thursday
  C->>H: context.py
  H-->>C: Who Marta is, the deal, the last contacts, the files about it
  C->>S: crm.py step "Marta" "Wants eight" --value 9600 --next "Send the quote"
  S-->>C: Noted, the deal moved, a date opened. Undo: crm.py undo 12
  C-->>J: The answer
  C->>S: save.sh "Marta wants eight"
  S->>S: validate, commit, merge main, fix ids, validate
  S->>M: push
  C->>H: stop.py
  H-->>C: Nothing learned was left without saving
```

The agent does not have to remember to look or to save. The hooks put the first in front of it and ask for the second. Search is by words and by the names in the CRM, and nothing is sent to a search service.

## Two people at once

Each one works in a copy. Saving is optimistic: nobody waits for a turn, and whoever finds that `main` has moved brings it in and tries again.

1. [`save.sh`](../scripts/save.sh) checks what changed and commits it here. From this moment it cannot be lost.
2. It brings in `main`. Tables are merged [by row and by cell](../scripts/merge_csv.py), documents [by paragraph](../scripts/merge_md.py).
3. If two people gave the same id to different things, both rows stay. The one in `main` keeps the id, and [`renumber.py`](../scripts/renumber.py) gives ours another and corrects what our side wrote about it.
4. It checks again and pushes. If somebody was faster, it waits a random moment, longer each time, and goes back to 2.
5. If two people wrote different things in the same cell or in the same line, it stops and shows both. That one is for a person.

## A new version

`python3 scripts/upgrade.py --dry-run` says what would change and changes nothing. With `--apply` it replaces the engine and brings the formats to the new version. Everything is made and checked in a copy first, so if the new version does not accept your data nothing is touched. `--back` puts the engine from before again and leaves what you wrote. If that engine would not understand what was written since, it says so and touches nothing. A file of the engine that you changed on purpose is found by its fingerprint: the change is joined if it fits, and if not both versions are kept and named. It does not need a shared history with this repository, so it also works for a brain that began as a folder from the page.

## Limits

| What | How much | Where it comes from |
|---|---|---|
| What a hook puts in front of the agent | 9,500 characters at most | `LIMIT` in [`common.py`](../scripts/common.py) |
| The page that every session reads first, `STATE.md` | 6,000 characters at most | `STATE_MAX` in [`validate.py`](../scripts/validate.py) |
| People who save at the same moment | 20 tried, 20 saved, no row lost | [`tests/test_many.py`](../tests/test_many.py) |
| How often an open session looks for what the others saved | Every 45 seconds while somebody is writing, and less after half an hour of calm | `EVERY` in [`others.py`](../scripts/others.py) |
| How long a save goes on trying | 100 seconds | `PATIENCE` in [`save.sh`](../scripts/save.sh) |
| A company of this size: 20,000 companies, 6,000 people, 8,000 contacts, 1,500 documents | It is the one we measure | `python3 scripts/tools/measure.py make FOLDER`, and then `time` |

And the ones that are not a number:

- Everybody with access to the repository sees everything in it. There are no roles by row or by folder.
- What the others do arrives when they save, not letter by letter. It is not for writing one document at the same time.
- A search looks at every file. It is made for tens of thousands of rows, not for millions.
- What is deleted stays in the history of git. To really remove a person, the history has to be rewritten.

## Decisions

| We chose | Because | We left out |
|---|---|---|
| Files in git | Anyone can read them, search them, undo them and take them away. An agent works with files better than with an API | A database: another thing to run, and a memory that only its program opens |
| CSV for tables | A row is a line, so a change can be read, and any spreadsheet opens it | JSON, that nobody reads in a change. SQLite, that git cannot merge |
| A merge of our own | Git compares lines. Two people who edit two cells of one row are not in conflict, and git says that they are | Locks: whoever forgets one stops the others |
| Ids in order, corrected after a merge | `C0004` can be said aloud and typed. A clash is rare and is solved by itself | Random ids, that never clash and nobody can say |
| Rules in scripts, not in prompts | A script gives the same answer each time and has tests. A prompt is a wish | Longer instructions for the agent |
| Only what Python brings | Nothing to install, nothing that breaks when a package changes, and less to trust | A framework |
| Data goes to `main` at once, and what runs waits for a yes | A memory that waits for an approval is always old. A line of code that reaches ten computers without one is a way in | One road for both, or a person who approves each call that is noted |
| An app without a server | We never have your data | An account with us |
| Skills inside the brain | Almost all of them run its scripts and read its tables, and the hooks put the memory in front of them. To try them, clone the example and talk to it: it needs no account and nothing of yours | A plugin with the skills alone. Claude Code allows it, but they would arrive without what makes them work |
| A person sends, or says yes to that exact text | A wrong message cannot be undone | Agents that write to customers alone |

## Where to look first

`scripts/common.py` reads and writes every table. `scripts/validate.py` is the contract. `scripts/save.sh` is the path of every change. `tests/test_brain.py` uses them with real git repositories, two copies and a `main`. [CONTRIBUTING.md](https://github.com/Villegascvrr/companivrain/blob/main/CONTRIBUTING.md) says how to add something.
