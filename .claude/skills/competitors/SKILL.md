---
name: competitors
description: Keeps one page with what a customer could use instead of us, starting with doing nothing. Each fact has its source and the day it was checked, a script counts who has really named each rival and what happened with those deals, and for each one there are two true sentences to say. Use it when somebody asks who we compete with, "what do we say if they mention X?", "how are we different from X?", when a customer names another product, or every three months.
---

# What they can use instead of us

A comparison where we win every row was written by us, and the customer knows it. This page is for the person who is going to hear the name of a rival tomorrow and has to say something that is true.

It lives in `context/competitors.md`. There is one page. If somebody makes a comparison for a deck, it comes from here.

## 1. Who really is one

`python3 scripts/rivals.py`

It counts the companies that have named each one, in the log, in the meetings and in the reasons of lost deals, and what became of those deals.

- **Doing nothing is a rival**, and in small companies it is nearly always the first. A spreadsheet, a cousin and "we have always done it like this" have their row.
- Doing it themselves is another.
- One that nobody has named to us stays at the end. We found it, they did not.
- The order of the page is the order in which we lose to them.

When a customer names one, write it that same day in the log with the name, `python3 scripts/crm.py log`. The count lives on that.

## 2. What we know, and how

One fact for each row. "How we know it" is one of three words:

| | Means | It needs |
|---|---|---|
| `seen` | It is on their page, their price list, their documents | The link |
| `told` | A customer or somebody who uses it said it | The company or the id of the log |
| `deduced` | We think so | Why, in the same row |

- Look for it with the agent `researcher`, one for each rival, with one question. Never "tell me everything about X".
- **What they say of themselves is what they say of themselves.** "The leader in" is not a fact.
- A price has its day, its country and what it includes. If it is not published, "not published" is the fact.
- What they do better than us goes in its own section. If it is empty, nobody has looked, and the customer will.
- What you look for and do not find goes in "What we do not know", with who could tell us and a follow-up.

`python3 scripts/rivals.py check` says what has no source, no date, or is older than 90 days. **What is old is looked at again before it is used, or it is not used.**

## 3. Two sentences

For each one, what we say when they name it. It passes this test: **could we say it with somebody from that company at the table?**

- The first gives them what they do well. It is what makes the second one be believed.
- The second says one difference, of the kind the customer can check.
- If the other one is better for this customer, that is the sentence. They will find out anyway.

`python3 scripts/proof.py outside context/competitors.md` for our own figures. When a sentence has been used with a customer, how it went belongs in `playbooks/objections.md`, and not here.

## 4. When it changes something

- A rival that has appeared in three deals in three months, or in two that we lost: write it in `decisions.md` as a **proposal**, with what we would do.
- A rival that disappears or changes its price: a line to whoever has open deals where it was named. `python3 scripts/rivals.py about "<name>"` gives them.
- Then `updated` in the header, and the skill `save`.

## Every three months

`check`, look again at what is old, and read "When they name one" aloud. If the same row has been unknown for three months, take it out or go and ask.

## Never

- Pretend to be a customer to get their prices or their demo.
- Write what an employee or a customer of theirs told us in confidence.
- Say something against them outside. In a small trade it arrives the same day.
