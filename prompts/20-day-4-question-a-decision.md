---
title: Day 4. Ask it something you had already decided
updated: 2026-12-29
source: the files decisions.md and CLAUDE.md of this repository
status: live
group: The first week
---

# Day 4. Ask it something you had already decided

A decision of this week taken with the old ones in front of you, and written with its reason, so that you do not have to discuss it again in a month.

## What you need before

Something you are in doubt about this week: a discount, a hire, a customer who asks for something special, a fair.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
I have to decide something this week. Ask me what it is. Do not give me your opinion yet.

1. Look in decisions.md, context/lessons.md, playbooks/, meetings/ and notes/ for what we have already decided, tried or promised about this. Show me the file, the date and the reason of that moment. If there is nothing, say so.
2. Tell me what has changed since then, and what has not.
3. If what I want goes against something we decided, tell me clearly, even if I do not like it.
4. Tell me which fact is missing to decide well, and who has it. If it can be found out in a day, propose waiting.
5. Now give me your recommendation in two lines, and the best argument against it. It is a proposal. I decide.

When I decide, write it in decisions.md: what, who, why, what it replaces, and what would make us change our mind. Correct the files that said something else. If somebody in the company has to know, or something has to be done, it is a row in crm/follow-ups.csv. If I decide to wait, write until when. Save with bash scripts/save.sh.
```

## What a good result looks like

It finds the decision, with a reason that you did not remember. In the example company it was the discount: a customer asked for 20%, and the file said why the limit was 10%.

## What usually goes wrong

- **There is nothing about it in the brain.** That is also useful. The decision of today will be the first one.
- **The decision is written and the reason is not.** Without the reason, the next person will change it.
