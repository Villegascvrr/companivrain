"""Helpers shared by the hooks and the scripts. Standard library only."""
import csv
import datetime
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata

import zones

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Everything here is UTF-8 with the line ends of Unix. Windows would read a name in the letters of its own country and write another one.
os.environ.setdefault("PYTHONUTF8", "1")  # for the scripts that this one starts
for _stream in (sys.stdin, sys.stdout, sys.stderr):
    if (getattr(_stream, "encoding", None) or "utf-8").lower().replace("-", "") != "utf8" and hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")
    if os.name == "nt" and _stream is not sys.stdin and hasattr(_stream, "reconfigure"):
        _stream.reconfigure(newline="\n")


def with_words(text, what):
    """What somebody wrote, on one line, if it says something. A row with nothing in it is worse than no row."""
    text = " ".join(str(text or "").split())
    return text if re.search(r"\w", text) else sys.exit("NOTHING WRITTEN. It needs %s" % what)


def a_day(text):
    """For the arguments that are a day (argparse, type=a_day)."""
    try:
        if datetime.date.fromisoformat(text).isoformat() == text:
            return text
    except ValueError:
        pass
    import argparse  # here, because every hook and every step of a save begins with this file
    raise argparse.ArgumentTypeError("%r is not a day. They look like %s" % (text, today().isoformat()))


def days_from_now(n):
    """The day in n days. So many that no calendar has them is the last one there is."""
    return today() + datetime.timedelta(days=max(-700000, min(n, datetime.date.max.toordinal() - today().toordinal())))


def said_by(error):
    """An error, in the words of a person. Nearly always a file is not right, so that is looked at first, and never a page of code."""
    if isinstance(error, SystemExit):  # it was a sentence already
        return str(error)
    try:
        import validate
        found = validate.problems()
    except (Exception, SystemExit) as e:
        found = [str(e)] if isinstance(e, Damaged) else []
    if found:
        return "These files are not right, and it needs them:\n%s%s" % ("\n".join("- " + f for f in found[:8]), "\n- and %d more: python3 scripts/validate.py" % (len(found) - 8) if len(found) > 8 else "")
    if isinstance(error, OSError) and error.filename:
        return "%s: %s" % (error.filename, (error.strerror or str(error)).lower())
    trace = error.__traceback__
    while trace.tb_next and os.path.dirname(os.path.abspath(trace.tb_next.tb_frame.f_code.co_filename)).startswith(ROOT):
        trace = trace.tb_next
    return "%s. It fell in %s, line %d (%s)" % (
        str(error) or "It did not expect this", os.path.relpath(trace.tb_frame.f_code.co_filename, ROOT).replace(os.sep, "/"), trace.tb_lineno, type(error).__name__)


def in_one_sentence(kind, error, trace):
    """What a command says when it falls. BRAIN_TRACE=1 before the command shows where, for whoever repairs it."""
    if os.environ.get("BRAIN_TRACE") or not issubclass(kind, Exception) or issubclass(kind, BrokenPipeError):
        return sys.__excepthook__(kind, error, trace)
    why = said_by(error)
    print("STOPPED. %s%s" % (why, "" if why.startswith("These files") or "It fell in" not in why else ". BRAIN_TRACE=1 before the command shows the rest"), file=sys.stderr)


sys.excepthook = in_one_sentence
LONGEST_ID = 60  # letters of the id of something new. It is the name of a file too, and no computer takes one of more than 255. web/src/lib/brain/settings.ts has the same
COMPANIES, PEOPLE, DEALS, LOG = ("crm/%s.csv" % t for t in ("companies", "people", "deals", "interactions"))
FOLLOW_UPS = "crm/follow-ups.csv"
TABLES = (COMPANIES, PEOPLE, DEALS, LOG, FOLLOW_UPS)
MAIN = {  # the columns of the five, that every part of the engine asks for by name
    COMPANIES: "company_id,name,aliases,type,country,region,size,fit,source,notes",
    PEOPLE: "person_id,name,aliases,company_id,role,email,phone,prefers,notes",
    DEALS: "deal_id,company_id,name,stage,value_eur,owner,their_move,next_step,next_date,decision_maker,lost_reason,opened",
    LOG: "interaction_id,date,company_id,person_id,channel,direction,summary,by",
    FOLLOW_UPS: "followup_id,due,owner,company_id,what,kind,status,source",
}
# A brain works without these. When they are there they get the same care: checked, merged by row, renumbered.
DO_NOT_CONTACT, ROUTINE_LOG = "crm/do-not-contact.csv", "routines/routine-log.csv"
ROUTINE_SETTLED = "routines/routine-settled.csv"  # what somebody has looked at, of what a routine did wrong
EXPENSES, SUBSCRIPTIONS = "money/expenses.csv", "money/subscriptions.csv"
INBOX = "money/inbox.csv"  # receipts sent from the app. scripts/receipts.py
COMMENTS, VIEWS = "crm/comments.csv", "crm/views.csv"  # what people correct and the views they keep, from the app
STAGE_HISTORY = "crm/stage-history.csv"  # each time that a deal changed stage. scripts/stage_history.py and the app write it by themselves
PROPOSALS = "crm/proposals.csv"  # what an agent proposes and what a person said to it. scripts/proposals.py
SOURCES, EVENTS = "crm/sources.csv", "crm/events.csv"  # where we have looked for customers, and the fairs we went to or could go to
FACTS = "crm/facts.csv"  # where each thing we know of a company comes from, its day and how sure we are (scripts/facts.py)
BUYERS, EXPERIMENTS, FORECASTS = "crm/buyers.csv", "crm/experiments.csv", "crm/forecasts.csv"  # who is who in a deal, what we are testing, and what we said would close
WAYS, SEEN = "playbooks/ways.csv", "playbooks/ways-seen.csv"  # how things are done here, who changed it, and who has already met it (scripts/ways.py)
OPTIONAL = (DO_NOT_CONTACT, ROUTINE_LOG, ROUTINE_SETTLED, EXPENSES, SUBSCRIPTIONS, COMMENTS, VIEWS, STAGE_HISTORY, SOURCES, EVENTS, PROPOSALS, INBOX, WAYS, SEEN, FACTS, BUYERS, EXPERIMENTS, FORECASTS)
FOLDERS = ("context", "crm", "meetings", "notes", "playbooks", "campaigns", "money", "archive", "templates", "tables", "files")
# Claude Code cuts long hook output before the model sees it. Everything a hook prints goes through compose().
LIMIT = 9500


