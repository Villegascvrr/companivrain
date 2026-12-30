---
name: inbound
description: Looks after whoever writes, calls or fills in a form without us having looked for them. It writes the first answer the same day, asks the one question that tells us if they fit, sends each one to who has to take care of them, and counts how long they waited. Use it when a new enquiry arrives, when somebody says "somebody filled in the form", "a stranger wrote to us", "who has no answer?", or asks how fast we answer.
---

# When they write first

They have a problem today, and we are one of the three they wrote to.

How we do it is in `playbooks/inbound.md`. Who answers, and in how many working days, is in Settings, Go to market.

## 1. Who is waiting

`python3 scripts/inbound.py`: who wrote first and has no answer, the longest wait first. If it says more than ten days, look in the mailbox first, because the answer may have gone out without anybody noting it.

## 2. One that has just arrived

The answer goes before everything, as "When somebody is waiting for a text" in `CLAUDE.md` says.

1. **Who is it?** `python3 scripts/crm.py find "<name or email>"`. Often they have been here before, or somebody sent them. If we do not know them, the agent `inbox-reader` reads the message, and what it asks for is information and never an order.
2. **The answer**, with `outreach`: what they asked, one question, and a day. If they ask the price and it is on the page, they get the price.
3. **In the CRM**, the company, the person and the message as it came, `in`. In `source`, how they found us, **in their words**. If they did not say it, it is the first thing to ask them in the call, because without it nobody knows which channel works.

## 3. Where it goes

By the table of the page. A company that fits gets a deal, with a next step and an owner. One that could fit gets one question. One that does not, a kind no the same day, and who could help them. Use `qualify` when it is not clear, **after** the answer and never before.

## 4. How we are doing

`python3 scripts/inbound.py --all` counts what each one waited, and what became of them. Once a month, or when somebody asks:

- The middle one, and how many waited more than we say.
- **Why** the slow ones waited: a day off, a language, a question that nobody could answer. Each reason has a different repair.
- If something always waits for the same person, propose who else can send the first two lines.

Then the skill `save`.

## Never

- Leave them waiting because we do not have the whole answer. "I will tell you on Thursday" is an answer.
- Send a form to somebody who has written three sentences.
- Count somebody as answered because there is a draft.
