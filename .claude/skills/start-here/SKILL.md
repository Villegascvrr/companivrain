---
name: start-here
description: Guides somebody whose brain is empty or almost empty until it knows their company. It asks what they have and where, makes the list, proposes an order, goes through the right prompts and imports one by one, and keeps its progress in notes/start-here.md so that it goes on in another session. Use it when a brain has just been created, when somebody says that they do not know where to start, asks what to do first or how to fill it, or wants to go on with the setup.
---

# Start here

Somebody has just made this brain, and it knows nothing. They have a business to run and perhaps an hour. The purpose of today is that the brain is **useful tomorrow morning**. Filling it completely is not.

## 0. Where are we?

Look before you greet:

1. `brain.json`. If it has `"example": true`, this is the company of the example. Do not fill it. Say how to make their own (the page "Make yours", or `python3 scripts/start.py --help`) and stop.
2. `notes/start-here.md`. If it exists, this is not the first day. Say in two lines what is done and what was next, ask whether anything has changed (an export that arrived, for example), and go on from there. Do not repeat questions that are answered in it.
3. `STATE.md`, `goals.md`, `context/` and how many rows each table has. If there is a lot already, say so. Perhaps they need the test (`prompts/16-is-it-good.md`) and not an import.
4. Who is speaking. The start of the session says it. If it is unknown, the email in `brain.json` is not the one they use in git. Fix that first, because otherwise nothing they say will carry their name.
5. `git remote -v`. Without a remote, what is saved lives only in this computer. If there is one, ask whether it is **private**. Do not import anything into a repository that anybody can read.

## 1. Ask what they have

One question at a time, and few. Three are enough to begin:

- What do you wish you could ask this and get a good answer, tomorrow?
- Where would you look for that today?
- What else do you have, and where? (Other AI tools, files, wiki, CRM or spreadsheet, mail, calls and chats, code, website, somebody's head.)

The first answer decides the order of everything. Somebody who loses track of customers needs the CRM. Somebody who explains the product ten times a week needs the code and the website.

If they have nothing, or do not want to look for it now, go straight to the interview (`prompts/01-interview.md`). It is a complete first day.

## 2. The list

Follow `prompts/03-inventory.md` with what they told you. Nothing is opened or copied yet. **Show the table and the order, and wait for a yes.**

How to order it:

1. **What they need this week.** The answer to the first question.
2. **What is already in order**: a table of customers, a page with the prices.
3. **What is recent.** Of two sources about the same thing, the newest goes first, and the old one only fills holes.
4. **What is big or old, last or never.** It is fine to write "left out" and why.

Look for what takes days and have it asked for **today**. The export of ChatGPT can take a week, and its link lasts one day.

Then write `notes/start-here.md`, with the standard header and `status: live`:

```markdown
# Filling this brain

What we want to be able to ask it: ...

| Source | What is worth bringing | What stays out | How | Who | State | Updated |
|---|---|---|---|---|---|---|

## Next

One line: the next step, and whose it is.

## Diary

- YYYY-MM-DD. What was done, what was left, what was learned.
```

`State` is one of: to do, asked for, here, half done, done, left out. "Half done" says up to where: "folders A and B, C is missing". Things that a person has to do on a date are rows in `crm/follow-ups.csv` too, so that the morning page reminds them. Save.

## 3. One source at a time

For each one, in the order that was agreed:

1. Say in one line what is next, what they have to do, and what they will get.
2. If they have to do something outside (ask for an export, connect a tool, paste a prompt in another assistant), read the file of that source in `prompts/` and give them **only the step they need now**. If a prompt has to be pasted in another tool, give it whole, in one block.
3. Follow the prompt of that source and the skill `import`. Its rules win.
4. When it is saved, show **one real question that the brain can answer now** and could not answer an hour ago. Answer it, with the file. Seeing it work is the reason to go on.
5. Update `notes/start-here.md`: the state, the diary, the next step. **Do it when each source ends, and not at the end of the day.** Sessions are closed without warning.

Which prompt for what:

| They have | Prompt |
|---|---|
| Nothing written | `01-interview.md` |
| A website | `02-website.md` |
| Tools online | `04-connect-your-tools.md`, before the ones that use them |
| ChatGPT | `05-chatgpt-memory.md` today, `06-chatgpt-history.md` when the export arrives |
| Claude | `07-claude-memory.md` for one project, `08-claude-history.md` for all of it |
| Code | `09-code.md` |
| Drive, OneDrive, Dropbox, a folder | `10-drive-and-folders.md` |
| Notion, Confluence, Coda | `11-notion-and-wikis.md` |
| A CRM or a spreadsheet | `12-crm-or-spreadsheet.md`, before the mail |
| Mail and calendar | `13-mail-and-calendar.md` |
| Recordings, WhatsApp, Slack | `14-calls-and-chats.md` |

If the folder `prompts/` is not here, follow the skill `import`. It has what is needed for each source.

## 4. When to stop importing

After the second or third source, stop and check: `prompts/15-contradictions.md`, and then `prompts/16-is-it-good.md`. What fails in the test says which source is next, and often none is.

Then the first week, from `prompts/17-day-1-start-from-it.md` to `21-day-5-close-the-week.md`. A brain that is used gets corrected. One that is only filled gets old.

It is finished when three things are true:

- `STATE.md` describes the company, and its people agree;
- the test gives eight out of ten;
- they have opened it on three days without being told to.

Then change `notes/start-here.md` to `status: archived` and move it to `archive/`, with what was left out and why.

## At the end of each session

Three lines, no more: what the brain knows now that it did not know, what is still outside, and the **one** thing to do next, with who does it. Save with the skill `save`.

## Never

- Give the whole list of prompts to somebody who asked where to start. Give them one.
- Go on importing because there is more. Ask whether anybody needs it.
- Say that a source is done when a part was not read.
- Write what you suppose about the company to fill the page. "Unknown" is an honest first day.
- Change how the brain works, turn on routines or connect tools without a yes for that exact thing.
