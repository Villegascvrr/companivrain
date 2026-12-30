---
title: Make a list of where everything is
updated: 2026-12-29
source: the skill start-here of this repository
status: live
group: Start from nothing
---

# Make a list of where everything is

One table with every place where your company keeps something, what is in each, and the order to bring it in. Nothing is copied yet.

## What you need before

Ten quiet minutes, and your list of open tabs and apps in front of you.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Help me make an inventory of where our company keeps what it knows. Do not import, connect, download or open anything yet. This is only a list.

Ask me one question at a time. Go through these, and let me say "nothing there":
- other AI tools: ChatGPT, Claude, Gemini, Copilot. Their projects, their memory, their custom instructions;
- files: Google Drive, OneDrive, Dropbox, a folder on a computer;
- wikis and notes: Notion, Confluence, Coda, Obsidian, a notebook on paper;
- customers: a CRM, a spreadsheet, the contacts of a phone;
- conversations: email, calendar, WhatsApp, Slack or Teams, recordings and transcripts of meetings;
- product: code repositories, a list of issues, designs;
- money: invoices, contracts, bank, subscriptions;
- people: what is only in somebody's head, and whose.

For each place that exists, find out: what is in it that would be useful to the whole company, who can get in, how recent it is, and whether anything there must stay out (health, family, salaries, things we signed to keep secret).

Then give me one table: place, what is worth bringing, what stays out, how it gets in (connector, export, folder, pasting, interview), who has to do something, and how old it is.

Below it, propose an order. Put first what answers the questions we ask every week, and what is newest. Put last what is big and old. Say which exports I should ask for today because they can take days to arrive. Say which places you would leave out, and why.

Wait for my yes. Then write the table in notes/start-here.md, with the standard header and one more column, "state": to do, asked for, here, done or left out. Things for a person to do with a date are rows in crm/follow-ups.csv. Save with bash scripts/save.sh, and tell me which prompt of the folder prompts/ comes next.
```

## What a good result looks like

Between five and twelve rows. At least two marked "left out", with the reason. A clear first one. For a butcher that sells to restaurants it could be the spreadsheet of weekly orders, then the mail of whoever sells, and last a Claude project that nobody has opened since the summer.

## What usually goes wrong

- **Everything looks important.** Ask of each place: when did I last need something from here? If nobody remembers, it goes last.
- **The best source is a person.** Then the import is an interview, with that person and not with you.
