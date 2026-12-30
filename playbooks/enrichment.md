---
title: What we find out about a company, and how sure we are
updated: 2027-03-16
source: crm/facts.csv, playbooks/market.json, context/lessons.md
status: live
---

# What we find out about a company, and how sure we are

## Only what changes something

Each fact in `playbooks/market.json` says what it is for and for which tier. If nobody can say what we would do differently, we do not look for it. Today there are five: the nights without chuletón, how many people work there, the website, the email, and what each person does.

We have no field for income, year of foundation or number of followers. Nobody has ever decided anything here with them.

## Which source wins

They told us, or we saw it. Then what they publish. Then what somebody else says. Then a provider. Last, a guess. **A weaker one never replaces a stronger one.** Two that are as good and do not agree stay side by side, and a person settles it.

It happened with Carrow Grill. In December Maeve said three Saturdays, only in November. In March Orla, who goes there every week, counted a dozen in the whole winter. Perhaps both are right about different months. Until somebody asks her, that condition is pending, and the quote we are about to send rests on it.

## How long a fact is true

| Fact | Days | Why |
|---|---|---|
| Nights without it | 365 | It is of one winter |
| The van gets there before eleven | 365 | A route changes with the driver |
| Email | 365 | Cooks move |
| How many people, their job, the website | 730 | They change slowly |

After that it does not count until somebody looks again: `python3 scripts/facts.py stale`.

## Emails

- The one that they publish.
- By pattern, only from addresses of that company that we know are real, and marked as a guess. Nobody writes to it until a person says yes.
- We ask the DNS if a domain takes email. **We never ask a mail server if an address exists.**

## What taught us something

| What happened | What it was | What we do now |
|---|---|---|
| Bistrot de Kergoz said yes on the phone, and we wrote it down as sold | Three people and nobody behind. Nobody had asked how many worked there | How many people work there is a fact that we look for before a visit |
| "It is by the main road, the van must get there" | It got to Ballintra at ten past one | What is deduced is written as `inferred`, and never opens a condition |
| Hostellerie Keravalo was in the catalogue of the fair in December and in the list of the driver in March | We wrote to them twice, and the second time we did not know it | `facts.py import` compares the name, the other names and the website before it adds anything |

## If somebody asks us to forget them

The same day, with `python3 scripts/forget.py`. Their name goes from every table and page. Only the bare address stays in the list of who not to write to, because without it the next list would bring them back. The old versions of the files still have it, and Manolo decides about those.

## With no data yet

Fill three facts for ten companies by hand before you think of a tool. You will see which one is always missing, and that one is usually only answered by asking.
