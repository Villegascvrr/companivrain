---
title: What it is worth to Kestrel Tubes
updated: 2027-01-20
source: conversation with Ana, 2027-01-20
status: live
company: C0002
price_first_year: 3,600
price_next_years: 3,600
---

# What it is worth to Kestrel Tubes

## Assumptions

| Key | What it is | Careful | Likely | Best | Unit | Where it comes from |
|---|---|---|---|---|---|---|
| `hours` | Hours a week that Leo spends on the list | 2 | 2 | 2 | hours | theirs, "two hours every Friday" ([meeting](../meetings/2027-01-12-kestrel-tubes.md)) |
| `hour_cost` | What an hour of Leo costs | 18 | 22 | 25 | euros | assumed, nobody asked |
| `saved` | Part of those hours that goes away | 40% | 70% | 90% | of the hours | assumed |

## Levers

| What changes | The sum | Kind |
|---|---|---|
| Fridays | `hours * 46 * hour_cost * saved` | time |

## Result

Worked out by `scripts/value.py` on 2027-01-20.

It does not pay for itself.
