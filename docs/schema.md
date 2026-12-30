# The formats

This page is made by [`scripts/schema.py`](../scripts/schema.py) from the code that checks each save, [`scripts/validate.py`](../scripts/validate.py). Do not change it by hand. The formats are version 3 (`schema_version` in `brain.json`).

Every table is a CSV file in UTF-8, with a comma between cells and its names in the first line. The first column is the id, and no two rows have the same. You can add columns of your own, and the engine keeps them. A table that you make yourself is in `tables/`, and `tables` in `brain.json` says its columns. A date is `YYYY-MM-DD`. A number has a point and no thousands, like `3640.50`.

```mermaid
erDiagram
  COMPANY ||--o{ PERSON : company_id
  COMPANY ||--o{ DEAL : company_id
  COMPANY ||--o{ INTERACTION : company_id
  PERSON ||--o{ INTERACTION : person_id
  COMPANY ||--o{ FOLLOW_UP : company_id
  COMPANY ||--o{ QUEUE_ROW : company_id
  PERSON ||--o{ QUEUE_ROW : person_id
  QUEUE_ROW ||--o{ SENT_MESSAGE : queue_id
```

## `crm/companies.csv`

A company: a customer, somebody who could be one, a supplier or a partner.

| Column | What it has | Values |
|---|---|---|
| `company_id` | The id | text, not repeated |
| `name` | The name | text |
| `aliases` | Other names it goes by, with `;` between them. A message that says one of them finds it | text |
| `type` | One of `company_types` in `brain.json`, if there are any | text |
| `country` | In English | text |
| `region` | City or area | text |
| `size` | People, sites or whatever says it best | text |
| `fit` | How good a customer it would be. One of `fits` in `brain.json` | text |
| `source` | Where we got it | text |
| `notes` | One or two sentences | text |

## `crm/people.csv`

Somebody we know, in a company or on their own.

| Column | What it has | Values |
|---|---|---|
| `person_id` | The id | text, not repeated |
| `name` | The name | text |
| `aliases` | Other names it goes by, with `;` between them. A message that says one of them finds it | text |
| `company_id` | Whose it is | id of `crm/companies.csv` |
| `role` | What they do there | text |
| `email` | Email | text |
| `phone` | With the code of the country | text |
| `prefers` | How they like to be reached | text |
| `notes` | One or two sentences | text |

## `crm/facts.csv`

One thing that we know of a company or a person, where it comes from and how sure we are. Two that disagree stay until a person settles it.

| Column | What it has | Values |
|---|---|---|
| `fact_id` | The id | text, not repeated |
| `date` | When | date, always |
| `company_id` | Whose it is | id of `crm/companies.csv` |
| `person_id` | Whose it is | id of `crm/people.csv` |
| `field` | Which column, or which condition of the profile | text |
| `value` | What it says | text |
| `sure` | How we know: see `scripts/facts.py` | `accepted`, `inferred`, `nothing`, `pattern`, `provider`, `published`, `reported`, `seen`, `told`, `written` |
| `source` | Where we got it | text |
| `quote` | The words that say it | text |
| `by` | Who, or `agent` | text |
| `over` | The fact that it takes the place of | text |

## `crm/deals.csv`

Something that we are trying to sell, from the first contact to the end.

| Column | What it has | Values |
|---|---|---|
| `deal_id` | The id | text, not repeated |
| `company_id` | Whose it is | id of `crm/companies.csv` |
| `name` | The name | text |
| `stage` | One of `stages` in `brain.json`. Each one says what a deal needs to enter it | text |
| `value_eur` | What it is worth, in the currency of the company | number |
| `owner` | The id of a person in `brain.json` | text |
| `their_move` | Who has to move now | `them`, `us` |
| `next_step` | What happens next | text |
| `next_date` | And when | date |
| `decision_maker` | Who says yes | text |
| `lost_reason` | Why it was lost, one of `lost_reasons`, and what they said | text |
| `opened` | When it began | date, always |
| `closed` | When it ended. Old tables do not have it, and `migrate.py` adds it | date |
| `lost_from` | The stage it was lost from. Old tables do not have it, and `migrate.py` adds it | text |
| `lost_kind` | The reason, without the words of the customer. Old tables do not have it, and `migrate.py` adds it | text |

