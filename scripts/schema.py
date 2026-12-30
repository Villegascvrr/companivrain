#!/usr/bin/env python3
"""docs/schema.md, made from the code that checks the tables. Nobody writes it by hand, so it cannot say something else.

  python3 scripts/schema.py             prints it
  python3 scripts/schema.py --write     writes docs/schema.md
  python3 scripts/schema.py --check     exit 1 if docs/schema.md is old. The tests do this

A new column needs its sentence in SAYS, and a new table in TABLES. Without them this stops.
"""
import json
import sys

import proposals
import validate
from common import (BUYERS, COMMENTS, COMPANIES, DEALS, DO_NOT_CONTACT, EVENTS, EXPENSES, EXPERIMENTS, FACTS, FOLLOW_UPS, FORECASTS, INBOX, LOG, PEOPLE, PROPOSALS, ROUTINE_LOG, ROUTINE_SETTLED, SEEN, SOURCES,
                    STAGE_HISTORY, SUBSCRIPTIONS, VIEWS, WAYS, read, write)
from facts import WAYS as WAYS_TO_KNOW
from market import LIMITS
from migrate import SCHEMA

PAGE = "docs/schema.md"
QUEUE, SENT = "campaigns/<id>/queue.csv", "campaigns/<id>/sent.csv"
TABLES = {  # what one row is
    COMPANIES: "A company: a customer, somebody who could be one, a supplier or a partner.",
    PEOPLE: "Somebody we know, in a company or on their own.",
    FACTS: "One thing that we know of a company or a person, where it comes from and how sure we are. Two that disagree stay until a person settles it.",
    DEALS: "Something that we are trying to sell, from the first contact to the end.",
    BUYERS: "Somebody who has a say in a deal: what they decide and where they stand.",
    FORECASTS: "What we said that a deal would do before a day, to compare it later with what happened.",
    EXPERIMENTS: "A test of two ways of doing something, with the size and the day to decide written before it starts.",
    STAGE_HISTORY: "A deal that changed stage. A save writes it, and nobody has to.",
    LOG: "A call, a visit or a message. Rows are added, and a draft becomes `out` when a person says that it went.",
    FOLLOW_UPS: "Something with a date and an owner.",
    DO_NOT_CONTACT: "An address, or a whole domain, that nobody writes to.",
    QUEUE: "One company in a campaign, and where it is. The texts are in the folder `messages/` of the campaign.",
    SENT: "A message as it went out. Rows are added and never changed.",
    ROUTINE_LOG: "One run of something that runs by itself, and what it left.",
    ROUTINE_SETTLED: "What a person decided about a run that failed or was missing.",
    EXPENSES: "Something that was paid.",
    INBOX: "A receipt that somebody sent from the app. The agent writes the expense and answers here.",
    SUBSCRIPTIONS: "Something that charges us again.",
    SOURCES: "A place where we looked for customers, and whether it is worth going back.",
    EVENTS: "A fair or a meeting of the trade that we went to, or could go to.",
    PROPOSALS: "Something that the agent proposed, and what a person answered.",
    WAYS: "How something is done here, and who changed it.",
    SEEN: "Who has already met a way of working, so that it is not told twice.",
    COMMENTS: "A correction that somebody left in the app.",
    VIEWS: "A screen of the app with its filters, kept with a name.",
}
SAYS = {  # what a column has, for every table. "table column" wins over "column"
    "name": "The name", "aliases": "Other names it goes by, with `;` between them. A message that says one of them finds it",
    "type": "One of `company_types` in `brain.json`, if there are any", "country": "In English", "region": "City or area", "size": "People, sites or whatever says it best",
    "fit": "How good a customer it would be. One of `fits` in `brain.json`", "source": "Where we got it", "notes": "One or two sentences",
    "role": "What they do there", "email": "", "phone": "With the code of the country", "prefers": "How they like to be reached",
    "stage": "One of `stages` in `brain.json`. Each one says what a deal needs to enter it", "value_eur": "What it is worth, in the currency of the company",
    "owner": "The id of a person in `brain.json`", "their_move": "Who has to move now", "next_step": "What happens next", "next_date": "And when",
    "decision_maker": "Who says yes", "lost_reason": "Why it was lost, one of `lost_reasons`, and what they said", "opened": "When it began",
    "closed": "When it ended", "lost_from": "The stage it was lost from", "lost_kind": "The reason, without the words of the customer",
    "date": "When", "channel": "One of `channels` in `brain.json`", "direction": "`in` they wrote, `out` we did, `both` a conversation, `draft` written and not sent",
    "summary": "What was said, or the text of the message", "by": "Who, or `agent`",
    "after": "The last thing that they said that day, when a message written before went out behind it",
    "translation": "The same in the language of the team, for whoever reads it. It is never part of the message",
    "due": "When", "what": "What it is", "kind": "One of `kinds` in `brain.json`", "status": "Where it is",
    "address": "An email, or a domain for everybody in it", "reason": "Why", "until": "Until when. Empty is for ever",
    "company": "Its name, when it is not in the CRM yet", "segment": "Which part of the list it is in", QUEUE + " reason": "Why we write to this one, in one sentence",
    "evidence": "Where that can be read", "language": "Of the message", "variant": "Which text, when two are tried",
    "step": "Which message is the next one: 1 or 2", QUEUE + " next_date": "When the next message can go", "approved_by": "The person who said yes to this text",
    "sent_at": "When the last one went out", "outcome": "What they answered", QUEUE + " name": "Of the person", "greeting": "How the message begins",
    "text_hash": "The fingerprint of the text that was approved. If the text changes, the yes is gone",
    SENT + " address": "Where it went", "subject": "", "text": "Word for word",
    "time": "When it began", "routine": "Its id in `routines/routines.json`", "result": "How it ended", "left": "The files and ids it left, with `;` between them. It is the proof that it ran",
    "slot": "The hour it should have run", "run_id": "The run it is about, if there was one", "how": "What was decided", "why": "In a few words",
    "supplier": "Who is paid", "category": "One of `expense_categories`", "amount": "", "currency": "Like EUR", "amount_eur": "The same in the currency of the company",
    "paid_by": "The id of a person, or `company`", "refund": "Whether we owe it to who paid", "receipt": "Whether there is one",
    "every": "How often it charges", "where": "The file, the row or the screen", "quote": "The words that are wrong", "comment": "What is right",
    "link": "The address of the screen, from `#/app`", "created": "When",
    "match": "The words that a company has in its own source, with `;` between them, so that they can be joined", SOURCES + " link": "Its page", SOURCES + " by": "Who looked",
    "looked_for": "What was asked of it", "found": "How many it gave", "kept": "How many were worth keeping", "minutes": "How long it took",
    "verdict": "Whether to go back", "again_on": "From when it is worth looking again",
    "place": "Where it is", "starts": "The first day", "ends": "The last one", EVENTS + " link": "Its page", "checked": "When somebody looked at that page",
    "goal": "What we want to come back with", "going": "The ids of who goes, with `;` between them", "decide_by": "The last day to decide",
    "rule": "How it is done, in one sentence", "words": "What the person said, word for word", "when": "The words that bring it out, with `;` between them",
    "for": "`all`, a team, a customer or a person", "page": "Where it is explained", "replaces": "The way before, if there was one", "old": "How the old way was written, to find it",
    "changed": "The places that were changed with it", "decided_by": "Who decided it", "who": "The person", "first": "The first time they met it", "last": "And the last one",
    STAGE_HISTORY + " deal_id": "Which deal", "from": "The stage it left", "to": "The one it entered", "answer": "What was done with it", "answered_by": "Who answered", "answered_on": "And when",
    INBOX + " file": "Where the picture or the paper is", INBOX + " note": "What they said about it", INBOX + " answer": "One sentence, for whoever sent it", "expenses": "The ids that came out of it, with `;` between them",
    "title": "What is proposed, in one sentence", PROPOSALS + " why": "The reason for it", PROPOSALS + " file": "The document that would change", "answered": "The day of the answer",
    "field": "Which column, or which condition of the profile", "value": "What it says", "sure": "How we know: see `scripts/facts.py`",
    FACTS + " quote": "The words that say it", "over": "The fact that it takes the place of",
    BUYERS + " deal_id": "Which deal", BUYERS + " who": "Their name, also when they are not in the CRM", "stance": "Whether they want it", BUYERS + " why": "How we know", BUYERS + " checked": "When somebody last looked",
    FORECASTS + " until": "The day it is about", FORECASTS + " deal_id": "Which deal", "call": "How sure we were", FORECASTS + " why": "What we knew then",
    EXPERIMENTS + " kind": "What is being tested", "hypothesis": "What we expect to see, and why", "group_a": "Who is in the first group, as conditions", "group_b": "And in the second",
    "count": "What is counted", EXPERIMENTS + " size": "How many each group needs", EXPERIMENTS + " starts": "When", EXPERIMENTS + " result": "Which one won, or `none`", "learned": "What we do from now on",
    "action": "Which change, by its short name", "decision": "What they said", "note": "And why",
}
SETTINGS = {  # what is in brain.json
    "schema_version": "Which formats this brain has. `scripts/migrate.py` brings an old one to the ones of now",
    "company": "The name", "what": "What it does, in one sentence", "timezone": "Where the team is, like `Europe/Madrid`. Without it, the time of each computer",
    "currency": "Three letters", "quiet_days": "After how many days without news a deal is quiet",
    "people": "Who works here: `id`, `name`, `email`, `emails`, `role`, `github`, and `left` with the date of who is gone",
    "pipelines": "The roads of a deal: `id`, `name`, `about`, `customers` (false when a win there is not somebody who pays) and `stages`",
    "stages": "Before there were pipelines, the stages of the only one. It still works. In both places a stage is: `id`, `name`, `needs` (what a deal has to have to enter), `result` (`won` or `lost`, in the last ones), `quiet_days`, `chance`",
    "retired": "Stages that were removed, and where their deals went", "fields": "Columns of your own in `companies`, `people` and `deals`: `id`, `name`, `type` (%s), `options`" % ", ".join(validate.FIELD_TYPES),
    "channels": "How people talk to us", "kinds": "The kinds of follow-up", "fits": "The levels of a customer, the best one first",
    "company_types": "Words for the type of a company", "lost_reasons": "Why deals are lost", "expense_categories": "What money goes on",
    "campaigns": "What a new campaign starts with: `channel`, `daily_limit`, `hours`, `second_after`, `stop_if`, `spoken_days`, `silence_days`, `later_days`",
    "mail": "Who sends the emails: `send` is `by_hand` or `after_yes`", "saving": "How a save reaches the others: `how` is `direct` or `pull_request`, and `review` is what waits for a person",
    "gtm": "What the plan counts with: `answer_days` and `answered_by` for who writes to us, `cost_categories` and `margin` for what a customer costs",
    "sidebar": "What is hidden in the app",
}


