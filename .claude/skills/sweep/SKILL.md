---
name: sweep
description: A round over the whole brain that fixes what does not add up, when the rows themselves prove it, and asks about the rest. Use it from a scheduled task, once or twice a day, or when somebody asks to tidy up, to check the data, or says that something is wrong or out of date.
---

# Sweep the brain

Each session writes its own part, and nobody looks at the whole. Rows can be valid one by one and wrong together. This round looks at the whole.

**It sends nothing and decides nothing.** It fixes what is proved, and asks about what needs judgement.

## 1. Start

Bring in the latest version: `python3 scripts/others.py`. If it says that something failed, stop and say exactly what failed. Do not work around it.

Then look:

```bash
python3 scripts/validate.py
python3 scripts/crm.py check
python3 scripts/radar.py
python3 scripts/routines.py check
python3 scripts/ways.py check
python3 scripts/skills.py
```

`routines.py check` says which scheduled tasks did not run, failed, or said that all was well and left nothing. What is already settled does not come out again. For each one that does:

- **It did not run, failed, or left nothing.** If you can do its work now with what is in the repository, do it, and settle it: `python3 scripts/routines.py settle <id> --run R0044 --how again --by <owner> --left "STATE.md"`, or `--slot "2027-03-14 19:17"` if there was no run. If the work of that day is no use any more, it is a question for its owner. `seen` and `not-needed` are for a person to say.
- **It was late.** Leave it. Its owner says that it is fine.
- **It has changed since it was scheduled, or its pause has ended.** You cannot change it from here. One row in `crm/follow-ups.csv` for its owner, if there is none yet.
- **It is not scheduled.** Nobody expects it. It is not a problem.

`ways.py check` says where an old way of doing things is still written, which ways do not fit together, which wait for a yes and which nobody has needed in half a year.

- **An old way still written:** `python3 scripts/ways.py change <id> --to "..."`, and by hand what it leaves. The way itself is the proof.
- **Two that do not fit, or one that nobody needs:** one row in `crm/follow-ups.csv` for whoever decides it, with both sentences and who said each one. Never drop one yourself.

## 2. What people said is wrong

Corrections left in the app are the `open` rows of `crm/comments.csv`: `where` says the row or the file, `quote` the words it is about. Apply each one and close it with what you did, because whoever wrote it reads that in the app:

```bash
python3 scripts/crm.py answer N0002 "It says five weeks now, in the note and in STATE.md" --by agent
```

If it was not right, the same with `--dropped` and the reason. If you cannot tell what it asks for, `--ask` with the question: it stays open and waits for them. One that is open and has your question in it already is not asked again.

If somebody told you that a fact is wrong, this goes first. Find it in **every** place where it appears, the tables, the meetings, the notes and `STATE.md`, and correct them all. The person who was there wins over what is written. If two people disagree, write what each one said in `decisions.md` and ask.

**What a person has answered.** `python3 scripts/proposals.py list`. Make each change with a yes, in the file that it names, as its note says, and then `python3 scripts/proposals.py done <id>`. Leave alone what waits for an answer and what has a no.

**The receipts they sent from their phone.** `python3 scripts/receipts.py list`. Write down each one with the skill `expense`, and answer it. Leave alone the ones with a question that has no answer yet.

## 3. Meetings with nothing written

- A recorded call that nobody has made the notes of. `python3 scripts/recordings.py pending` lists them: each transcript in `archive/` that no file in `meetings/` names. Make the record with `meeting`, in the page that was prepared for that call if there is one. If its voices have no name and nothing says who they are, ask whoever was there.
- A file in `meetings/` with a date that has passed and nothing under **What was said**: make sure that there is an `open` row in `crm/follow-ups.csv` for whoever was there, due today: "Tell the agent what was said with <person>". One row, not one for each round. The meeting may have been cancelled, so ask, do not assume.
- A record of a meeting that has no row in `crm/interactions.csv`: add it with `python3 scripts/crm.py log`, on the day of the meeting.

## 4. What does not add up

`crm.py check` ends with what a person has already said no to. Do not fix it, and do not ask about it again.

| You see | Proof is enough, fix it | Ask |
|---|---|---|
| A draft in the log | Their reply quotes it, or a later row says it went out: `crm.py sent`, then the real date | Nothing proves it |
| `their_move` is `us` | The last contact is ours | There was a call after it |
| `their_move` is `them` | The last contact is a real answer from them | They said "we will write to you" |
| A deal in the first stage with a conversation logged | Move it to the next one, with its next step, if they did what that stage says | The conversation was about something else |
| A next step that is overdue | A later contact shows it was done | Nothing shows it |
| A stage without its data | The data is in a record, with a quote | Nobody has said it |
| Two companies that look the same | Never | Always |
| Two open deals in one company | Never | Which one is alive |

An automatic reply or a bounce is not an answer. A draft is not a contact.

The stages and their order are in `python3 scripts/settings.py stage list`. Moving a deal to a stage where a price was sent, to a later one, or to one that closes it is always a question.

## 5. What has expired

A list that only grows stops being read.

- **`waiting` with a date that has passed.** They did not do it. Change it to `open`, due today, for its owner: "Ask <person> about ...". The radar shows `open` rows, so an old `waiting` one is seen by nobody.
- **The rest is a command.** `python3 scripts/expire.py` says what is old, and with `--write` it leaves the list:
  - a task of the house that has been overdue for more than 14 days is dropped;
  - what somebody promised to a company, or left for somebody of the team, never goes by itself. The old ones of each person are one question to them, in one row. When they answer, `crm.py done`, `crm.py done --dropped` or a new date in each one, and the question closes itself on the next round;
  - a message of more than 7 days that nobody sent stays in the log and is not asked about again.

  Look at the list before you write it. If you know that something in it is alive, give it a new date first.
- **A draft of 2 to 7 days.** Ask once if it went out.
- **Never delete a row.** Count the rows of each table before and after. If a number went down, undo it and say so.

## 6. Finish

- **If there was nothing to do, touch nothing** and end with one line: "Nothing new." This is the usual result, and it should be cheap.
- If something changed: `python3 scripts/crm.py check` again, to see that the fix did not break something else. Then `python3 scripts/validate.py` and the skill `save`.
- Report one line for each fix, with its id, what it said before and what proves the change. Then the questions, grouped by person, each one answerable in a line.

## If it runs on a schedule

- Nobody reads the chat of a scheduled task. A question that matters has to be a row in `crm/follow-ups.csv`.
- Note each run with `python3 scripts/routines.py log <id> --result ok|nothing|failed --left "..." --notes "..."`, also when there was nothing to do. "Success" in the scheduler only means that the session ended.
- A task that always reuses the same session reads all of it again each time. Renew the session when it gets long.
- Avoid the exact hour. A few minutes past it, there is less of a queue.

## Never

- Write to anybody outside.
- Fix something by choosing the more likely of two versions. That is a question.
- Repeat a question that somebody has already answered. Look for the answer first.