## `crm/buyers.csv`

Somebody who has a say in a deal: what they decide and where they stand.

| Column | What it has | Values |
|---|---|---|
| `buyer_id` | The id | text, not repeated |
| `deal_id` | Which deal | id of `crm/deals.csv` |
| `person_id` | Whose it is | id of `crm/people.csv` |
| `who` | Their name, also when they are not in the CRM | text |
| `role` | What they do there | `can-stop`, `decides`, `defends`, `pays`, `uses` |
| `stance` | Whether they want it | `against`, `for`, `neutral`, `unknown` |
| `why` | How we know | text |
| `checked` | When somebody last looked | date |

## `crm/forecasts.csv`

What we said that a deal would do before a day, to compare it later with what happened.

| Column | What it has | Values |
|---|---|---|
| `forecast_id` | The id | text, not repeated |
| `date` | When | date, always |
| `until` | The day it is about | date |
| `deal_id` | Which deal | id of `crm/deals.csv` |
| `call` | How sure we were | `could`, `in`, `likely`, `out` |
| `value_eur` | What it is worth, in the currency of the company | number |
| `why` | What we knew then | text |
| `by` | Who, or `agent` | text |

## `crm/experiments.csv`

A test of two ways of doing something, with the size and the day to decide written before it starts.

| Column | What it has | Values |
|---|---|---|
| `experiment_id` | The id | text, not repeated |
| `name` | The name | text |
| `kind` | What is being tested | `channel`, `message`, `offer`, `price` |
| `hypothesis` | What we expect to see, and why | text |
| `group_a` | Who is in the first group, as conditions | text |
| `group_b` | And in the second | text |
| `count` | What is counted | text |
| `size` | How many each group needs | text |
| `starts` | When | date |
| `decide_by` | The last day to decide | date |
| `status` | Where it is | `done`, `planned`, `running`, `stopped` |
| `result` | Which one won, or `none` | `a`, `b`, `none` |
| `learned` | What we do from now on | text |
| `owner` | The id of a person in `brain.json` | text |

## `crm/stage-history.csv`

A deal that changed stage. A save writes it, and nobody has to.

| Column | What it has | Values |
|---|---|---|
| `move_id` | The id | text, not repeated |
| `date` | When | date, always |
| `deal_id` | Which deal | id of `crm/deals.csv` |
| `from` | The stage it left | text |
| `to` | The one it entered | text |
| `by` | Who, or `agent` | text |

## `crm/interactions.csv`

A call, a visit or a message. Rows are added, and a draft becomes `out` when a person says that it went.

| Column | What it has | Values |
|---|---|---|
| `interaction_id` | The id | text, not repeated |
| `date` | When | date, always |
| `company_id` | Whose it is | id of `crm/companies.csv` |
| `person_id` | Whose it is | id of `crm/people.csv` |
| `channel` | One of `channels` in `brain.json` | text |
| `direction` | `in` they wrote, `out` we did, `both` a conversation, `draft` written and not sent | `both`, `draft`, `in`, `out` |
| `summary` | What was said, or the text of the message | text |
| `by` | Who, or `agent` | text |
| `translation` | The same in the language of the team, for whoever reads it. It is never part of the message. Old tables do not have it, and `migrate.py` adds it | text |
| `after` | The last thing that they said that day, when a message written before went out behind it. Old tables do not have it, and `migrate.py` adds it | text |

## `crm/follow-ups.csv`

Something with a date and an owner.

| Column | What it has | Values |
|---|---|---|
| `followup_id` | The id | text, not repeated |
| `due` | When | date, always |
| `owner` | The id of a person in `brain.json` | text |
| `company_id` | Whose it is | id of `crm/companies.csv` |
| `what` | What it is | text |
| `kind` | One of `kinds` in `brain.json` | text |
| `status` | Where it is | `done`, `dropped`, `open`, `waiting` |
| `source` | Where we got it | text |

## `crm/do-not-contact.csv`

An address, or a whole domain, that nobody writes to.

| Column | What it has | Values |
|---|---|---|
| `address` | An email, or a domain for everybody in it | text, not repeated |
| `date` | When | date, always |
| `reason` | Why | text |
| `source` | Where we got it | text |
| `until` | Until when. Empty is for ever. Old tables do not have it, and `migrate.py` adds it | date |