def kind(table, col):
    if col in validate.DATES:
        return "date"
    if col in validate.AMOUNTS.get(table, ()):
        return "number"
    allowed = validate.VALUES.get(("queue" if table == QUEUE else table, col))
    if allowed:
        return ", ".join("`%s`" % v for v in sorted(filter(None, allowed)))
    if col in validate.LINKS:
        return "id of `%s`" % validate.LINKS[col]
    if col == "queue_id":
        return "id of `%s`" % QUEUE
    return "text"


def columns(table):
    """(name, whether every table has it) of each column."""
    have = {QUEUE: validate.QUEUE, SENT: validate.SENT}.get(table) or validate.COLUMNS[table]
    late = {DEALS: validate.CLOSING, DO_NOT_CONTACT: ("until",), LOG: ("translation", "after"), COMMENTS: ("answer", "answered_by", "answered_on"), PROPOSALS: proposals.CHANGE}.get(table, ())
    return [(c, True) for c in have.split(",")] + [(c, False) for c in late]


def says(table, col):
    found = SAYS.get("%s %s" % (table, col), SAYS.get(col))
    if found is None:
        if col in validate.LINKS or col == "queue_id":
            return "Whose it is"
        sys.exit("The column %s of %s has no sentence in SAYS of scripts/schema.py" % (col, table))
    return found


