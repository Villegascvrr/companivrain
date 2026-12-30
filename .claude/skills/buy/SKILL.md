---
name: buy
description: Compares what we have and what is on its way with everything we have promised or could have to deliver, says what to order, how much and by which day, and warns about promises that cannot be kept. Use it before giving a delivery date, once a week, when a deal is about to close, or when a supplier changes a date.
---

# Buy against the deals

The parts take weeks and the yes takes a minute. This does the sum before somebody says "no problem".

## 1. What there is

The last count of the shelf, with its date and who counted. **If it is older than ten days, ask for a new one** and do not go on with the old one. Then what is on its way: what, how many, from whom, ordered on, arrives on, and whether the supplier confirmed that date or we worked it out.

Do not count twice what is already promised to somebody.

## 2. What we need

From `crm/deals.csv`, `crm/follow-ups.csv` and the notes. Three groups, and they are not mixed:

| | What goes in | It is counted |
|---|---|---|
| **Owed** | Agreed, paid, or a repair that is waiting | Whole |
| **Likely** | Quotes and trials that end, each one with its size | One by one: with this one, without this one |
| **Possible** | The rest | Not counted. Named |

Do not multiply by a probability. Nobody can deliver 40% of a machine. Say "with this order we are nine short, without it we are not".

## 3. The sum

For each part: there is, arrives and when, owed, likely, what is left. Then:

- **the part that runs out first**, because it decides for all the others;
- **the last day to order** so that the dates in the open quotes still hold: the delivery date, less the weeks of the supplier, less the days of assembly and testing;
- which promise breaks if we order nothing, and to whom.

Look also at what no shelf shows: a test that has to finish before anything can go out, one person who does all the assembly, a supplier who closes in August.

## 4. What to propose

Two options at most, each one with its cost, what it covers and what happens if we are wrong:

- order now, and have money on the shelf if they say no;
- wait until a day, and lose weeks if they say yes before.

Compare it with the cash, `python3 scripts/money.py`, and with who can approve that amount in `context/how-we-work.md`. If the supplier has a minimum, say what is left over and for how long.

If a date that a customer already has cannot be met, **that goes first**. Its owner tells them today.

## 5. After the yes

A person orders. Then:

- one row in `crm/follow-ups.csv` with the day it arrives, `waiting`, and another a week before to confirm it with the supplier;
- the payment, as a row with its amount if part of it is paid on delivery, and the expense when it is paid, with the skill `expense`;
- the note of the stock, with what is on its way;
- the skill `save`.

When it arrives, count it and write the difference.

## Suppliers

Each one is a company in the CRM, with what we buy, their minimum, their weeks and **the weeks they really took** the last times. If there is only one who can make a part, write it as a risk, with what we have looked at to replace it, also when it was nothing.

## Never

- Place an order, accept a quote or promise a payment.
- Give a customer a date worked out with a supplier's best week.
- Round up "to be safe" without saying what the safety costs.
