---
name: renewal
description: Prepares the renewal of a customer two months before their year ends, with what they got, what went wrong, what they think of the price and what we propose, and keeps the dates of care that nobody remembers. Use it when a contract, a year or a trial is about to end, or once a week to look at the dates. For how a customer is doing the rest of the year use accounts.
---

# Prepare a renewal

A renewal is decided months before the invoice, on the day something failed and somebody rang, or did not.

## 1. The dates, every week

For each customer that pays, and each active row in `money/subscriptions.csv`:

- when the year ends, or when it charges again;
- when the next maintenance or review is due, if what they bought needs one.

**Each date has to be a row in `crm/follow-ups.csv` with an owner.** Look for the ones that are only in a paragraph. Add them, with the file that proves the date. If two files give two dates, it is a question.

A renewal needs three rows: 60 days before, to prepare it. 30 days before, to talk. The day itself.

Our own subscriptions have two questions: has anybody used this in the last month, and who would notice if it stopped?

## 2. Sixty days before: how is it going?

One page, with sources:

| | Where to look |
|---|---|
| What they got, in their own numbers | Meetings, the log, what they wrote |
| What we said would happen, and what did | Our count, with the failures in it |
| What went wrong and **whether it is really closed** | The incidents. If they have asked twice, it is open |
| Who uses it, and who pays | They may be two people with two opinions |
| What they have said about the price | Their words. Also if a neighbour pays less |
| What changes in the new year | Price, conditions, what is included |
| What it was worth to them this year | The page of the skill `value`, with this year's figures from them in the place of the ones we assumed |

**If something is open, close it first.** Nobody renews in the middle of a problem, and a reminder of the invoice makes it worse.

## 3. What we propose

- The price of the page. If it goes up, they hear it now, from a person, with the reason. **Not on the invoice.**
- A different size, if they use less or more. Offering less to somebody who uses less is how you still have them next year.
- If they are going to leave, what would have to change. If it is not in our hands, help them to leave well.

The person who owns the customer decides, and talks to them. Prepare the conversation with `prepare`.

## 4. Thirty days before: the conversation

First how it has been, then the year, then the price. Write what they say in their words. "We will talk" is not a yes, and it is not a no: ask what it depends on, and put a day on it.

## 5. The day

- A yes: the invoice, with the date to pay. The next period is a deal of its own in the pipeline for customers, if there is one (`python3 scripts/settings.py pipeline list`), and the first deal stays won with its date. The three rows of the next renewal, today.
- A no: `python3 scripts/accounts.py left C0000 --why "<their words>" --on <the last day>` and the skill `win-loss`. It is a loss, and it hurts more than a lead that did not answer.
- Silence: ring. **Do not renew by silence**, even if a contract allows it.

Then the skill `save`.

## Never

- Send an invoice, change a price, or cancel a subscription. You prepare it and a person does it.
- Say that they are happy because they do not complain.
- Ask for a reference in the same message as the renewal.
