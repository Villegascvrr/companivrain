---
name: week
description: Weekly review of the company against its goal. It measures, compares last week's bets with what happened, proposes the next ones and cleans the brain. Use it at the end of the week, or when somebody asks how things are going or for an analysis of progress.
---

# Review the week

The daily view looks at the day. This one asks whether what we do is working. Each bet was written down with a prediction, so here we learn from what worked as well as from errors.

You propose. The people decide. Mark your proposals as proposals.

## 1. Gather

- `goals.md`: the goal, the bets of this week and what each one predicted.
- The review of last week, in `notes/`.
- What changed: `git log --since="7 days ago" --stat`, with who did it.
- The records in `meetings/`, and the new entries in `decisions.md` and `context/lessons.md`.
- `python3 scripts/gtm.py week`: the goal, the bets of the quarter that have come out right or wrong, who wrote first and still waits, the tests whose day has come and the customers that need care.
- `python3 scripts/radar.py` and the `waiting` rows of `crm/follow-ups.csv` whose date has passed.

Before you count somebody as "no answer", ask or look in the mailbox if you have it. An answer that nobody wrote down is a common reason for a wrong conclusion.

## 2. Measure

- **The goal.** `python3 scripts/gtm.py goal`: how many we have, how many are missing, how many deals that takes with our own rates, and the last day for a new one to count. If the current pace does not get there, say it in those words, with the number.
- **The funnel.** `python3 scripts/crm.py funnel`. Put it beside last week's table. Name the deals that moved, the ones that did not move, and the ones that were lost, with the reason.
- **Conversations.** How many real ones with somebody who can decide. Only the ones with a record or a row count. If somebody remembers one that is not written, write it down first.
- **The market.** `python3 scripts/market.py`: which segments we have hardly touched, how many deals hang on one person, and how many tiers the evidence does not back. `market.py next --n 5` is who to find out about next week.
- **What does not add up.** `python3 scripts/crm.py check`. What it lists at the end has a no from a person, with the reason. Do not bring it up again.

Always give the size of the sample. "Two of three answered" is a story. With small numbers, say that it is too early to conclude.

## 3. Learn

For each bet: what we predicted, what happened, and why. If the reason has no source, it is "(inferred)".

- Something that happened **once** is an anecdote. Note it with its count.
- Something that happened **three times** may be a rule. Propose it for the file where it applies, in `playbooks/` or `context/customers.md`:

  ```bash
  python3 scripts/proposals.py list        # first, what somebody already said no to, and why
  python3 scripts/proposals.py add "Say the price in the first message" --why "Four of nine asked for it first" --file playbooks/outreach.md
  ```

  It waits in Learnings, in the app, with a button for yes and one for no. Do not make the change before the yes.
- What customers repeat: `python3 scripts/recordings.py asked --days 90` gives what they asked and said against us, in calls and in meetings. Group what is the same in other words and count companies, not times. What came up in two or more and is not in `playbooks/objections.md` or `playbooks/answers.md` is a proposal, with the day, the minute and their words.
- An error that cost something goes to `context/lessons.md`.
- If a program could check an old lesson, propose it with the skill `correct`.

## 4. Propose next week

Three to five bets, no more, and at least one of them for a bet of the quarter (`playbooks/plan.md`). If none of them is, either the week or the plan is wrong. Each one has:

- what will be done, and who owns it;
- why it brings the goal closer;
- **what we expect to happen**, so that next Friday it can be answered with yes or no.

"Talk to more customers" is not a bet. "Five calls to companies that asked for a price, and two meetings fixed" is one.

## 5. Clean

- `STATE.md` back to one page (skill `state`).
- Rows in `crm/follow-ups.csv` that were done but are still `open`: close them only if something proves it. Name the ones overdue for more than a week and ask what to do with each: a new date, or `dropped`.
- Commitments with a date in the meetings of the week that have no row: add them.
- The same fact told in two ways in two files: list both files. Correct it if one source is clearly newer, and note it in `decisions.md`.
- Deals with nothing in two weeks: propose **one** way out for each. Move it (with the exact step), set a new date (and why then), or close it (with the reason).

## 6. Write

1. `notes/YYYY-MM-DD-week.md`, with the standard header: numbers, bets and results, what we learned, proposals, cleaning done and pending.
2. `goals.md`: the new bets replace the old ones, marked "proposed, not confirmed" until somebody accepts them.
3. Skill `save`.

End with three lines: how the goal is going, the most important bet for next week, and the path of the review.

## Never

- Make the numbers look better. The review is useful only if the bad week is visible.
- Change a prediction after seeing the result.
- Close a deal, change the goal or drop somebody's follow-up without their yes.
