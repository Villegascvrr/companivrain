---
name: partners
description: Looks after the people who bring us customers (introducers, installers, resellers, customers who recommend us). It counts who brought whom and what became of it, agrees what each one gets and may say, finds who else could do it, and makes sure that nobody goes unpaid or without thanks. Use it when somebody says "who could introduce us?", "what do we pay for a referral?", "let's find partners or a distributor", when somebody offers to recommend us, or when a customer that somebody brought pays for the first time.
---

# The people who bring customers

In most small companies the best customers come through somebody, and nobody knows exactly who, what they were promised, or whether anybody thanked them. That is what this keeps.

The page is `playbooks/partners.md`.

## 1. Count what there is

- `python3 scripts/sources.py introduced`: who brought each company, how many answered, how many pay and how much.
- `python3 scripts/sources.py partners`: who is missing on the page, and what we owe.

It reads the column `source` of `crm/companies.csv`. If a company came through somebody and it does not say so, correct the row now, with the id of whoever brought it.

Do not send a list of partners to look for until this is done. Usually the best one is already there and has never been asked.

## 2. Who would be good

Write the three questions for each candidate, with what proves each answer:

1. **Do they already speak every month with the people we sell to?** For another reason, and with trust.
2. **What do they gain, apart from the fee?** Their own work goes better, they look good, they have something new to tell. If the answer is only money, they will stop in a month.
3. **What do they lose if we do it badly?** That is why they will be careful, and why we have to be.

Sort them out from the ones who are really something else: a customer who says a good word needs thanks, a supplier is a purchase, and whoever wants to resell with their own price needs a contract (skill `contract`) and a decision.

An authority, or anybody who has to be neutral, never gets anything.

To look for new ones, the skill `prospect`, and its place goes in the ledger with `sources.py add`.

## 3. Agree it, in five lines

Before the first introduction. In writing, even if it is a message:

- what they do, and what they do not;
- what they get, for what, and **on which day it is paid**;
- what they may say about us, copied from `playbooks/claims.md`, and what they may not;
- whether the customer is told that there is a fee. The answer is yes;
- how either of them stops it.

**Stop and ask** the person who decides prices before you offer any fee, exclusivity or a territory. It goes in `decisions.md`. The message is written by the skill `outreach`, and a person sends it.

## 4. Make it easy for them

One thing that they can forward: three sentences in the words of the customer, with no brochure. What happens afterwards, and when they will hear from us.

When somebody makes an introduction:

- **answer them that day**, with what we will do;
- the company goes into the CRM with `source` = who brought it and its id;
- a follow-up to tell them how it went, also if it went badly. Nobody makes a second introduction into silence.

## 5. When it pays

One row in "Owed" with the deal, who, what (money or thanks), by which day. **Thanks also count as owed.** A follow-up for whoever does it. When it is done, the day goes in the last column, and an expense goes in with the skill `expense`.

`sources.py partners` ends in 1 while something is owed.

## 6. Tell it

Who brought what, what we owe, and one proposal: who to ask next, for which customer, and what they gain. Then the skill `save`.

## Never

- Use somebody's name in a message because they gave us another name. Ask, each time.
- Pay for a name without the customer knowing.
- Promise a fee in a chat because it is a good moment.
- Tell one partner what another one gets.
