---
title: Bring in your ChatGPT conversations
updated: 2026-12-29
source: help pages of OpenAI, opened on 2026-12-29, and scripts/import_chats.py
status: live
group: From other AI tools
---

# Bring in your ChatGPT conversations

The conversations that matter, kept whole in the archive, and what they contain in its place: decisions, customers, numbers, what you tried.

## What you need before

Your data export. In ChatGPT, open **Settings**, **Data controls**, **Export data**. It can take up to 7 days to arrive, and the link stops working 24 hours after you get it, so ask for it today. You have to download it signed in to the same account.

Business and Enterprise workspaces do not have this button. Ask the owner of the workspace, or use the prompt for the memory.

Leave the zip in your downloads folder. Do not put it inside the folder of the brain, because the next save would upload all of it.

## Where to paste it

In Claude Code, opened on the folder of your brain, on the computer where the zip is.

## The prompt

```text
Bring into this brain what is worth keeping from my ChatGPT export. Ask me where the file is if I have not said it. Follow the skill import.

The export can be hundreds of megabytes. Do not open it yourself. Use python3 scripts/import_chats.py, which reads it in pieces. Its --help explains list, show and take. Do not move, change or copy the export into this repository.

1. List every conversation, all the pages. Tell me how many there are and from when to when.
2. Group them by subject in one table: subject, how many, the newest, why it could matter to the company, and what you propose (bring, look first, leave). Judge by the title, and use --find with the names of our customers and products to discover others. Count the private ones in one line, without titles.
3. Stop. I choose the subjects.
4. Work with ten conversations at most each time. Read them, and show me a table before you write: the fact, its date, whether I said it or the assistant did, the file where it would go, and what the brain says about it now.
   - What the assistant said is not a fact about us unless I confirmed it in the conversation.
   - A plan we talked about is not a decision. A decision has somebody who took it.
   - If the brain has something newer, the newer one stays. Show me both.
5. After my yes, put the originals in archive/ with "take" and write the facts in their files, with the source and the date of the conversation. Look for passwords and private details that the script did not catch. Run python3 scripts/validate.py and save with bash scripts/save.sh.
6. Tell me what is in, and ask before the next ten.

At the end, tell me what you brought, what we left on purpose, and what you did not read. If the script says that something is missing from the export, tell me that too.
```

## What a good result looks like

Out of several hundred conversations, perhaps twenty in the archive. `decisions.md` has two or three decisions with a reason you had forgotten. The table of what was left out is longer than the other one.

## What usually goes wrong

- **Bringing everything.** The search of the brain reads the archive with every message. When we tried it, six megabytes of conversations made each message one second slower.
- **The assistant's ideas become your history.** Half of the text was written by ChatGPT. That is why the table asks who said it.
- **Uploaded files and pictures are not in the text.** The script says how many are missing from each conversation.
- **An export in several files.** Give the script the folder. It reads them all.

Checked on 2026-12-29 at [Exporting your ChatGPT history and data](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) of OpenAI.
