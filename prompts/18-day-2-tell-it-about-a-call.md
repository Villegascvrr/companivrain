---
title: Day 2. Tell it about a call as soon as you hang up
updated: 2026-12-29
source: the skill meeting of this repository
status: live
group: The first week
---

# Day 2. Tell it about a call as soon as you hang up

The call written down, the deal and the next date updated, and the questions that nobody asked, in the two minutes after you hang up.

## What you need before

A call or a meeting from today. Notes are not needed. Dictating is better than writing.

## Where to paste it

In Claude Code, opened on the folder of your brain, right after the call.

## The prompt

```text
I have just finished a call. Ask me who it was with, and then let me talk without interrupting me. It will come out of order.

When I finish, look at what we already know about them with python3 scripts/crm.py show, and use the skill meeting. Then:
- tell me first what this call changes, in three lines;
- tell me if something I said contradicts what was written, or something we have decided. Show me the file;
- ask me the two or three questions whose answers are missing, one at a time: what they will do, by when, who decides;
- write what was promised, by them and by us, as rows in crm/follow-ups.csv with a date;
- if somebody else in the company has to do something, make them the owner of that row and tell me.

Write a price or a condition only if I said it, exactly as I said it. Save with bash scripts/save.sh, and finish with the list of what you changed, with the ids.
```

## What a good result looks like

You spoke for one minute. The agent changed four places and asked who decides, which you had not asked the customer. Next time you will ask.

## What usually goes wrong

- **You leave it for the evening.** By then you remember the conclusion and not what they said.
- **You tidy it up.** Say it as it comes, with the doubts. "I think she said Thursday" is written as a doubt.
