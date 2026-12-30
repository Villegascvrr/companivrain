---
title: Test it with ten questions you know the answer to
updated: 2026-12-29
source: the rules in CLAUDE.md of this repository
status: live
group: Check it
---

# Test it with ten questions you know the answer to

A mark out of ten for your brain, and the list of what is missing, in the order in which you miss it.

## What you need before

Ten questions that somebody asked you in the last two weeks. A customer, a partner, your accountant, a new colleague. The best ones are those you had to go and look up.

## Where to paste it

In Claude Code, opened on the folder of your brain, in a new session. In an old one it remembers things that are not in the files.

## The prompt

```text
Test whether this brain knows our company. Answer only with what is in the files of this repository. No web, no connected tools, nothing you remember from before.

1. Ask me for ten questions that somebody really asked me in the last weeks, only the questions, without the answers. If I cannot find ten, propose some from these: what we charge and what discount we give; what is happening with one customer; why we do something in a certain way; what I promised for this week; what the product does and does not do; who to talk to at a company; who we said no to; how the goal is going.
2. Before I tell you anything else, look for the ten answers and write them in a file outside this repository. For each one: the answer, the file and the line that prove it, the date of that fact, and how sure you are. If it is not there, write "it is not in the brain", and do not deduce it. Do not show me the file. Only tell me that you have finished.
3. Ask me for my answers, one question at a time.
4. Then show me the comparison in a table: question, mine, yours, file and date, and the result: right, incomplete, old, wrong, or not there.
5. When we do not agree, do not suppose that I am right. My memory may be the one that fails. Show me the source.
6. For each one that was not right, say why: nobody wrote it, it is in a place we have not imported (which one), it is written but hard to find, or it is written and wrong.

Give me the mark, and the three things that would raise it most, each with the prompt of prompts/ or the person that can solve it. Wait for my yes. Then correct what I confirmed, following CLAUDE.md, write the test in notes/ with today's date and the name "brain-test", with the ten questions in it, and add a row in crm/follow-ups.csv to repeat it in a month with the same questions and three new ones. Save with bash scripts/save.sh.
```

## What a good result looks like

After a first import, five or six right. The ones that fail point to the same place, for example that nothing from the calls of the other founder is in. Eight or more means that you can start asking it before you ask each other.

## What usually goes wrong

- **You choose questions that you know are in there.** Then you test nothing. Use the ones people really asked.
- **It answers well and cannot show the file.** That counts as "not there". It guessed.
- **You try to reach ten.** Some things nobody asks twice. Leave them out.
