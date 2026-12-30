---
name: win-loss
description: Looks back at a deal that has just been won or lost, asks the customer, finds what we would do differently and takes it to the file where it will be used. Use it when a deal moves to won or lost, when a trial ends, or when somebody asks why we lost.
---

# Learn from a deal that is closed

We explain what we win by our work and what we lose by the price. Both are usually something else. This takes half an hour, within two weeks, while people remember.

## 1. Put it in order

From `python3 scripts/crm.py show "<company>"` and the meetings, one line for each contact: date, who moved, what changed. Then look for:

- the longest silence, and whose turn it was;
- the first time that the real reason appears. It is usually long before the end, and nobody underlined it;
- what we believed that turned out to be false, and since when we could have known.

## 2. Ask them

One question, by the channel they prefer, written with `outreach` and sent by a person. Not a survey, and not an attempt to get them back.

- Won: "What nearly made you say no?"
- Lost: "What would have had to be different?"

If they do not answer, write that. The reason is then ours, and it carries "(inferred)".

`lost_reason` in the CRM gets **their** words, with the size of it: "Price. His neighbour paid 25% less" says something, and "price" does not.

## 3. What we would do differently

Three lines at most:

| | |
|---|---|
| We would do again | One thing, with the moment in which it worked |
| We would not do again | One thing, with what it cost |
| We could have known before | What, and which question would have found it |

Somebody who was not in the deal reads it: the agent `skeptic`, with the log and without your conclusion. The usual finding is that the reason we wrote was the last one they gave and not the first.

## 4. Where it goes

A conclusion that stays in its own note is not used again.

| If it is about | It goes to |
|---|---|
| Who we should talk to | `playbooks/qualification.md`, in "What we got wrong". If the profile should have said it, the skill `market` |
| Something they said against it | `playbooks/objections.md`, with whether the answer worked |
| How or when we wrote | `playbooks/outreach.md`, with the skill `correct` |
| Why they bought, in their words | `playbooks/growth.md`, and the skill `position` when three say the same |
| Price or conditions | A proposal in `decisions.md`. A person decides |
| A mistake that cost something | `context/lessons.md` |
| What we promised to win it | The skill `onboard`, today |

**One case is a story.** Write the count next to it: "2 of 3 lost deals had nobody behind the owner". Propose a rule when it has happened three times, or when once was very expensive.

## 5. Close it well

- Won: the skill `onboard`.
- Lost: is there a date on which it could change? One row in `crm/follow-ups.csv`, with what would be different then. If there is none, no row.
- `context/customers.md`, if it teaches who we do not sell to.
- `STATE.md`, and the skill `save`.

## Never

- Write that we lost by the price if they did not say so.
- Look for who is to blame. Look for the question we did not ask.
- Use the question to reopen the sale.
