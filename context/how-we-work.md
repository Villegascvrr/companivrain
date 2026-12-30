---
title: How we work
updated: 2027-03-08
source: decisions.md, conversations in the Monday meetings
status: live
---

# How we work

## The week

- **Monday 09:30, the weekly.** Half an hour. Last week's bets, this week's three, what is stuck. The note goes in [meetings](../meetings/2027-03-15-carnicerias-manolo-weekly.md) the same day.
- **Every evening at 18:00** the messages go out, one to each restaurant that has a box the next day. If one is wrong, whoever sees it first writes it down, also when it is embarrassing.
- **Friday** Tom counts hooks, before anybody promises anything for the week after.

## Who decides what

| What | Who | Limit |
|---|---|---|
| Price and discounts | manolo | Never above 10%, and only for a year paid in advance |
| What comes off the hook | tom | Never before 35 days in the ageing book |
| What goes in the van, and in which order | bea | |
| Spending above 500 | manolo and tom together | |

Each restaurant has one owner, the one in the `owner` column of the [deals table](../crm/deals.csv). Only the owner writes to it. (W0002)

## Rules

- **Nothing goes out without one of us reading it.** Agents write drafts, and a person says yes to each one. A draft is logged as `draft` until it is sent. Settings, Claude Code, says who sends the emails.
- **A rib is promised once.** Before saying yes to an extra order, look at who the rib is for.
- **If it is not in the repository, it did not happen.** Calls go in the same day, with the odd phrase in the chef's own words.
- **Every date is a row** in [crm/follow-ups.csv](../crm/follow-ups.csv), with an owner.
- **What we did not find is also written down.** It saves the next search.
- **What we think and what they said go apart.** What we deduce carries "(inferred)". What we do not know says "unknown, ask" and a name.

## Languages

We write in theirs. French in Brittany, Galician or Spanish at home, English in Ireland and Portugal. French messages are read by Manolo before they leave. Tom's French is good enough for meat and bad for money.

## Hours

Kitchens work with the services. We ask which hour is quiet, between lunch and dinner, before we propose one (W0001). In Ireland, 17 March is a holiday.
