#!/usr/bin/env python3
"""Checks that must pass before anything is saved. Exit 1 and a list of problems when they do not.

  python3 scripts/validate.py                        everything
  python3 scripts/validate.py --since origin/main    all the tables, and of the documents only what is not the same as there. save.sh does this
  python3 scripts/validate.py --since origin/main --again     the same, and at once if no file and nothing in main has moved since it was right. save.sh does it after a merge
"""
import sys

import kept

AGAIN = __name__ == "__main__" and len(sys.argv) == 4 and sys.argv[3] == "--again" and sys.argv.pop()
if AGAIN and kept.looked_at() and kept.looked_at() == kept.everything_as_it_is(sys.argv[2]):
    print("OK")
    sys.exit(0)

import collections
import datetime
import functools
import json
import os
import re
import urllib.parse

import facts
import keys
import phrases
import recordings
import routines
import ways
import zones
from common import (COMPANIES, DEALS, DO_NOT_CONTACT, EXPENSES, FOLLOW_UPS, LOG, MAIN, PEOPLE, ROOT, ROUTINE_LOG, ROUTINE_SETTLED, SUBSCRIPTIONS,
                    COMMENTS, INBOX, STAGE_HISTORY, VIEWS, SOURCES, EVENTS, PROPOSALS, SEEN, WAYS, FACTS, BUYERS, EXPERIMENTS, FORECASTS, Damaged, NotText,
                    OWN_COLUMNS, OWN_TYPES, all_tables, as_table, aside, bad_address, config, document_paths, front_matter, git, git_folder, left_out, misread, moved_to, outside_code, own_tables, read, read_json, records, settled, stage_name, table,
                    unsaved, write, with_defaults, wrong_campaign, wrong_gtm, wrong_mail, wrong_saving, wrong_then)

COLUMNS = {
    **MAIN,
    DO_NOT_CONTACT: "address,date,reason,source",
    ROUTINE_LOG: "run_id,date,time,routine,result,left,notes",
    ROUTINE_SETTLED: "settled_id,date,by,routine,slot,run_id,how,left,why",
    EXPENSES: "expense_id,date,what,supplier,category,amount,currency,amount_eur,paid_by,refund,receipt,notes",
    SUBSCRIPTIONS: "subscription_id,name,supplier,amount,currency,every,next_date,owner,status,notes",
    COMMENTS: "comment_id,date,by,where,quote,comment,status",
    VIEWS: "view_id,name,link,owner,created",
    STAGE_HISTORY: "move_id,date,deal_id,from,to,by",
    SOURCES: "source_id,date,by,name,match,link,looked_for,found,kept,minutes,verdict,again_on,notes",
    PROPOSALS: "proposal_id,date,action,decision,by,note",
    INBOX: "receipt_id,date,by,file,note,status,answer,answered_by,answered_on,expenses",
    EVENTS: "event_id,name,match,place,starts,ends,link,checked,goal,going,status,decide_by,notes",
    BUYERS: "buyer_id,deal_id,person_id,who,role,stance,why,checked",
    EXPERIMENTS: "experiment_id,name,kind,hypothesis,group_a,group_b,count,size,starts,decide_by,status,result,learned,owner",
    FORECASTS: "forecast_id,date,until,deal_id,call,value_eur,why,by",
    WAYS: ways.COLUMNS,
    SEEN: ways.SEEN_COLUMNS,
    FACTS: facts.COLUMNS,
}
QUEUE = ("queue_id,company_id,person_id,company,segment,reason,evidence,language,variant,status,step,next_date,approved_by,"
         "sent_at,outcome,notes,name,greeting,email,text_hash")
SENT = "sent_id,queue_id,step,date,by,address,subject,text"  # campaigns/<id>/sent.csv. Rows are added and never changed
CAMPAIGN_PHASES = ("draft", "running", "paused", "finished")
ROLES = ("decides", "uses", "pays", "defends", "can-stop")  # what somebody does in a purchase. The same person can do several, one row for each
CALLS = ("in", "likely", "could", "out")
LINKS = {"deal_id": DEALS, "company_id": COMPANIES, "person_id": PEOPLE, "way_id": WAYS}
DATES = {"date": True, "due": True, "opened": True, "next_date": False, "sent_at": False, "closed": False, "until": False, "answered": False, "answered_on": False, "expired": False, "again_on": False, "starts": False,
         "ends": False, "checked": False, "decide_by": False, "first": True, "last": True, "ended": False}  # True: cannot be empty
