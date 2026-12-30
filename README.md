# compani vrain

by

<a href="https://heavy-deals.com"><picture><source media="(prefers-color-scheme: dark)" srcset="web/src/site/heavydeals-white.svg"><img src="web/src/site/heavydeals.svg" alt="HeavyDeals" width="130"></picture></a>

**The go-to-market system of a small company, on a memory that the whole team and its agents share. Open source.** It is a folder of plain files in git: customers, deals, calls, prices, decisions and how you do things. [Claude Code](https://code.claude.com/docs) reads it before it answers and writes in it before it finishes. An app shows it all. There is no server and no database.

You say what happened, and it goes where it belongs. What one person saves reaches the open conversation of the others. It is young: [what is new, and in which version](CHANGELOG.md).

[**Open the example**](https://companivrain.heavy-deals.com/#/app) · [Watch a conversation, step by step](https://companivrain.heavy-deals.com/#/watch) · [Make one for your company](https://companivrain.heavy-deals.com/#/yours)

![The pipeline in the app](web/public/shots/pipeline.png)

**On this page:** [try it](#try-it) · [what one call changes](#what-one-call-changes) · [make yours](#make-yours) · [what is in each folder](#what-is-in-each-folder) · [how it is built](#how-it-is-built) · [where the rules come from](#where-the-rules-come-from) · [what it does not do](#what-it-does-not-do) · [how it is tested](#how-it-is-tested) · [in Codex, Cursor or Antigravity](#in-codex-cursor-or-antigravity) · [contribute](#contribute)

## Try it

This repository is a working one, with the data of the example, Carnicerías Manolo, two butcher's shops that age beef and sell it to restaurants. With git and Python 3.9 or newer, and nothing else:

```bash
git clone https://github.com/Villegascvrr/companivrain && cd companivrain && python3 scripts/crm.py show "Carrow Grill"
```

That is everything it knows of one customer, and it is what the agent reads when somebody names them. Then open the folder with Claude Code and ask *"What did we promise Maeve?"*

## What one call changes

Manolo writes a few lines after a call: Maeve wants eight a week and not six, her brother has to agree, and will the box survive a winter storm? The message is written by hand. What follows is [what the scripts did](https://companivrain.heavy-deals.com/#/watch/call):

| What happened | Where |
|---|---|
| The call is noted | `crm/interactions.csv` |
| Declan exists, and nobody has spoken to him | `crm/people.csv` |
| Eight a week, 14,560 a year, and two people decide | `crm/deals.csv` |
| A quote due on Thursday, and a question for Tom | `crm/follow-ups.csv` |
| What is missing in the ageing room | `notes/2027-03-10-stock-and-lead-times.md` |
| The page that every conversation reads first | `STATE.md` |

That page is a replay. The files here are the ones from before the call.

And it warns him of what he did not ask. Eight a week is two ribs more than there are, and a rib takes five weeks to age. Tom had counted them on Friday.

From there it goes [from a list to a renewal](https://companivrain.heavy-deals.com/#/work) in thirteen steps: who to sell to, finding them, the first message, the calls, the deal, the customer who stays. Agents look, prepare and check. A person approves what goes out. [What we learned about selling, and what we changed](playbooks/learned-from.md).

## Make yours

You need Claude Code (or [another tool](docs/other-tools.md)), a GitHub account, and Git and Python 3.9 or newer. The free account of Claude does not include Claude Code. [Which accounts do](https://code.claude.com/docs/en/setup#authenticate).

1. [Fill in the form](https://companivrain.heavy-deals.com/#/yours) and download a folder with an empty brain. Nothing you type leaves the page. Or do it [from a terminal](docs/guide.md#make-yours-from-a-terminal).
2. Open it with Claude Code and write *"Use the skill start-here. I am new to this."* It asks one question at a time.
3. Bring what you have, with [twenty-three prompts](prompts/README.md) for ChatGPT, Claude, Drive, Notion, your mail or a CRM. Each one says what it found and asks before it writes.
4. For a team, [put the repository in a free GitHub organization](docs/guide.md#let-the-others-in), so that each person has a key that opens only that.

Later: [a new version](docs/guide.md#when-there-is-a-new-version), and [the app with your brain](docs/guide.md#use-the-app-with-your-brain).

## What is in each folder

Two things live here together. **The memory** is what a company knows, and here it is the one of the example. **The engine** is what makes it work, and it is the same for everybody. When you make yours, the memory starts empty and the engine comes with it.

**The memory, what you say and decide**

| Where | What it has |
|---|---|
| [`STATE.md`](STATE.md) | Where the company is today, in one page. Every conversation reads it first |
| [`goals.md`](goals.md) [`decisions.md`](decisions.md) | What it wants, and what it decided and why |
| [`crm/`](crm) | Companies, people, deals, every call and message, and everything with a date |
| [`campaigns/`](campaigns) | A folder for each campaign: who it goes to, the texts and what was sent |
| [`meetings/`](meetings) [`notes/`](notes) | What was said in each meeting, and what was found out |
| [`context/`](context) | Who the company is, its customers, its competitors and its lessons |
| [`playbooks/`](playbooks/index.md) | How things are done: writing, qualifying, prices, objections, and who changed each rule |
| [`money/`](money) | What was spent, and what renews |
| [`routines/`](routines) | What runs by itself at an hour, and what it left |
| [`tables/`](tables) [`templates/`](templates) [`files/`](files) | Tables of your own, pages to start from, and the pictures and papers |
| [`archive/`](archive) | What is no longer true, and the transcripts of the calls |
| [`settings/`](settings) [`brain.json`](brain.json) | The tools and what each computer needs. The company, its people and its pipelines |

**The engine, what makes it work**

| Where | What it has |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | How the agent works here. One page |
| [`.claude/`](.claude) | The skills, the agents and the hooks |
| [`scripts/`](scripts) | The rules, in Python: the CRM, the campaigns, the checks and the save |
| [`web/`](web) | The app and the public page, in TypeScript. The folder that the form gives you does not bring it, because [our app opens your brain](docs/guide.md#use-the-app-with-your-brain) |
| [`docs/`](docs) | How to use it, how it is built and the format of each table |
| [`prompts/`](prompts) | Texts to paste, to bring what you already have |
| [`blank/`](blank) | What an empty brain starts with. The names between `{{ }}` are filled in when you make it |
| [`tests/`](tests) | The tests of the engine |
| [`.agents/`](.agents) [`.codex/`](.codex) [`.cursor/`](.cursor) [`AGENTS.md`](AGENTS.md) | The same rules and skills for Codex, Cursor and Antigravity |
| [`engine.json`](engine.json) [`VERSION`](VERSION) | The list of what is engine and what is memory, and its version |
| [`.github/`](.github) | The tests that GitHub runs, and how the page is published |
| [`brand/`](brand) [`release/`](release) | The logo of the example, and how a version is made. They do not go into yours |

Not sure where to look?

| You want to | Open |
|---|---|
| See what it knows of a customer | [The app](https://companivrain.heavy-deals.com/#/app), or [`crm/`](crm) |
| Read how an email or a call is prepared here | [`playbooks/`](playbooks/index.md) |
| Read what an agent is told, step by step | [`.claude/skills/`](.claude/skills) |
| Know what runs on your computer | [`.claude/README.md`](.claude/README.md) and [SECURITY.md](SECURITY.md) |
| Change the code | [CONTRIBUTING.md](CONTRIBUTING.md), then [`scripts/`](scripts) or [`web/`](web) |

## How it is built

```mermaid
flowchart LR
  A[A conversation opens] -->|who is speaking, what is due,<br>the state, the lessons| B[You write something]
  B -->|who you named,<br>which files are about it| C[The agent works]
  C -->|checks, merges row by row,<br>pushes to main| D[It saves]
  D --> E{Anything learned<br>and not saved?}
  E -->|yes, once| C
  E -->|no| F[It finishes]
```

- **Hooks** are small scripts that Claude Code runs by itself at a fixed moment. They bring the memory to the agent and ask for what was not saved. Python, with no packages to install.
- **Tables are CSV, and the rest is Markdown.** [`merge_csv.py`](scripts/merge_csv.py) merges two copies by row and by cell. When two people create the same id, [`renumber.py`](scripts/renumber.py) keeps both rows. Twenty people who save at the same moment all end in `main`, and [a test does exactly that](tests/test_many.py).
- **What people say goes to everybody at once. What runs does not.** A script, a hook or a skill waits in a branch until a person says yes, and again on each computer. [`engine.json`](engine.json) is the list.
- **Skills** are pages of instructions that open when the task needs them, and an **agent** is Claude Code with one job. The rules live in [`scripts/`](scripts), and the skills call them.

[The pieces, the borders and what we left out](docs/architecture.md) · [The format of every table](docs/schema.md) · [The CRM for other programs, as an MCP server](docs/mcp.md) · [Every part, one at a time](docs/guide.md)

## Where the rules come from

HeavyDeals, a company of two, has run on a private version of this since September 2026. [Fifty-one rules](https://companivrain.heavy-deals.com/#/rules) come from there, each with what went wrong and what it cost. One of them:

> **When two sessions create the same id, keep both rows and renumber one.** We used to keep the main version. When we checked, 83 rows were missing, and we recovered them by hand.

## What it does not do

- **It does not write to anybody alone.** A person sends. If you turn it on, the agent sends one email after a yes to that exact text. LinkedIn and WhatsApp always go by hand.
- **It does not sell contacts.** It looks in fairs, public registers and websites, and in the lists that you bring.
- **It has no permissions inside.** Everybody with access to the repository sees everything, so it is not for a big company.
- **It is not private from the model.** What Claude reads goes to Anthropic. With Codex, Cursor or Antigravity it goes to the company of that tool and of the model you choose there. Think about the personal data of your contacts before you write it down.
- **It is a brake and not a wall.** We tried 59 attacks: 46 stopped and 13 that get through. [SECURITY.md](SECURITY.md) names each one.
- **It is not a place for passwords.** It knows some forty kinds of key and refuses to save them. It cannot read a picture.
- **It is not live typing.** What others do arrives when they save. While you work, your conversation looks every 45 seconds.
- **We have only worked with it on Linux.** [Its tests](.github/workflows/engine.yml) pass on macOS and Windows too, and nobody has used it there day after day yet. [Tell us](https://github.com/Villegascvrr/companivrain/issues) if something fails.

## How it is tested

```bash
python3 tests/all.py    # the engine, with real git repositories
cd web && npm install && npm test        # the app, and that it agrees with the scripts
```

**Do the skills work?** [Fifteen cases with a trap](tests/skills/README.md), graded by a program and not by a model. In the first round, 9 of the 15 cases passed every check, and the other six were faults of ours, in the checks and in two skills. It was an agent with the folder and no hooks, and each case once. [Every result, and what it does not prove](tests/skills/RESULTS.md).

## In Codex, Cursor or Antigravity

It is made for Claude Code, and that is what we recommend. The Claude Code extension of Cursor or VS Code is Claude Code, so there it is the same. For the agents of the other tools, the rules, the skills and the hooks are in the folder too:

| | Claude Code | Codex | Cursor | Antigravity |
|---|---|---|---|---|
| Knows the rules and the skills | Yes | Yes | Yes | Yes |
| Opens knowing who you are and what is due | Yes | Yes | Yes, in the desktop app | Yes |
| Each message brings what is known about it | Yes | Yes | With the first thing the agent does | Yes |
| Refuses the commands that destroy work | Yes | Yes | Yes | Yes |
| Reminds the agent to save | Yes | Yes | Yes | Yes |
| Sends an email after your yes | If you turn it on, with a press | If you turn it on, and you type it | If you turn it on, and you type it | If you turn it on, and you type it |
| Jobs at an hour, with nobody there | Yes | Not from here | Not from here | Not from here |
| What you do once | Trust the folder | Trust the folder, then the hooks with /hooks | Trust the folder | Trust the folder |

We wrote the part of the other three from their documentation and tested it outside them. Nobody has opened the brain inside those tools yet, so [tell us](https://github.com/Villegascvrr/companivrain/issues) if something fails. [How to start there, and what is weaker](docs/other-tools.md).

## Contribute

A corrected sentence, a rule with the mistake behind it, a skill that you use every week. [CONTRIBUTING.md](CONTRIBUTING.md) says where each thing goes and which test it needs. If it is useful to you, save it with a star, so that you find it again.

MIT licence. Made at [HeavyDeals](https://heavy-deals.com) by [Cristian Villegas](https://cristianviro.com) ([LinkedIn](https://www.linkedin.com/in/cristianvillegasromero)). The licence covers the code and the texts, not the name or the logo of HeavyDeals. [NOTICE](NOTICE) says so beside it, and names what comes from others.
