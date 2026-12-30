---
name: value
description: Works out in money what our product is worth to one customer, line by line, with every assumption in sight and where it comes from, and says which one to ask about first. A script does the sums. Use it when somebody asks "what is this worth to them?", "how do we justify the price?", "do they save more than they pay?" or "what is the return?", before a quote of some size, or when a customer says it is expensive and nobody knows compared with what.
---

# What it is worth to them

"It is expensive" means that they compared the price with nothing. This gives them something to compare it with. It is not a table to convince anybody: **if it does not pay, this is where we find out**, before they do.

It is for one customer at a time. A general figure for the website goes in `playbooks/claims.md`, with real customers behind.

## 1. What they said

`python3 scripts/crm.py show "<company>"`, and read their meetings whole. You are looking for quantities in their mouth: days, orders, people, invoices, hours, a customer who left. Write each one with its file.

If there is not one figure of theirs, **stop here**. Give the person the one question that would bring it, and when to ask it. A page made only of our guesses is a story about their business told by somebody who does not work there.

## 2. What changes for them

Three or four lines at most. Start with the ones that are really theirs and not with the ones that flatter the product.

| Kind | What it is | Examples |
|---|---|---|
| `cash` | Money that comes in or does not go out. An invoice would show it | An order delivered, a fine avoided, something they stop paying for |
| `time` | Hours of somebody who will do another thing | Two hours a week less of a spreadsheet. It is money only if somebody really does another thing |
| `risk` | Something bad that becomes less likely | A customer who leaves. It counts apart, always |

The kinds are never added in silence. The page gives the total and, under it, only the cash.

## 3. The page

`notes/YYYY-MM-DD-value-<company>.md`, with the standard header plus `company`, `deal`, `price_first_year` and `price_next_years`. The price comes from the quote or from `playbooks/pricing.md`.

```
## Assumptions

| Key | What it is | Careful | Likely | Best | Unit | Where it comes from |
|---|---|---|---|---|---|---|
| `hours_week` | Hours a week on this today | 4 | 6 | 8 | hours | theirs, "most of Friday morning" (I0031) |
| `hour_cost` | What an hour of that person costs | 20 | 25 | 30 | euros | assumed, the usual for the trade |

## Levers

| What changes | The sum | Kind |
|---|---|---|
| Fridays free | `hours_week * 46 * hour_cost` | time |
```

- `theirs`, `measured` or `assumed`, and then where. What they did not deny when we said it is `assumed`.
- **Careful is what you would accept if the one asking were their accountant.** It is not the likely one with 10% less.
- What we have measured with few customers gets a careful figure that is much lower. Say how few.
- Do not count the same money twice. The order that goes out and the customer who stays are often one thing.
- Under the tables, what is left out because there is no figure. It is honest, and it is also the next question.

## 4. The sum

`python3 scripts/value.py <page> --write`

The script does it, and refuses if something does not hold: a key with no source, a likely that is not between the other two, a line that uses something that is not in the table. It writes the result in the page: the three totals, whether it pays the first year, **which assumption it depends on most, from what value it pays, and how much of it rests on something nobody has said**.

To try something, `--set closed_weeks=4`. The page does not change.

Read what it says before you write anything else:

- **It does not pay, not even with the likely figures.** Do not make the figures prettier. Tell the person: it is a different size of order, a different customer, or a figure that is missing.
- **It pays only with the best ones.** Nobody says "it pays for itself". You ask first.
- **More than half rests on `assumed`.** It does not go to the customer. The question goes.

## 5. With them

The best use is to fill it in together. They change our numbers for theirs, and then the result is theirs.

- Give them one table with their figures, in their language, and the sum in sight. Not the careful, likely and best.
- Before it goes out: `python3 scripts/proof.py outside <file> --for <id>`, and `judge` if it goes to somebody who was not in the conversation.
- `quote` puts one line of it above the price, only with figures that are `theirs`.

## 6. Leave it noted

- The question, in the follow-up that is open for them, with its day.
- When they answer, the table changes, `assumed` becomes `theirs` and the script runs again.
- A year later, `renewal` opens this page and compares it with what happened. That is the only proof that these pages are any good.
- The skill `save`.

## Never

- Change an assumption to reach a result. If you change one, write why, and run it again.
- Show a customer the figure of another one.
- Use "studies say" as a source. It is `assumed`, with a link.