def git(*args):
    """What git says, byte by byte: reading it as text would turn a return inside a cell into a new line."""
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True)
    return r.stdout.decode("utf-8", "surrogateescape") if r.returncode == 0 else ""


def git_folder():
    """The .git folder of this copy, or None."""
    path = os.path.join(ROOT, ".git")
    if os.path.isfile(path):  # a worktree has a file that says where it is
        with open(path, encoding="utf-8") as f:
            path = os.path.join(ROOT, f.read().partition("gitdir:")[2].strip())
    return path if os.path.isdir(path) else None


def left_out(name):
    """The paths of one of the two lists of what a save does not take: brain-hidden, what waits for a yes (scripts/apart.py), and
    brain-aside, what could not go in the save of now (scripts/validate.py). One in each line. scripts/save.sh reads them too."""
    try:
        with open(os.path.join(git_folder() or "", name), encoding="utf-8", errors="surrogateescape") as f:
            return [l for l in f.read().split("\n") if l]
    except OSError:
        return []


def aside():
    return left_out("brain-aside") if os.environ.get("BRAIN_SAVING") else []


def unsaved(whole=False):
    """The files that changed here and are not saved. What waits for a yes is not one of them.

    .git/info/exclude is not enough for that: a line with an exception in any .gitignore, like !web/public/**, is stronger than it.
    With `whole`, each file of a new folder and not only the folder.
    """
    out = [":(exclude,top,literal)" + p for p in left_out("brain-hidden") + aside()]
    said = git("status", "--porcelain", "-z", "--no-renames", *(["--untracked-files=all"] if out or whole else []), "--", ".", *out)
    return [l[3:] for l in said.split("\0") if l]


def bash():
    """The bash that comes with git. In Windows, "bash" alone can be the one of WSL, that sees another disk."""
    if os.name != "nt":
        return "bash"
    folder = os.path.dirname(shutil.which("git") or "")
    for _ in range(3):
        folder = os.path.dirname(folder)
        if os.path.isfile(os.path.join(folder, "bin", "bash.exe")):
            return os.path.join(folder, "bin", "bash.exe")
    return os.environ.get("CLAUDE_CODE_GIT_BASH_PATH") or shutil.which("bash") or "bash"


FRESH = 0.1  # seconds. A file that was written just now could be written again with the same date and size


def stamp(path):
    """The date and size of a file, or "" when they cannot be trusted yet. While it says the same, the file is the same.
    In Windows a file does not say when it was changed if somebody puts its old date back, and only there that is not seen."""
    try:
        s = os.stat(os.path.join(ROOT, path))
    except OSError:
        return ""
    return "" if abs(time.time() - s.st_mtime) < FRESH else "%d-%d-%d" % (s.st_mtime_ns, s.st_ctime_ns, s.st_size)


CONFIG = {}  # the last one that was read. The scripts ask for it hundreds of times in one run


def is_object(c):
    if not isinstance(c, dict):
        raise Damaged("brain.json has to be an object, with the company, its people and its pipelines")
    return c


def config():
    """brain.json, with scripts/data/defaults.json for what it does not say. web/src/lib/brain/config.ts reads it the same way. What is inside is shared, so nobody changes it."""
    mark = (ROOT, stamp("brain.json"), stamp("scripts/data/defaults.json"))
    if "" in mark or CONFIG.get("mark") != mark:
        CONFIG.update(value=with_defaults(is_object(read_json("brain.json"))), mark=mark)
    return dict(CONFIG["value"])


CAMPAIGN_NUMBERS = {"daily_limit": 1000, "second_after": 365, "spoken_days": 730, "silence_days": 730, "later_days": 730}  # from 1 to


def wrong_campaign(key, v):
    """What a value of "campaigns" in brain.json has to be and is not, or None. web/src/lib/brain/config.ts says the same."""
    if key in CAMPAIGN_NUMBERS:
        top = CAMPAIGN_NUMBERS[key]
        return None if isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= top else "a number from 1 to %d" % top
    if key == "hours":
        two = re.fullmatch(r"((?:[01][0-9]|2[0-3]):[0-5][0-9])-((?:[01][0-9]|2[0-3]):[0-5][0-9])", v) if isinstance(v, str) else None
        return None if two and two[1] < two[2] else "like 09:00-17:00"
    if key == "stop_if":
        rule = r"\s*(bounced|interested|not-now|no|wrong-person)\s*=\s*0*[1-9][0-9]*\s*"
        return None if isinstance(v, str) and all(re.fullmatch(rule, x) for x in v.split(";")) else "like bounced = 3; no = 4"
    return None if isinstance(v, str) or key not in ("channel", "approved_by_only", "type", "days_off") else "a text"


MAIL = {"by_hand": "A person sends", "after_yes": "Claude Code sends, after a yes to each text"}  # brain.json, mail.send


def wrong_mail(v):
    """What "mail" in brain.json has to be and is not, or None. web/src/lib/brain/config.ts says the same."""
    if not isinstance(v, dict):
        return "mail has to be an object"
    if v.get("send") not in (None, "", *MAIL):
        return "send has to be by_hand or after_yes"
    return None if v.get("morning") in (None, "") or isinstance(v["morning"], bool) else "morning has to be true or false"


SAVING = {"direct": "Straight to main", "pull_request": "With a pull request that goes in by itself"}  # brain.json, saving.how


