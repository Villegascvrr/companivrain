---
title: Day 3. Correct one message, once and for all
updated: 2026-12-29
source: the skills outreach and correct of this repository
status: live
group: The first week
---

# Day 3. Correct one message, once and for all

A message you would really send, and your corrections turned into rules that every later message will follow.

## What you need before

Somebody you have to write to today. Two or three messages of yours that worked, if you have them at hand.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Help me write a message that I have to send today, and learn how I write while we do it.

1. Ask me who it is for and what I want to happen. Look at what we know about that person.
2. Ask me for two or three real messages of mine that I like. If I have none, go on without them.
3. Write the message with the skill outreach. One version, ready to copy. Do not send it.
4. Ask me what I would change. For each correction, decide with the skill correct whether it holds only for this message or is a rule for all of them. Tell me which, in one line, so that I can say no.
5. The ones that can be measured go in with scripts/guard.py learn, with my words, the sentence that was wrong and the one that is right. The others go to playbooks/outreach.md. If one contradicts a rule that was there, tell me which one it replaces.
6. Give me the final message again. Note it as a draft, and mark it as sent only when I tell you that I sent it.

Take two or three rules at most from today, the ones that I would repeat. Save with bash scripts/save.sh.
```

## What a good result looks like

You send the message. There are two new rules with your own words and your name, in Settings, "Rules for messages". Next week nobody has to say them again.

## What usually goes wrong

- **You correct the message yourself and send it.** Then the agent does not learn. Tell it what you changed.
- **Every taste becomes a rule.** With forty rules, none is followed. Two today, and others when they come up.
