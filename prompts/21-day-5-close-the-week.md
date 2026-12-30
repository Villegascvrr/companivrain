---
title: Day 5. Close the week and choose what stays automatic
updated: 2026-12-29
source: the skills week, sweep and rebuild of this repository, and routines/routines.json
status: live
group: The first week
---

# Day 5. Close the week and choose what stays automatic

A review of the week in one page, a clean brain, and one or two routines that you choose to leave running.

## What you need before

A few days of use. Fifteen minutes on Friday, if possible with everybody in the company.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Close the week with me, using the skill week. It is our first week with this brain, so do these things too.

1. Tell me what came in this week that was not here on Monday: companies, people, meetings, decisions, follow-ups. Count it from the history of git and not from memory.
2. Tell me what was not used. Files that nobody opened or changed since they were imported: are they still true, or do they go to archive/? Propose, and wait for my yes.
3. Look for what I had to explain more than once this week. Each of those is a fact or a rule that is missing. Propose where to write it.
4. If somebody in brain.json has saved nothing, tell me. A brain that only one person feeds knows half of the company. Propose one thing that person could tell it on Monday.
5. Read routines/routines.json. Explain to me in one line each what they do, and recommend one or two for us, no more, with the reason. Check that the tools they need are connected. Do not create any until I say yes to the exact text and the hour, in our time zone.
6. Give me next week in three bets, with what we expect to happen in each.

Write the review where the skill says, rebuild STATE.md with the skill state and save with bash scripts/save.sh. If notes/start-here.md exists, update it with what is still to be imported, and tell me if any of it is still worth the time.
```

## What a good result looks like

You close something that you imported and did not need. The morning page or the weekly review stays running, and nothing else yet.

## What usually goes wrong

- **You turn on every routine at once.** They write a lot, nobody reads it, and you stop reading the good one too.
- **The import never ends.** If you have not missed a source in five days, mark it "left out" and go on.