def wrong_saving(v):
    """What "saving" in brain.json has to be and is not, or None. web/src/lib/brain/config.ts says the same."""
    if not isinstance(v, dict):
        return "saving has to be an object"
    if v.get("how") not in (None, "", *SAVING):
        return "how has to be direct or pull_request"
    review = v.get("review")
    ok = review is None or isinstance(review, list) and all(isinstance(x, str) and x.strip() and not x.startswith("/") and ".." not in x for x in review)
    return None if ok else "review has to be a list of folders or files, like playbooks/"


def wrong_gtm(v):
    """What "gtm" in brain.json has to be and is not, or None. web/src/lib/brain/config.ts says the same."""
    if not isinstance(v, dict):
        return "gtm has to be an object"
    whole = lambda x, low, high: x in (None, "") or isinstance(x, int) and not isinstance(x, bool) and low <= x <= high
    if not whole(v.get("answer_days"), 1, 30):
        return "answer_days has to be a number from 1 to 30"
    if not whole(v.get("margin"), 0, 100):
        return "margin has to be a number from 0 to 100"
    if v.get("answered_by") is not None and not isinstance(v["answered_by"], str):
        return "answered_by has to be the id of a person"
    paid = v.get("cost_categories")
    return None if paid is None or isinstance(paid, list) and all(isinstance(x, str) and x.strip() for x in paid) else "cost_categories has to be a list of kinds of expense"


def with_defaults(c):
    with open(os.path.join(ROOT, "scripts/data/defaults.json"), encoding="utf-8") as f:
        defaults = json.load(f)
    c = {**defaults, **{k: v for k, v in c.items() if v not in (None, "", [])}}
    own = c["campaigns"] if isinstance(c["campaigns"], dict) else {}
    c["campaigns"] = {**defaults["campaigns"], **{k: v for k, v in own.items() if v not in (None, "") and not wrong_campaign(k, v)}}
    own = c["mail"] if not wrong_mail(c["mail"]) else {}  # what cannot be read is never a yes
    c["mail"] = {**defaults["mail"], **{k: v for k, v in own.items() if v not in (None, "")}}
    own = c["saving"] if not wrong_saving(c["saving"]) else {}
    c["saving"] = {**defaults["saving"], **{k: v for k, v in own.items() if v not in (None, "")}}
    own = c["gtm"] if not wrong_gtm(c["gtm"]) else {}
    c["gtm"] = {**defaults["gtm"], **{k: v for k, v in own.items() if v not in (None, "")}}
    c["people"] = [p for p in c["people"] if p.get("id") and p.get("name")]
    c["pipelines"] = [{**p, "name": p.get("name") or p["id"], "customers": p.get("customers") is not False,
                       "stages": [{**settled(s), "pipeline": p["id"]} for s in p.get("stages") or [] if s.get("id")]} for p in pipelines_of(c) if p.get("id")]
    c["stages"] = [s for p in c["pipelines"] for s in p["stages"]]  # all of them. An id of a stage is of one pipeline only
    return c


def pipelines_of(c):
    """The pipelines of a brain.json as it is written. One that only has "stages" has one pipeline, and nobody has to change the file."""
    if c.get("pipelines"):
        return c["pipelines"]
    return [{"id": "sales", "name": "Sales", "stages": c["stages"]}] if c.get("stages") else []


def settled(stage):
    """A stage with everything that can be worked out. A closed one that asks why it was lost is lost, any other is won."""
    s = {**stage, "name": stage.get("name") or stage["id"], "needs": stage.get("needs") or []}
    if s.get("result") not in ("won", "lost"):
        s.pop("result", None)
        if s.get("closed"):
            s["result"] = "lost" if "lost_reason" in s["needs"] else "won"
    s["closed"] = "result" in s
    if wrong_then(s.get("then")):  # validate.py says why
        s.pop("then", None)
    return s


def wrong_then(v, kinds=None):
    """What is wrong with the task that a stage opens by itself, or None. {"what": "Ask if they saw the price", "days": 3, "kind": "call"}"""
    if v is None:
        return None
    if not isinstance(v, dict) or not isinstance(v.get("what"), str) or not v["what"].strip():
        return "the task that %s opens has to say what to do"
    if not isinstance(v.get("days"), int) or isinstance(v["days"], bool) or not 0 <= v["days"] <= 365:
        return "the days of the task that %s opens have to be a number from 0 to 365"
    if v.get("kind") is not None and (not isinstance(v["kind"], str) or kinds is not None and v["kind"] not in kinds):
        return "the kind of the task that %s opens is not in Lists"
    return None


def closed():
    return {s["id"] for s in config()["stages"] if s["closed"]}


def talked_to(rows):
    """{person: the last day they said or did something} in some rows of the log. What we sent does not count. The app counts the same (talkedTo in web/src/lib/crm/deals.ts)."""
    out = {}
    for i in rows:
        if i["direction"] in ("in", "both") and i["person_id"]:
            out[i["person_id"]] = max(out.get(i["person_id"], ""), i["date"])
    return out


def sales():
    """The deals that can bring a new customer: the ones of the first pipeline that ends in somebody who pays. Renewals and partners are not in it."""
    main = sales_pipeline()
    return [d for d in records(DEALS) if (pipeline_of(d) or {}).get("id") == main]


def sales_pipeline():
    """The id of the pipeline that brings new customers, or None."""
    return next((p["id"] for p in config()["pipelines"] if p["customers"]), None)


def stage_of(stage):
    """A stage by its id. One that was removed is the one that took its place. None when nobody knows it."""
    at = moved_to(stage) or stage
    return next((s for s in config()["stages"] if s["id"] == at), None)


def stages_of(deal):
    """The stages of the pipeline of a deal, in order."""
    return (pipeline_of(deal) or {}).get("stages", [])


def won():
    return {s["id"] for s in config()["stages"] if s.get("result") == "won"}


def lost():
    return {s["id"] for s in config()["stages"] if s.get("result") == "lost"}


