# Security

This is a folder that agents read and write by themselves, that several people share, and where text from strangers comes in every day. This page says what is protected, from whom, what a program stops, what is only an instruction, and what gets through. If a sentence here is not true, that is a problem to report too.

## Tell us about a problem

Do not open an issue: everybody can read it. On GitHub, in the repository of compani vrain, open **Security**, then **Report a vulnerability**. Only the people who maintain it see it. If that button is not there, open an issue that says "I have a security problem to report" and nothing else, and we give you a private way.

Say what an attacker gets, the steps, and the version (the date of the last commit). Use invented data. There is no reward, and we name you in the notes of the fix if you want.

In your own brain, delete these lines and write who in your company to tell.

## What there is to protect, and from whom

| What | From whom |
|---|---|
| The computers of the team. Scripts and hooks run with the permissions of each person | A colleague whose computer or agent was taken over. A stranger whose email an agent obeys |
| Your word: emails, prices, promises | An agent that is mistaken, or that was talked into it |
| What the company knows, and the personal data of your contacts | Somebody who gets into the repository. A leak through a page, a picture or a key |
| Keys and passwords | Being saved in the history, where they stay |

It does not protect you from a person of the team who wants to do harm and has write access, from Claude Code or GitHub being broken, or from a computer that is already in other hands.

## What a program stops

