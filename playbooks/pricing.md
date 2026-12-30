---
title: Prices and terms
updated: 2027-02-22
source: decisions.md (2026-10-12, 2026-10-19, 2027-02-08, 2027-02-22)
status: live
---

# Prices and terms

**35 for each chuletón, in a weekly order.** A chuletón is a rib steak on the bone of about 1.2 kilos, aged for five weeks at least, for two people. In euros, without VAT, with the box and the transport. The same for every restaurant in every country.

| Chuletones a week | A week | First invoice, 13 weeks | First year | First year, paid in advance (10% off) |
|---|---|---|---|---|
| 2 | 70 | 910 | 3,640 | 3,276 |
| 3 | 105 | 1,365 | 5,460 | 4,914 |
| 4 | 140 | 1,820 | 7,280 | 6,552 |
| 5 | 175 | 2,275 | 9,100 | 8,190 |
| 6 | 210 | 2,730 | 10,920 | 9,828 |
| 8 | 280 | 3,640 | 14,560 | 13,104 |
| 10 | 350 | 4,550 | 18,200 | 16,380 |

## Discounts

**10% at most, and only when the whole first year is paid in advance.** It does not depend on size, on being first in a town, or on how nice they are. The reason is in [decisions.md](../decisions.md), 2027-02-08. (W0003)

If somebody asks for more, say it like this: "It is 10% if you pay the year in advance, and it is the same for everybody. Your neighbours have the same price as you."

One restaurant has 25%, from January, before the rule. If somebody brings it up, we do not deny it. "We did it once, we should not have, and we have not done it again."

## Tasting

Two chuletones a week, eight weeks, 200. The 200 comes off the first invoice. If they say no, we keep the 200 and they keep what they ate.

## Terms

- A quote is valid for 21 days and says so in the first line. (W0005)
- Without the advance payment: the first quarter on the first invoice, 13 weeks, and then every quarter.
- Invoices are due in 14 days.
- The first box is five weeks after the yes, if the ribs are there. Look at the [stock](../notes/2027-03-10-stock-and-lead-times.md) before writing a date.
- An extra order costs the same, 35 each. We say yes only to what is on a hook and promised to nobody.
- What arrives bad or late, we do not charge. What was left on the grill too long, we talk about.
- Renewal is every twelve months, at the price of that day.

## Before a price changes

A price is a decision, and it goes in [decisions.md](../decisions.md) with what proves it. Four questions, and the script that has each answer:

| What to look at | Where |
|---|---|
| Is it the price? In how many of the lost ones did they say so, in their words | `python3 scripts/rivals.py`, skill `win-loss` |
| What is it worth to them, with their own numbers | `python3 scripts/value.py`, skill `value` |
| What is left for us after it | `python3 scripts/gtm.py numbers`, "Months to get it back" |
| What did we give, and for what | [negotiation.md](negotiation.md), "What we have given" |

Then for **every new customer, from a day**, and never to two neighbours at the same time. Who already pays keeps their price until their year ends. We go back if what we wrote down does not happen by its day.

What goes together in one price is decided in the same way. Something that three customers asked to buy alone is a reason to look. One is not.

## Coops

A coop that introduces a member gets 50 for each chuletón a week, once. We tell the restaurant.
