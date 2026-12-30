---
name: save
description: Writes down what this session learned, each thing in its own place, and saves it to main. Use it after any task that produced information, when the stop hook says something is not saved, or when somebody asks to save.
---

# Save what this session learned

A session that learns something and does not write it down makes the next one learn it again. There are two parts: **gather**, so that everything is written, and **save**, so that it is in `main`.

If somebody is waiting for an answer, give the answer first and let the agent `filer` do this in the background. If you do it yourself, repeat the whole answer in your last message when you finish. Text written before a tool call is easy to miss.

## 1. Gather

Go through the conversation from the last save. List what is new and not written yet. These are the things that get lost:

| If the session gave you | It goes to |
|---|---|
| A company, a person, a contact detail | `crm/companies.csv`, `crm/people.csv` (skill `prospect`) |
| A meeting, a visit or a long call | `meetings/` (skill `meeting`) |
| A message sent or received, a short call | `python3 scripts/crm.py log` |
| A message written but not sent | `python3 scripts/crm.py draft` |
| A person saying "I sent it" | `python3 scripts/crm.py sent I0000` |
| A deal that moved, or whose move changed | `python3 scripts/crm.py step`, with what they said and what comes next |
| Something for somebody of the team | `python3 scripts/crm.py task` |
| Any promise with a date, theirs or ours | a row in `crm/follow-ups.csv` |
| A decision | `decisions.md`, with the date, who took it and why |
| An error that cost something | `context/lessons.md`, with the rule in bold |
| A correction ("never do that again") | skill `correct` |
| How to write, price or show the product | the file in `playbooks/` |
| Research, or a search that found nothing | `notes/` |
| A new term | `context/glossary.md` |
| A front that opens or closes | `STATE.md` |

Rules for writing:

- **Replace the sentence that stopped being true.** Do not add the new one below it. Two truths in one file are worse than none.
- **Say where it comes from.** The `source` line of the header names the file, or the person and the date. What one person said is never credited to another.
- **Never invent.** If a fact is missing, write "pending" and what would settle it. If you worked it out yourself, write "(inferred)" in the same sentence.
- **A negative result is a fact.** "Looked for X in Y on this date, it is not there" saves the next search.
- **Follow the consequence.** A price agreed in a call changes the deal, a follow-up and perhaps `decisions.md`.
- Change `updated` in the header of every document you touch.
- New rows go at the end of a table, with an id from `python3 scripts/crm.py next-id <table>`. Ids are never reused. Do not rewrite a whole table to change one row.

If there is nothing new and nothing unsaved, say so and stop.

## 2. Save

```bash
bash scripts/save.sh "What changed, in one line"
```

It validates, commits, merges `main` row by row, validates again and pushes. Read what it says:

| It says | Do this |
|---|---|
| `Saved to main.` | Finished. |
| `WHAT CHANGED`, before that | Each box that this save changed, with what it said before. Read it. If something there is not what you were asked, it is an error of yours: `crm.py undo`, or put it right, and save again. |
| `LOOK AT THIS`, after it | What does not add up in the rows that you have just touched. Settle it if you know the answer. If not, it is one question. |
| `Committed. There is no remote` | Finished. Say that it lives only in this clone. |
| `NOT SAVED. Fix the list above` | Correct each line of the list and run it again. |
| `NOT SAVED. Two people changed the same line` | Everything else was joined already, tables cell by cell and documents with what both added. In the files it lists, look at both sides. The newest source wins, and you note it in `decisions.md`. If it is not clear, ask. Then `git add`, `git commit` and run it again. |
| `NOT SAVED.` and a command | Something was missing before it began: who you are, the repository, Python. Nothing was changed. Run the command it gives, and never choose a name or an email for somebody: ask. |
| `WAITS FOR A PERSON` | Part of it went to a pull request, because Settings or `[review]` says so. Give the link. The rest was saved. |
| `NOT SHARED YET` | Something that runs or tells agents what to do was changed. It works here, and the rest was saved. Show the person which files and what changes in them, in one sentence each, and the word and number that they type if they agree. If nobody meant to change that, say so first. |
| `STAYED HERE` | One file could not go, and the rest was saved. The line says which one and why. Put it right and save again. Until then it is only on this computer, so tell the person. |
| `NOT IN MAIN` | It is on GitHub in a pull request that could not go in. Give the reason and the link. |
| `NOT PUSHED` | Tell the person exactly that. The work is safe here, and nobody else can see it. |

## 3. Ask before you save

Stop and get a yes when the change:

- alters how the brain works (`.claude/`, `scripts/`, `CLAUDE.md`, routines). The script asks for this one by itself, so do not ask twice;
- touches prices, terms or a commitment to somebody outside;
- reverses a decision in `decisions.md`;
- deletes or archives what another person wrote;
- chooses between two sources that disagree, with no clear newest one.

Everything else is saved without asking. If somebody else has to look at it before it counts, put `[review]` in the line: it waits in a
pull request, and the others do not work with it until then.

## 4. Close

Say in one or two lines what was written and where. Give the id of every CRM row that is new or changed stage, so that the person can check it. Mark what was inferred.

## Never

- Say "saved" before the script says so. Pushed, committed and saved are different things.
- Push by hand, force a push, or solve a conflict by keeping one whole side.
- Save passwords or keys, or anything about a person that the company does not need.
