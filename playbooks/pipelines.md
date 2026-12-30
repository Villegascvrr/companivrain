---
title: Pipelines, and when a deal moves
updated: 2027-03-15
source: brain.json, decisions.md, meetings/2027-03-15-carnicerias-manolo-weekly.md
status: live
---

# Pipelines, and when a deal moves

## The rule

**A deal moves because of what the buyer did.** We sent a price: that is our work, and the deal stays where it is. They asked for the price and said when they will answer: now it is in Proposal. So each stage carries two lines in `brain.json`: what it means, and what they did to get there. If nobody can point to the message, the call or the visit where they did it, the deal has not moved yet.

`python3 scripts/settings.py stage list` prints the stages with both lines and with the data that each one needs. `crm.py` refuses a move without that data, and says what is missing.

## One pipeline, or another one

A new pipeline is worth it when the steps are different, or when a win means something else. A renewal has no discovery. A partner who is active has not paid anything. The same steps with another country, person or product is a column or a view, and it stays in the same pipeline.

| Usual | For | A win is |
|---|---|---|
| New business | Those who have never bought | A new customer |
| Expansion | Customers who can renew or buy more | The next period paid |
| Partners | Who sells for us or brings customers | Their first customer has paid. They are not a customer |

More to start from, with `python3 scripts/settings.py pipeline add --from <one>`: software, self_serve, services, marketplace, hardware, distributors, fundraising.

Numbers are read one pipeline at a time. Conversion and money are never added up across them, because a coop that signs terms and a customer who pays are two different things.

A renewal or a second order is a new deal in Expansion. The deal that was won stays won, with its date and its value, and the history is not rewritten.

When a customer goes, two things are written: that deal moves to Churned with the reason, and `python3 scripts/accounts.py left C0005 --why "..."` says the day, so that nobody counts them as a customer after it. A no to a bigger order is not somebody who goes.

## A good stage

- **It says something that happened.** "Interested" is an opinion, and two people will put the same deal in two places.
- **They did it.** "Proposal sent" is about us. "They asked for the price" is about them.
- **It asks for few things**, and only what is needed to go on from there.
- **There are as few as you can tell apart.** If two stages always change on the same day, they are one.
- **Each way of ending is a stage**, and a lost deal says why.

## What each word means here

- **Demo** is a tasting in their kitchen, or on the grill that they choose, with whoever decides at the table.
- **Pilot** is a trial order: two a week for eight weeks, for 200. In our notes it is often called "the tasting", because that is the word we use with the restaurants.
- **Negotiation** is a yes that has not been paid. In November we counted one of those as sold, and he never paid ([decisions.md](../decisions.md)).
- **Not every restaurant goes through all of them.** Kilmorran went from a visit to paying in nine days, without a trial order. A stage that did not happen is skipped, and nobody fills it in.
- **The coops are partners.** They do not buy. They let us in, and what counts is the first member who pays ([partners.md](partners.md)).

## The chance of winning

A stage can carry a chance, and it is empty until a person here writes one, because a percentage that comes with the program does not come from our sales. With a few dozen deals it is an opinion with decimals, and the screen says that it is yours. What did happen, stage by stage, is in `python3 scripts/crm.py funnel` and in Numbers.

## Why these names

They are the usual ones, so that a new person, an investor or another tool understands them without asking. What is behind each name is our choice:

- Each stage has a condition, and the condition is something that the buyer did.
- A stage asks for its data before a deal can enter.
- New business, renewals, expansion, partners and investors go apart, because their steps are different. If the steps are the same, one pipeline is enough.
- Before a pipeline is removed, its deals move to another one.

The two lines under each stage are written for this brain. Change them for the words that you use.