def bought():
    """Where a deal is of somebody who pays. A partner who brings customers and an investor are won too, and they buy nothing."""
    return {s["id"] for p in config()["pipelines"] if p["customers"] for s in p["stages"] if s.get("result") == "won"}


def selling():
    """The stages of the pipelines that end in a customer."""
    return {s["id"] for p in config()["pipelines"] if p["customers"] for s in p["stages"]}


def first_stage(pipeline=None):
    """Where a deal of a pipeline starts, the first one if it does not say. Nobody has spoken to them yet, so it needs no contact and no next step."""
    return next((s["id"] for s in config()["stages"] if not s["closed"] and pipeline in (None, s["pipeline"])), "")


def pipeline_of(deal):
    """The pipeline of a deal, or None in a brain without stages. Its stage says it. A stage that nobody knows leaves it to the column, and an empty one is the first."""
    c = config()
    by_stage = next((s["pipeline"] for s in c["stages"] if s["id"] == deal["stage"]), None)
    return next((p for p in c["pipelines"] if p["id"] == (by_stage or deal.get("pipeline"))), c["pipelines"][0] if c["pipelines"] else None)


def in_pipeline(stage, deal=None):
    """What the column "pipeline" of a deal has to say when it goes to a stage. Nothing with one pipeline, or when it says it already."""
    many, to = config()["pipelines"], next((s["pipeline"] for s in config()["stages"] if s["id"] == stage), "")
    same = deal and to == (deal.get("pipeline") or many[0]["id"])
    return {} if len(many) < 2 or not to or same else {"pipeline": to}


def where(stage):
    """The name of a stage, with its pipeline in front when there are several."""
    c = config()
    of = next((p["name"] for p in c["pipelines"] if any(s["id"] == stage for s in p["stages"])), "")
    return "%s, %s" % (of, stage_name(stage)) if of and len(c["pipelines"]) > 1 else stage_name(stage)


def stage_text(stage):
    """In a list with deals of every pipeline: the first pipeline is understood, and the others are named. The app says it the same (stageText)."""
    c = config()
    return stage_name(stage) if not c["pipelines"] or stage in {s["id"] for s in c["pipelines"][0]["stages"]} else where(stage)


def stage_name(stage):
    """The name of a stage, also of one that was removed. A stage nobody knows is called by its id."""
    known = config()["stages"] + (config().get("retired") or {}).get("stages", [])
    return next((s.get("name") or s["id"] for s in known if s["id"] == stage), stage)


def moved_to(stage):
    """Where the deals of a removed stage went, or None if nobody knows."""
    c, seen = config(), set()
    live, gone = {s["id"] for s in c["stages"]}, {s["id"]: s.get("moved_to") for s in (c.get("retired") or {}).get("stages", [])}
    while stage in gone and stage not in seen and stage not in live:
        seen.add(stage)
        stage = gone[stage]
    return stage if seen and stage in live else None


def active_people():
    """Everybody who works here now. The others keep their name on what they did."""
    return [p for p in config()["people"] if not p.get("left")]


def addresses_of(p):
    """Every address of a person. The same one can sign with a work account, a personal one and an old one."""
    return [a.strip().lower() for a in [p.get("email"), *(p.get("emails") or [])] if isinstance(a, str) and a.strip()]


def person_with(email, name=""):
    """Whose is an address, of those in brain.json, or None. GitHub signs what is saved in the app with an address of its own, and says the login."""
    email, people = (email or "").strip().lower(), config()["people"]
    login = re.match(r"(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$", email)
    return next((p for p in people if email in addresses_of(p)), None) or (
        login and next((p for p in people if (p.get("github") or "").strip().lower() == login[1]), None)) or (
        name and next((p for p in people if p["name"].lower() == name.strip().lower()), None)) or None


def git_config():
    """Everything that git is configured with here, in one call: {"user.email": ...}."""
    return dict((l.split("\n", 1) + [""])[:2] for l in git("config", "--list", "-z").split("\0") if l)


def speaker(c=None):
    """Who is in front of this copy, or None. Every hook and every script asks here.

    The account of Claude goes first: in the cloud git signs with an address of the machine, which is of nobody.
    """
    c = git_config() if c is None else c
    account, signs = os.environ.get("CLAUDE_CODE_USER_EMAIL"), c.get("user.email", "").strip()
    if account and signs and signs == c.get("brain.signed", "").strip():
        signs = ""  # we wrote it here, for whoever was in front before
    for email in (account, signs):
        p = email and person_with(email)
        if p and not p.get("left"):
            return p
    return None


def settle():
    """Get this copy ready to save: how tables and documents are joined, and in whose name. Returns the person, or None.

    What was signed here for somebody else is taken away when we do not know who is speaking, so that nobody saves in their name.
    """
    c = git_config()
    for name, kind in (("csvrows", "csv"), ("documents", "md")):
        key, how = "merge.%s.driver" % name, "python3 scripts/merge_%s.py %%O %%A %%B %%P" % kind
        if c.get(key) != how:
            git("config", key, how)
    if c.get("core.safecrlf") != "false":  # .gitattributes puts the line ends right, and Git warns of each file as if something were wrong
        git("config", "core.safecrlf", "false")
    p, signed, now = speaker(c), c.get("brain.signed", "").strip(), c.get("user.email", "").strip().lower()
    if p and now not in addresses_of(p) and addresses_of(p):
        email = addresses_of(p)[0]
        for key, value in (("user.name", p["name"]), ("user.email", email), ("brain.signed", email)):
            git("config", "--local", key, value)
    elif not p and signed and signed == now:
        for key in ("user.name", "user.email", "brain.signed"):
            git("config", "--local", "--unset-all", key)
    return p


def today():
    """The real date where the team is, unless BRAIN_TODAY or brain.json say otherwise. The example lives on a fixed day."""
    day = os.environ.get("BRAIN_TODAY") or config().get("today")
    return datetime.date.fromisoformat(day) if day else datetime.datetime.now(zone(config().get("timezone"))).date()


