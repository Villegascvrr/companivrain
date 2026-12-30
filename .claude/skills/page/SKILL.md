---
name: page
description: Makes a page from a template, puts pictures and files in it, renames it, moves it or archives it without breaking a link, and turns its boxes into follow-ups with an owner and a day. Use it when somebody wants a new document or note, "a page like the one of last time", a template, a picture or a PDF kept with a page, a page renamed, moved, put in order or taken out of the way, or asks what is left without a tick.
---

# Pages

A page is a Markdown file. What you write is what people read and edit in the app, and the other way round. Everything that the app does with a page, `scripts/pages.py` does too.

## Which place

| It is | Skill or place |
|---|---|
| What was said in a meeting, or its preparation | skills `meeting` and `prepare` |
| Rows with the same columns: machines, samples, candidates | skill `table` |
| How something is done from now on | skill `correct` |
| Something to do, with a day | a row in `crm/follow-ups.csv` |
| The rest: a plan, a problem, a proposal, what was found out | a page. Go on |

Look first if there is one already: `grep -ril "words" notes playbooks context`. Two pages about the same thing are worse than none.

## A new one

```bash
python3 scripts/pages.py templates
python3 scripts/pages.py new "Plan for this customer" --template account-plan --company C0004 --by ana
python3 scripts/pages.py new "Prices of last year" --folder notes/prices --by ana
```

It prints the path. Then fill it in with what we know, and leave "pending" where we do not know, with what it would take to find out. Never leave a sentence of the template that nobody has answered as if it were true.

**A template of your own** is a page in `templates/`, with `about` in its header for the one line that people read when they choose. `{{title}}`, `{{date}}`, `{{author}}`, `{{company}}` and `{{company_id}}` are filled in by themselves. If somebody makes the same page for the third time, propose it.

## What makes it readable for both

- One idea in each section, `##` for its title. The first lines say what the page is for.
- Name companies and people as they are in the CRM, once with the id: `Name (C0004)`. That is what puts the page on their page.
- Link with the path from this page: `[Prices](../playbooks/pricing.md)`.
- A warning: a quote that starts with `> [!WARNING]`, and `NOTE`, `TIP`, `IMPORTANT` or `CAUTION`. Something long that few people need: `<details><summary>Title</summary>`, an empty line, the text, an empty line and `</details>`.

## Pictures and files

```bash
python3 scripts/pages.py put photo.jpg notes/2027-03-01-a-page.md
```

It checks that the file is what it says, keeps it in `files/` and gives the line to paste. Write in the brackets **what the picture shows**: the next session reads the words and not the picture.

## Boxes

`- [ ] Call the lab` is a box, and people tick it while they read. A box has no day and nobody sees it from outside. If it has both an owner and a day, make it a follow-up. They stay tied: when one is done, so is the other.

```bash
python3 scripts/pages.py boxes                                  # everything without a tick, and who has it
python3 scripts/pages.py follow notes/2027-03-01-a-page.md "Call the lab" --who tom --due 2027-04-02
python3 scripts/pages.py tick notes/2027-03-01-a-page.md "Call the lab"
```

## Rename, move and take away

```bash
python3 scripts/pages.py rename notes/2027-03-01-old-name.md "The new title"
python3 scripts/pages.py move notes/2027-03-01-a-page.md playbooks
python3 scripts/pages.py archive notes/2027-03-01-a-page.md
```

The script corrects the links of every page that goes there, the comments and the views, and says how many. Nothing is deleted: `archive` keeps it, `restore` brings it back. Some pages are read by the skills by their name, and those stay. It says which and why.

To put a folder in order, show the list first, from where to where, and wait for a yes. Then move them one by one.

## At the end

`python3 scripts/validate.py`, then `bash scripts/save.sh "what changed"`. Say in one line which page it is and what is left as pending.

## Never

- Rename, move or delete a page with `mv`, `git mv` or `rm`: what pointed to it breaks.
- Tick a box that nobody said is done, and that you did not do.
- Put something private in `files/`: papers of a person, keys, or a photo of somebody who has not said yes.
- Leave a sentence of a template as if it were true.
