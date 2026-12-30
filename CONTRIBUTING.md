# How to add something

Corrections of a sentence, a rule with the mistake behind it, a skill that you use every week: all of it is welcome. This page says where each thing goes and which test it needs.

First, what will not go in: a package that has to be installed to run the scripts, a server, something that sends a message without a person, and anything about a real customer. Addresses in tests and examples end in `example.com`.

## Start

```bash
git clone https://github.com/Villegascvrr/companivrain && cd companivrain
python3 -m unittest discover -s tests           # the engine: git, Python 3.9 or newer, and nothing else
cd web && npm install && npm test && npm run dev    # the app: Node 22.12 or newer
```

One test file, while you work: `python3 -m unittest discover -s tests -p test_brain.py`. On Windows, in Git Bash.

[docs/architecture.md](docs/architecture.md) says how the pieces fit, and [docs/schema.md](docs/schema.md) what each table has.

## What each thing needs

| You add | Where | And its test |
|---|---|---|
| **A skill** | `.claude/skills/<name>/SKILL.md`, with `name` and `description` on top. The description says when to use it, in the words of the person who asks. Then steps, what it writes and where, and a last part, "Never". After it, or after a change in `CLAUDE.md`, `python3 scripts/elsewhere.py write`, which makes the one of the other tools | A case in `tests/skills/cases/<name>/`: a small brain, a question with a trap, and what a good answer has. `good/` has to pass and `bad/` has to fail. `python3 tests/skills/run.py` explains it |
| **An agent** | `.claude/agents/<name>.md`: one job, what it receives, what it hands back. Only the tools it needs. One that reads what strangers write has no Bash and cannot write | The skill that calls it has a case. If it may not have a tool, a test that reads its header |
| **A check of a file** | `scripts/validate.py`, and the same one in the app, in `web/src/lib/` | Two in `tests/test_brain.py`: what is wrong is named, and what was right before still passes. One in `web/tests/` that compares both |
| **A rule for messages** | `blank/playbooks/guard.json`. With `why`, `do`, one `bad` and one `good` | None to write. Each rule is tried with its own examples, and with the good messages of `tests/messages.json`, that it cannot stop |
| **A language for messages** | In `guard.json`, the common words of the language in the rule `their-language`, and `also` in the rules that have words | At least five good messages and five bad ones in `tests/messages.json`, written by somebody who speaks it |
| **A column or a table** | `scripts/validate.py`, a sentence in `scripts/schema.py`, a step in `scripts/migrate.py`. Optional, with a default, because older brains do not have it | `python3 scripts/schema.py --write`. `tests/test_upgrade.py` brings each older version to yours |
| **A command that writes in the CRM** | A function in `scripts/crm.py`. It looks at everything first and then writes, and it can be undone | It works, it refuses, it is undone. If the app does the same thing, a test in `web/tests/` that compares what both write |
| **A hook** | `.claude/hooks/`, its line in `.claude/settings.json` and why in `.claude/settings-explained.json` | What it says with nothing to say (nothing), and that it goes on when a file is missing |

The folders of the engine, and `crm`, `routines` and `settings`, have a `README.md` that says what is in them. If you add a script, a hook, a test or a table, give it a line there. `tests/test_docs.py` asks for it.

## Four rules of the code

1. **If a script can do it, a prompt does not.** Dates, sums, ids and formats belong to scripts.
2. **Only what Python 3.9 brings**, on Linux, macOS and Windows. Files are opened with `encoding="utf-8"`.
3. **The app and the scripts agree.** When a rule is in both, a test compares them.
4. **What was written before keeps working.** Unknown keys and columns are kept as they are.

## The words

Plain English and short sentences, for somebody who does not write code. Say what it does and not how good it is. No em dashes. Each figure has a script that gives it, and the sentence says which.

## Send it

One thing in each pull request, with what was wrong before and how you know that it works now. Each one is tested on Linux, macOS and Windows, with Python 3.9 and the newest. We have only seen those tests pass on Linux, so if one fails on another system it may not be your change.

If it is something that a person can notice, one line in `CHANGELOG.md`, above. `python3 release/record.py` is run by whoever publishes a version, with [its list](release/checklist.md), not by you.

Found a way to make the agent do something it should not? Do not open an issue. [SECURITY.md](SECURITY.md) says where to write.
