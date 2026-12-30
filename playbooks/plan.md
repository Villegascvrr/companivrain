---
title: The plan of the quarter
updated: 2027-03-15
source: goals.md, meetings/2027-03-15-carnicerias-manolo-weekly.md, decisions.md, python3 scripts/gtm.py goal
status: live
beachhead: type=restaurant; fit=A
---

# The plan of the quarter

One page. The goal is in [goals.md](../goals.md) and the arithmetic comes from `python3 scripts/gtm.py goal`. What is here is what we chose, and what we chose to leave.

## Who goes first

**Restaurants of 4 to 25 people with a good grill, that ran out ten nights last winter, and where the owner answers.** The skill `qualify` tells them apart, by what each one has told us and not by what we hope. Coops, caterers and groups wait. When three restaurants in one town pay, the fourth asks its neighbour and not us. That is why a small group goes first and not everybody at once.

Five of the 14 open deals are in this group. In seven more an answer is missing or in doubt, and asking for it comes before opening anything new.

## What we offer them

A tasting of eight weeks for 200, which comes off the first invoice. It is small enough for an owner to say yes at the table. The terms are in [pricing.md](pricing.md).

## The channels

Two at a time. What each one is like is in [channels.md](channels.md).

| Channel | This quarter | Why | What it has to give |
|---|---|---|---|
| Names from people who know them | Yes | Two of the four who pay came like this | One name from each customer who is well |
| Visits and fairs | Yes | Nobody has bought before putting a rib in their hands | The grill fair in Montalvo, 21 April |
| Emails to people who do not know us | Only the campaign that is out | In the winter, two interested out of thirty-six. The spring ones are too recent to count | Its result, before we start another |
| Calls to people who do not know us | Waits | Manolo has two free mornings, and the quotes take both | We look again in May |
| Writing in public | Waits | It gives nothing before the summer | We look again in July |

## The bets

What proves each bet right is something that a script can count: `python3 scripts/gtm.py bets`.

| Bet | Starts | Right if | Stop if | By | Owner |
|---|---|---|---|---|---|
| The quotes that are out come before anything new | 2027-03-01 | `reached won >= 3` | `lost >= 3` | 2027-04-30 | manolo |
| After a tasting, a restaurant in Brittany pays for a year as one in Galicia does | 2027-02-01 | `reached won country=France >= 2` | `lost country=France >= 2` | 2027-05-15 | tom |
| Whoever drives a cold van knows who runs out | 2026-12-01 | `reached qualified source=Drivers with a cold van >= 2` | Orla or Ronan ask us to stop | 2027-02-28 | manolo |
| After the holidays, restaurants in Brittany have time for a first talk | 2027-01-04 | `opened country=France >= 3` | Nothing, it cost two mornings | 2027-03-12 | manolo |

**The drivers were right**, so in April we ask Ronan for two more names. **January was wrong**: one of the three we needed. The two that moved were people we had met in October, so the time of the year was not what mattered (inferred).

## What we are not doing

- A contract with a group. It takes a year and it would take our thirty hooks.
- A lower price to go faster. We did it once, and it cost us the neighbour ([decisions.md](../decisions.md), 2027-02-08).
- A third channel, until one of the two gives a customer a month.

## When we look

Every week, the bets, in the review of the week. On the day of each bet, right or wrong, and what we do because of it. The whole page, when a quarter begins.
