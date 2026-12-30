---
name: settings
description: Changes how the brain works for this company, which is the pipelines and their stages, the people, the lists, the fields of their own, the goal, the rules for messages, the logo, and the skills or plugins that come from somebody else. Use it when somebody wants to rename, add, move or remove a stage or a pipeline, has renewals, partners or investors to follow, says that somebody joined or left, wants to install a skill or a plugin, asks for a new field or type of company, or says that the tool does not speak like them.
---

# Change the settings

A stage or a person is a name in hundreds of rows. Changing it by hand in `brain.json` leaves deals in a stage that does not exist, and nobody sees them again. The script changes the file and the rows together, and refuses what would break them. The app does the same in Settings, with the same rules.

## Pipelines

```
python3 scripts/settings.py pipeline list
python3 scripts/settings.py pipeline add --from expansion
python3 scripts/settings.py pipeline add "Fairs" --about "Who we met at a fair"
python3 scripts/settings.py pipeline rename "Fairs" "Events"
python3 scripts/settings.py pipeline set "Events" --about "Fairs and dinners" --customers no
python3 scripts/settings.py pipeline move "Partners" --first
python3 scripts/settings.py pipeline remove "Events" --to "New business"
```

- **Another pipeline only when the steps are different**, or when a win means something else. Another country or person is a view. [playbooks/pipelines.md](../../../playbooks/pipelines.md) has the reasons and the usual names.
- **`list` says what is ready to add**: software, self_serve, services, marketplace, hardware, distributors, expansion, partners, fundraising. Start from one of them and change its words.
- `--customers no` is for the ones whose win does not pay us, like partners or investors. They do not count as customers anywhere.
- The first pipeline is the one that the goal counts. A deal that says nothing is in it.
- A brain that has only `stages` works as it is. The first `pipeline` command that changes something moves it over, and `pipeline upgrade` does only that.

## Stages

```
python3 scripts/settings.py stage list
python3 scripts/settings.py stage rename "Contacted" "Enquiry"
python3 scripts/settings.py stage add "Legal" --after "Proposal" --pipeline "New business" --about "Their lawyer reads the contract" --proof "They told us who reads it and by when" --needs next_date
python3 scripts/settings.py stage set "Pilot" --about "A month with their own data" --proof "They gave us the day it ends"
python3 scripts/settings.py stage add "Declined by us" --result lost
python3 scripts/settings.py stage move "Legal" --after "Pilot"
python3 scripts/settings.py stage remove "Legal" --to "Negotiation" --pipeline "New business"
```

- **Rename, do not remove and add.** With a new name, the deals and their history stay.
- **Removing a stage with deals needs `--to`.** Ask where they go. Say how many there are and which ones.
- **`--proof` is what they did to be there**, and it is the line that decides if a deal moves. "They asked for the price" is theirs. "Proposal sent" is ours. "Interested" is an opinion. If two people would put the same deal in different stages, say it before you add it.
- Two pipelines can have a stage with the same name. Then say which one with `--pipeline`.
- A deal can be won or lost in more than one way. There is always one stage at least of each kind: open, won and lost.
- **A stage can say what to do when a deal comes in**: `stage then "Proposal" "Ask if they have read it" --days 3 --kind call`. It becomes the next step of the deal when nobody gave another, and nothing is sent. Set it when they tell you how they always go on after a stage. `--none` takes it away.
- What a stage needs is asked from whoever moves a deal there. Few things, and only what is really needed to go on.

## People

```
python3 scripts/settings.py person add "Leo Font" --email leo@example.com --role "Product"
python3 scripts/settings.py person left "Leo" --to "Ana"
```

- Somebody who leaves is never deleted. What they did keeps their name, and what they carried goes to somebody else. Ask to whom.
- Access to the repository is given and taken on GitHub, by a person. Say it, because the script does not do it.

## The rest

| They want | Where |
|---|---|
| A type of company, a channel, a level of fit, a reason for losing, a category of expense | The app, Settings, Lists. A new name changes every row in the same save |
| Something that has no column | The app, Settings, Your own fields. First look if a column has it already |
| The goal | `goals.md`, the sentence in bold under "The goal" |
| How many cold messages a day, their hours, when a campaign stops, how long we wait | The app, Settings, Campaigns. It is `campaigns` in `brain.json`, and a campaign that exists has its own in its page |
| Words that we never write | The app, Settings, Rules for messages, or `playbooks/guard.json` |
| The logo | The app, Settings, Company. An SVG. By hand, a file in `brand/` and its path in `logo`, in `brain.json` |
| A new name for a column, another word for won and lost, no check before saving | It cannot be done. The app says why, in What does not change here |

## A skill or a plugin from somebody else

A skill is text that you obey, and its programs run with the permissions of whoever opens the session. So it is read before it comes in:

1. Download it to a folder outside the repository. `python3 scripts/skills.py look <folder>` lists the lines that send, delete, read keys or hide something, and says if it has a licence. **Then read it whole.** The list finds the clumsy ones.
2. Is there one here that does the same? Two skills for one thing start at the wrong time. Improve ours.
3. Show the person what it does, what it could reach and its licence. With their yes, copy it to `.claude/skills/<name>/` with its licence, and `python3 scripts/skills.py keep <name> --from <link> --licence MIT --by <who read it>`.

From then on, `python3 scripts/skills.py` says if it is not the one that was read.

**A plugin that begins with an interview** (many do: "tell me about your company, your customers, your positions") is answered with what is already written here: `context/company.md`, `context/customers.md`, `playbooks/pricing.md`, `playbooks/contracts.md`, `playbooks/brand.md`. Answer from the pages, say which one each answer comes from, leave as "not decided" what is not there, and ask the person only that. Do not give it anything about a customer or a person.

If you have to write `brain.json` by hand, change one thing, keep one entry in each line, and run `python3 scripts/validate.py`.

## Finish

Tell the person what changed in their words: "Trial is called Free test now, and its 3 deals are where they were". Then the skill `save`.

## Never

- Remove a stage, a person or a word of a list because it is not used today. Ask.
- Change what a stage needs to let one deal through. Ask for the fact that is missing.