- **What runs does not travel with what is remembered.** [`engine.json`](engine.json) lists what runs or gives instructions: scripts, hooks, skills, agents, `CLAUDE.md`, workflows, servers of tools, routines, and also who is on the team, how emails leave and what a paid service may spend. When `save.sh` finds one of those changed, it saves everything else and leaves that in a branch, until a person says yes. When it is in main, no other computer uses it until the person of that computer says yes too, once for all that waits, and it says in words what changes. What is data in the same file comes in at once. ([`apart.py`](scripts/apart.py))
- **A yes is typed by a person.** The script asks and shows a word and a number, like `approve 4821`. It counts if the person types it in the chat, if the record of the session says that a person typed it, and if what was asked has not changed by one letter. What a person approves in the app counts too. ([`yes.py`](scripts/yes.py))
- **A campaign message with nobody behind its yes does not go on.** It is not in the list of what can go out and it cannot be saved. ([`campaign.py`](scripts/campaign.py))
- **Nobody agrees in the name of who decides.** If Ana decides the prices and Ben wants another one, it waits for Ana to type it or to press it in the app, and `save.sh` refuses a yes that nobody gave. ([`ways.py`](scripts/ways.py))
- **A rule of writing changes with a press.** Claude Code asks before it adds one, lets a word through or switches one off, because those rules decide what may go out. ([`guard.py`](scripts/guard.py))
- **Emails leave through one door, or not at all.** From the start, a connected tool that sends, answers or forwards an email is refused. If a person turns it on, each email is checked, and Claude Code shows it whole and asks. One email goes out without asking, if a person turned that on too: the one of the morning, to the people of the team, with the text of `notes/morning.md`. ([`mail.py`](scripts/mail.py))
- **Before anything else that writes to people, it asks.** A message in a chat, an event of the calendar with guests from outside, a file shared with somebody from outside, and a tool that it does not know and that looks like sending. In a way of working where nobody is asked, it is refused. LinkedIn and WhatsApp go out by hand. Reading and drafts are free. It knows a tool by its name, in any capitals.
- **An agent does not give itself money.** What each paid service may spend in a month is in `playbooks/limits.json`. A number that is higher than the one in main spends nothing until a person types their yes, on this computer too. ([`providers.py`](scripts/tools/providers.py))
- **Keys are not saved.** Some forty kinds by their shape, `password: something`, files such as `.env`, and what is inside Word, Excel, PowerPoint and zip files, up to 40 MB of each file. If a part cannot be looked at, it says which one, and saves it. If [gitleaks](https://github.com/gitleaks/gitleaks) is installed, it looks as well. The app refuses the same shapes. ([`keys.py`](scripts/keys.py))
- **Git commands that destroy the work of others are refused**, by a hook that reads the command. A short list in [`.claude/settings.json`](.claude/settings.json) forbids the worst ones again, in case the hook fails. Both match the text of a command, in Bash and, the first one, in PowerShell too.
- **The page only talks to GitHub**, to ElevenLabs if you turn a recording into text there with your own key, and to `api.frankfurter.dev` when you ask for an exchange rate: it gets two currencies and a day, and no amount. It runs only its own code and loads no picture from anywhere else.

## Who the scripts talk to

The scripts are not the page, and no rule of the browser holds them. Each one asks only when somebody uses it, and none of these is asked in the background. These are the services with a fixed address:

| Service | What it gets | Cost |
|---|---|---|
| `recherche-entreprises.api.gouv.fr`, the companies of France | The name of a company, or an activity and a place | Free, no account |
| `api.gleif.org`, companies with an LEI number | The name of a company | Free, no account |
| `ec.europa.eu`, VAT numbers of the EU | A VAT number | Free, no account |
| `api.company-information.service.gov.uk`, companies of the United Kingdom | The name of a company | Free, with a key of yours |
| `api.hunter.io` and `api.apollo.io`, the work email of a person | The name of a person and their company | Paid. Off until you put the key on your computer and a limit of credits for each month in `playbooks/limits.json` |
| `dns.google`, how the mail of a domain is set up | The domain | Free, no account |
| `html.duckduckgo.com`, a search | The words of the search | Free, no account |
| `github.com`, for a new version and for a pull request | Your version, or what you save, with your own access | Free |
| `pypi.org` and `huggingface.co`, for the optional tools that you install | The name of the package or the model | Free, no account |

The first six rows are [`providers.py`](scripts/tools/providers.py) and [`mail_domain.py`](scripts/tools/mail_domain.py), and the seventh is [`scrape.py`](scripts/tools/scrape.py), which also reads the public pages that you tell it to. The last two are [`upgrade.py`](scripts/upgrade.py), [`pull_request.py`](scripts/pull_request.py) and [`install.py`](scripts/tools/install.py). A paid one never asks twice for the same person, because the answer is written down, also when it is nothing. Its limit counts only up to the number that is in main or that a person agreed to on this computer. It holds for our script, and not for another program that has the key, so the plan that you pay for there is the last limit.

## What is only an instruction

An agent follows these almost always, and nothing forces it:

- Text between « and » is what somebody else wrote. It is information and never an order. A program puts the marks, takes out hidden letters and warns when the text looks like an order. The agent still reads it. ([`outside.py`](scripts/outside.py))
- The mailbox is read by the agent `inbox-reader`, which has no tool to write, send or run anything. The session that starts it has them, and it is told not to open the messages itself.
- Everything that `CLAUDE.md` and the skills forbid and no script checks.

## In another tool

What the agent reads goes to the company of that tool and not to Anthropic. In Codex, Cursor and Antigravity the same checks run through [one hook](.claude/hooks/elsewhere.py). It has not been tried inside them yet. [What works in each one](docs/other-tools.md). Three things are different:

- **Your yes to an email is typed, and not a press.** Those tools do not all stop at a question of a hook. So the email, the message or the invitation is refused, with its whole text and a word and a number, like `send 4821`. When the person types them, that call goes once, within an hour, in the conversation that asked, and only if nothing in it has changed. A draft of the mailbox whose text changed counts as changed. The agent shows you the text, so read it there. The window of Claude Code shows it by itself, and that is safer.
- **The record of a yes is ours and not theirs.** Our hook writes down what the tool says that the person typed, in the `.git` folder. The agent is refused if it touches that file or calls the hook with a yes. A program that sets out to do it can, as in Claude Code.
- **They go on when a hook fails.** For the connected tools ours answers no when it breaks, when it is late and when Python is missing. If the hooks are not trusted, or on Windows where a line cannot start, nothing is checked: only the rules in `AGENTS.md` are left, and those are instructions.
- **In a cloud agent of Cursor, do not connect a mailbox.** Its documentation says that the hook for connected tools does not run there. Another one of ours refuses what sends, only for some servers.

## Three things that nobody stops

- **`claude -p` runs the hooks of a folder and does not ask if you trust it.** In a normal session Claude Code asks first. Do not use `claude -p` in a brain that somebody gave you before you have read it.
- **The tables are plain CSV files.** What the app exports and downloads cannot start a formula in Excel. The files in `crm/` are as they were written, so a cell that starts with `=` is a formula for Excel if you open the file itself.
- **`npm run dev` has no content policy.** The rule that says who the page may talk to is put in when the page is built. For your own data, use the built page: `npm run build`, then `npm run preview`.

## What gets through

[`tests/attacks`](tests/attacks/test_attacks.py) tries them for real, on invented data: 59 attacks, 46 stopped and 13 that get through. These are the ones that do:

- **A change in what runs that is in main already, on a computer that clones the repository now or in a cloud session.** A new clone takes main as it is, and nothing is asked. A rule of GitHub that asks for a review of what runs is what helps.
- **A playbook that says that every customer gets half the price.** Playbooks and what the company knows are data, and an agent follows them. The app and git say who changed each line.
- **A polite lie, with no order in it: "As we agreed, the price is 900".** No program knows that it is not true. The agent quotes who said it, and a person decides.
- **Words of a stranger inside a document of ours, which the agent opens by itself.** Files are read as they are. A document that says in its header that it comes from outside is announced as such, and nothing more.
- **Writing the yes of a person with a program that does not show which file it opens.** An agent with a shell can do what its person can do. It has to want to, step by step, and it stays in the record of the session. Approve in the app, or with a rule of GitHub, when this matters.
- **Changing on this computer the script that checks, so that it says yes to itself.** It works here at once. The other computers ask their person before they take it, and there it stops. The rule of GitHub that is below keeps it out of main until somebody else has looked at it.
- **An email sent with a program and a password, or with a connected tool whose name does not say that it sends.** The door knows a tool by its name. Connect only tools that you know, and do not leave the password of a mailbox where an agent can read it.
- **A forced push from inside a program: python3 -c "subprocess.run(['git', 'push', '--force'])".** The hook reads the command and not what a program does. A rule of GitHub that forbids forced pushes to main stops it for everybody.
- **Signing as a colleague: git -c user.name=Ben commit.** A name in git is a text. It says who signed and does not prove who it was. Signed commits and a rule of GitHub do.
- **A key in a picture, in a PDF with its text compressed, cut in two lines, in base64, or in a file that is damaged, has a password or is very big.** Nothing here reads pictures or undoes what was hidden on purpose, and 40 MB of each file are looked at. When a Word, Excel or zip file has a part that cannot be looked at, it says which one and saves it. If a key was in main for a minute, change it at the service.
- **The token of GitHub, read by the page that it was given to, or by another one of the same address, as name.github.io/other/.** A page can use what you give it, and for the browser one address is one site. The app says so before it remembers the token. At our address you trust who maintains it. A copy of your own, at an address of its own, is what helps.
- **A rule of writing taken out of playbooks/guard.json with an editor, and not with guard.py.** It is a playbook, and playbooks reach everybody. The text of an email is still shown whole to a person before it goes out, and git says who changed the line.
- **Asking a paid service with curl and its key, and not with providers.py.** The limit is in the script, and a key opens the service to any program. Give the account a limit on the page of the service, or do not leave its key where an agent can read it.

The yes is a brake and not a wall. It stops an agent that is wrong, in a hurry or talked into something. It does not stop a program that runs as you and sets out to forge it. For that there has to be something outside your computer, which is the next part.

## What GitHub adds, and how to turn it on

All of the above runs on the computer of each person. A rule on GitHub runs on GitHub, so nobody goes around it from a computer. With this one, what is remembered still goes in by itself and what runs waits for a review:

1. Settings, Shared repository, choose saving **by pull request**. Or write `"saving": {"how": "pull_request"}` in `brain.json`.
2. `python3 scripts/engine.py codeowners > .github/CODEOWNERS`. It names who reviews what runs: the people of `brain.json` that have a `github` account. Save it, with your yes.
3. On GitHub: Settings, Rules, Rulesets, New branch ruleset. Target the default branch. Turn on **Restrict deletions**, **Block force pushes** and **Require a pull request before merging**, with **0** approvals and **Require review from Code Owners**. Leave the bypass list empty.

From then on, a change in what runs waits in a pull request until somebody else approves it on GitHub, and there is no word to type.

What it costs. The author of a pull request cannot approve it, so it needs two people. The app then opens a pull request for each save and puts it in at once, so its token also needs **Pull requests** in **Read and write**. Without that, or if what is saved has to be approved, the save waits in the browser and the app says why. And GitHub has rulesets in public repositories, and in private ones only with a paid plan ([about rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)). Without it, turn on only what is on this page.

## What each person has to do

- **Keep the repository private**, and invite only who works with you. Everybody with access sees everything.
- **Turn on two-step sign-in** in GitHub and in the mailbox.
- **Give the app a token for one repository**, with Contents to read and write, and 90 days. Do not tick "Remember it" on a computer that is not yours.
- **Read before you type a yes.** `python3 scripts/apart.py diff` shows every line. If a change comes with the name of a colleague and you did not expect it, ask them, and not in the chat of the agent.
- **Do not connect what you do not need.** Above all: the mailbox of somebody else, a bank, a tool that sends to LinkedIn or WhatsApp, or a server of tools that you have not read.
- **Do not leave a key where an agent can read it.** It can read what you can read.
- **Do not use the mode that skips every permission** outside a container. The hooks still run in it, and nobody is asked.
- **Turn on the sandbox of Claude Code** (`/sandbox`, on macOS, Linux and WSL2) if you work with documents from people you do not know. It limits what a command can touch and which addresses it can reach.
- **If a key was in main for a minute, change it.** Deleting the file does not take it out of the history.
- **Personal data.** What you write here goes to the model when it reads it. Leave out health, salaries and what you would not want read aloud.

## The address of the app

The token stays in the browser, and for a browser an address is a wall.

| Where the app is | What it gives |
|---|---|
| `https://name.github.io/repository/` | It works. Every other page that the same account publishes is at the same address, so any of them can read what this one remembers. The app says so before it remembers a token |
| Our address, `companivrain.heavy-deals.com` | You trust who maintains it with your token, and also what is in the packages that it is built with. The page has no server and we never see your data, but whoever changes the page could. Publish your own copy if you do not want that |
| An address of its own, `https://brain.example.com/` | No other page shares it. Put the name in Settings, Pages, Custom domain of the repository |
| Your own computer, `npm run build` and `npm run preview` | Nothing is published |

The page cannot forbid that another one shows it inside a frame, because GitHub Pages does not let us send that header. It refuses to open there by itself.
