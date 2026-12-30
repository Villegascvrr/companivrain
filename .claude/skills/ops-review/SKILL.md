---
name: ops-review
description: Looks once a month at how the company runs and not at what it sells. It counts promises kept, customers cared for, incidents that are still open, tasks that run by themselves and time spent, and proposes one thing to stop doing. Use it at the end of the month, or when somebody says that everything takes too long or that things get lost.
---

# Review how we work

The weekly review asks if we are getting closer to the goal. This one asks why the same things get stuck. Once a month, one page, half an hour with everybody.

## 1. Count

Everything comes from the tables. If something cannot be counted, say so and do not estimate it.

| Question | Where |
|---|---|
| **Promises to customers.** How many had a date this month, how many were kept on the day, how many late, how many nobody has answered | `crm/follow-ups.csv`, and the promises in `meetings/` |
| **Answers.** How long somebody who wrote to us had to wait. The worst case, with its name | `crm/interactions.csv`, from each `in` to the next `out` |
| **Customers.** Who has an open incident, a care that is late or a renewal in 60 days | The skill `renewal`, section 1 |
| **What came back.** The same mistake twice | `context/lessons.md` |
| **The machines.** How many times each task had to run, ran, failed and left something. Then what is not settled yet | `python3 scripts/routines.py stats --days 30`, and `check --days 31` |
| **The same failure again.** A task that somebody had to do by hand more than once | `routines/routine-settled.csv`, the rows with `again` |
| **Money.** What we pay and do not use | `python3 scripts/money.py` |

With two people, ten cases are the whole month. Give the count and never a percentage.

## 2. Find the one that repeats

Put the late ones together by **why**, and not by who: it depended on somebody else, nobody had it as theirs, the date was not real, it needed a decision, it got forgotten.

The biggest group is the subject of the meeting. The rest waits.

If one person has most of the open rows, the problem is the split and not the person.

## 3. Propose three things

- **One to stop doing.** A report nobody opens, a routine that ran all month and left nothing in `stats`, a pause that nobody has ended, a field nobody fills in, a meeting. This is the hardest one to find, so begin with it.
- **One to hand over**, to another person, to a routine or to an agent, with what it may not decide.
- **One to write down.** Something that only one of us knows how to do. Ask what would happen if they were ill for two weeks.

Each one has an owner, a day, and how we will know in a month that it worked.

Look first at `python3 scripts/proposals.py list`. What a person said no to is there with the reason, and it is not proposed again unless something is different. Then leave each of the three with `python3 scripts/proposals.py add "what changes" --why "the evidence, with its number" --file playbooks/...`. Somebody says yes or no in Learnings, in the app.

## 4. Write it

`notes/YYYY-MM-DD-operations.md`, with the standard header: the count, the group that repeats, the three proposals, and **what happened with the three of last month**. Decisions go to `decisions.md`, what they say about a routine with `python3 scripts/routines.py hour`, `pause` or `delete`, once its owner has said yes, and also in Claude Code, where the real task is, dates to `crm/follow-ups.csv`. Then the skill `save`.

## Never

- Measure people. Numbers of messages or hours by person make everybody write more rows and do less.
- Turn off a routine or change who does what. Propose it.
- Add a new report as the answer to every problem.