VALUES = {
    (LOG, "direction"): {"in", "out", "draft", "both"},
    (FOLLOW_UPS, "status"): {"open", "waiting", "done", "dropped"},
    (DEALS, "their_move"): {"us", "them", ""},
    (ROUTINE_LOG, "result"): {"ok", "nothing", "failed"},
    (ROUTINE_SETTLED, "how"): {"again", "seen", "not-needed"},
    (COMMENTS, "status"): {"open", "done", "dropped"},
    (PROPOSALS, "decision"): {"proposed", "approved", "rejected", "done"},
    (INBOX, "status"): {"new", "asked", "done", "dropped"},
    (EXPENSES, "refund"): {"pending", "done", ""},
    (EXPENSES, "receipt"): {"yes", "missing"},
    (SUBSCRIPTIONS, "every"): {"month", "year"},
    (SUBSCRIPTIONS, "status"): {"active", "cancelled"},
    (WAYS, "status"): ways.STATUS,
    ("queue", "status"): {"proposed", "approved", "sent", "replied", "stopped", "bounced", "skipped"},
    (SOURCES, "verdict"): {"again", "once", "never", "not-tried"},
    (FACTS, "sure"): set(facts.SURE),
    (BUYERS, "role"): set(ROLES),
    (BUYERS, "stance"): {"for", "neutral", "against", "unknown"},
    (EXPERIMENTS, "kind"): {"channel", "message", "offer", "price"},
    (EXPERIMENTS, "status"): {"planned", "running", "done", "stopped"},
    (EXPERIMENTS, "result"): {"a", "b", "none", ""},
    (FORECASTS, "call"): set(CALLS),
    (EVENTS, "status"): {"idea", "going", "done", "skipped"},
    ("queue", "outcome"): {"interested", "not-now", "no", "wrong-person", "auto-reply", "no-answer", ""},
}
FIELDS = {"companies": COMPANIES, "people": PEOPLE, "deals": DEALS}  # the tables a company can add its own fields to
FIELD_TYPES = ("text", "number", "date", "choice", "yesno")
# The app and the scripts use these by themselves, so they can change their name and not go.
LOCKED = {"channels": ("email",), "kinds": ("call", "email", "admin")}
AMOUNTS = {EXPENSES: ("amount", "amount_eur"), SUBSCRIPTIONS: ("amount",), DEALS: ("value_eur",), FORECASTS: ("value_eur",)}
AMOUNT = re.compile(r"-?\d{1,15}(\.\d+)?")
HEADER = ("title", "updated", "source", "status")
LINK = re.compile(r"(?<!\\)\]\((<[^>\n]+>|[^)\s]+)\)")
# The other ways to write a link, only to see that it does not run anything: with a title, <address> and [name]: address
ANY_LINK = re.compile(r"(?<!\\)\]\(\s*(<[^>\n]+>|[^)\s]+)\s+[\"'(]|<([a-z][a-z0-9+.-]*:[^>\s]*)>|^ {0,3}\[[^\]\n]+\]:\s*(\S+)", re.I | re.M)
STATE_MAX = 6000
SECRET = keys.ANY


@functools.lru_cache(maxsize=None)  # the same days come again and again
def is_date(v):
    try:
        return datetime.date.fromisoformat(v).isoformat() == v
    except ValueError:
        return False


CLOSING = ("closed", "lost_from", "lost_kind")  # what crm/deals.csv gets the first time that a deal ends
LEAVING = ("ended", "ended_why")  # and what it gets the first time that a customer leaves (scripts/accounts.py left)
PIPELINE = "pipeline"  # and the first time that a deal is in another pipeline than the first


def custom_fields(table):
    """The fields this company added to companies, people or deals."""
    fields = config().get("fields")
    return [{**f, "name": f.get("name") or f["id"]} for f in (fields.get(table) or [] if isinstance(fields, dict) else []) if f.get("id") and not f.get("off")]


def wrong_type(kind, v):
    """What a value should be and is not, or None."""
    if not v:
        return None
    if kind == "number" and not re.fullmatch(r"-?\d+(\.\d+)?", v):
        return "a number"
    if kind == "amount" and not AMOUNT.fullmatch(v.strip()):
        return "a number like 3640.50, with 15 digits at most"
    if kind == "date" and not is_date(v):
        return "a date like 2027-03-16"
    return "yes or no" if kind == "yesno" and v not in ("yes", "no") else None


def bad_value(table, col, v):
    kind = {"value_eur": "amount", "next_date": "date"}.get(col)
    field = next((f for f in custom_fields(table) if f["id"] == col), None)
    wrong = wrong_type(field["type"] if field else kind, v)
    return "%s has to be %s, and this is %r" % (field["name"] if field else col.replace("_", " "), wrong, v) if wrong else None


EMAIL = re.compile(r"[^@\s]+@[^@\s]+")  # no more than this: git takes an address like ana@laptop


