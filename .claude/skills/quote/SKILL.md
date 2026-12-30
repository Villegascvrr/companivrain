---
name: quote
description: Prepares a quote from the price page, with the sums, the conditions and the checks that stop us from promising what we cannot keep. Use it when somebody asks for a price, wants a quote, changes the size of an order, or asks for a discount.
---

# Prepare a quote

A quote is a promise with a number on it. You prepare it. Whoever decides prices in `context/how-we-work.md` approves it and sends it.

## 1. Before the sums

Read `playbooks/pricing.md`, the entries about prices in `decisions.md`, and `python3 scripts/crm.py show "<company>"`. If the price page is empty or older than a decision about prices, stop and say it. What the hook gives under `HOW THIS IS DONE HERE` is newer than your memory: how long a quote holds, who has to see it, what goes first.

Answer these with a quote or an id. What is missing goes to the person **before** the number:

| | Why it matters |
|---|---|
| What exactly they asked for, in their words | We quote what we remember, and it was another size |
| Who decides, and who else has to agree | A quote sent to somebody who cannot say yes waits in a drawer |
| When they need it | A date is a condition, and we may not be able to meet it |
| Fit, by `python3 scripts/market.py fit "<name>"` | A quote is the most expensive way of finding out that they do not fit |
| Whether another quote is open for them | Two prices alive for one customer is a problem that takes weeks to solve |
| What it is worth to them, in money | With a page of the skill `value`, the quote opens with **their** figure. Without one, no figure: "you will save" with a number of ours is the first thing that they will take apart |

## 2. The sums

- Only prices from the page. Quantity, price and total on each line, so that they can check it.
- Do the sum with a program and compare it with the table of the page, if there is one.
- What they pay on the first day, what they pay later and the total of the first year. With tax or without, said once.
- **A discount is a condition, not a kindness.** Apply only the ones on the page, with what they give in exchange. `playbooks/negotiation.md` says what we ask for each thing. What was given, and for what, goes to its table when the quote goes out. If they ask for more, do not calculate it. Give the person the rule, how to say it, and what it would cost: this order, and the next ones who will hear about it.

## 3. Can we keep it?

- **Delivery.** Look at the stock and the open quotes together, with the skill `buy`. If the other quotes also say yes, does the date still hold? If not, write the date that holds.
- Nothing that `decisions.md` says we do not do: guarantees, tests, exclusivity.
- Every "included" has a cost and somebody who does it.

## 4. Write it

One page, by `playbooks/brand.md`, in the language of the reader, in this order:

1. Until when it is valid. It goes first.
2. What they get, with their own words for the problem.
3. The table.
4. What they pay and when.
5. When they get it, and what that depends on.
6. What it does not do. In the same size as the rest.
7. The next step: one, with a day.

`python3 scripts/proof.py outside <file> --for <company id>` says which figures are not on the pages of what we may say, and where each one comes from. Then the agent `skeptic`, with the text and the files, and without your opinion. Correct what it proves.

## 5. Give it and note it

Deliver the quote and, apart, for the person who approves it: the checks that passed, **what you could not check**, and any condition that is new.

When they say that it went out, and only then:

- `python3 scripts/crm.py move D0000 "<the stage for a price that was sent>" --value <total> --next "..." --date <when we call> --move them`. It refuses if it lacks something that the stage needs, like who decides. Ask, do not fill it in;
- `python3 scripts/crm.py log` with the amount and the date it runs out;
- two rows in `crm/follow-ups.csv`: a call in the middle, and the day it runs out. Write "The quote for <customer> runs out", without "today", because people read the row on other days too;
- the skill `save`.

A second version replaces the first one. Tell the customer which one is alive.

## Never

- Say a price that is not on the page, or "around".
- Give a discount, or hint that there could be one.
- Send it, or write to the customer that it is on its way.