## `campaigns/<id>/queue.csv`

One company in a campaign, and where it is. The texts are in the folder `messages/` of the campaign.

| Column | What it has | Values |
|---|---|---|
| `queue_id` | The id | text, not repeated |
| `company_id` | Whose it is | id of `crm/companies.csv` |
| `person_id` | Whose it is | id of `crm/people.csv` |
| `company` | Its name, when it is not in the CRM yet | text |
| `segment` | Which part of the list it is in | text |
| `reason` | Why we write to this one, in one sentence | text |
| `evidence` | Where that can be read | text |
| `language` | Of the message | text |
| `variant` | Which text, when two are tried | text |
| `status` | Where it is | `approved`, `bounced`, `proposed`, `replied`, `sent`, `skipped`, `stopped` |
| `step` | Which message is the next one: 1 or 2 | text |
| `next_date` | When the next message can go | date |
| `approved_by` | The person who said yes to this text | text |
| `sent_at` | When the last one went out | date |
| `outcome` | What they answered | `auto-reply`, `interested`, `no`, `no-answer`, `not-now`, `wrong-person` |
| `notes` | One or two sentences | text |
| `name` | Of the person | text |
| `greeting` | How the message begins | text |
| `email` | Email | text |
| `text_hash` | The fingerprint of the text that was approved. If the text changes, the yes is gone | text |

## `campaigns/<id>/sent.csv`

A message as it went out. Rows are added and never changed.

| Column | What it has | Values |
|---|---|---|
| `sent_id` | The id | text, not repeated |
| `queue_id` | Whose it is | id of `campaigns/<id>/queue.csv` |
| `step` | Which message is the next one: 1 or 2 | text |
| `date` | When | date, always |
| `by` | Who, or `agent` | text |
| `address` | Where it went | text |
| `subject` | Subject | text |
| `text` | Word for word | text |

## `routines/routine-log.csv`

One run of something that runs by itself, and what it left.

| Column | What it has | Values |
|---|---|---|
| `run_id` | The id | text, not repeated |
| `date` | When | date, always |
| `time` | When it began | text |
| `routine` | Its id in `routines/routines.json` | text |
| `result` | How it ended | `failed`, `nothing`, `ok` |
| `left` | The files and ids it left, with `;` between them. It is the proof that it ran | text |
| `notes` | One or two sentences | text |

## `routines/routine-settled.csv`

What a person decided about a run that failed or was missing.

| Column | What it has | Values |
|---|---|---|
| `settled_id` | The id | text, not repeated |
| `date` | When | date, always |
| `by` | Who, or `agent` | text |
| `routine` | Its id in `routines/routines.json` | text |
| `slot` | The hour it should have run | text |
| `run_id` | The run it is about, if there was one | text |
| `how` | What was decided | `again`, `not-needed`, `seen` |
| `left` | The files and ids it left, with `;` between them. It is the proof that it ran | text |
| `why` | In a few words | text |

## `money/expenses.csv`

Something that was paid.

| Column | What it has | Values |
|---|---|---|
| `expense_id` | The id | text, not repeated |
| `date` | When | date, always |
| `what` | What it is | text |
| `supplier` | Who is paid | text |
| `category` | One of `expense_categories` | text |
| `amount` | Amount | number |
| `currency` | Like EUR | text |
| `amount_eur` | The same in the currency of the company | number |
| `paid_by` | The id of a person, or `company` | text |
| `refund` | Whether we owe it to who paid | `done`, `pending` |
| `receipt` | Whether there is one | `missing`, `yes` |
| `notes` | One or two sentences | text |

## `money/inbox.csv`

A receipt that somebody sent from the app. The agent writes the expense and answers here.

| Column | What it has | Values |
|---|---|---|
| `receipt_id` | The id | text, not repeated |
| `date` | When | date, always |
| `by` | Who, or `agent` | text |
| `file` | Where the picture or the paper is | text |
| `note` | What they said about it | text |
| `status` | Where it is | `asked`, `done`, `dropped`, `new` |
| `answer` | One sentence, for whoever sent it | text |
| `answered_by` | Who answered | text |
| `answered_on` | And when | date |
| `expenses` | The ids that came out of it, with `;` between them | text |

## `money/subscriptions.csv`

