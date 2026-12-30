---
name: plan
description: Makes and keeps the go-to-market plan of the quarter on one page (who goes first, the offer, two channels, bets that say what would prove them wrong and when we stop), and goes back from the goal to the deals, talks and messages it takes with our own rates. Use it when a quarter begins, when somebody asks "can we reach the goal?", "what is our plan?", "which channel should we try?", "how many deals do we need?" or "is it time to hire somebody to sell?", and when a bet reaches its day.
---

# The plan of the quarter

A plan is what we are not going to do. If everything is on the page, there is no plan.

`playbooks/plan.md` keeps it, and `playbooks/channels.md` what each way to reach a customer is like. You propose, and whoever decides says yes.

## 1. Can we get there?

`python3 scripts/gtm.py goal` counts back from the goal with our rates. Say it in this order, in four sentences: how many are missing, how many deals that is **with its range**, how many are open now, and the last day on which a new deal can still count.

- "Too few to trust" goes in the same sentence as the number. Do not round it into a certainty.
- No goal, or no date: that is the first question, and nothing else goes on until it is answered.
- If it does not get there, there are four ways out: more deals, better ones, sooner, or another goal. Say what each one would take. Do not choose.

`python3 scripts/gtm.py` says which steps are missing. A hole in the middle is worth more than another channel.

## 2. Who goes first

One group, small enough for one customer to ask another. From the customers we have: `python3 scripts/works.py --count won`, `context/customers.md`, and why they bought, in `playbooks/growth.md`. The group goes in the header of the plan as `beachhead`, and `gtm.py bets` says how much of the work is really there. If less than half is, either the group is wrong or the week is. Ask which.

## 3. Two channels

Read `playbooks/channels.md`, `python3 scripts/sources.py results` and `python3 scripts/gtm.py numbers`. For each candidate: does it fit these people, what would one customer from there cost in money and in mornings, and what is the cheapest try that could show it is wrong. Two go on, and the others wait with the reason written down.

## 4. The bets

Four at most. Each one is a sentence that can be false, with the day it starts, the day it is decided, an owner, and two rules that a script can count:

`opened country=France >= 3` · `reached won type=restaurant >= 2` · `lost >= 3` · `spent category=travel >= 1500`

The filters are `country`, `type`, `source`, `channel`, `fit`, `owner` and `category`. `fit` is the tier that the evidence gives today, the one of `market.py fit`. Run `python3 scripts/gtm.py bets` when you finish: what it cannot count, it says.

**The rules are written before it starts, and are not touched afterwards.** On its day it is right or it is wrong. One line says what we do because of it, and the next bet can begin.

## 5. Is it time for somebody else to sell?

The four questions are in `playbooks/team.md`. Answer each one with a fact of the CRM, not with a feeling. If one is a no, say which one, and what would make it a yes.

## 6. Finish

Read the page aloud. If it takes more than two minutes, something has to go. Then the skill `save`. From here on, the skill `week` looks at it every week by itself.

## Never

- Use the rates of other companies as if they were ours. If we have none, say how many talks it would take to have one.
- Change what would prove a bet right after seeing how it goes.
- Leave a channel "a bit". It is on, or it waits.