def zone(name):
    """The time zone with that name. None is the one of this machine."""
    try:
        return zones.zone(name) if name else None
    except ValueError:
        sys.exit("There is no time zone %r. They look like Europe/Madrid" % name)


def clock(at=None):
    """Now, in the time zone of the team, on the day of today(). The example also has a fixed hour."""
    here = zone(config().get("timezone"))
    at = at or os.environ.get("BRAIN_NOW") or config().get("now")
    try:
        hour = datetime.time.fromisoformat(at) if at else datetime.datetime.now(here).time()
    except ValueError:
        sys.exit("The hour is HH:MM, and this is %r" % at)
    return datetime.datetime.combine(today(), hour, tzinfo=here).astimezone(here)


class NotText(SystemExit):
    """A file that is not text in UTF-8. Whoever does not expect it stops with one sentence that names the file."""


class Damaged(SystemExit, ValueError):
    """A file that is there and does not say what it has to. It ends in one sentence that names the file, and never in a traceback."""


def read(path):
    """The text of a file, or "" if it is not there. Without the mark that Excel and Notepad put at the start, a table always as we write them, and the rest
    with the line ends of Unix also when somebody wrote it in Windows."""
    try:
        with open(os.path.join(ROOT, path), encoding="utf-8", newline="") as f:
            text = f.read()
    except FileNotFoundError:
        return ""
    except UnicodeDecodeError:
        raise NotText("%s is not text in UTF-8, so it cannot be read. Open it and save it again as UTF-8" % path) from None
    return as_table(text) if path.endswith(".csv") else (text[1:] if text[:1] == BOM else text).replace("\r\n", "\n")


def read_json(path, empty=None):
    """What a JSON file says. `empty` is what it means when it is not there, and without it, it has to be there."""
    text = read(path)
    if not text.strip() and empty is not None:
        return empty
    if not text.strip():
        raise Damaged("%s is not there, or it is empty. Bring it back with: git checkout -- %s" % (path, path))
    try:
        v = json.loads(text)
    except ValueError as e:
        raise Damaged("%s cannot be read, there is a comma, a quote or a bracket out of place. %s" % (path, e)) from None
    if empty is not None and not isinstance(v, type(empty)) or empty is None and not isinstance(v, (dict, list)):
        raise Damaged("%s has to be %s, and it says %s" % (path, "a list" if isinstance(empty, list) else "an object", text.strip()[:40]))
    return v


def write(path, text):
    ROWS.pop(path, None)
    TABLE.pop(path, None)
    full = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    # Whole or not at all: another session never reads half of a table.
    with open("%s.%d.new" % (full, os.getpid()), "w", encoding="utf-8", newline="") as f:
        f.write(text)
    os.replace(f.name, full)


# ---- tables ----

BOM = "\ufeff"


def cells(text, sep=","):
    try:
        return [r for r in csv.reader(io.StringIO(text), delimiter=sep) if "".join(r).strip()]
    except csv.Error as e:
        raise Damaged("A table cannot be read as rows and cells: %s" % e) from None


def as_table(text):
    """The text of a table as we write them, whoever saved it: with commas, and with nothing before the first column. web/src/lib/tables/csvRows.ts does the same.

    Excel puts a mark at the start. In the countries that write 3,50 it separates the cells with ";", and when somebody opens one of
    our tables there with two clicks, each row is one cell for it, and it saves that cell with its quotes twice.
    """
    text = text[1:] if text[:1] == BOM else text
    head = text[:text.find("\n") + 1] or text
    if text[:1] != '"' and ("," in head) != (";" in head) and ";" not in head and '\n"' not in text:
        return text
    if text[:1] == '"' or "," not in head:
        sep = ";" if head.count(";") > head.count(",") else ","
        return dump(*parted(cells(text, sep))) if sep == ";" or text[:1] == '"' else text
    whole = cells(text)
    if ";" not in head and all(len(r) > 1 for r in whole):  # a cell that has a line that starts with a quote, and nothing else
        return text
    inside = "\n".join(";".join(r).rstrip(";") for r in csv.reader(io.StringIO(text), delimiter=";"))
    return dump(*parted(cells(inside)))


def parted(rows):
    return (rows[0], rows[1:]) if rows else ([], [])


def parse(text):
    """CSV text -> (header, rows). Blank lines are ignored."""
    return parted(cells(as_table(text)))


def lines_of(text):
    """The lines of a table, with their end. splitlines() also cuts at a vertical tab or at U+2028, which are part of a cell."""
    return re.findall(r"[^\n]*\n|[^\n]+$", text)


def line(cells):
    """One row. Quotes only where they are needed, and always where Python 3.12 and older forget them: a return on its own."""
    out = io.StringIO()
    csv.writer(out, lineterminator="\r\n").writerow(cells)
    return out.getvalue()[:-2] + "\n"


def dump(header, rows):
    return "" if not header else line(header) + "".join(line(r) for r in rows)


TABLE, ROWS = {}, {}  # {path: (its date and size, header, cells)} and {path: (the same, its rows)}, so that a table is read once in each run


def table(path):
    """(header, [cells of each row]) of a table, as it is written. They are shared too, so nobody changes them."""
    mark = stamp(path)
    if not mark or TABLE.get(path, [None])[0] != mark:
        TABLE[path] = (mark, *parted(cells(read(path))))  # `read` gives a table as we write them
    return TABLE[path][1:]


class Row(dict):
    """One row by the names of its columns. Who asks for one that the table does not have, or that this row does not reach, gets a sentence that names it."""
    __slots__ = ()
    path = ""

    def __missing__(self, column):
        header = table(self.path)[0]
        if column in header:
            raise Damaged("%s: row %s has fewer cells than columns. A comma or a quote is missing" % (self.path, next(iter(self.values()), "")))
        raise Damaged("%s has no column %s. The first line of a table has the names of its columns" % (self.path, column))