def page():
    missing = set(validate.COLUMNS) - set(TABLES)
    if missing:
        sys.exit("These tables are not in TABLES of scripts/schema.py: %s" % ", ".join(sorted(missing)))
    out = ["# The formats", "",
           "This page is made by [`scripts/schema.py`](../scripts/schema.py) from the code that checks each save, [`scripts/validate.py`](../scripts/validate.py). "
           "Do not change it by hand. The formats are version %d (`schema_version` in `brain.json`)." % SCHEMA, "",
           "Every table is a CSV file in UTF-8, with a comma between cells and its names in the first line. The first column is the id, and no two rows have the same. "
           "You can add columns of your own, and the engine keeps them. A table that you make yourself is in `tables/`, and `tables` in `brain.json` says its columns. A date is `YYYY-MM-DD`. A number has a point and no thousands, like `3640.50`.", "",
           "```mermaid", "erDiagram"]
    ends = {COMPANIES: "COMPANY", PEOPLE: "PERSON", DEALS: "DEAL", LOG: "INTERACTION", FOLLOW_UPS: "FOLLOW_UP", QUEUE: "QUEUE_ROW", SENT: "SENT_MESSAGE"}
    for table, name in ends.items():
        cols = [c for c, _ in columns(table)]
        for col, target in {**validate.LINKS, "queue_id": QUEUE}.items():
            if col in cols[1:]:
                out.append("  %s ||--o{ %s : %s" % (ends[target], name, col))
    out += ["```", ""]
    for table, what in TABLES.items():
        out += ["## `%s`" % table, "", what, "", "| Column | What it has | Values |", "|---|---|---|"]
        for i, (col, always) in enumerate(columns(table)):
            if i == 0:
                notes, values = "The id" if table != DO_NOT_CONTACT else says(table, col), "text, not repeated"
            else:
                notes, values = says(table, col), kind(table, col)
                if validate.DATES.get(col):
                    values += ", always"
                if not always:
                    notes += ". Old tables do not have it, and `migrate.py` adds it"
            out.append("| `%s` | %s | %s |" % (col, notes or col.capitalize(), values))
        out.append("")
    defaults = json.loads(read("scripts/data/defaults.json"))
    lost = set(defaults) - set(SETTINGS)
    if lost:
        sys.exit("These keys of brain.json are not in SETTINGS of scripts/schema.py: %s" % ", ".join(sorted(lost)))
    out += ["## `brain.json`", "", "Who the company is and how it works. It is changed in the app, in Settings, or with `scripts/settings.py`. "
            "Keys that the engine does not know are kept.", "", "| Key | What it has | Without it |", "|---|---|---|"]
    for key, what in SETTINGS.items():
        d = defaults.get(key)
        out.append("| `%s` | %s | %s |" % (key, what, "" if d in (None, "", []) else "the list of `scripts/data/defaults.json`" if isinstance(d, (list, dict)) else "`%s`" % d))
    out += ["", "## `%s`" % LIMITS, "", "What each paid service may spend. One that is not here is off. A higher number counts, and reaches the others, when a person says yes to it: `engine.json` has it in `settings`.", "",
            "| Key | What it has |", "|---|---|", "| `providers` | A list of `id` (%s) and `month`, the credits it can use in a month |" % " or ".join("`%s`" % w for w, (name, _) in WAYS_TO_KNOW.items() if name.endswith(", paid"))]
    out += ["", "## Documents", "", "Every Markdown file with something of the company starts with a header with %s. `status` is `live` or `archived`. "
            "Links between files have to go somewhere. `STATE.md` has at most %s characters, because every session reads it." % (
                ", ".join("`%s`" % h for h in validate.HEADER), format(validate.STATE_MAX, ",")), "",
            "## What is the engine and what is yours", "", "[`engine.json`](../engine.json) has the list. A new version replaces these, and never something that a person has written:", "",
            ", ".join("`%s`" % p for p in json.loads(read("engine.json"))["engine"]["paths"]) + "."]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    text = page()
    if sys.argv[1:] == ["--write"]:
        write(PAGE, text)
    elif sys.argv[1:] == ["--check"]:
        if read(PAGE) != text:
            sys.exit("%s is old. Run python3 scripts/schema.py --write" % PAGE)
    elif sys.argv[1:]:
        sys.exit(__doc__)
    else:
        print(text, end="")
