---
title: Prompts to go from nothing to a brain that knows your company
updated: 2026-12-29
source: the prompts in this folder
status: live
---

# From nothing to a brain that knows your company

What your company knows is spread over chats, a drive, a CRM, a mailbox and two heads. These prompts bring it here, one place at a time. Copy one, paste it, answer.

**If you only want one, use [the guide](00-guide-me.md).** It asks what you have and takes you through the others in order.

## Before you start

- You need your own brain, in a **private** repository, opened with Claude Code. The page "Make yours" gives you an empty one. Do not fill the one of the example company.
- Leave exports and downloads **outside** the folder of the brain. Saving uploads everything that is inside.
- Every prompt stops and shows you what it is going to write. Read that part. It is where the mistakes are cheap.
- What you bring goes to the model you use, and everybody with access to the repository will see it. Leave out health, salaries, private life, and what you signed to keep secret.

## The path

You do not need all of them. Most companies need the interview, one or two sources, the check and the first week.

| | Prompt | Use it if |
|---|---|---|
| **Start from nothing** | [Let the agent guide you through all of it](00-guide-me.md) | You do not know where to start |
| | [Interview me about the company](01-interview.md) | Always. It is the quickest way to something useful |
| | [Start from your website and what is public](02-website.md) | You have a website |
| | [Make a list of where everything is](03-inventory.md) | You have things in more than two places |
| **Connect** | [Choose the tools that your agent needs, and set them up](04-choose-your-tools.md) | You do the same thing by hand every week |
| | [Connect your tools and check what each one can see](04-connect-your-tools.md) | Your files, mail or CRM are online |
| **From other AI tools** | [Ask ChatGPT for everything it remembers about you](05-chatgpt-memory.md) | You have used ChatGPT for work |
| | [Bring in your ChatGPT conversations](06-chatgpt-history.md) | The good part is in the conversations. Ask for the export today |
| | [Ask Claude for its memory and a project's knowledge](07-claude-memory.md) | You have a project in claude.ai |
| | [Bring in your Claude conversations and projects](08-claude-history.md) | You have several, or old ones |
| **From where your files are** | [Explain your product from its code](09-code.md) | You make software |
| | [Bring in Google Drive, OneDrive, Dropbox or a folder](10-drive-and-folders.md) | You have documents |
| | [Bring in Notion, Confluence or Coda](11-notion-and-wikis.md) | You have a wiki |
| **From your customers** | [Bring in your CRM or your customer spreadsheet](12-crm-or-spreadsheet.md) | You have a list of customers. Do it before the mail |
| | [Find who we talk to and what we promised, in mail and calendar](13-mail-and-calendar.md) | You sell or agree things by mail |
| | [Bring in recordings, transcripts, WhatsApp and Slack](14-calls-and-chats.md) | What matters was said and not written |
| **Check it** | [Find what two sources say differently](15-contradictions.md) | You have brought more than one source |
| | [Test it with ten questions you know the answer to](16-is-it-good.md) | Always, when you think that you have finished |
| **The first week** | [Day 1. Start your day from the brain](17-day-1-start-from-it.md) | Always. An unused brain gets old in two weeks |
| | [Day 2. Tell it about a call as soon as you hang up](18-day-2-tell-it-about-a-call.md) | |
| | [Day 3. Correct one message, once and for all](19-day-3-correct-a-message.md) | |
| | [Day 4. Ask it something you had already decided](20-day-4-question-a-decision.md) | |
| | [Day 5. Close the week and choose what stays automatic](21-day-5-close-the-week.md) | |

## What takes days, so ask for it today

| Export | How long it can take | How long the link lasts |
|---|---|---|
| ChatGPT | Up to 7 days | 24 hours |
| Claude | Not stated. It comes by email | 24 hours, and it may work only once |
| Notion, the whole workspace | Up to 30 hours | 7 days |
| HubSpot | Not stated. It comes by email | 30 days |

From the help pages of each product, opened on 2026-12-29. Menus change. If a name is not where we say, look for one like it.

## If you change a prompt

Each file has the same parts, and the prompt is the only block of code in it. `python3 web/tools/prompts.py` checks them and copies them to the public page.