Something that charges us again.

| Column | What it has | Values |
|---|---|---|
| `subscription_id` | The id | text, not repeated |
| `name` | The name | text |
| `supplier` | Who is paid | text |
| `amount` | Amount | number |
| `currency` | Like EUR | text |
| `every` | How often it charges | `month`, `year` |
| `next_date` | And when | date |
| `owner` | The id of a person in `brain.json` | text |
| `status` | Where it is | `active`, `cancelled` |
| `notes` | One or two sentences | text |

## `crm/sources.csv`

A place where we looked for customers, and whether it is worth going back.

| Column | What it has | Values |
|---|---|---|
| `source_id` | The id | text, not repeated |
| `date` | When | date, always |
| `by` | Who looked | text |
| `name` | The name | text |
| `match` | The words that a company has in its own source, with `;` between them, so that they can be joined | text |
| `link` | Its page | text |
| `looked_for` | What was asked of it | text |
| `found` | How many it gave | text |
| `kept` | How many were worth keeping | text |
| `minutes` | How long it took | text |
| `verdict` | Whether to go back | `again`, `never`, `not-tried`, `once` |
| `again_on` | From when it is worth looking again | date |
| `notes` | One or two sentences | text |

## `crm/events.csv`

A fair or a meeting of the trade that we went to, or could go to.

| Column | What it has | Values |
|---|---|---|
| `event_id` | The id | text, not repeated |
| `name` | The name | text |
| `match` | The words that a company has in its own source, with `;` between them, so that they can be joined | text |
| `place` | Where it is | text |
| `starts` | The first day | date |
| `ends` | The last one | date |
| `link` | Its page | text |
| `checked` | When somebody looked at that page | date |
| `goal` | What we want to come back with | text |
| `going` | The ids of who goes, with `;` between them | text |
| `status` | Where it is | `done`, `going`, `idea`, `skipped` |
| `decide_by` | The last day to decide | date |
| `notes` | One or two sentences | text |

## `crm/proposals.csv`

Something that the agent proposed, and what a person answered.

| Column | What it has | Values |
|---|---|---|
| `proposal_id` | The id | text, not repeated |
| `date` | When | date, always |
| `action` | Which change, by its short name | text |
| `decision` | What they said | `approved`, `done`, `proposed`, `rejected` |
| `by` | Who, or `agent` | text |
| `note` | And why | text |
| `title` | What is proposed, in one sentence. Old tables do not have it, and `migrate.py` adds it | text |
| `why` | The reason for it. Old tables do not have it, and `migrate.py` adds it | text |
| `file` | The document that would change. Old tables do not have it, and `migrate.py` adds it | text |
| `answered` | The day of the answer. Old tables do not have it, and `migrate.py` adds it | date |

## `playbooks/ways.csv`

How something is done here, and who changed it.

| Column | What it has | Values |
|---|---|---|
| `way_id` | The id | text, not repeated |
| `date` | When | date, always |
| `by` | Who, or `agent` | text |
| `rule` | How it is done, in one sentence | text |
| `words` | What the person said, word for word | text |
| `why` | In a few words | text |
| `when` | The words that bring it out, with `;` between them | text |
| `for` | `all`, a team, a customer or a person | text |
| `page` | Where it is explained | text |
| `replaces` | The way before, if there was one | text |
| `old` | How the old way was written, to find it | text |
| `changed` | The places that were changed with it | text |
| `status` | Where it is | `dropped`, `live`, `replaced`, `waiting` |
| `decided_by` | Who decided it | text |

## `playbooks/ways-seen.csv`

Who has already met a way of working, so that it is not told twice.

| Column | What it has | Values |
|---|---|---|
| `seen_id` | The id | text, not repeated |
| `way_id` | Whose it is | id of `playbooks/ways.csv` |
| `who` | The person | text |
| `first` | The first time they met it | date, always |
| `last` | And the last one | date, always |

## `crm/comments.csv`

A correction that somebody left in the app.

| Column | What it has | Values |
|---|---|---|
| `comment_id` | The id | text, not repeated |
| `date` | When | date, always |
| `by` | Who, or `agent` | text |
| `where` | The file, the row or the screen | text |
| `quote` | The words that are wrong | text |
| `comment` | What is right | text |
| `status` | Where it is | `done`, `dropped`, `open` |
| `answer` | What was done with it. Old tables do not have it, and `migrate.py` adds it | text |
| `answered_by` | Who answered. Old tables do not have it, and `migrate.py` adds it | text |
| `answered_on` | And when. Old tables do not have it, and `migrate.py` adds it | date |

