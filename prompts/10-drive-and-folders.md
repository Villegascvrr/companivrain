---
title: Bring in Google Drive, OneDrive, Dropbox or a folder
updated: 2026-12-29
source: help pages of Claude, opened on 2026-12-29
status: live
group: From where your files are
---

# Bring in Google Drive, OneDrive, Dropbox or a folder

The documents that are still true, read and sorted, with only the newest version of each and a list of what was left behind.

## What you need before

One of these two:

- **The connector** of your files (see the prompt "Connect your tools"). With Google Drive, Claude reads the text of documents, sheets, slides and PDF files, and does not see the pictures inside.
- **A folder on your computer.** Download the folders you care about, and leave them outside the folder of the brain.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Bring into this brain what is worth keeping from our files. Ask me whether they are in a connected tool (Google Drive, OneDrive, SharePoint, Dropbox) or in a folder on this computer, and which one, if I have not said it. Follow the skill import. Never change, move, rename, share or delete anything there.

1. List before you open. Give me the folders with how many files each has, the newest date, and what they seem to hold. If you cannot see everything, because of a limit or of permissions, say how much you saw.
2. Stop. I choose the folders, and tell you which are private or belong to somebody else.
3. In those folders, list the files by name and date, and find the repeated ones: "final", "final 2", "copy", the same name with another date, a PDF made from a document. Propose one of each, the newest. If the newest looks like a draft and an older one looks signed or sent, ask me.
4. Show me the table: file, date, what it is, and what you propose. Bring (still true and used), archive (old but explains something), or leave. Contracts, salaries, identity papers and medical or bank documents are "leave" unless I say otherwise. Wait for my yes.
5. Five files at most each time. Read each one as text, with the program that is already installed for its format. If you need to install one, ask me first. If a file is a scan with no text, or was cut before the end, say so and do not guess what it says.
6. Before you write, show me what goes where: facts and numbers with the date of the file, decisions, customers, promises with a date, and anything that contradicts the brain. The newer source wins, and I see both.
7. After my yes, write it, following CLAUDE.md. In "source", the name of the file, where it is and its date. Keep the text of the ones that matter in archive/, as it was. Big or designed files stay where they are, with a link. Save with bash scripts/save.sh and go on with the next five.

At the end, give me three lists: brought, left on purpose, and not read, with the reason.
```

## What a good result looks like

From a folder with 300 files, perhaps fifteen documents in the brain. Each fact says which file it came from. You learn that two versions of the price list were in use.

## What usually goes wrong

- **The date of the file is the date somebody opened or copied it.** A date inside the document is worth more.
- **A spreadsheet with ten tabs is read as one.** Ask it to say which tabs it read.
- **Copying everything "just in case".** The Drive goes on existing. What the brain needs is what is true, and a link to the rest.
- **Long PDF files that were cut.** If a document is long, ask on which page the reading ended.

Checked on 2026-12-29 at [Google Workspace connectors](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors) and [Microsoft 365 connector](https://claude.com/docs/connectors/microsoft/365.md). There is also a [Dropbox connector](https://claude.com/connectors/dropbox).
