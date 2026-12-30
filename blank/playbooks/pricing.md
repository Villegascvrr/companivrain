---
title: Prices and terms
updated: {{today}}
source: first version, written on setup
status: live
---

# Prices and terms

Unknown. Until this page is filled in, no quote goes out and no message says a price.

- The price, and what it includes.
- The discount: the highest one, in exchange for what, and who can give it.
- How long a quote is valid.
- When an invoice is due.
- How long delivery takes, and what it depends on.

## Before a price changes

A price is a decision, and it goes in `decisions.md` with what proves it. Four questions, and the script that has each answer:

| What to look at | Where |
|---|---|
| Is it the price? In how many of the lost ones did they say so, in their words | `python3 scripts/rivals.py`, skill `win-loss` |
| What is it worth to them, with their own numbers | `python3 scripts/value.py`, skill `value` |
| What is left for us after it | `python3 scripts/gtm.py numbers`, "Months to get it back" |
| What did we give, and for what | [negotiation.md](negotiation.md), "What we have given" |

Then for **every new customer, from a day**, and never to two neighbours at the same time. Who already pays keeps their price until their year ends. We go back if what we wrote down does not happen by its day.

What goes together in one price is decided in the same way. Something that three customers asked to buy alone is a reason to look. One is not.
