---
name: table
description: Makes and fills tables that the company needs and the CRM does not have - machines, samples on loan, candidates, properties, anything with rows and columns - and shows them in the app as a table, a board or a calendar. Use it when somebody wants to keep a list of something, brings a spreadsheet or a Notion database that is not customers, asks for a board of anything that is not deals, or asks to add, change or look up rows in one of those tables.
---

# Tables of your own

A table is a CSV in `tables/`, with its columns described in `brain.json`. You write rows and people see them at once as a table, a board or a calendar. A row that names a company also appears on the page of that company, and `crm.py show` reads it.

## Is it a table of its own?

| It is | It goes |
|---|---|
| Customers, suppliers, people, deals, calls, messages | `crm/`, never here |
| One more thing about a company or a person | a field of your own, skill `settings` |
| Something with a day that somebody has to do | `crm/follow-ups.csv` |
| What we spend | `money/`, skill `expense` |
| Four rows that will never change | a table inside a page |
| Rows that grow or change state, all with the same columns | here |

Look at `python3 scripts/tables.py list` first. Perhaps it exists.

## A new one

Say the columns back before you make it, in one line, and ask only what you cannot deduce. Few columns: what nobody fills in is noise. Four or five are a good start, and one more can be added any day.

```bash
python3 scripts/tables.py new "Machines" --about "What we have in the workshop, and when it is looked at" \
  --column "Name" --column "State:choice:Works, To look at, Stopped" --column "Next check:date" \
  --column "Who:who" --column "Notes" --by-column "State"
```

- The first column is the name of each row.
- A state is a `choice`, with its values in the order in which things move. That is the board.
- A `date` makes the calendar. If somebody has to do something that day, it is a follow-up as well.
- `company` and `person` take the id or the name that is in the CRM. If they are not there, create them first.
- `--about` is for you and the next session: it says when to use this table.

## Rows

```bash
python3 scripts/tables.py add machines Name="Saw 2" State=Works "Next check=2027-04-02"
python3 scripts/tables.py set MA0003 State=Stopped
python3 scripts/tables.py show machines --where "State=To look at"
python3 scripts/tables.py fill machines < rows.csv
```

Every value is checked, and nothing is written when one is wrong. **From a spreadsheet**, `fill` reads a CSV whose first line has the names of the columns. Show the columns and the first three rows before you write, say how many rows there are, and count them again at the end. A file from outside stays outside of the repository.

Look before you add: `show` with a filter, or `grep -i "name" tables/machines.csv`.

## Change it

`column` adds one at the end and `option` one more value. Names, the order and hiding a column are changed in the app, in the "…" of the table, or by hand in `brain.json` **without touching the id** of a column: the id is what the file has. A column that is not wanted any more is hidden and not deleted.

To remove a table, ask first. Take it out of `brain.json`, and move the CSV to `archive/`.

## At the end

`python3 scripts/validate.py`, then `bash scripts/save.sh "what changed"`. Say how many rows went in and which ones did not, and why.

## Never

- Keep customers, suppliers or people here. Their row in the CRM is the one that everything else reads.
- Use an id twice, or change the `id` of a column.
- Say that a spreadsheet is in without counting the rows on both sides.
- Remove a table or a column with data without a yes.
