# The memory of {{company}}

{{what}}

This folder is what {{company}} knows: customers, calls, prices, dates and decisions, in plain files. [Claude Code](https://code.claude.com/docs) reads it before it answers and writes in it before it finishes. What one person tells it, everybody's sessions know after the next save.

Made with [compani vrain](https://companivrain.heavy-deals.com/) on {{today}}.

## Who is in it

{{people}}

Each one has an email in `brain.json`. It has to be the same email that they use in git on their computer. That is how a session knows who is talking.

## The first time

You need [Claude Code](https://code.claude.com/docs/en/quickstart) with a paid Claude plan or a Claude Console account, a GitHub account, [git](https://git-scm.com/downloads) and [Python 3.9 or newer](https://www.python.org/downloads/). On Windows, git is [Git for Windows](https://git-scm.com/downloads/win), which brings the Bash that this needs, and Python is the one of the [Python install manager](https://docs.python.org/3/using/windows.html), which gives it the name `python3`. You do not need to write code.

**1. Make an empty repository on GitHub, and make it private.** Do it [here](https://github.com/new?visibility=private), without a README, a .gitignore or a licence. A repository is a folder that keeps every version of its files, and a private one can only be opened by the people you invite.

*Do you work with Codex, Cursor or Antigravity?* This folder is ready for them too, and then you need their account and not the one of Claude. Where it says Claude Code, read the name of yours, and read [what is different](docs/other-tools.md) first. In Codex, write `/hooks` once and trust them, or none of them runs.

**2. Save this folder there.** There are two ways.

*Claude Code does it.* Open this folder with Claude Code and paste this, with your own address, name and email:

```text
Put this folder in my empty private repository, https://github.com/you/your-brain. My name is ... and my email is ...
First check that git and Python 3.9 or newer are installed, and that the repository is empty and private. If something is missing, tell me how to get it and wait.
Then follow "The first time" in README.md, in a terminal, inside this folder only. If GitHub asks to sign in, tell me what to do and never ask me for a password in this chat.
It is finished when scripts/save.sh says "Saved to main".
```

*Or you do it.* Open a terminal in this folder (on Windows, Git Bash, which comes with git) and write these lines with your own name, email and address:

```bash
git init -b main
git config user.name "Your Name"
git config user.email "you@example.com"
git remote add origin https://github.com/you/your-brain.git
bash scripts/save.sh "First version"
```

The last line has to end with `Saved to main.` If something is missing it says what, and the command that solves it. If it says that origin already exists, use `git remote set-url origin` and the address.

**3. Open the folder with Claude Code.** In the desktop app, the tab Code, and then the folder. In a terminal, `claude` inside the folder. It asks whether you trust the folder. After your yes, its hooks start to work. A hook is a small script that Claude Code runs by itself, with your permissions. They are in `.claude/hooks`, and they are short enough to read first.

**4. Tell it about the company.** Paste this:

```text
Use the skill start-here of this repository. I want to fill this brain with what we already know, and I am new to this.
```

It asks one question at a time, and it shows you what it is going to write before it writes. The folder `prompts` has one text for each place where you may have things: ChatGPT, Drive, a spreadsheet of customers, your mail.

## See it in the app

Open [the app](https://companivrain.heavy-deals.com/#/app/connect) and give it two things: the address of your repository, and a GitHub token, which is your key to it. The page says how to get one in two minutes. The token stays in your browser. That page is ours, and if you prefer not to trust it, `SECURITY.md` says how to have your own copy. The app talks only to GitHub, to a public service of exchange rates when you ask it for one, and to ElevenLabs if you give it a key for your recordings.

## The next person

1. Put the repository in a [free GitHub organization](https://github.com/account/organizations/new?plan=free), if it is in your personal account: Settings, Danger Zone, Transfer. Then each person has a key for the app that opens only the brain. In a personal account, theirs would open every private repository that they can open. After the move, `git remote set-url origin` with the new address. Then invite them to the organization as members, and in the repository, Settings, Collaborators and teams, give them permission to write.
2. If they are not in the list above, add them to `people` in `brain.json` and save. It asks you for one yes, because being on the team decides who gets the emails that go out by themselves.
3. On their computer:

```bash
git clone https://github.com/you/your-brain.git
cd your-brain
git config user.name "Their Name"
git config user.email "them@example.com"
```

Then they open the folder with Claude Code and talk to it.

## Every day

- **Talk to it as to a colleague.** "I just spoke with Marta, she wants two more and a quote by Friday." It writes the call, the deal and the date, each in its place.
- **Ask before you decide.** "What did we say about discounts?"
- **It saves by itself**, and says "Saved to main" when the others can see it. To save by hand, `bash scripts/save.sh "what changed"`.

## When there is a new version

`python3 scripts/upgrade.py` says in words what would change, and changes nothing. With `--apply` it does it, and with `--back` it goes back. It changes how the agent works and never what you wrote.

## What is where

| | |
|---|---|
| `STATE.md` | Where the company is, in one page. Every session reads it first |
| `goals.md` `decisions.md` | What you want, and what you decided and why |
| `crm/` `campaigns/` `money/` | Customers, deals, calls, messages and everything with a date, and what you spend |
| `meetings/` `notes/` `context/` `playbooks/` | What was said, what was found out, who you are, how you do things |
| `brain.json` | The company, the people, the currency, the time zone and the pipelines with their stages |
| `settings/` | The tools, and what each computer needs |
| `routines/` | What could run by itself. Nothing runs until you ask Claude Code to schedule it |
| `CLAUDE.md` `SECURITY.md` `.claude/` `scripts/` | How the agent works here. You do not need to open them |
| `docs/` | How it is built, for somebody technical |

## Four things to know

- It sends nothing without a person. It writes messages, and you send them. If you prefer, Claude Code sends an email after your yes to that exact text (Settings, Claude Code).
- Everybody with access to the repository sees everything in it. Leave out passwords, health and salaries. The check refuses many kinds of key, and it cannot know all of them.
- When a script, a skill or a routine changes, it asks you to type a word and a number before the others get it, and asks each of them too. Read what it says first. `SECURITY.md` says what this protects and what it does not.
- What you write goes to Claude when it reads it, or to the company of the tool that you use in its place. Think about the personal data of your customers before you put it here.