## `crm/views.csv`

A screen of the app with its filters, kept with a name.

| Column | What it has | Values |
|---|---|---|
| `view_id` | The id | text, not repeated |
| `name` | The name | text |
| `link` | The address of the screen, from `#/app` | text |
| `owner` | The id of a person in `brain.json` | text |
| `created` | When | text |

## `brain.json`

Who the company is and how it works. It is changed in the app, in Settings, or with `scripts/settings.py`. Keys that the engine does not know are kept.

| Key | What it has | Without it |
|---|---|---|
| `schema_version` | Which formats this brain has. `scripts/migrate.py` brings an old one to the ones of now |  |
| `company` | The name | `Brain` |
| `what` | What it does, in one sentence |  |
| `timezone` | Where the team is, like `Europe/Madrid`. Without it, the time of each computer |  |
| `currency` | Three letters | `EUR` |
| `quiet_days` | After how many days without news a deal is quiet | `14` |
| `people` | Who works here: `id`, `name`, `email`, `emails`, `role`, `github`, and `left` with the date of who is gone |  |
| `pipelines` | The roads of a deal: `id`, `name`, `about`, `customers` (false when a win there is not somebody who pays) and `stages` |  |
| `stages` | Before there were pipelines, the stages of the only one. It still works. In both places a stage is: `id`, `name`, `needs` (what a deal has to have to enter), `result` (`won` or `lost`, in the last ones), `quiet_days`, `chance` |  |
| `retired` | Stages that were removed, and where their deals went |  |
| `fields` | Columns of your own in `companies`, `people` and `deals`: `id`, `name`, `type` (text, number, date, choice, yesno), `options` |  |
| `channels` | How people talk to us | the list of `scripts/data/defaults.json` |
| `kinds` | The kinds of follow-up | the list of `scripts/data/defaults.json` |
| `fits` | The levels of a customer, the best one first | the list of `scripts/data/defaults.json` |
| `company_types` | Words for the type of a company |  |
| `lost_reasons` | Why deals are lost | the list of `scripts/data/defaults.json` |
| `expense_categories` | What money goes on | the list of `scripts/data/defaults.json` |
| `campaigns` | What a new campaign starts with: `channel`, `daily_limit`, `hours`, `second_after`, `stop_if`, `spoken_days`, `silence_days`, `later_days` | the list of `scripts/data/defaults.json` |
| `mail` | Who sends the emails: `send` is `by_hand` or `after_yes` | the list of `scripts/data/defaults.json` |
| `saving` | How a save reaches the others: `how` is `direct` or `pull_request`, and `review` is what waits for a person | the list of `scripts/data/defaults.json` |
| `gtm` | What the plan counts with: `answer_days` and `answered_by` for who writes to us, `cost_categories` and `margin` for what a customer costs | the list of `scripts/data/defaults.json` |
| `sidebar` | What is hidden in the app |  |

## `playbooks/limits.json`

What each paid service may spend. One that is not here is off. A higher number counts, and reaches the others, when a person says yes to it: `engine.json` has it in `settings`.

| Key | What it has |
|---|---|
| `providers` | A list of `id` (`hunter` or `apollo`) and `month`, the credits it can use in a month |

## Documents

Every Markdown file with something of the company starts with a header with `title`, `updated`, `source`, `status`. `status` is `live` or `archived`. Links between files have to go somewhere. `STATE.md` has at most 6,000 characters, because every session reads it.

## What is the engine and what is yours

[`engine.json`](../engine.json) has the list. A new version replaces these, and never something that a person has written:

`.claude/**`, `CLAUDE.md`, `AGENTS.md`, `.agents/**`, `.codex/**`, `.cursor/**`, `SECURITY.md`, `CHANGELOG.md`, `LICENSE`, `VERSION`, `engine.json`, `release/**`, `.github/**`, `.gitattributes`, `.gitignore`, `scripts/**`, `tests/**`, `web/**`, `docs/**`, `blank/**`, `prompts/**`.
