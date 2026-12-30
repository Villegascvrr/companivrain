---
title: What it is worth to Maison Kerbrat, in money
updated: 2027-03-16
source: meetings/2027-02-18-maison-kerbrat-visit.md, meetings/2026-10-15-maison-kerbrat-first-meeting.md, notes/2027-03-01-extra-orders.md, crm/interactions.csv I0116
status: live
company: C0002
deal: D0002
price_first_year: 4,160
price_next_years: 4,160
---

# What it is worth to Maison Kerbrat, in money

For Manolo, before he answers Yann's question about the price of ten a week. Yann asked for less money. This says what the money is compared with. **It does not go to Yann as it is.** What he gets is at the end.

Ten a week are 18,200 a year, and he would have bought meat from somebody anyway. So what we compare is **what he pays more than today**: about 8 euros for each chuletón, if his butcher asks 27 (inferred, nobody has told us). By 520 a year, 4,160.

## Assumptions

| Key | What it is | Careful | Likely | Best | Unit | Where it comes from |
|---|---|---|---|---|---|---|
| `week_lost` | Takings that went somewhere else in one week without chuletón | 3,700 | 7,400 | 7,400 | euros | theirs, bookings of January 2026 ([visit](../meetings/2027-02-18-maison-kerbrat-visit.md)). Careful is half, because some of those tables would not have come |
| `bad_weeks` | Weeks without it in one winter, for each restaurant | 1 | 2 | 3 | weeks | assumed. We never asked him how many nights |
| `restaurants` | Restaurants that run out on different weeks | 1 | 2 | 2 | restaurants | theirs, "Two restaurants", "each has its own butcher" ([first coffee](../meetings/2026-10-15-maison-kerbrat-first-meeting.md)) |
| `share` | What part of the takings comes from one restaurant | 50% | 50% | 50% | of the takings | assumed. He asks for five in each |
| `arrives` | Big weekends when our box is complete and on time | 60% | 80% | 90% | of the orders | measured, 9 of 11 at our paying restaurants ([count](2027-03-01-extra-orders.md)). Eleven is few, so careful is much lower |
| `left` | What is left to him of those takings, after paying for the food | 20% | 30% | 50% | of the takings | assumed. The cooks are paid the same with the table full or empty |

## Levers

| What changes | The sum | Kind |
|---|---|---|
| Tables that stay because there is chuletón on the board | `week_lost * bad_weeks * restaurants * share * arrives * left` | cash |

What is left out, because there is no figure: December. 60% of his year is sold in that month, so one bad week then is worth several of these. And the regulars who find another place and do not come back.

## What to do with it

1. **Do not lower the price.** The rule is 10% for the year in advance and nothing for the size ([pricing.md](../playbooks/pricing.md)). With it, the first year is 16,380. We did not mention it on 18 February.
2. **Do not tell him that it pays for itself.** With what we know, it is close and it is not proved. He will do this sum better than us, and he has the folder.
3. Ask him the two figures, in the same email in French as the answer about the price:

> "How many nights did you have no chuletón last winter, in each restaurant? And what did those tables have instead?"

4. When he answers, change the table, run the script and send him the table with **his** figures. Before 24 March, the day the quote runs out.

## Result

Worked out by `scripts/value.py` on 2027-03-16. Do not write here: change the tables above and run it again.

| What changes for them, each year | Careful | Likely | Best | Kind | Rests on |
|---|---|---|---|---|---|
| Tables that stay because there is chuletón on the board | 222 | 3,552 | 9,990 | cash | assumed: bad_weeks, share, left |
| **Total, EUR** | **222** | **3,552** | **9,990** | | |

They pay 4,160 the first year and 4,160 each year after.

**With these figures it does not pay for itself.** Do not send a quote with this next to it. Is there something they told us that is not here?

- **What it depends on most:** What is left to him of those takings, after paying for the food (`left`). From careful to best it moves the total by 3,552.
- **It pays the first year from** 35% of the takings, with everything else at likely.
- **Rests on something nobody has said:** 3,552 of 3,552.
- **Ask them first:** What is left to him of those takings, after paying for the food (`left`). It is the assumption of ours that weighs most.
