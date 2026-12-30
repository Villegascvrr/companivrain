# How to use it, one thing at a time

What the [README](../README.md) leaves out, to look up when you need it. How it is built is in [architecture.md](architecture.md), and what is protected in [SECURITY.md](../SECURITY.md).

- [Make yours from a terminal](#make-yours-from-a-terminal), [when there is a new version](#when-there-is-a-new-version), [use the app with your brain](#use-the-app-with-your-brain), [let the others in](#let-the-others-in)
- [How it works each day](#how-it-works-each-day), [the go-to-market system](#the-go-to-market-system), [the tools](#the-tools), [what is where](#what-is-where)

## Make yours from a terminal

```bash
git clone https://github.com/Villegascvrr/companivrain acme-brain && cd acme-brain
python3 scripts/start.py --company "Acme" --what "What you do, in one sentence" \
    --person "ana:Ana Ruiz:ana@example.com:Sales" --person "leo:Leo Font:leo@example.com:Product"

# create an empty private repository on GitHub, and put its address here
git remote set-url origin https://github.com/you/acme-brain.git
git config user.name "Ana Ruiz"
git config user.email "ana@example.com"
bash scripts/save.sh "First version"
```

Two more things you can say in that first command: `--currency` and `--timezone`. The stages of your deals are asked for with `--stages`. `python3 scripts/start.py --help` shows how, and all of it can be changed later in Settings.

It ends with `Saved to main.` If something is missing, it says what and the command that solves it. The email has to be the one of that person in `brain.json`, because that is how a session knows who is talking.

Open the folder with Claude Code, say yes when it asks whether you trust it, and write *"Use the skill start-here. I am new to this."* It asks one question at a time.

**Bring what you already have.** [Twenty-three prompts](../prompts/README.md), in order, for what is in ChatGPT, Claude, Drive, Notion, your code, your mail or a CRM. A prompt is a text that you paste in Claude Code. Each one says what it found and asks before it writes.

## When there is a new version

```bash
python3 scripts/upgrade.py              # says in words what would change, and changes nothing
python3 scripts/upgrade.py --apply      # does it. --back undoes it
```

It replaces the engine and never what you wrote. If you changed a file of the engine, it joins both, and if it cannot it keeps the two and says so. It works for a brain that began as a folder from the page, and for one that is many versions behind. For a brain from before this script existed, get the new version in another folder and run `python3 ../companivrain/scripts/upgrade.py --brain .` in yours. What is new in each version is in [the list of changes](https://github.com/Villegascvrr/companivrain/blob/main/CHANGELOG.md).

## Use the app with your brain

[Connect it](https://companivrain.heavy-deals.com/#/app/connect) with the address of your repository and a GitHub token, which is your key to it. The page says how to get the one that fits you. The token stays in your browser. That page is ours, so you trust us not to change it for a bad one: your own copy, below or at an address of yours, does not need that. The page talks only to GitHub, to a public service of exchange rates when you ask it for one, and to ElevenLabs if you turn a recording into text with your own key. If you publish the app at `name.github.io`, it shares that address with your other pages: [what each address gives](../SECURITY.md#the-address-of-the-app).

Or run the same app on your computer, with [Node](https://nodejs.org) 22.12 or newer, and connect it there:

```bash
git clone https://github.com/Villegascvrr/companivrain && cd companivrain/web
npm install && npm run build && npm run preview
```

That is the finished page, and it can talk only to the places above. `npm run dev` opens it while you change its code, without that rule, so do not use it with your own data.

On a phone, open that page and add it to the home screen. It opens like an app, also with no signal.

## Let the others in

**Put the repository in a free GitHub organization. Then each person has a key that opens only that.**

| The repository is in | What a colleague needs for the app | What that token opens |
|---|---|---|
| A free organization, and they are a member | A fine-grained token | The brain and nothing else |
| Your personal account | A classic token with `repo` | Every private repository that they can open |

GitHub says so in the [limits of its tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations): a fine-grained one does not work for somebody who is only a collaborator. That also goes for an organization, so add them as members.

1. [Make the organization](https://github.com/account/organizations/new?plan=free), with the free plan.
2. [Move the repository to it](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository), in Settings, Danger Zone, Transfer. The old address goes on working, but change it in each computer: `git remote set-url origin` and the new one.
3. In the organization, People, invite each person as a member. In the repository, Settings, Collaborators and teams, give them permission to write.
4. Each one makes their token from the page of the app, which fills in most of it. You [approve it](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/managing-requests-for-personal-access-tokens-in-your-organization), because an organization asks for that unless you turn it off.

Claude Code does not need the token of the app. It uses git, with the account that each person has on their computer.

## How it works each day

**You get the answer first, and the notes are saved behind.** When somebody is waiting for a reply, the agent looks once, checks the text and gives it to you. Another agent saves what was said while you copy it, and one line tells you when it is done or if it failed. In our private version a reply went from nearly two minutes to about half a minute. When a brain gets big and something feels slow, [tools.md](../context/tools.md) says how to measure it and what to look at.

A hook is a small script that Claude Code runs by itself at a fixed moment. These four make the agent use the memory without anybody asking. The others look at emails, documents and paid tools, and tell you what a colleague has just saved. [All of them](../.claude/README.md).

| Hook | What it does |
|---|---|
| [`session_start.py`](../.claude/hooks/session_start.py) | Brings in what others saved and prints who is speaking, what is late, the state of the company and the rules from past mistakes, in under 9,500 characters. Longer output gets cut before the agent sees it |
| [`context.py`](../.claude/hooks/context.py) | With each message, finds the people, companies and documents it is about. If a name fits two people, it says so and the agent asks. It also says which skill the message asks for, so nobody types a command |
| [`pre_tool.py`](../.claude/hooks/pre_tool.py) | Reads each command and refuses the git ones that destroy other people's work. It reads the text of the command, so a program that does the same gets past it |
| [`stop.py`](../.claude/hooks/stop.py) | Asks once for what was learned and not saved |

The tables are CSV files that several people edit at once. [`merge_csv.py`](../scripts/merge_csv.py) merges them by row and by cell. If two sessions create the same id, [`renumber.py`](../scripts/renumber.py) keeps both rows and corrects every reference to the one that moved. Twenty people who save at the same moment all end in `main`, with every row, and [a test does exactly that](../tests/test_many.py).

**In your language.** What people say is recognised in English, Spanish, French, German, Italian and Portuguese: that something happened, that a text is needed, which skill it is for. The words are in [`phrases.json`](../scripts/data/phrases.json), and your own go in `playbooks/phrases.json`.

**What others save.** While you work, your session looks at the shared copy every 45 seconds and brings in what is new. After half an hour with nobody writing it looks every five minutes, after two hours it rests, and your next message wakes it. `BRAIN_WATCH=off` turns that off.

**Saving.** It goes to `main` directly, or through a pull request if you choose so in Settings. There you also choose the folders that always wait for a person. `[review]` in the line of a save makes that one wait. Each save says which boxes it changed, with what they said before.

**Two commands do most of the CRM.** `python3 scripts/crm.py show "name"` gives everything about a customer in one page. `python3 scripts/crm.py step` takes one thing that happened and does all of it: notes it, moves the deal, closes what was waiting and opens what comes next. `python3 scripts/crm.py undo` takes back the last change.

**Who asked us not to write** is in `crm/do-not-contact.csv`. The agent sees it when it looks the person up, before it writes a word, and a campaign does not let their row through.

## The go-to-market system

Agents look, prepare, check and write down. People talk to customers, approve what goes out and decide.

A skill is a page of instructions that Claude Code opens when the task needs it. An agent is Claude Code with one job and its own page of instructions.

| | Skills | Agents |
|---|---|---|
| **Decide** | `plan` `position` `market` | |
| **Find customers** | `collect` `scrape` `enrich` `prospect` `qualify` `signals` `campaign` `take-in` `field` `event` `network` `partners` | `list-builder` `researcher` `qualifier` `message-critic` |
| **Sell** | `first-contact` `outreach` `prepare` `meeting` `discovery` `demo` `competitors` `value` `quote` `inbound` `deal` `pipeline` `win-loss` `what-works` | `inbox-reader` `deal-reviewer` |
| **Operate** | `onboard` `accounts` `renewal` `incident` `buy` `expense` `contract` `board` `ops-review` | `skeptic` `adviser` |
| **Look after the memory** | `save` `page` `table` `correct` `state` `daily` `week` `sweep` `handover` `rebuild` | `filer` `auditor` |
| **Present** | `deck` `judge` `apply` `rehearse` `brand` | `juror` `listener` |
| **Start** | `start-here` `import` `settings` | |

**The whole way, in thirteen steps.** From who you sell to, to the customer who brings another. `python3 scripts/gtm.py`, and the page Go to market of the app, say which steps you have, what is missing and the words to begin with. `gtm.py goal` goes back from your goal to the deals and messages it takes, with your own rates. The method of each step is a page in [`playbooks/`](../playbooks/index.md), and many of the ideas are not ours. [What we learned about selling, and what we changed](../playbooks/learned-from.md).

**Campaigns.** Each row has a company, a reason to write to it and the evidence. [`campaign.py`](../scripts/campaign.py) checks the list and every message. A person approves each text by typing a word and a number in the chat, or in the app, and if one letter changes it needs another yes. Any answer stops the sequence. The script never sends anything.

**What a model says is checked against the source by code.** An agent that marks a proposal, reads a contract or gives an opinion has to copy the words it stands on, and [`proof.py`](../scripts/proof.py) looks for them in the file. A mark of 9 with no words behind is struck. A clause that the review forgot is named. A figure that is nowhere in the brain stops the page. The same idea, in smaller scripts:

| | |
|---|---|
| [`value.py`](../scripts/value.py) | What you are worth to a customer in money, and how much of that rests on something they never said |
| [`talk.py`](../scripts/talk.py) | A first call from its transcript: who talked, what was asked, and what came first |
| [`works.py`](../scripts/works.py) | Which first contacts go on, with the range of each rate. Under 20 cases it says that it cannot tell |
| [`deals.py`](../scripts/deals.py) [`forecast.py`](../scripts/forecast.py) | Who decides, pays and can stop each deal, which ones only look alive, and what will close by what the customer did. Later, how right that was |
| [`inbound.py`](../scripts/inbound.py) [`accounts.py`](../scripts/accounts.py) | How long a stranger waits for the first answer, and how each customer is, with the reason and who can be asked for a name |
| [`experiments.py`](../scripts/experiments.py) | How many people a test needs before it starts, and no winner before that |
| [`rivals.py`](../scripts/rivals.py) [`events.py`](../scripts/events.py) [`sources.py`](../scripts/sources.py) | Who customers really name, what a fair cost for each customer it brought, and who brought whom |
| [`network.py`](../scripts/network.py) [`statement.py`](../scripts/statement.py) | The file that LinkedIn gives you, and the one of your bank, read on your computer and never copied here |
| [`deck.py`](../scripts/deck.py) | Slides from one page of text, once every figure has its source |
| [`skills.py`](../scripts/skills.py) | Which lines to read in a skill from somebody else, and whether it has changed since you read it |

**Calls, also in another language.** The app records a call or takes a recording you have. It becomes text with who said what, on your computer for free or with your own ElevenLabs key. The agent translates it next to the original and makes the notes, and they move the deal and the follow-ups. The recording never enters the repository.

No call starts from nothing. The page for the next one begins with what they left open and what we promised. Its questions stay next to the recording, and a tick keeps the minute. Afterwards the notes say what was answered, and the rest goes to the next page. **Everything that was said** looks in all the calls, notes and messages, and `python3 scripts/recordings.py asked` gives the agent what customers repeat, to propose it for the playbooks. A name that comes out wrong is corrected once, in `context/spellings.csv`.

**Routines.** [`routines/routines.json`](../routines/routines.json) holds the jobs with an hour, with what each one reads, what it leaves and when it stops. They run only after you ask Claude Code to schedule them. [`routines.py`](../scripts/routines.py) finds the ones that did not run, and the ones that said all was well and left nothing.

**Pipelines.** New business, expansion and partners each have their own stages, with the names that a sales team uses. Every stage says what the buyer did to get there and which facts it needs, and a deal without them does not get in. Their numbers are never added up. Start from a ready set (software, self-serve, services, marketplace, physical goods, distributors, partners, investors) and change every word of it in Settings. The reasons and the sources are in [`playbooks/pipelines.md`](../playbooks/pipelines.md).

## The tools

[`settings/tools.json`](../settings/tools.json) says for each tool when to use it, what it costs and what it may never do. Four of them are installed with one command, outside the repository, and nothing depends on them: reading websites with [Scrapling](https://github.com/D4Vinci/Scrapling), turning PDF, Word and Excel into text, turning recordings into text, and searching by meaning. [`settings/environment.json`](../settings/environment.json) has the names of what git cannot keep, like connections, keys and scheduled tasks, and `python3 scripts/environment.py check` says what a machine lacks. Every line of the settings is explained in [`context/tools.md`](../context/tools.md) and [on the page](https://companivrain.heavy-deals.com/#/tools).

## What is where

| | |
|---|---|
| `CLAUDE.md` | How the agent works here. One page |
| `STATE.md` `goals.md` `decisions.md` | Where the company is, what it wants, what it decided and why |
| `crm/` `campaigns/` `money/` | The tables. Every date with an owner is in `crm/follow-ups.csv` |
| `meetings/` `notes/` `context/` | What was said, what was found out, who we are |
| `playbooks/` | How we do things. `playbooks/ways.csv` says who changed what, in which words and why, and `playbooks/ways-seen.csv` who has already heard it |
| `routines/` | What runs by itself, and what each run left |
| `brain.json` `settings/` | The company, its people and its pipelines. The tools, and what each computer needs |
| `tables/` `templates/` `files/` | Tables of your own, pages to start from, and the pictures and files that the pages show |
| `archive/` | What is no longer true, kept for the trail |
| `.claude/` `scripts/` | The engine: hooks, skills, agents and tools. Each folder has a page that explains it |
| `docs/` `tests/` | How it is built and the formats, and how it is tested |
| `engine.json` `SECURITY.md` | What runs and what is memory, and what is protected and what is not |
| `blank/` | What an empty brain starts with, also its README with the first steps |
| `web/` | The app and the public page |
