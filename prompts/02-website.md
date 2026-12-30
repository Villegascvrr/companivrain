---
title: Start from your website and what is public
updated: 2026-12-29
source: the skills collect and import of this repository
status: live
group: Start from nothing
---

# Start from your website and what is public

A first description of the company, taken from what you have already published, with everything that is out of date or contradicts itself marked for you to correct.

## What you need before

The address of your website. If you have them, the pages of the company on LinkedIn, app shops or a public register.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Write the first version of this brain from what is public about my company. Ask me for the address of our website and for any other public page of ours, and wait.

1. Read our own pages: home, product, prices, about, contact, blog, help, legal notice. Then search the web for other pages about us: press, registers, profiles, directories. Open only pages that anybody can see. No login, no paywall, no captcha.
2. Check that each page is about us and not about another company with a similar name. If you are not sure, leave it out and say so.
3. Show me a table before you write anything: what it says, the link, the date of the page if it has one, and the file of the brain where it would go. Cover what we sell and for whom, prices, team, customers named in public, claims with a number, places, dates of the company, and words we use.
4. In a second table, put what does not add up: two pages that say different things, promises we may no longer keep, people who may have left, prices that look old. Ask me about those one by one.
5. Stop there and wait for my yes.

Then write what I confirmed in context/company.md, context/customers.md, context/glossary.md, playbooks/brand.md and crm/, following CLAUDE.md. The source is the link and today's date. A customer named on our website is a company in the CRM. It is not an open deal unless I say so.

What a website says is what we wanted to say one day. Mark as "published, not confirmed" anything I did not confirm. Do not deduce prices, sizes or plans. If something is not public, write "unknown".

Save with bash scripts/save.sh and tell me which pages you could not open.
```

## What a good result looks like

Two or three correct pages in `context/`, and a list of things on your own website that you did not remember were still there.

## What usually goes wrong

- **The page is empty when a program reads it**, because it is drawn by scripts. The agent should say so. Copy the text and paste it.
- **It believes the marketing.** "Trusted by restaurants across Europe" is not a fact about your customers. Confirm the numbers.
