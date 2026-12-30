---
title: How we decide who is worth a visit
updated: 2027-03-16
source: playbooks/market.json, decisions.md, the 24 deals since October 2026
status: live
---

# How we decide who is worth a visit

A visit costs a day and between 150 and 400 euros. The skill `qualify` and the agent `qualifier` work from this page. Who we have already said no to is in [customers.md](../context/customers.md).

## The conditions and the tiers

They are in `playbooks/market.json`, where a script reads them. In the app, Companies, Who we sell to. `python3 scripts/market.py` shows them, and `python3 scripts/market.py fit "Drumlahan"` goes through them for one company, with what proves each answer.

- They are gates and not points. A lovely restaurant where the van arrives at one scores four out of five, and we cannot sell it anything.
- **What nobody has asked is pending.** "The van must get there, it is by the main road" is pending. So is "he looks like the owner".
- With all of them open, a visit within two weeks. With one pending, **one question** and not a visit. With one closed, we keep it with what would change it.
- They change with the skill `market`, and each change says why and who moves.

The tier is the column `fit` in the companies table.

**Coops and partners have no tier.** They do not buy. They are worth what they bring, so we count the restaurants that came through them.

## Which A goes first

Only among those that are already A. No total, look at them in this order:

1. They wrote to us, or somebody they trust told them about it.
2. A bad weekend in the last month.
3. We will be in that place anyway.
4. The size of the order. It goes last because the big ones have taken us more time and have paid us nothing.

## What we got wrong

| Who | What we thought | What it was | What changed here |
|---|---|---|---|
| Bistrot de Kergoz (C0017) | A yes on the phone, down as sold | Three people and nobody behind. He sold the bistrot | The condition about who is behind |
| Ballintra (C0019) | Excellent visit | The van gets there at ten past one. They had told us in December | The van is asked before the trip |
| Mirador Norte (C0018) | Thirty dining rooms | Their own ageing room. They wanted a guarantee and not a butcher | Size goes last |
| Vilhena (C0008) | Two bad weekends a year, so a C | Both in his best week. He paid | One case. Ask what the nights cost, and not only how many. The script still names him as a customer that the profile would refuse |

## Under discussion

Drumlahan is A and the one who decides is at the market when the box arrives. Perhaps there is one more condition, "somebody opens the door at half past ten". One case so far. We decide after 19 March.
