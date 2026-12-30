---
title: How we find companies
updated: 2027-03-16
source: crm/sources.csv, campaigns/2026-11-16-first-winter/README.md, campaigns/2027-03-08-spring-menus/README.md, context/lessons.md
status: live
---

# How we find companies

Who we look for is in `playbooks/market.json`, and `python3 scripts/market.py` shows it. This page is where they are.

## The order that has worked here

1. **Somebody who goes to their door.** The drivers with a cold van know who opens, who cooks and who pays. Four names, four conversations.
2. **A customer who already pays.** Ask for one name and not for "names". Say who you want to meet: `python3 scripts/market.py alike` gives the words.
3. **A room where they are.** One evening in Westport gave us three restaurants, and we are still talking to the three.
4. **A list**, when the first three are used up. A list says that somebody exists, and never that they need us.

`python3 scripts/market.py where rooms` says it for each segment, with the dead ends.

## The first day of a new company, alone and with nothing paid

| Time | What | You have |
|---|---|---|
| 30 minutes | Three companies that would be perfect, and why each one. Skill `market` | From three to five conditions |
| 30 minutes | Your own contacts. The file that LinkedIn gives you, with the skill `network` | Who you know there already |
| 1 hour | One public list of your niche: an association, a fair, a register. Skill `collect` | From 50 to 200 names |
| 1 hour | Twenty of them, one by one, against the conditions. `facts.py import` and then `market.py next` | Twenty with a reason, or the news that the list is bad |
| 1 hour | Five messages by hand, with `first-contact` | The first answers, that week |

Twenty with a reason are worth more than two hundred names. If of the twenty only two pass, the list is wrong or the conditions are, and you know it on the first day.

## How to know that a list has everybody

You never do from one list. Take two that were made by different people and count how many names repeat: `python3 scripts/market.py count a.csv b.csv`. Few repeat, and there are many more out there. Nearly all repeat, and you have the market.

We did it with Morbihan. The catalogue of the Lorient fair had 15 restaurants and the driver named 12. **One was in both.** So neither is the market, and nobody should say how many there are yet.

## What makes this the week

A signal is something that happened to them, with its date. Each one has an owner, a number of days to act and the first sentence, in `playbooks/market.json`. `python3 scripts/market.py signals` says which ones are late.

- The good ones are ours: a driver who saw a box go back, a cook who ate one next door. The ones that are sold reach everybody on the same day.
- **Two or three kinds, no more.** If nobody acts on one within its days, take it out.
- A job offer is a clue of what they lack. It is not a proof that they would buy.
- A lost customer comes back to the list only when something has changed since the no.

## What taught us something

| What we did | What it cost | What we do now |
|---|---|---|
| Looked in business registers by activity code | Two hours and nothing used. Bars and one person licences, and nothing says who has a grill | A register only counts and checks. It never chooses |
| Looked on social networks for "chuletón" | 45 minutes. People who cook at home, and recipes | We do not look there |
| Drove to Ballintra without asking about the van | Three hours each way. Niamh had told us in December that it gets there at one | The question goes before the trip |

## With no data yet

Do not invent the total, the rate of answers or the size of the market. Write the twenty you have looked at, what each one lacks and what you did not find. After forty first messages there is something to count.
