---
title: Day 1. Start your day from the brain
updated: 2026-12-29
source: the skills daily and prepare of this repository
status: live
group: The first week
---

# Day 1. Start your day from the brain

What you have to do today, in order, and one of those things already prepared.

## What you need before

A brain with a few customers or follow-ups in it. A brain that is filled and never opened gets old in two weeks, so this week has one small use for each day.

## Where to paste it

In Claude Code, opened on the folder of your brain, first thing in the morning.

## The prompt

```text
Good morning. Tell me what I have today, only from what is in this repository.

Use the skill daily, for me. Give me three things at most, in order, each with why it is today and the file it comes from. Then tell me what is overdue, and for each one ask me: done, a new date, or dropped. Update crm/follow-ups.csv with what I answer.

After that, take the first of the three and prepare it: if it is a call or a meeting, with the skill prepare; if it is a message, write it with the skill outreach and leave it as a draft. Send nothing.

If I say that something is wrong or no longer true, correct it in the file and not only in your answer. Save with bash scripts/save.sh when we finish.
```

## What a good result looks like

You read it in one minute and do the first thing with what it prepared. You correct one or two lines, and tomorrow they are right.

## What usually goes wrong

- **It says that nothing is due.** There are no dates in the brain. Tell it now what you have promised this week.
- **It gives you fifteen things.** Say "three". That is what the prompt asks for.