def records(path):
    """The rows of a table. They are shared, so nobody changes one: make a copy, {**row, "stage": "won"}."""
    mark = stamp(path)
    if not mark or ROWS.get(path, [None])[0] != mark:
        header, rows = table(path)
        whole = path in MAIN and set(MAIN[path].split(",")) <= set(header) and min(map(len, rows), default=len(header)) >= len(header)
        kind = dict if whole else type("Row", (Row,), {"__slots__": (), "path": path})  # 20,000 of the second take 0.04 s more in every command
        ROWS[path] = (mark, [kind(zip(header, r)) for r in rows])
    return list(ROWS[path][1])


def misread(meta):
    """What the header of a campaign says and nobody can obey. A stop rule that is not understood must stop, not be skipped."""
    out = []
    for key, what in (("daily_limit", "messages"), ("second_after", "days")):
        if meta.get(key) and not re.fullmatch(r"0*[1-9][0-9]*", meta[key]):
            out.append("%s is %r. It is a number of %s" % (key, meta[key], what))
    if meta.get("hours"):
        two = re.fullmatch(r"((?:[01][0-9]|2[0-3]):[0-5][0-9])-((?:[01][0-9]|2[0-3]):[0-5][0-9])", meta["hours"])
        if not two or two[1] >= two[2]:
            out.append("hours is %r. It is like 09:00-17:00" % meta["hours"])
    for part in filter(None, (p.strip() for p in meta.get("stop_if", "").split(";"))):
        if not re.fullmatch(r"(bounced|interested|not-now|no|wrong-person)\s*=\s*0*[1-9][0-9]*", part):
            out.append("stop_if says %r. It is like bounced = 3; no = 4" % part)
    return out


def queues():
    """The queue of every campaign."""
    folder = os.path.join(ROOT, "campaigns")
    names = sorted(os.listdir(folder)) if os.path.isdir(folder) else []
    return ["campaigns/%s/queue.csv" % n for n in names if os.path.exists(os.path.join(folder, n, "queue.csv"))]


def with_time(queue):
    """(counted, recent): the rows of a campaign whose message arrived, apart by one rule. A row counts when its first message went out
    `silence_days` ago or more, whether they answered or not. If the ones who answer at once went in before the ones who say nothing,
    every campaign that has just gone out would look better than it is. web/src/lib/gtm/gtm.ts has the same rule."""
    first = {}
    for m in records(queue.replace("queue.csv", "sent.csv")):
        first[m["queue_id"]] = min(m["date"], first.get(m["queue_id"], m["date"]))
    old = (today() - datetime.timedelta(days=int(config()["campaigns"]["silence_days"]))).isoformat()
    counted, recent = [], []
    for r in records(queue):
        if r["sent_at"] and r["status"] != "bounced":
            (counted if min(r["sent_at"][:10], first.get(r["queue_id"], "9")) <= old else recent).append(r)
    return counted, recent


OWN_TYPES = ("text", "choice", "date", "number", "yesno", "who", "company", "person")  # what a column of a table of your own can be
OWN_COLUMNS = {"company": "company_id", "person": "person_id", "who": "owner"}  # the ones that every table calls the same


def own_tables():
    """The tables this company made, by their file. brain.json describes them. web/src/lib/brain/ownTables.ts reads them the same way."""
    try:
        found = config().get("tables")
    except (ValueError, TypeError, AttributeError, KeyError):  # validate.py says what is wrong with brain.json
        return {}
    return {"tables/%s.csv" % t["id"]: t for t in (found if isinstance(found, list) else [])
            if isinstance(t, dict) and t.get("id") and isinstance(t.get("columns"), list)}


def all_tables():
    sent = [q.replace("queue.csv", "sent.csv") for q in queues()]  # each message as it went out
    return [*TABLES, *(p for p in (*OPTIONAL, *sent, *own_tables()) if os.path.exists(os.path.join(ROOT, p))), *queues()]


def next_id(path):
    rows = []
    for p in queues() if path == "queue" or path in queues() else [path]:  # a queue id is unique in all campaigns, so that Q0012 is one company
        rows += parse(read(p))[1]
        rows += parse(git("show", "origin/main:" + p))[1]  # what others saved too, so that ids clash less often
    names = [r[0] for r in rows]
    if path in (COMPANIES, PEOPLE):  # a row that was merged into another one leaves its id among the aliases
        names += [i for r in rows for i in re.findall(r"\b[A-Z]\d{4,}\b", r[2] if len(r) > 2 else "")]
    ids = [re.match(r"([A-Z]+)(\d+)$", n) for n in names]
    ids = [m for m in ids if m]
    letter = ids[0].group(1) if ids else {COMPANIES: "C", PEOPLE: "P", DEALS: "D", LOG: "I", FOLLOW_UPS: "F", EXPENSES: "E",
                                          SUBSCRIPTIONS: "S", ROUTINE_LOG: "R", ROUTINE_SETTLED: "T", STAGE_HISTORY: "M", COMMENTS: "N", VIEWS: "V",
                                          WAYS: "W", SOURCES: "H", EVENTS: "X", PROPOSALS: "L", INBOX: "B", FACTS: "K", BUYERS: "G", EXPERIMENTS: "Y", FORECASTS: "J"}.get(path) or own_tables().get(path, {}).get("letters", "Q")
    return "%s%04d" % (letter, max((int(m.group(2)) for m in ids), default=0) + 1)


def my_turn():
    """Nobody else writes a table until this command ends."""
    import alone
    if not alone.hold():
        raise SystemExit("NOT WRITTEN. Something else has been saving for a while. Wait for it, and run this again.")


def with_ids(path, header):
    """Nothing is written in a table whose first column is not the one of the ids: the row that is written would lose its own."""
    if not header:
        raise Damaged("NOT WRITTEN. %s is not there, or it has no first line with the names of its columns" % path)
    if not header[0].endswith("_id") and path != DO_NOT_CONTACT:
        raise Damaged("NOT WRITTEN. The first column of %s has to be the one of its ids, and it is %r. See what is wrong with it: python3 scripts/validate.py" % (path, header[0]))


