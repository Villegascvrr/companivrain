---
title: How we find companies
updated: {{today}}
source: first version, written on setup
status: live
---

# How we find companies

Who we look for is in `playbooks/market.json`. The skill `market` makes the first version of it, from three real companies.

## The first day, alone and with nothing paid

| Time | What | You have |
|---|---|---|
| 30 minutes | Three companies that would be perfect, and why each one. Skill `market` | From three to five conditions |
| 30 minutes | Your own contacts. The file that LinkedIn gives you, with the skill `network` | Who you know there already |
| 1 hour | One public list of your niche: an association, a fair, a register. Skill `collect` | From 50 to 200 names |
| 1 hour | Twenty of them, one by one, against the conditions. `python3 scripts/facts.py import`, then `python3 scripts/market.py next` | Twenty with a reason, or the news that the list is bad |
| 1 hour | Five messages by hand, with `first-contact` | The first answers, that week |

If of the twenty only two pass, the list is wrong or the conditions are, and you know it on the first day.

## Where to look, in this order

1. Somebody who goes to their door: a supplier, an installer, a carrier.
2. A customer who already pays. One name, and say who you want to meet.
3. A room where they are: a fair, an evening of the trade.
4. A list. It says that somebody exists, and never that they need you.

What each place gave is in `crm/sources.csv`, also when it gave nothing. `python3 scripts/market.py where` reads it.

## How to know that a list has everybody

Take two that were made by different people and count how many names repeat: `python3 scripts/market.py count a.csv b.csv`. Few repeat, and there are many more. Nearly all repeat, and you have the market.

## What makes this the week

Something that happened to them, with its date. Two or three kinds, each one with who acts, in how many days and the first sentence. They are in `signals`, in `playbooks/market.json`, and `python3 scripts/market.py signals` says which ones are late. A new person who decides, a job offer, something that went wrong: they order who comes first, and they prove nothing.

## With no data yet

Do not invent the total, the rate of answers or the size of the market. Write the twenty you have looked at, what each one lacks and what you did not find. After forty first messages there is something to count.

## What taught us something

| What we did | What it cost | What we do now |
|---|---|---|
