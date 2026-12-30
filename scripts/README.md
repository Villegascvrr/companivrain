# The scripts

This is where the rules live. The skills, the hooks and the app follow what is here. Python 3.9 or newer, with nothing to install. Each one says at its top what it does and how it is used.

You do not need to run them. Claude Code does it when you say what happened. These are the four that help to look around:

```bash
python3 scripts/crm.py show "the name of a customer"   # everything known of it
python3 scripts/radar.py                               # what is late, for today and next
python3 scripts/gtm.py                                 # the way to market: what is there and what is missing
python3 scripts/validate.py                            # is everything in order?
```

## Customers and deals

| | |
|---|---|
| [`crm.py`](crm.py) | The CRM from a terminal: find, show, note a contact, move a deal, take it back |
| [`contact.py`](contact.py) | One person: who they are, if we know them, and what comes next with them |
| [`deals.py`](deals.py) | Who is who in a deal, the plan to close it, and which deals only look alive |
| [`accounts.py`](accounts.py) | How each customer is, who can be asked for a name today, and who left |
| [`forecast.py`](forecast.py) | What will close by a day, and how right we were the other times |
| [`value.py`](value.py) | What the product is worth to one customer, in money |
| [`stage_history.py`](stage_history.py) | Writes each change of stage by itself |
| [`join_rows.py`](join_rows.py) [`undo.py`](undo.py) | Two rows that are the same one, and how each change is taken back |
| [`forget.py`](forget.py) | Forgets a person who asks for it, everywhere |

## Finding customers and writing to them

| | |
|---|---|
| [`market.py`](market.py) | Who we sell to, how the market is divided and who comes next |
| [`facts.py`](facts.py) | Where each thing we know comes from, its day and how sure we are |
| [`sources.py`](sources.py) [`events.py`](events.py) | Where we have looked, and the fairs |
| [`network.py`](network.py) | Who to go back to, from the file that LinkedIn gives you of your own data |
| [`campaign.py`](campaign.py) | Campaigns: the list, the order, the texts with their yes, and the answers |
| [`guard.py`](guard.py) [`proof.py`](proof.py) | Checks a message with the rules of the house, and its claims with what is written |
| [`experiments.py`](experiments.py) [`works.py`](works.py) | One change at a time, and what works |
| [`gtm.py`](gtm.py) [`rivals.py`](rivals.py) | The whole way to market, and the competitors |

## What arrives, meetings and documents

| | |
|---|---|
| [`capture.py`](capture.py) [`inbound.py`](inbound.py) | Mail and calendar into the CRM, and how long somebody waited for us |
| [`recordings.py`](recordings.py) [`talk.py`](talk.py) | Recorded calls with no notes yet, and how a conversation went |
| [`pages.py`](pages.py) [`tables.py`](tables.py) | Pages and tables of your own: make, move and rename, with their links |
| [`deck.py`](deck.py) | Slides from a page of text |
| [`import_chats.py`](import_chats.py) | Brings the conversations you choose from ChatGPT or Claude |

## Money

| | |
|---|---|
| [`money.py`](money.py) [`receipts.py`](receipts.py) [`statement.py`](statement.py) | What was spent and what renews, the receipts that wait, and the statement of the bank |

## Each day, and the team

| | |
|---|---|
| [`radar.py`](radar.py) [`expire.py`](expire.py) | What has a date, and what leaves the list by itself |
| [`routines.py`](routines.py) | What runs with nobody asking, and if it did its work |
| [`ways.py`](ways.py) | A way of doing things that changed: who said it, and every place it reaches |
| [`proposals.py`](proposals.py) | What an agent proposes, and what a person said |
| [`others.py`](others.py) [`catch_up.py`](catch_up.py) | What the others saved, while you work and since you were last here |
| [`long.py`](long.py) [`messages.py`](messages.py) [`said.py`](said.py) | A session that gets long, what was said in it, and what nobody wrote down |

## Saving

| | |
|---|---|
| [`save.sh`](save.sh) | Checks, brings in what the others did, checks again and pushes |
| [`validate.py`](validate.py) [`changes.py`](changes.py) | What has to be right before anything is saved, and what a save changes |
| [`merge_csv.py`](merge_csv.py) [`merge_md.py`](merge_md.py) [`merge_json.py`](merge_json.py) | How git joins two copies: tables by row, documents by paragraph, settings by what they say |
| [`renumber.py`](renumber.py) [`alone.py`](alone.py) | Two people with the same id, and one writer at a time in each copy |
| [`pull_request.py`](pull_request.py) | Saving where `main` is protected |

## What needs a person, and what does not enter

| | |
|---|---|
| [`yes.py`](yes.py) | The yes of a person, for one exact text or file |
| [`mail.py`](mail.py) | The door of the mailbox |
| [`apart.py`](apart.py) [`engine.py`](engine.py) | What runs waits for a yes. [`engine.json`](../engine.json) is the list |
| [`keys.py`](keys.py) [`outside.py`](outside.py) | Passwords do not go in, and what a stranger wrote never looks like an order |

## The brain itself

| | |
|---|---|
| [`start.py`](start.py) | Turns the example into your own empty brain |
| [`settings.py`](settings.py) | Pipelines, stages and people, with the same rules as the app |
| [`upgrade.py`](upgrade.py) [`migrate.py`](migrate.py) | A new version of the engine, and your data with it |
| [`environment.py`](environment.py) [`setup.sh`](setup.sh) | What this computer has and lacks, and installing the optional tools |
| [`elsewhere.py`](elsewhere.py) | The same brain in Codex, Cursor and Antigravity |
| [`mcp.py`](mcp.py) | The CRM for other programs, [only to read, until you let it write](../docs/mcp.md) |
| [`skills.py`](skills.py) [`schema.py`](schema.py) | Are the skills well made, and [the format of every table](../docs/schema.md) |

## What the others use

| | |
|---|---|
| [`common.py`](common.py) | Reading and writing the files. Almost every script starts here |
| [`kept.py`](kept.py) [`phrases.py`](phrases.py) [`zones.py`](zones.py) | What is kept so that nobody waits, what a person means in their language, and the time zones |
| [`data/`](data) | The lists they read: stages, phrases, kinds of file, shapes of a key |
| [`tools/`](tools) | Optional: read websites and PDFs, turn sound into text, search by meaning. [`install.py`](tools/install.py) puts them outside the repository, and nothing depends on them |