def add_row(path, values):
    """Append one row. The rest of the file is not touched, so the diff is one line."""
    my_turn()
    text = read(path)
    header, _ = parse(text)
    with_ids(path, header)
    unknown = set(values) - set(header)
    if unknown:
        raise SystemExit("%s has no column %s" % (path, ", ".join(sorted(unknown))))
    row = {**values, header[0]: next_id(path)}
    write(path, text + ("" if text.endswith("\n") else "\n") + line([row.get(c, "") for c in header]))
    return row[header[0]]


def same_row(path, ref, row, new):
    """The id that a row of an old commit has today. If two people took the same number at once, one of the rows has another number now,
    and the commit still says the first. "" when it is new there and nobody can tell which one it is here."""
    column = next((c for c in ("name", "rule", "what", "summary") if row.get(c)), "")
    says = lambda r: (r.get(column), r.get("date"))
    here = rows_by_id(path)
    if not column or ref in here and says(here[ref]) == says(row):
        return ref
    found = [i for i, r in here.items() if says(r) == says(row)]
    return found[0] if len(found) == 1 else "" if new and ref in here else ref


BY_ID = {}


def rows_by_id(path):
    mark = stamp(path)
    if not mark or BY_ID.get(path, [None])[0] != mark:
        BY_ID[path] = (mark, {next(iter(r.values())): r for r in records(path)})
    return BY_ID[path][1]


def in_order(contact):
    """To sort contacts as they happened. A draft keeps the number of the day it was written, and one that went out after they had
    spoken says so in `after`, with the number of what they said."""
    late = contact.get("after") or ""
    return contact["date"], max(contact["interaction_id"], late), late > contact["interaction_id"]


def said_before(contact, day):
    """What to write in `after` when a draft goes out: the last contact of that day with them, if it has a later number."""
    last = max((i["interaction_id"] for i in records(LOG) if i["date"] == day and i["direction"] != "draft" and i["company_id"] == contact["company_id"]), default="")
    return last if last > contact["interaction_id"] else ""


def need_columns(path, names):
    """Give a table the columns it does not have yet. The other rows only get an empty cell at the end."""
    my_turn()
    lines = lines_of(read(path))
    reader, start, header, out, fresh = csv.reader(lines), 0, None, [], []
    for cells in reader:
        raw = "".join(lines[start:reader.line_num])
        start = reader.line_num
        if header is None:
            header = cells
            fresh = [n for n in names if n not in header]
            if not fresh:
                return
            more = "," + ",".join(fresh)
        else:
            more = "," * len(fresh) if any(c.strip() for c in cells) else ""
        body = raw.rstrip("\r\n")
        out.append(body + more + (raw[len(body):] or "\n"))
    write(path, "".join(out))


def edited(path, change):
    """The text of a table and how many rows changed. `change` gets a row and gives back its new cells, or nothing.

    Every other row keeps its exact bytes, quotes included.
    """
    my_turn()
    lines = lines_of(read(path))
    reader, start, header, out, n = csv.reader(lines), 0, None, [], 0
    for cells in reader:
        raw = "".join(lines[start:reader.line_num])
        start = reader.line_num
        values = change(dict(zip(header, cells))) if header and cells else None
        if not header:
            with_ids(path, cells)
        header = header or cells
        if values is not None:
            if len(cells) != len(header):
                raise Damaged("NOT WRITTEN. %s: row %s has %d cells, expected %d. A comma without quotes?" % (path, cells[0], len(cells), len(header)))
            n += 1
            raw = line([values.get(c, v) for c, v in zip(header, cells)])
        out.append(raw)
    return "".join(out), n


def edit_row(path, key, values):
    """Change some cells of one row."""
    text, n = edited(path, lambda r: values if next(iter(r.values())) == key else None)
    if not n:
        raise SystemExit("%s is not in %s" % (key, path))
    write(path, text)


# ---- documents ----

NOT_MEMORY = ("README.md", "CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", "SECURITY.md", "CHANGELOG.md", "CONTRIBUTING.md",
              "crm/README.md", "routines/README.md", "settings/README.md")  # about the tool, not about the company


def document_paths(templates=False):
    """Every markdown file with company content.

    A template is a page to fill in, so it says nothing about the company, and only who checks the files asks for them."""
    for folder, dirs, files in os.walk(ROOT):
        rel = os.path.relpath(folder, ROOT).replace(os.sep, "/")
        dirs[:] = sorted(d for d in dirs if (rel == "." and d in FOLDERS and (templates or d != "templates")) or (rel != "." and not d.startswith(".")))
        for name in sorted(files):
            path = name if rel == "." else rel + "/" + name
            if name.endswith(".md") and path not in NOT_MEMORY:
                yield path


def documents(templates=False):
    """The same files as (path, meta, body). One that cannot be read is left out: validate.py names it."""
    for path in document_paths(templates):
        try:
            meta, body = front_matter(read(path))
        except NotText:
            continue
        yield path, meta, body


def front_matter(text):
    text = text.replace("\r\n", "\n")  # a document that somebody wrote in Windows
    m = re.match(r"---\n(.*?)\n---\n?(.*)$", text, re.S)
    if not m:
        return {}, text
    pairs = (l.split(":", 1) for l in m.group(1).split("\n") if ":" in l)
    return {k.strip(): unquoted(v.strip()) for k, v in pairs}, m.group(2)


def unquoted(v):
    """A value of the header. Only quotes that are around all of it are not part of it. web/src/lib/docs/docs.ts does the same."""
    if len(v) > 1 and v[0] == v[-1] == "'":
        return v[1:-1].replace("''", "'")
    return re.sub(r'\\(["\\])', r"\1", v[1:-1]) if len(v) > 1 and v[0] == v[-1] == '"' else v


def quoted(v):
    """A text as a value of the header, in one line. With quotes when it could be read as something else."""
    v = " ".join(v.split())
    odd = re.search(r"""^[-?:,\[\]{}#&*!|>'"%@`]|:(\s|$)|\s#""", v)
    return '"%s"' % re.sub(r'(["\\])', r"\\\1", v) if odd else v


