---
title: Ask Claude for its memory and a project's knowledge
updated: 2026-12-29
source: help pages of Claude, opened on 2026-12-29
status: live
group: From other AI tools
---

# Ask Claude for its memory and a project's knowledge

What Claude remembers about your work, and what one project knows: its instructions, the list of its files, and the conclusions you reached there.

## What you need before

For the memory alone there is a shorter way. On the web or in the desktop app, look for **Settings**, **Your Claude**, **Export memory**. It downloads a zip with Markdown files. Give those files to the skill `import` and use this prompt only for the projects.

For a project, your access to it on claude.ai.

## Where to paste it

In claude.ai, in a new chat **inside the project** you want to bring. Repeat it in each project that matters. Then paste the answers in Claude Code, opened on your brain, with this sentence first: "Use the skill import. This comes from a Claude project."

## The prompt

```text
I am moving what this project knows to another place, and I need it word for word where the words exist. Do not improve or merge anything.

First give me only an index, and stop:
- the instructions of this project: do you see them, and how long are they;
- the files in its knowledge: name, what each one is in five words, its date if it says one, and which ones seem to be two versions of the same thing;
- your memory about me and about this project: how many entries.

Each time I say "next", give me one of these parts, in this order, in one code block:
1. The instructions of the project, exactly as they are.
2. Your memory about this project and about my work, one entry per line, exactly as you hold it, with its date or "no date".
3. For each file: what it is for, and the facts in it that the company needs, with short literal quotes. Do not copy whole files. I have the originals.
4. What was decided in the chats of this project that you can see: the decision, the reason, the date. Say "I cannot see other chats" if that is so.
5. What contradicts something else in this project. Give both versions with their file.

Mark as "inferred" anything that you worked out. Never guess a date. Leave out health, family and private life, and tell me how many entries you left out. Replace passwords, keys and card numbers with [removed]. If a part is empty, say "nothing".

At the end, tell me what you could not see.
```

## What a good result looks like

The instructions of the project come out identical to the ones in its settings. The list of files shows two or three old versions that you can leave behind. A project often holds two or three price lists, and only one is right.

## What usually goes wrong

- **It summarises the files and loses the numbers.** Bring the files themselves too, from where you uploaded them, with the prompt for folders.
- **The answer stops halfway.** Say "next" again, or ask for one file at a time.
- **On a Team or Enterprise plan you do not see the export of the memory.** The organization decides whether members have it.

Checked on 2026-12-29 at [Import and export your memory](https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude) of Claude.
