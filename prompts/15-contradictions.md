---
title: Find what two sources say differently
updated: 2026-12-29
source: the skill sweep of this repository
status: live
group: Check it
---

# Find what two sources say differently

After importing from several places, a short list of facts that do not agree, each with both versions, for you to say which one is true.

## What you need before

At least two sources already in the brain.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Find what this brain says in two different ways. Change nothing until I answer.

1. Read STATE.md, goals.md, decisions.md, context/, playbooks/, meetings/ and notes/, and the tables. In archive/, only look at what a living file cites. Run python3 scripts/crm.py check too.
2. Compare the facts that do harm when they are wrong: prices and discounts, conditions and guarantees, what the product does, dates, amounts of deals, who decides at each customer, who looks after what, the goal, and names of people. Look also for:
   - one person or company with two rows or two spellings;
   - a decision that a later document does not follow;
   - something in the living files that comes only from an old source without a date;
   - something an assistant said that was written as a fact of ours;
   - "unknown" in one place and the answer in another.
3. Do not call it a contradiction if both can be true: a price that changed on a date, two different products, a plan and what happened in the end.
4. Tell me how many you found. Then ask me about them one at a time, the ones that touch customers and money first:
   - what the two versions say, each with its file, its date and a literal quote;
   - which one you believe and why, in one line;
   - what changes if it is the other one.
   Wait for my answer. "I don't know" is an answer: write "to be confirmed", and add a row in crm/follow-ups.csv for whoever can find out.
5. After each answer, correct every place where the wrong version appears, tables included. Replace it, do not write the new one below. In decisions.md, note what each source said, which one is true, who said so and when. Leave archive/ alone.
6. Every ten questions, save with bash scripts/save.sh and ask me if I want to go on.

At the end: what was resolved, what is waiting, and which source was wrong most often, so that I trust it less.
```

## What a good result looks like

Between five and fifteen questions that you can answer in one line. Two of them make you say "wait, which one is it?", and those were worth the whole import.

## What usually goes wrong

- **It corrects without asking.** Between two old documents, the newest is probably right, and "probably" is for you to decide.
- **You answer in a hurry with what you wish were true.** If you have doubts, "I don't know" is better.
- **The discussion is really between two people.** Then it is a decision to take. Write what each one thinks and talk about it.