CODE = re.compile(r"^ {0,3}(?P<f>`{3,}|~{3,})[^`\n]*(?:\n.*?(?:^ {0,3}(?P=f)[`~]*[ \t]*$|\Z)|\Z)|(?<!`)(?P<t>`+)(?!`)[^\n]*?(?<!`)(?P=t)(?!`)", re.S | re.M)


def outside_code(text, change, code=None):
    """Change what is written, and leave the code in it alone. With `code`, that goes where each piece of code was."""
    out, at = [], 0
    for m in CODE.finditer(text):
        out += [change(text[at:m.start()]), m.group(0) if code is None else code]
        at = m.end()
    return "".join(out + [change(text[at:])])


# ---- addresses ----

SCHEMES = ("http", "https", "mailto", "tel")  # the only ones that a link can start with. web/src/lib/text/address.ts has the same


def bad_address(address):
    """What a link starts with and cannot, like "javascript", or None. A browser ignores spaces and control characters in it."""
    m = re.match(r"([a-z][a-z0-9+.-]*):", re.sub(r"[\x00-\x20\x7f-\x9f]", "", html.unescape(address)), re.I)
    return m.group(1).lower() if m and m.group(1).lower() not in SCHEMES else None


def plain(text):
    """Lower case, no accents: 'Peña' and 'pena' are the same word."""
    if text.isascii():  # most of them, and it takes a tenth
        return text.lower()
    t = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in t if not unicodedata.combining(c))


WORDS = re.compile(r"[^\W_]+")  # the letters of any alphabet, or every name in Greek would be the same one


def tokens(text):
    return WORDS.findall(plain(text))


# ---- names ----

# Chinese and Japanese have no spaces, so a name touches the words around it. A space stays only where they meet another alphabet.
HAN = "\u3040-\u30ff\u3400-\u9fff"
MEETS = re.compile("(?<=[%s])(?=[^%s ])|(?<=[^%s ])(?=[%s])" % (HAN, HAN, HAN, HAN))
LOOSE = re.compile("(?<=[%s]) (?=[%s])" % (HAN, HAN))
# In Russian and its neighbours a name changes its end: Иван, Ивану, Иваном. Four letters stay at least. й has lost its sign by then.
ENDS = re.compile("(?<=[\u0400-\u04ff]{4})(?:ами|ями|ыми|ими|ого|ому|ом|ем|ым|им|ах|ях|ои|(?<=и)еи|[аяуюеыиоь])(?= )")


def to_look_in(message):
    """A message as named() searches it: plain words with a space around each one."""
    text = " %s " % " ".join(tokens(message))
    if not text.isascii():
        text = MEETS.sub(" ", LOOSE.sub("", text))
        text += ENDS.sub("", text)
    return text


def to_look_for(name):
    """The ways in which a name can be in to_look_in(). One, and for a name in Cyrillic also the one without its end."""
    text = " %s " % " ".join(tokens(name))
    if text.isascii():
        return [text] if text.strip() else []
    text = re.sub("^ (?=[%s]{2})|(?<=[%s]{2}) $" % (HAN, HAN), "", MEETS.sub(" ", LOOSE.sub("", text)))
    return list(dict.fromkeys(filter(str.strip, (text, ENDS.sub("", text)))))


def named(message):
    """Who and what a message is about: ([company rows], [person rows], {word: [people it could be]}).

    A name counts by its full form, any alias, or a first name. When a word fits several people and nothing in the
    message settles it, it is returned as ambiguous. Guessing who 'Marie' is costs more than asking.
    """
    import kept
    text = to_look_in(message)
    company_names, people_names = kept.names()
    has = lambda names: any(n in text for n in names)
    # A table is read only when the message names somebody of it.
    pick = lambda path, rows: [r for r, yes in zip(records(path), rows) if yes] if any(rows) else []
    companies = pick(COMPANIES, [has(sure) for sure, _ in company_names])
    exact = pick(PEOPLE, [has(sure) for sure, _ in people_names])
    maybe = [[key for key, n in keys if n in text] for _, keys in people_names]
    loose = {}
    for r, keys in zip(records(PEOPLE), maybe) if any(maybe) else ():
        for key in dict.fromkeys(keys):
            loose.setdefault(key, []).append(r)
    people, doubts = list(exact), {}
    here = {c["company_id"] for c in companies}
    for key, who in loose.items():
        if any(r in exact for r in who):
            continue
        at_company = [r for r in who if r["company_id"] in here]
        if len(who) == 1 or len(at_company) == 1:
            people += [r for r in (at_company or who) if r not in people]
        else:
            doubts[key] = who
    return companies, people, doubts


# ---- output ----

def cut(text, room):
    """Whole lines that fit. Returns (text, was it cut)."""
    if len(text) <= room:
        return text, False
    out, used = [], 0
    for l in text.split("\n"):
        if used + len(l) + 1 > room:
            break
        out.append(l)
        used += len(l) + 1
    return "\n".join(out), True


def compose(blocks, limit=LIMIT):
    """Join (name, text, share) blocks without passing the limit.

    Each block is guaranteed its share. What a block does not use goes to the others in order, and the reader is told
    what was cut, because a summary that looks complete and is not is worse than no summary.
    """
    blocks = [(n, t.strip("\n"), s) for n, t, s in blocks if t.strip()]
    room = [min(len(t), s) for _, t, s in blocks]
    spare = limit - 200 - 2 * len(blocks) - sum(room)
    for i, (_, t, _) in enumerate(blocks):
        more = max(0, min(spare, len(t) - room[i]))
        room[i] += more
        spare -= more
    parts, short = [], []
    for (name, text, _), r in zip(blocks, room):
        text, was_cut = cut(text, r)
        parts.append(text)
        if was_cut:
            short.append(name)
    if short:
        parts.append("[Cut to fit: %s. Open the files if the task needs them.]" % ", ".join(short))
    return "\n\n".join(p for p in parts if p)[:limit]
