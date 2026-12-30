---
title: Interview me about the company
updated: 2026-12-29
source: the files that scripts/start.py leaves, and the skill state
status: live
group: Start from nothing
---

# Interview me about the company

A brain with the basics in it, made only from what you say: what you sell, who works there, the goal, the customers, what you decided and why.

## What you need before

Nothing. It works best if you dictate the answers and do not try to write them well.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Interview me to fill this brain.

Before the first question, read CLAUDE.md, STATE.md, goals.md, decisions.md, everything in context/ and the tables in crm/. Do not ask what is already written there. Tell me who you think I am. If you do not know, that is the first question.

How to ask
- One question at a time, and wait for the answer. Short questions that I can answer by talking.
- If an answer is vague, ask once for a real case, with a name, a number or a date. Then go on.
- If I do not know, write "unknown" and what would settle it. Do not fill it in for me.
- "Skip" means the next question. "Enough" means go to the end.

What to ask about, in this order
1. What we sell, who buys it, and what they did before they had us.
2. Who works here and what each one looks after. What we do not do, even when somebody asks.
3. The goal: one number, one date, and where we are today.
4. Our customers and open conversations, one by one: who the person is, what they want, when we last spoke, whose move it is, the next date, who decides.
5. Who we lost or turned down, and why.
6. What we have decided and why. Ask about prices first, because that is what gets forgotten.
7. What we have promised to somebody, and by when.
8. What went wrong and cost us something.
9. The words that only we use.

After each of the nine, show me in a few lines what you would write and in which file, and wait for my yes or my correction. Then write it, following CLAUDE.md, with the source "conversation with" my name and today's date. Every date is a row in crm/follow-ups.csv with an owner. Save with bash scripts/save.sh before you go on.

At the end, rebuild STATE.md with the skill state, save, and give me two lists:
- what is still unknown, the most important first;
- which document, export or person would answer each one.
```

## What a good result looks like

You recognise your company in `STATE.md`, on one page. Each open customer has a next step and a date. There are several "unknown", and you agree that you do not know them.

## What usually goes wrong

- **Long, polite answers with no facts.** "We work with several restaurants" is of no use. "Carrow Grill, Maeve, six chuletones a week, she is waiting for a quote" is.
- **You stop at the third subject.** What was said is saved after each one, so paste the prompt again another day. It reads what is there and goes on.
- **Only one person answers.** The other founder should do it too, on another day. Where the two disagree is the most useful part.
