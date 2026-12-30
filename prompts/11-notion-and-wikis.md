---
title: Bring in Notion, Confluence or Coda
updated: 2026-12-29
source: help pages of Notion, Atlassian and Claude, opened on 2026-12-29
status: live
group: From where your files are
---

# Bring in Notion, Confluence or Coda

The pages that are still true in the folders of the brain, and the databases as tables, without the hundred pages that nobody has opened in a year.

## What you need before

One of these two:

- **The connector.** Notion has one, and so does Atlassian, for Confluence. Good for choosing a few pages.
- **An export**, better for the whole thing.
  - Notion: **Settings**, **General**, **Export all workspace content**, in Markdown and CSV. It can take up to 30 hours, and the link lasts 7 days. Other people's private pages are not in it.
  - Confluence: in the settings of the space, **Export space**. HTML is the easiest to read. It does not include comments or blog posts, and you need to be an admin of the space.
  - Coda: look for the export in the menu of each document and each table.

Leave the export outside the folder of the brain.

## Where to paste it

In Claude Code, opened on the folder of your brain.

## The prompt

```text
Bring into this brain what is worth keeping from our wiki. Ask me which one it is (Notion, Confluence, Coda or other), and whether you will read it with a connector or from an export on this computer. Follow the skill import. Never change anything in the wiki.

1. Make the map first. The tree of pages down to the second level, with how many pages hang from each, the newest change, and which ones are databases, with their columns and how many rows. Do not read the pages yet. If part of it is not visible to you, say which part.
2. Propose what to do with each branch: bring, archive, leave. A page is worth bringing if somebody would act differently because of it. Empty templates, old meeting agendas and lists of links are "leave". Then stop, and I choose.
3. Databases, one by one:
   - customers, contacts and deals go to crm/. Do not write them here. Tell me to use the prompt "Bring in your CRM or your customer spreadsheet";
   - tasks with an owner and a date that are still open go to crm/follow-ups.csv. The rest of the tasks stay behind;
   - for any other one, tell me what it is and propose a table of our own (skill table, with the same columns that somebody still fills in) or a page.
4. Pages, ten at most each time. Before you write, show me: the page, its last change, the file where its content would go, what you leave out, and what it says that is different from the brain. Several pages about the same thing become one document. If they contradict each other, the newest wins, and I see both.
5. After my yes, write it, following CLAUDE.md. Links between pages have to point to the new file, or become plain text with the name of the page. In "source", the name of the page, its address if you have it, and its date. Pages that matter for their history go to archive/ as they were. Run python3 scripts/validate.py and save with bash scripts/save.sh.

At the end, tell me what is in, what we left on purpose and what you did not read. Then ask me what happens to the wiki now: closed, only for reading, or still in use for something. Two places where people write the same thing is worse than one bad place. Write the answer in decisions.md.
```

## What a good result looks like

Between ten and thirty pages turned into a handful of documents, and a line in `decisions.md` that says what the old wiki is for from now on.

## What usually goes wrong

- **Names of files with a long code at the end.** Notion adds them on export. They are not part of the title.
- **Comments and discussions are not there.** The reason for a decision was often in a comment. Ask whoever wrote it.
- **Both places stay open.** In two weeks they say different things. Decide the last point of the prompt.
- **On Windows, a Notion export with long paths may not unzip.** Notion suggests exporting without folders for subpages, or using 7-Zip.

Checked on 2026-12-29 at [Export your content](https://www.notion.com/help/export-your-content) of Notion and [Export a space](https://support.atlassian.com/confluence-cloud/docs/export-content-to-word-pdf-html-and-xml/) of Atlassian. The help page of Coda could not be opened.
