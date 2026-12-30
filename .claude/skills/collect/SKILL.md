---
name: collect
description: Gets lists of companies from public pages (exhibitors of a fair, members of an association, a directory) and brings the good ones to the CRM, checked for repeats and with a reason for each. It says which tool to use first and what must never be forced. Use it when somebody asks to find companies, to get a list from a website, to look for the contact address of companies that have none, or to read a whole site.
---

# Collect companies from public pages

A list of names is not worth much. What is worth something is a list without repeats, that says why each company is there and where it came from.

## 1. Has it been done?

`python3 scripts/sources.py find "<name of the place>"` before you open it. It looks in the ledger (`crm/sources.csv`) and in the notes, also at the places that gave nothing. If it failed a month ago, it will fail today.

`python3 scripts/market.py`, and `market.py where <segment>` for the places that gave good ones and the dead ends. If you do not know what makes a company fit, you will collect the wrong ones very fast. On the first day of a new company, `playbooks/prospecting.md` has the order.

## 2. Which tool first

Start at the top and go down only when the one above does not work.

| Need | Use |
|---|---|
| To know if a source exists | A web search |
| To read one open page | `python3 scripts/tools/scrape.py page`, from the skill `scrape` |
| A list with pages (`?page=2`) | `scrape.py list`, one page first. Without the tool, a short script with the standard library |
| The list is not in the text | Look in the source of the page. The data is often there, in one block, or in the form that returns everything when the search is empty |
| It only appears after scripts run | A normal browser |
| A paid tool for contacts or scraping | Only if a person says yes, with the cost |
| Login, captcha, paywall | Nobody. See the next section |

**Try it with one page and ten rows before you run it whole.** Look at them by eye: accents, empty names, columns that moved.

## 3. What is never forced

- **No login, no members' area, no paywall, no captcha, no protection against robots.** Do not look for a way around, and do not disguise the program as a person.
- **Read `robots.txt` and obey it**, also when it only forbids AI agents. If it asks for a delay between requests, use it. If there is none, leave a few seconds.
- Read the terms of the site when the list is its product. A directory that sells its data is not a public list.
- **Company data only.** Published addresses of companies are fine. A person's name and role, only if they were published so that people contact them, with the source and the date, and we remove them the day they ask. The law about this changes by country, so check the one that applies.

If a source needs any of this, write "no list without forcing it" and go on to the next. That is a result.

## 4. From page to table

1. Keep the raw list in `notes/YYYY-MM-DD-<source>.csv`, with these columns if they exist: name, country, website, email, phone, what they do, address of the page.
2. Next to it, `notes/YYYY-MM-DD-<source>.md` with the standard header: link, day, how many the site says it has, how many you got. **If the two numbers differ, find out why** before you go on.
3. Remove repeats: pagination that starts again, several offices of one company, the same name with and without "Ltd".

## 5. Compare with the CRM

For each one, `python3 scripts/crm.py find "<name>"`, and again with the domain of its website.

| You find | Do |
|---|---|
| Same name, same domain | It exists. Complete what is missing, and do not add it |
| Same domain, another country | Perhaps a branch. Ask, or add it with the id of the other one in `notes` |
| Similar name, another domain | Two companies, probably. Look at both pages |
| It exists, and the notes say no | Leave it out. That no still counts |

## 6. A reason for each one

Open the company's own page. The list only says that they paid for a stand.

Write **one sentence with why it could be a customer**, with the fact and its link, and then `fit` as in the skill `prospect`. The reason names a condition of the profile: "A charcoal grill and eleven people, according to its page". "Interesting company" is not a reason.

- No fact, no `A`. It stays at `B` with what is pending.
- If the page does not open or says little, write that. Do not fill it with what companies like that usually do.
- Doubtful ones go to a separate list, for a person to look at.

The agent `list-builder` does this work, one agent for each source, and leaves the file for you to look at.

If the list is long, do twenty by hand first and show them. The person will correct your idea of a good company, and that is cheaper at twenty than at four hundred.

## 7. Add them

Show the result before adding more than twenty: how many collected, how many already there, how many out and why, how many you would add. **Then wait for a yes.**

- `python3 scripts/facts.py import <list.csv> --source "<list, date>" --sure published --by <who>` says what it would do with each row, and with `--write` it does it. It finds repeats, and it leaves out who asked us not to write or to be forgotten.
- **No email address made up here.** If it is not published, `facts.py nothing <person> email --source website --by agent`. The skill `enrich` is for the rest.
- No deal until somebody decides to talk to them.

Then `python3 scripts/crm.py check`, `python3 scripts/validate.py` and the skill `save`.

## 8. Judge the source

One row in the ledger, with `python3 scripts/sources.py add`, and `--segment` if it is a place for one: what we looked for, how many it had, how many were good, how long it took and whether it is worth repeating. **A source with nothing gets its row too**, with `--found 0`. Put in `--match` the words that the new companies have in `source`, and later `sources.py results` says how many of them answered and how many pay.

## Never

- Write to anybody. Having an address is not permission to use it.
- Force a page because it is "only once".
- Fill the CRM with rows nobody has looked at. Afterwards nobody trusts the rest.