def check_config(c, columns):
    """What is wrong with brain.json, in sentences. `columns` is {"companies": [...], "people": [...], "deals": [...]}.

    The app says the same before it saves (web/src/lib/brain/brainJson.ts), so it can never leave a file that stops here.
    """
    out = []

    def say(part, text):
        out.append("brain.json, %s: %s" % (part, text))

    def listed(part, key, what, found):
        """The items of a list with ids. Says which ids are missing, badly written or repeated."""
        if found is None:
            return []
        if not isinstance(found, list) or not all(isinstance(x, dict) for x in found):
            say(part, "%s has to be a list" % key)
            return []
        ids, names = [], []
        for x in found:
            i, name = x.get("id"), x.get("name")
            if not isinstance(i, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", i):
                say(part, "a %s has %s. An id has letters, numbers, - and _" % (what, "the id %s" % i if i else "no id"))
                continue
            if i in ids:
                say(part, "two of them have the id %s" % i)
            ids.append(i)
            if not isinstance(name, str) or not name.strip():
                say(part, "%s has no name" % i)
            elif name.strip().lower() in names and key != "people":
                say(part, "two of them are called %s" % name.strip())
            else:
                names.append(name.strip().lower())
        return [x for x in found if isinstance(x.get("id"), str)]

    def whole_number(v, low, high):
        return isinstance(v, int) and not isinstance(v, bool) and low <= v <= high

    # ---- Company ----
    if not isinstance(c.get("company"), str) or not c["company"].strip():
        say("Company", "the company has no name")
    if c.get("currency") is not None and not (isinstance(c["currency"], str) and re.fullmatch(r"[A-Z]{3}", c["currency"])):
        say("Company", "%s is not a currency. Three capital letters, like EUR" % c["currency"])
    if c.get("timezone") and not is_zone(c["timezone"]):
        say("Company", "%s is not a time zone. They look like Europe/Madrid" % c["timezone"])
    if c.get("language") and not (isinstance(c["language"], str) and re.fullmatch(r"[a-z]{2}", c["language"])):
        say("Company", "the language of the team has to be two letters, like en or fr")
    if c.get("transcribe") and c["transcribe"] not in ("computer", "elevenlabs"):
        say("Company", "recordings become text with computer or elevenlabs, and nothing else")
    if c.get("today") is not None and not (isinstance(c["today"], str) and is_date(c["today"])):
        say("Company", "today is not a date like 2027-03-16. Only an example has a fixed day")
    if c.get("logo") is not None:
        wrong = wrong_logo(c["logo"])
        if wrong:
            say("Company", wrong)
        elif not os.path.isfile(os.path.join(ROOT, c["logo"])):
            say("Company", "the logo %s is not there" % c["logo"])
    if c.get("quiet_days") is not None and not whole_number(c["quiet_days"], 1, 365):
        say("Pipeline", "the days until a deal is quiet have to be a number from 1 to 365")

    # ---- People ----
    people = listed("People", "people", "person", c.get("people"))
    emails = []
    for p in people:
        if p["id"] in ("agent", "company"):
            say("People", "nobody can have the id %s, the tool uses it" % p["id"])
        for key in ("email", "role", "team", "github"):
            if p.get(key) is not None and not isinstance(p[key], str):
                say("People", "the %s of %s has to be a text" % (key, p["id"]))
        email = p["email"].strip().lower() if isinstance(p.get("email"), str) else ""
        if email and not EMAIL.fullmatch(email):
            say("People", "%s is not an email. The one of %s has to be the one that they have in git, like ana@example.com" % (email, p["id"]))
        if email and email in emails:
            say("People", "two people have the email %s" % email)
        emails.append(email)
        more = p.get("emails")
        if more is not None and not (isinstance(more, list) and all(isinstance(x, str) for x in more)):
            say("People", "the emails of %s have to be a list of addresses" % p["id"])
        for other in {x.strip().lower() for x in more or [] if isinstance(x, str)} - {email, ""} if isinstance(more, list) else ():
            if other in emails:
                say("People", "two people have the email %s" % other)
            emails.append(other)
        if p.get("left") and not is_date(str(p["left"])):
            say("People", "the day %s left is not a date" % p["id"])
    if not any(not p.get("left") for p in people):
        say("People", "nobody works here. There has to be at least one person who has not left")

    # ---- Your own fields ----
    fields = {} if c.get("fields") is None else c["fields"]
    if not isinstance(fields, dict):
        say("Your own fields", "fields has to be an object")
        fields = {}
    own = {}
    for table, path in FIELDS.items():
        own[table] = listed("Your own fields", table, "field", fields.get(table))
        builtin = [*COLUMNS[path].split(","), *((*CLOSING, *LEAVING) if path == DEALS else ("written_in",) if path == PEOPLE else ())]
        builtin += [PIPELINE] if path == DEALS and c.get("pipelines") else []
        for f in own[table]:
            if f["id"] in builtin:
                say("Your own fields", "%s is already a column of %s" % (f["id"], path))
            elif f["id"] not in columns[table]:
                say("Your own fields", "%s is not a column of %s yet. Add it to the first line, and a comma to every row" % (f["id"], path))
            if f.get("type") not in FIELD_TYPES:
                say("Your own fields", "%s has no type. It can be %s" % (f["id"], ", ".join(FIELD_TYPES)))
            elif f["type"] == "choice" and not texts(f.get("options")):
                say("Your own fields", "%s is one of a list, and the list is empty" % f["id"])

    # ---- Your own tables ----
    letters = []
    for t in listed("Your own tables", "tables", "table", c.get("tables")):
        i = t["id"]

        def wrong_with(text):
            say("Your own tables", text)
        if not isinstance(t.get("letters"), str) or not re.fullmatch(r"[A-Z]{2}", t["letters"]):
            wrong_with("%s needs two capital letters for the ids of its rows, like BU" % i)
        elif t["letters"] in letters:
            wrong_with("two tables have the letters %s" % t["letters"])
        else:
            letters.append(t["letters"])
        cols = listed("Your own tables", "columns of %s" % i, "column", t.get("columns"))
        if not cols or cols[0].get("type") != "text":
            wrong_with("the first column of %s has to be a text, which is the name of each row" % i)
        for f in cols:
            col, kind = f["id"], f.get("type")
            fixed = OWN_COLUMNS.get(kind) if isinstance(kind, str) else None
            owner = next((k for k, x in OWN_COLUMNS.items() if x == col), None)
            if kind not in OWN_TYPES:
                wrong_with("%s of %s has no type. It can be %s" % (col, i, ", ".join(OWN_TYPES)))
            elif kind == "choice" and not texts(f.get("options")):
                wrong_with("%s of %s is one of a list, and the list is empty" % (col, i))
            if col == "row_id":
                wrong_with("row_id is the column of the ids of %s, so no other one can have that id" % i)
            elif fixed and col != fixed:
                wrong_with("%s of %s is a %s, so its id has to be %s" % (col, i, kind, fixed))
            elif owner and owner != kind:
                wrong_with("%s of %s is only for a %s" % (col, i, owner))
        if t.get("view") is not None:
            v = t["view"] if isinstance(t["view"], dict) else {}
            if v.get("as") not in ("table", "board", "calendar"):
                wrong_with("%s is seen as a table, a board or a calendar" % i)
            elif v.get("by") and v["by"] not in [f["id"] for f in cols]:
                wrong_with("%s is seen by %s, which is not one of its columns" % (i, v["by"]))

    # ---- Pipeline ----
    pipelines, several = [], bool(c.get("pipelines"))
    if several:
        if c.get("stages"):
            say("Pipeline", "there are stages outside the pipelines. Each one goes inside its pipeline")
        pipelines = listed("Pipeline", "pipelines", "pipeline", c["pipelines"])
    elif c.get("stages") is not None:
        pipelines = [{"id": "", "stages": c["stages"]}]
    retired = c.get("retired") or {}
    retired = retired.get("stages") or [] if isinstance(retired, dict) else None
    if not isinstance(retired, list) or not all(isinstance(x, dict) and isinstance(x.get("id"), str) for x in retired):
        say("Pipeline", "retired has to be an object with the list of the stages that were removed")
        retired = []
    gone = [x["id"] for x in retired]
    known = [*columns["deals"], *(f["id"] for f in own["deals"])]
    where_is = {}
    kinds = [x.get("id") for x in (c.get("kinds") or with_defaults({"people": [], "stages": []})["kinds"]) if isinstance(x, dict)]
    for p in pipelines:
        stages, results = listed("Pipeline", "stages", "stage", p.get("stages") or []), []
        if p.get("about") is not None and not isinstance(p["about"], str):
            say("Pipeline", "what %s is for has to be a text" % p["id"])
        if p.get("customers") is not None and not isinstance(p["customers"], bool):
            say("Pipeline", "customers of %s has to be true or false" % p["id"])
        for s in stages:
            if s["id"] in gone:
                say("Pipeline", "%s is the id of a stage that was removed. Use another one" % s["id"])
            if where_is.get(s["id"], p["id"]) != p["id"]:
                say("Pipeline", "the stage %s is in %s and in %s. Each one needs an id of its own" % (s["id"], where_is[s["id"]], p["id"]))
            where_is.setdefault(s["id"], p["id"])
            needs = s.get("needs")
            if needs is not None and not isinstance(needs, list):
                say("Pipeline", "what %s needs has to be a list" % s["id"])
                needs = []
            for n in needs or []:
                if n not in known:
                    say("Pipeline", "%s needs %s, which is not a column of %s" % (s["id"], n, DEALS))
            for key in ("about", "proof"):
                if s.get(key) is not None and not isinstance(s[key], str):
                    say("Pipeline", "%s of %s has to be a text" % (key, s["id"]))
            if s.get("result") not in (None, "won", "lost"):
                say("Pipeline", "%s ends in %s. A deal ends won or lost" % (s["id"], s["result"]))
            results.append(settled({**s, "needs": needs or []}).get("result"))
            if s.get("quiet_days") is not None and not whole_number(s["quiet_days"], 1, 365):
                say("Pipeline", "the days until quiet of %s have to be a number from 1 to 365" % s["id"])
            if s.get("chance") is not None and not whole_number(s["chance"], 0, 100):
                say("Pipeline", "the chance of winning of %s has to be a number from 0 to 100" % s["id"])
            wrong = wrong_then(s.get("then"), kinds)
            if wrong:
                say("Pipeline", wrong % s["id"])
        for result, words in ((None, "no stage for the deals that are open"), ("won", "no stage for the deals that are won"),
                              ("lost", 'no stage for the deals that are lost. Add one with "closed": true and "result": "lost"')):
            if (stages or several) and result not in results:  # a brain with no stages at all has no pipeline, and that is fine
                say("Pipeline", "%s has %s" % (p["name"], words) if several and p.get("name") else "there is " + words)

    # ---- Lists ----
    for key, what in (("channels", "channel"), ("kinds", "kind"), ("fits", "level")):
        found = listed("Lists", key, what, c.get(key))
        live = [x["id"] for x in found if not x.get("off")]
        for i in LOCKED.get(key, ()) if found else ():
            if i not in live:
                say("Lists", "%s cannot go from %s, the tool uses it" % (i, key))
    for key in ("company_types", "lost_reasons", "expense_categories"):
        v = c.get(key)
        if v is not None and (not isinstance(v, list) or len(texts(v)) != len(v)):
            say("Lists", "%s has to be a list of words, with none empty" % key)
        elif v and len({x.strip().lower() for x in v}) != len(v):
            say("Lists", "%s has the same word twice" % key)

    # ---- Campaigns ----
    own_campaigns = {} if c.get("campaigns") is None else c["campaigns"]
    if not isinstance(own_campaigns, dict):
        say("Campaigns", "campaigns has to be an object")
        own_campaigns = {}
    for key, v in own_campaigns.items():
        wrong = wrong_campaign(key, v) if v not in (None, "") else None
        if wrong:
            say("Campaigns", "%s has to be %s" % (key, wrong))

    # ---- Claude Code: who sends the emails, and how it saves ----
    for key, wrong in (("mail", wrong_mail), ("saving", wrong_saving)):
        if c.get(key) is not None and wrong(c[key]):
            say("Claude Code", wrong(c[key]))

    # ---- Go to market ----
    if c.get("gtm") is not None and wrong_gtm(c["gtm"]):
        say("Go to market", wrong_gtm(c["gtm"]))
    elif c.get("gtm") and c["gtm"].get("answered_by") and c["gtm"]["answered_by"] not in [p["id"] for p in people if not p.get("left")]:
        say("Go to market", "%s, who answers strangers, does not work here" % c["gtm"]["answered_by"])

    # ---- Sidebar ----
    hidden = c["sidebar"].get("hidden") if isinstance(c.get("sidebar"), dict) else c.get("sidebar")
    if hidden is not None and not (isinstance(c["sidebar"], dict) and isinstance(hidden, list)):
        say("Sidebar", "sidebar has to be an object with the list of what is hidden")
    for i in ("today", "todo", "settings"):
        if isinstance(hidden, list) and i in hidden:
            say("Sidebar", "%s cannot be hidden" % i)
    return out


def texts(v):
    return [x for x in v if isinstance(x, str) and x.strip()] if isinstance(v, list) else []


def wrong_logo(path):
    """The app shows an SVG from any of the two folders, and a PNG only from the one that is published with it."""
    if not isinstance(path, str) or not re.fullmatch(r"(web/public|brand)/[\w./-]+\.(svg|png)", path, re.I | re.A) or ".." in path.split("/"):
        return "the logo has to be an SVG or a PNG in brand/ or in web/public/, like brand/logo.svg"
    if path.lower().endswith(".png") and not path.startswith("web/public/"):
        return "a logo in PNG has to be in web/public/. In brand/ it can only be an SVG"
    return None


def is_zone(name):
    try:
        return bool(zones.zone(name))
    except (ValueError, TypeError):
        return False


def configuration():
    try:
        c = read_json("brain.json")
    except Damaged as e:
        return [str(e)]
    if not isinstance(c, dict):
        return ["brain.json has to be an object, with the company, its people and its pipelines"]
    import apart
    here = c["people"] if isinstance(c.get("people"), list) else []
    waiting = [{"id": p["id"], "name": p["name"]} for p in apart.waiting_people() if p["id"] not in [x.get("id") for x in here if isinstance(x, dict)]]
    return check_config({**c, "people": [*here, *waiting]} if waiting else c, {t: table(path)[0] for t, path in FIELDS.items()})


def known_people():
    """The ids of the team, and of whoever is in main and waits here for a yes: a row that the others saved can be theirs already."""
    import apart
    return {p["id"] for p in [*config()["people"], *apart.waiting_people()]}


def columns(path):
    if path in own_tables():
        return ["row_id", *(c["id"] for c in own_tables()[path]["columns"])]
    return COLUMNS.get(path, SENT if path.endswith("/sent.csv") else QUEUE).split(",")


def tables():
    out, ids, rows_of = [], {}, {}
    people = known_people()
    stages, pipelines = {s["id"]: s["pipeline"] for s in config()["stages"]}, {p["id"]: p["name"] for p in config()["pipelines"]}
    written = bool(json.loads(read("brain.json")).get("pipelines"))  # without them, a column called pipeline is of the company
    own = {path: custom_fields(t) for t, path in FIELDS.items()}
    made = own_tables()
    own.update({path: t["columns"] for path, t in made.items()})
    out += ["%s is described in brain.json, and the file is not there" % p for p in made if not os.path.exists(os.path.join(ROOT, p))]
    folder = os.path.join(ROOT, "tables")
    out += ["tables/%s is not described in brain.json. Make it with scripts/tables.py new, or the app cannot tell what its columns are" % n
            for n in sorted(os.listdir(folder) if os.path.isdir(folder) else []) if n.endswith(".csv") and "tables/" + n not in made]
    values = {**VALUES, (DEALS, "stage"): set(stages), (LOG, "channel"): {x["id"] for x in config()["channels"]},
              (DEALS, "owner"): people, (FOLLOW_UPS, "owner"): people, (LOG, "by"): people | {"agent"}, (FACTS, "by"): people | {"agent"},
              (EXPENSES, "paid_by"): people | {"company"}, (SUBSCRIPTIONS, "owner"): people,
              (ROUTINE_SETTLED, "by"): people, (PROPOSALS, "by"): people | {""}, (INBOX, "by"): people, (EXPERIMENTS, "owner"): people, (FORECASTS, "by"): people | {"agent"}, (INBOX, "answered_by"): people | {"agent", ""}, ("queue", "approved_by"): people | {""}}
    in_queues = {}
    for path in all_tables():
        header, rows = table(path)
        missing = [c for c in columns(path) if c not in header]
        if missing:  # extra columns are welcome
            out.append("%s: missing column %s" % (path, ", ".join(missing)))
            continue
        if header[0] != columns(path)[0]:
            out.append("%s: the first column has to be %s, and it is %s" % (path, columns(path)[0], header[0]))
            continue
        seen = [r[0] for r in rows]
        ids[path], whole = set(seen), [len(r) == len(header) for r in rows]
        if len(ids[path]) < len(seen):
            out += ["%s: id %s is repeated" % (path, i) for i in sorted(i for i, n in collections.Counter(seen).items() if n > 1)]
        out += ["%s: row %s has %d cells, expected %d. A comma without quotes?" % (path, r[0], len(r), len(header)) for r, ok in zip(rows, whole) if not ok]
        rows_of[path] = [d for d, ok in zip(records(path), whole) if ok]
    for path, rows in rows_of.items():
        kind = path if path in COLUMNS or path in made else "sent" if path.endswith("/sent.csv") else "queue"
        key, header = columns(path)[0], set(table(path)[0])
        # What this table has of each kind, worked out once. Most rows have nothing to look at, and there can be 20,000.
        links = [(col, ids.get(target, set())) for col, target in LINKS.items() if col != key and col in header]
        dates = [(col, needed) for col, needed in DATES.items() if path not in made and col in header]
        some = [(col, allowed) for (of, col), allowed in values.items() if of == kind]
        if not (links or dates or some or own.get(path) or path in AMOUNTS or path in made or kind in (INBOX, VIEWS, DEALS, "sent", "queue")):
            continue
        for d in rows:
            where = "%s: %s" % (path, d[key])
            for col, there in links:
                if d[col] and d[col] not in there:
                    out.append("%s points to %s, which does not exist" % (where, d[col]))
            for col, needed in dates:
                if (needed or d[col]) and not is_date(d[col]):
                    out.append("%s has a bad date in %s (%r)" % (where, col, d[col]))
            for col in AMOUNTS.get(path, ()):
                if d[col].strip() and not AMOUNT.fullmatch(d[col].strip()):
                    out.append("%s has %s %r, and it has to be a number like 3640.50" % (where, col, d[col]))
            for f in own.get(path, ()):
                wrong = wrong_type(f.get("type"), d.get(f["id"]))
                if wrong:
                    out.append("%s has %s %r, and it has to be %s" % (where, f["id"], d[f["id"]], wrong))
            if path in made:
                first = made[path]["columns"][0]
                if not d[first["id"]].strip():
                    out.append("%s has no %s, which is what the row is called" % (where, first["name"].lower()))
                if not re.fullmatch(re.escape(made[path]["letters"]) + r"\d{4,}", d[key]):
                    out.append("%s has to be like %s0001" % (where, made[path]["letters"]))
                if d.get("owner") and d["owner"] not in people:
                    out.append("%s has owner %r, who is not in brain.json" % (where, d["owner"]))
            for col, allowed in some:
                # A deal that somebody put in a stage while it was being removed is not a problem: save.sh moves it on.
                if d[col] not in allowed and not (col == "stage" and moved_to(d[col])):
                    out.append("%s has %s %r. It can be %s" % (where, col, d[col], ", ".join(sorted(filter(None, allowed)))))
            if kind == DEALS and written and d.get(PIPELINE) and d["stage"] in stages and d[PIPELINE] != stages[d["stage"]]:
                out.append("%s is in %s, a stage of %s, and its pipeline says %s" % (where, stage_name(d["stage"]), pipelines[stages[d["stage"]]], pipelines.get(d[PIPELINE], repr(d[PIPELINE]))))
            if kind == INBOX:
                out += ["%s points to %s, which does not exist" % (where, e) for e in re.findall(r"[^\s;,]+", d["expenses"]) if e not in {x["expense_id"] for x in rows_of.get(EXPENSES, ())}]
                if d["status"] in ("new", "asked") and not os.path.exists(os.path.join(ROOT, d["file"])):
                    out.append("%s waits, and its file %s is not there" % (where, d["file"] or "has no name, so it"))
            if kind == VIEWS and not re.match(r"#/app(/|\?|$)", d["link"]):
                out.append("%s has a link that does not open a screen of the app (%r). It starts with #/app" % (where, d["link"]))
            if kind == "sent" and d["queue_id"] not in ids.get(path.replace("sent.csv", "queue.csv"), set()):
                out.append("%s points to %s, which is not in its queue" % (where, d["queue_id"]))
            if kind == "queue":
                if d[key] in in_queues:
                    out.append("%s is also in %s. Give the newer one the next free id" % (where, in_queues[d[key]]))
                in_queues[d[key]] = path
                if not d["step"].isdigit():
                    out.append("%s has step %r. It is the number of the message, 1 or 2" % (where, d["step"]))
                if d["status"] == "approved" and not d["approved_by"]:
                    out.append("%s is approved by nobody" % where)
                if d["status"] == "sent" and not d["sent_at"]:
                    out.append("%s is sent, and nobody knows when" % where)
    return out


def campaign(path, meta):
    """The header of a campaign is what decides who gets a message and when, so a word in the wrong place matters."""
    out, people = [], known_people()
    say = lambda t: out.append("%s: %s" % (path, t))
    if meta.get("phase", "draft") not in CAMPAIGN_PHASES:
        say("phase is %r. It can be %s" % (meta["phase"], ", ".join(CAMPAIGN_PHASES)))
    for key in ("sender", "approved_by_only"):
        if meta.get(key) and meta[key] not in people:
            say("%s is %r, who is not in brain.json" % (key, meta[key]))
    if meta.get("pipeline") and meta["pipeline"] not in {p["id"] for p in config()["pipelines"]}:
        say("pipeline is %r, which is not in brain.json. It can be %s" % (meta["pipeline"], ", ".join(p["id"] for p in config()["pipelines"])))
    for problem in misread(meta):
        say(problem)
    return out


def changed(since):
    """What is not the same as in that commit, or None when everything has to be looked at: there is no such commit, a file went away
    and others may point to it, or what decides what is right has changed."""
    if not since or not git("rev-parse", "-q", "--verify", since + "^{commit}"):
        return None
    now = set(filter(None, git("diff", "--name-only", "-z", "--no-renames", since).split("\0")))
    now |= set(filter(None, git("ls-files", "-z", "--others", "--exclude-standard").split("\0")))
    whole = any(p == "brain.json" or p.startswith("scripts/") or not os.path.exists(os.path.join(ROOT, p)) for p in now)
    return None if whole else now


def only_here(full):
    """Whether a file stays here (ASIDE) and nobody else has it."""
    path = ASIDE and os.path.relpath(full, ROOT).replace(os.sep, "/")
    return bool(path) and path in ASIDE and not git("cat-file", "-t", "HEAD:" + path)


def files(only=None):
    """Documents and keys. `only` are the paths to look at, because the rest was looked at when it was saved."""
    out = []
    for path in document_paths(templates=True):
        if only is not None and path not in only:
            continue
        try:
            text = read(path)
        except NotText:  # unreadable() names it
            continue
        meta, body = front_matter(text)
        if re.fullmatch(r"campaigns/[^/]+/README\.md", path):
            out += campaign(path, meta)
        missing = [h for h in HEADER if not meta.get(h)]
        if missing:
            out.append("%s: the header lacks %s" % (path, ", ".join(missing)))
        elif not is_date(meta["updated"]):
            out.append("%s: bad date in updated (%r)" % (path, meta["updated"]))
        if re.search(r"^(<{7}|>{7}) ", text, re.M):
            out.append("%s still has conflict markers" % path)
        prose = outside_code(body, str, " ")
        for link in LINK.findall(prose):
            target = link.strip("<>").split("#")[0]
            if target and not re.match(r"[a-z][a-z0-9+.-]*:", target, re.I):
                here = os.path.join(ROOT, os.path.dirname(path))
                if not any(os.path.exists(os.path.join(here, t)) and not only_here(os.path.join(here, t)) for t in (target, urllib.parse.unquote(target))):
                    out.append("%s links to %s, which does not exist" % (path, target))
        for link in LINK.findall(prose) + ["".join(m) for m in ANY_LINK.findall(prose)]:
            if bad_address(link.strip("<>")):
                out.append("%s has a link that starts with %s:, and a link can only start with http, https, mailto or tel" % (path, bad_address(link.strip("<>"))))
    out += attached()
    if len(read("STATE.md")) > STATE_MAX:
        out.append("STATE.md is over %d characters. Every session loads it, so it has to stay one page" % STATE_MAX)
    if only is not None:
        return out + [w for w in map(keys.wrong, sorted(only)) if w]
    return out + [w for w in kept.by_file("keys", everything(), keys.wrong, "scripts/keys.py", "scripts/data/keys.json").values() if w]


def attached():
    """What is in files/: only the kinds that the app shows, and each one is what its name says."""
    with open(os.path.join(ROOT, "scripts/data/files.json"), encoding="utf-8") as f:
        rules = json.load(f)
    out = []
    for folder, _, names in os.walk(os.path.join(ROOT, "files")):
        for name in sorted(n for n in names if not n.startswith(".")):
            full = os.path.join(folder, name)
            path = os.path.relpath(full, ROOT).replace(os.sep, "/")
            kind = rules["kinds"].get(name.rsplit(".", 1)[-1].lower())
            if not kind:
                out.append("%s is not one of the files that go in files/: %s" % (path, ", ".join(sorted(rules["kinds"]))))
                continue
            with open(full, "rb") as f:
                inside = f.read()
            if len(inside) > rules["max"]:
                out.append("%s has %d MB, and a file can have %d at most" % (path, len(inside) // 1000000, rules["max"] // 1000000))
            if not inside.hex().startswith(kind["starts"]):
                out.append("%s is not what its name says" % path)
            elif b"vbaProject.bin" in inside:
                out.append("%s has macros, which are programs. Save it without them" % path)
    return out


def messages():
    """The rules of the messages. Trying the patterns of all of them is slow, so what it says is kept until one of these files changes."""
    return kept.by_file("guard", ["playbooks/guard.json"], rules_of_messages, "scripts/validate.py", "scripts/guard.py")["playbooks/guard.json"]


def rules_of_messages(path):
    import guard  # it reads the campaigns, and they read this
    try:
        return ["playbooks/guard.json: %s" % w for w in guard.wrong(guard.rules())]
    except json.JSONDecodeError as e:
        return ["playbooks/guard.json cannot be read, there is a comma, a quote or a bracket out of place. %s" % e]
    except ValueError as e:
        return [str(e)]


def everything():
    """Tracked and new files, so a key is caught before it enters the history and not after. With -z, or git writes a name
    with an accent in another way and the file is never found."""
    return sorted(filter(None, git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")))


# ---- one file does not stop a whole save ----

ASIDE = {}  # {path: why it cannot be saved}. Only while save.sh saves (BRAIN_SAVING)
GITHUB_MAX = 100 * 1000 * 1000  # it refuses a push with a bigger file in it, for ever, because the file is in the history


def own_problem(text, paths):
    """The file that a problem is only of, among some of them, or None."""
    return next((p for p in sorted(paths, key=len, reverse=True) if text.startswith((p + ":", p + " "))), None)


def cannot_go(path):
    """Why git, or GitHub, would not take a file, or "". One of these would stop everything that is saved with it."""
    full = os.path.join(ROOT, path)
    if path.endswith("/"):
        return "is another git repository inside this one, and git does not save what is in it. Take out its .git, or keep it somewhere else"
    if os.path.isfile(full) and not os.path.islink(full):
        if not os.access(full, os.R_OK):
            return "cannot be read: its permissions do not let you"
        if os.path.getsize(full) > GITHUB_MAX:
            return "has %d MB, and GitHub takes 100 at most. Keep it where you keep the big files, and write its address here" % (os.path.getsize(full) // 1000000)
    if "\n" in path:
        return "has a new line in its name. Give it another one"
    return ""


def look_first():
    """Before anything is read: what git could not take stays here."""
    ASIDE.update(dict(zip(aside(), left_out("brain-aside.txt"))))
    changed_here = unsaved(whole=True)
    ASIDE.update({p: "%s %s" % (p.rstrip("/"), cannot_go(p)) for p in changed_here if cannot_go(p)})
    for p in changed_here:  # a table that a spreadsheet has saved goes as the others are, so that everybody can join it with theirs
        if p.endswith(".csv") and os.path.isfile(os.path.join(ROOT, p)):
            try:
                with open(os.path.join(ROOT, p), encoding="utf-8", newline="") as f:
                    raw = f.read()
                ours = as_table(raw)
                if raw != ours:
                    write(p, ours)
                    print("%s was saved by a spreadsheet, and it is written again as the others are." % p)
            except (OSError, ValueError):  # what is wrong with it is said below
                pass


SLASHES = re.compile(r"(.+?): .+ has a bad date in (\w+) \('(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})'\)")


def few(found):
    """The same thing said once. A spreadsheet changes all the dates of a table at a time, and nobody reads two thousand lines."""
    by = collections.defaultdict(list)
    for t in found:
        m = SLASHES.match(t)
        if m:
            by[m[1], m[2]].append((t, m[3]))
    gone = {t: k for k, rows in by.items() if len(rows) > 3 for t, _ in rows}
    out = dict.fromkeys("%s: %d dates in %s are written like %s, and a spreadsheet did that. They have to be like 2027-03-16. To have the table as it was: git checkout -- %s" % (
        k[0], len(by[k]), k[1], by[k][0][1], k[0]) for k in dict.fromkeys(gone.values()))
    return [*out, *(t for t in found if t not in gone)]


def go_on_without(found, since):
    """What is still wrong when the files that are only wrong by themselves stay here. They are left in ASIDE, and in .git for save.sh.

    A table, brain.json and what is already in a commit cannot stay: everything else points to them, or git would send them anyway.
    """
    if not found:
        return found
    gone = set(git("diff", "--name-only", "-z", since + "...HEAD").split("\0")) if git("rev-parse", "-q", "--verify", since + "^{commit}") else set()
    may = [p for p in unsaved(whole=True) if p not in gone and not p.endswith(".csv") and p != "brain.json" and p not in ASIDE]
    for _ in range(20):  # a page that stays leaves a link that goes nowhere in another one
        if not found:
            break
        new = {}
        for text in found:
            p = own_problem(text, may)
            if p:
                new.setdefault(p, []).append(text)
        if not new:
            break
        ASIDE.update({p: "; ".join([t[0], *(x[len(p):].lstrip(": ") for x in t[1:])]) for p, t in new.items()})
        found = problems(since)
    return found


def left_aside():
    """Write down what stays, take it out of what git was going to commit, and forget it when there is nothing."""
    where = git_folder()
    if not where:
        return
    for name, lines in (("brain-aside", list(ASIDE)), ("brain-aside.txt", [ASIDE[p] for p in ASIDE])):
        if ASIDE:
            with open(os.path.join(where, name), "w", encoding="utf-8", newline="\n", errors="surrogateescape") as f:
                f.write("".join(l + "\n" for l in lines))
        elif os.path.exists(os.path.join(where, name)):
            os.remove(os.path.join(where, name))
    staged = set() if not ASIDE else set(git("diff", "--cached", "--name-only", "-z").split("\0"))
    for p in ASIDE:
        if p in staged:
            git("reset", "-q", "--", p) if git("rev-parse", "-q", "--verify", "HEAD") else git("rm", "-q", "--cached", "--", p)


def unreadable():
    out = []
    for path in {*everything(), *all_tables(), "brain.json"}:
        if path.endswith((".md", ".csv", ".json")):
            try:
                read(path)
            except NotText as e:
                out.append(str(e))
            except PermissionError:
                out.append("%s: it cannot be read, its permissions do not let you" % path)
            except OSError:
                pass
    return sorted(out)


def problems(since=""):
    """What is wrong, without what is only wrong in a file that stays here."""
    return few([t for t in all_problems(since) if not own_problem(t, ASIDE)])


def all_problems(since=""):
    wrong = [t for t in unreadable() if not own_problem(t, ASIDE)] or configuration()  # with a broken configuration, what the tables say makes no sense
    if wrong:
        return wrong
    import migrate
    wrong = migrate.wrong()  # a newer engine wrote here. Nothing of what this one says can be trusted
    if wrong:
        return wrong
    import environment  # it needs SECRET from here, so it comes in late
    import forget
    import market
    out = []
    for part in (tables, ways.problems, lambda: files(changed(since)), messages, phrases.wrong, lambda: routines.wrong(known_people()), environment.problems,
                 recordings.wrong, market.problems, forget.back):
        try:
            out += part()
        except Damaged as e:  # it needs a file that does not say what it has to. The rest is looked at all the same
            out.append(str(e))
    return list(dict.fromkeys(out))


if __name__ == "__main__":
    if sys.argv[1:] and (len(sys.argv) != 3 or sys.argv[1] != "--since"):
        sys.exit(__doc__)
    before = kept.everything_as_it_is(sys.argv[2]) if sys.argv[1:] else ""  # as it is when we begin: what changes meanwhile has not been looked at
    saving = sys.argv[1:] and os.environ.get("BRAIN_SAVING")
    if saving:
        look_first()
    try:
        found = problems(sys.argv[2] if sys.argv[1:] else "")
    except (Damaged, NotText) as e:  # what everything else is read with
        found = [str(e)]
    if saving:
        left = go_on_without(found, sys.argv[2])
        if left:  # it stops whole, so it says all that there is to put right
            ASIDE.clear()
        else:
            found = left
        left_aside()
        before = "" if ASIDE else before  # it is not looked at whole
    if sys.argv[1:]:
        kept.looked_at("" if found else before)
    for text in routines.to_look_at() + ([] if found else ways.to_look_at()):  # probably a mistake, and not a reason to refuse
        print("LOOK AT THIS: %s" % text)
    # A name of a file can have bytes that no screen can show.
    print("\n".join("- " + p for p in found).encode("utf-8", "replace").decode("utf-8") if found else "OK, without what stays here" if ASIDE else "OK")
    sys.exit(1 if found else 0)
