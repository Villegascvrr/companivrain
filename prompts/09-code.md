---
title: Explain your product from its code
updated: 2026-12-29
source: the rules in CLAUDE.md of this repository
status: live
group: From where your files are
---

# Explain your product from its code

A page that says what your product does today, what is really in use and what is only planned, with the decisions that the history of the code gives away. Whoever sells can then answer a customer without asking whoever builds.

## What you need before

The code on your computer, or access to its repository. If the issues are on GitHub, the `gh` command signed in helps, and it is optional.

## Where to paste it

In Claude Code, opened on the folder of your brain. Say where the code is when it asks.

## The prompt

```text
Read the code of our product and write down what the company needs to know about it. Ask me for the folder or the address of the repository if I have not said it. If there are several, ask which one is the product.

Only read there. Do not edit files, install, run migrations or scripts of the project, create branches, commit, or comment on issues. Do not open .env files or anything with credentials. If you see a key in the code, tell me which file it is in, without copying it.

Look at: the README and docs; CLAUDE.md, AGENTS.md or other rules for agents; the list of dependencies; the entry points, screens or routes; the data model; the tests; how it is deployed; the tags and releases; the history of commits; open issues and pull requests. If you cannot see one of these, say which.

Answer these, with the file or the commit that proves each line:
1. What a customer can do with it today. In words for somebody who does not program.
2. What it is built with, and which outside services it stops working without.
3. Where each part stands, in three groups: in use, with the proof; finished in the code, without proof that it is in use; started or only planned. Being in the main branch does not prove that customers have it.
4. The decisions that can be seen in the history: what changed, when, who did it, and the reason if somebody wrote it. If nobody wrote it, "reason unknown", and ask me.
5. What is known to fail or is missing: open issues, TODO notes, tests that are switched off.
6. What the brain says about the product now that the code contradicts.

Show me that, two pages at most, and stop. Correct it with me, above all points 3 and 4.

After my yes, write notes/ with today's date and "product-today" for the detail, decisions.md for the decisions with their date, context/glossary.md for our words, and the lines about the product in STATE.md. Link to files and commits and do not copy code. The code says what is true about the product, so note the commit you read. Then save with bash scripts/save.sh.
```

## What a good result looks like

Whoever sells reads it before a call, and can say what the product does this month and what comes later. Whoever builds corrects two lines, and both were about what is really in use.

## What usually goes wrong

- **It calls "live" what is only merged.** Ask for the proof: a release, a deployment, a page that answers.
- **It turns into a technical document.** The code already has those. Here goes what somebody would ask on a call.
- **It gets old in a month.** The date and the commit at the top say how old it is. Run it again after each release.
