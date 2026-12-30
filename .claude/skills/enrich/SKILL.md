---
name: enrich
description: Finds what is missing about the companies and people that matter, from the free sources first, and writes each fact with where it comes from, its day and how sure it is. It finds emails without inventing them, brings a list into the CRM without repeats, settles two sources that disagree, and renews what is old. Use it when somebody says "complete these companies", "find their emails", "who else works there?", "is this still true?", "add this list", before a campaign, or when market.py says that something is missing.
---

# Find what is missing

A fact without its source is a rumour. Each one goes to `crm/facts.csv` with who says it, the day and how sure we are, and the CRM keeps showing the best one.

## 1. What is worth finding

`python3 scripts/facts.py plan`, with `--tier A` or `--segment rooms`. It gives what is missing where it matters, with the first place to look. **Nothing else is looked for.** The list of facts is short on purpose: each one says what it is for in `playbooks/market.json`, and one that nobody uses is not filled. Why each one, and the mistakes behind the order: `playbooks/enrichment.md`.

## 2. In this order, and stop when you have it

1. **Our own notes.** `crm.py show`. Half of what is "missing" was said in a call.
2. Their website, with the skill `scrape`. For emails, `python3 scripts/tools/scrape.py emails`.
3. Somebody who goes there: a driver, a customer of the same town. Ask in one line.
4. A public register: `python3 scripts/tools/providers.py register fr|gb|lei|vat "<name>"`.
5. Ask them. For most of the conditions this is the only place that works, and one question is enough.
6. A paid provider, only if this company has switched one on. `providers.py budget` says what is left this month. The credits are in `playbooks/limits.json`, and only a person gives more: `providers.py` asks for their yes and spends nothing until then.

## 3. Write it

`python3 scripts/facts.py add C0014 nights 17 --sure told --source I0055 --by <who> --quote "17 last winter"`

| `sure` | When |
|---|---|
| `told` | They said it to one of us |
| `seen` | One of us saw it |
| `published` | It is on their page or in a register |
| `reported` | Somebody else said it |
| `provider` | A database that sells data |
| `pattern`, `inferred` | A guess. It is written so that nobody makes it twice, and it proves nothing |

**What you did not find is written too**: `facts.py nothing C0021 website --source search --by agent`. That is how the next batch starts where this one stopped, and not at the beginning.

## 4. When two sources disagree

`facts.py conflicts`. You do not choose. Say both, with their days, and what would settle it: usually one question to the company. Until then that condition is pending. A person settles it: `facts.py settle K0012 --by <who> --why "..."`. The other row stays and stops counting.

## 5. Emails

1. Published by them. That is the good one.
2. `facts.py email P0049`: the pattern of other addresses of that company **that we know are real**. With none, there is no guess. It asks the public DNS if that domain takes email, so it goes out to the internet.
3. A provider.

A guess never goes into the cell of the CRM, and a campaign stops at it until a person says yes with `facts.py accept`. `facts.py domains` asks the public DNS if a domain takes email. No server is asked if an address exists: that annoys them, it is not always true, and it can put our own domain on a black list.

## 6. A list

`python3 scripts/facts.py import list.csv --source "Restaurant fair, 2027-03-10" --sure published --by <who>`. First it says what it would do with each row: new, one that we have, one to look at, or never. Show that. Then `--write`, fifty rows at a time. Running it again goes on where it stopped.

## 7. Finish

`python3 scripts/market.py fit`, because new facts move tiers. Then `python3 scripts/validate.py` and the skill `save`. Say how many were found, where, how many are not anywhere, and which places gave nothing.

**If somebody asks us to forget them**, the same day: `python3 scripts/forget.py P0044` says what it would change, and with `--by <who> --write` it does it. No list can bring them back.

## Never

- Overwrite what they told us with what a website says.
- Fill a field because it is empty.
- Look for the private life of anybody. Their work, and what they published so that people contact them.
- Open LinkedIn, or go around a login or a captcha.
