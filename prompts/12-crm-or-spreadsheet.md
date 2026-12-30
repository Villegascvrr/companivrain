---
title: Bring in your CRM or your customer spreadsheet
updated: 2026-12-29
source: help pages of HubSpot, Pipedrive and Attio, opened on 2026-12-29, and scripts/crm.py
status: live
group: From your customers
---

# Bring in your CRM or your customer spreadsheet

Your companies, people and open deals in the tables of the brain, without repeats, after you have seen the numbers and ten rows of each.

## What you need before

A CSV or Excel file, with **companies, people and deals** in separate files if your CRM keeps them apart.

- HubSpot: open the list, look for the view settings, then **Export**. The link comes by email and lasts 30 days. You need permission to export.
- Pipedrive: **Tools and apps**, **Export data**. Notes and activities are exported separately, so ask for them too.
- Attio: **Import / Export** at the top of the view. Only the columns you see are exported, and the data that Attio added by itself comes out empty.
- A spreadsheet: save it as it is, and do not clean it first.

Leave the files outside the folder of the brain. A connected CRM also works for a few dozen records. For hundreds, a file is safer, because you can count it.

## Where to paste it

In Claude Code, opened on the folder of your brain, on the computer where the file is.

## The prompt

```text
Bring my customers into the tables of this brain. Ask me where the file or files are if I have not said it, or which connected CRM to read. Follow the skill import. Never write in the CRM or in the original file.

1. Look without writing. For each file: how many rows, which columns, how many cells are empty in each, and three rows as an example. Read crm/companies.csv, crm/people.csv, crm/deals.csv, crm/interactions.csv and the pipelines and stages in brain.json (python3 scripts/settings.py stage list).
2. Propose the map as a table: my column, the column of the brain, and what changes on the way. Then:
   - columns with no place: which ones we would miss, and where to put them (notes, or a new column at the end). The rest stay out, and you name them;
   - my pipelines and stages against the ones in brain.json. If ours do not describe how I sell, propose other stages, each with what the buyer did to get there, and wait for my yes, because that changes how the brain works. If I had renewals, partners or investors in the same list, say which deals go to a pipeline of their own;
   - who is the owner of each deal, as an id of brain.json. If somebody no longer works here, ask me;
   - dates that can be read in two ways, like 03/04, amounts with commas, and other currencies: ask, do not choose.
3. Look for repeats, inside the file and against the brain. The same web or mail domain, the same name without accents, "Ltd" or "S.L.". Two companies that are only similar are a question for me. Several people with the same first name are not the same person.
4. Do a dry run, writing nothing in this repository. Tell me: companies, people and deals in the file, new, already here, repeated, left out and why. The numbers have to add up to the total of the file. Show me ten rows of each table as they would be, with the strangest ones among them.
5. Stop and wait for my yes. If I ask for less, propose this: open deals, customers who pay, and anybody we spoke to in the last year.
6. Write with a short program kept outside this repository, which uses add_row from scripts/common.py for each new row, so that ids are right and no existing row changes. Companies first, then people, then deals. In "source" of each company, the name of the file and the date of the export, and its old id in "notes". Leave empty what is empty. Never invent an address or a phone.
7. From notes and activities, bring only the last contact with each company, with its real date, and what is promised. Promises with a date are rows in crm/follow-ups.csv.
8. Check: count the rows again against the dry run, then python3 scripts/validate.py and python3 scripts/crm.py check and funnel. Compare the total of the open deals with the one in my CRM. If something does not add up, tell me before you save. Then save with bash scripts/save.sh.

At the end, tell me which open deals have no next step or no date. Those are my work for this week.
```

## What a good result looks like

The dry run says something like "214 companies: 171 new, 3 already here, 28 repeated, 12 without a name". After writing, the count is the same. The value of the open deals matches your CRM.

## What usually goes wrong

- **People who asked you not to write to them.** If your CRM marks them, that mark has to come too. Tell the agent which column it is.
- **Two places to write the same thing.** Decide the day from which the brain is the one that counts, and stop writing in the other.
- **Bringing 4,000 contacts from an old list.** Nobody looks at them, and the good ones get lost among them.
- **An id or a phone that lost its zeros** because the file was opened in a spreadsheet first. Use the file as it was exported.

Checked on 2026-12-29 at [HubSpot](https://knowledge.hubspot.com/import-and-export/export-records), [Pipedrive](https://support.pipedrive.com/en/article/exporting-data-from-pipedrive) and [Attio](https://attio.com/help/reference/imports-exports/exporting-lists-and-views.md).
