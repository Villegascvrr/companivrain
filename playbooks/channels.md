---
title: The ways to reach a customer, and which ones are ours
updated: 2027-03-15
source: crm/sources.csv, crm/events.csv, money/expenses.csv, campaigns/, decisions.md
status: live
---

# The ways to reach a customer

The plan of the quarter chooses two ([plan.md](plan.md)). This page says what each one is like, so that the choice is not a matter of taste. What each has given us is counted: `python3 scripts/sources.py results`, and `python3 scripts/works.py` for the first contact.

| Channel | It fits when | What it costs | What we count | The first two weeks |
|---|---|---|---|---|
| **People who know them** | You have three customers who are well, or somebody who visits them every week | A favour that has to be returned | Names given, talks, deals | Ask the ones that `python3 scripts/accounts.py ask` says. Write whom you want to meet, by name |
| **Visits and fairs** | It has to be seen, or they are close to each other | Days, travel. The dearest one for each talk | Talks with whoever decides, and the cost of each deal | Choose one. Five meetings fixed before you go. Skill `event` |
| **Cold email** | There are hundreds like them, and you can say why each one | Little money. An hour for every ten good ones, and the name of your domain | Arrived, answered, interested | Forty, one kind of company, one question. Skill `campaign` |
| **Cold calls** | The phone is on their website and somebody picks up | Whole mornings. It tires | Talks with whoever decides, and the reason of each no | Two mornings, one list, the first minute written. [calling.md](calling.md) |
| **LinkedIn, by hand** | Whoever decides is there and writes. A chef is not | Half an hour a day of the founder. No tool that clicks for you, it can close the account | Accepted, answered, talks | Ten people a day that you would like to know. No sale in the first message |
| **Partners** | Somebody sells something else to the same people | A share, or work for them | Deals that they brought and that paid | Three talks. Who would gain something from it without being paid? [partners.md](partners.md) |
| **What the founder writes** | They read, and they decide slowly | Two hours a week, for months before anything | Who says that they read it, when they arrive | Eight questions that customers have asked. Answer one a week, with their words |
| **Groups where they already talk** | There is one, and you know something that helps | Patience. One advert and you are out | Questions answered, people who then wrote to you | Read two weeks. Answer three questions with no link |
| **They write first** | Always. It is the cheapest | To answer the same day | Days until the first answer | [inbound.md](inbound.md) |

## What we have learned

| When | What we saw | What we do now |
|---|---|---|
| 2027-03 | Two of the four who pay came through a customer or a driver, and neither cost a trip to find them | We ask for names before we look for lists |
| 2027-03 | The fair in Lorient cost 1,132 and brought six companies. Four are still open and nobody has bought | We go again only with five meetings fixed, and we write each talk down in two days |
| 2026-11 | Registers, booking pages and social networks: four searches and no restaurant | Nobody goes back there. [sources](../crm/sources.csv) |

## How a channel is chosen, and how it is left

1. Say what one customer from there would cost, in money and in mornings.
2. The cheapest try that could show it is wrong. Two weeks, and a number.
3. It stays if it gives more for each morning than the worst of the two that you have. If not, it waits and the row says why.
