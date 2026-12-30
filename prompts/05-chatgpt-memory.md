---
title: Ask ChatGPT for everything it remembers about you
updated: 2026-12-29
source: help pages of OpenAI, opened on 2026-12-29
status: live
group: From other AI tools
---

# Ask ChatGPT for everything it remembers about you

The memories, instructions and project notes that ChatGPT holds about your work, word for word and with dates, ready to paste into your brain. The help page about its data export does not mention the memory, so ask for it separately.

## What you need before

Your ChatGPT account, with memory on. Look for **Settings**, **Personalization**, **Memory** to see what is there. If you use projects, a project can keep its memory to itself, so paste the prompt once in a normal chat and once inside each project that matters.

## Where to paste it

In ChatGPT, in a new chat. It should also serve for other assistants that keep a memory, such as Gemini or Copilot. When you have all the batches, paste them in Claude Code, opened on your brain, with this sentence first: "Use the skill import. This is what ChatGPT remembers about our company."

## The prompt

```text
I am moving what you know about my work to another place, and I need it word for word. Do not summarise, improve, correct or merge anything.

Collect everything you hold about me and my company from:
- saved memories;
- custom instructions;
- the memory summary, and what you can refer to from past chats;
- the instructions and files of this project, if we are in one.

First give me only an index: how many entries you have of each kind, and which of these places you cannot see from here. Then stop.

Each time I say "next", give me the next batch in one code block, with 30 entries at most, one per line, like this:
[YYYY-MM-DD, or no date] [saved | instructions | project | from chats | inferred] the text, exactly as you hold it

Rules
- Only use a date that you really have. Never guess one.
- Mark as "inferred" whatever you worked out yourself, and whatever you are rebuilding from memory and not reading.
- Include old entries, and entries that contradict each other. Give both, and do not choose.
- Leave out health, family and private life. Tell me how many you left out, without saying what they are.
- Replace passwords, keys and card numbers with [removed].
- If you have nothing of one kind, say "nothing". Do not write something to fill the space.

After the last batch, tell me if that was everything, and list what you know exists and could not show me.
```

## What a good result looks like

Dry lines, some of them wrong or out of date, with a few dates and many "no date". If it reads like a flattering portrait of you, it is a summary. Say "word for word, one entry per line" and ask again.

## What usually goes wrong

- **It answers from the chat and not from its memory.** Compare a few lines with what you see in Settings.
- **It invents dates to please you.** If every line has one, doubt them all.
- **Old facts arrive looking new.** The skill `import` does not let an entry without a date replace something you wrote later.

Checked on 2026-12-29 at [Memory FAQ](https://help.openai.com/en/articles/8590148-memory-faq) of OpenAI.
