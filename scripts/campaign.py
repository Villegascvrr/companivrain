#!/usr/bin/env python3
"""Campaigns: who we write to, why each one, who said yes to each text, and what came back.

This script never sends anything. A person sends and then tells it, or Claude Code sends what has a yes, if Settings says so, and it
is noted by itself (scripts/mail.py).

  campaign.py list                                   every campaign and what it waits for
  campaign.py new "Autumn" --sender ana [--from <id>]  a new one, empty or with the settings and the texts of another
  campaign.py add <id> [--segment s] < rows.csv      new rows, as proposed. Also a list exported from another program
  campaign.py add <id> --people P0012 P0031          people of the CRM, who then need a reason each
  campaign.py find <id> [--in rooms] [--country Spain] [--fit A]  who in the CRM could get a message, by segment of the market, and who could not and why
  campaign.py start|pause <id>                       a person starts it, with the same kind of yes, once what it needs is written, or stops it for now
  campaign.py show <id>                              its rules, where each row is and what to do now
  campaign.py check <id> [Q0012 ...]                 what would be wrong if we wrote to them today
  campaign.py preview <id> Q0012                     the next message for one row, exactly as it would go out
  campaign.py edit <id> Q0012 greeting=Ana           correct a row
  campaign.py approve <id> --by ana Q0012 | --all    asks for the yes to the text of each row, as it is now. The person types it in the chat
                                                     (scripts/yes.py), and the same command, run again, writes it down
  campaign.py back <id> Q0012 --by ana ["Why"]       take back a yes, or send a text back with what is wrong with it
  campaign.py next <id> [--at 16:30] [--text]        what goes out today and in which order, with the reason of each place
  campaign.py sent <id> Q0012 [...]                  it went out. Keeps the text that went, and the date of the second message
  campaign.py due <id>                               second messages for today, and rows that have come to their end
  campaign.py reply <id> Q0012 --outcome interested "What they said"
  campaign.py mark <id> Q0012 --as bounced|skipped|stopped "Why"
  campaign.py results <id>                           by segment, variant and message, what we expected and what came afterwards
  campaign.py close <id> --learned "..."             the end. Its page keeps what happened next to what we expected
  campaign.py never [text]                           who asked us not to write, or whoever fits that text
  campaign.py never add <address or domain> --why "..." [--until 2027-10-01]
  campaign.py never remove <address or domain> --why "..." --by ana

<id> is the name of the folder in campaigns/, or a part of it. The rules of each campaign are in the header of its README.md.
"""
import argparse
import collections
import csv
import datetime
import hashlib
import io
import math
import os
import re
import sys

import guard
import market
import yes
from common import (COMPANIES, DEALS, DO_NOT_CONTACT, FOLLOW_UPS, LOG, LONGEST_ID, PEOPLE, ROOT, add_row, clock, config, dump, edit_row, front_matter, in_order, git,
                    line, misread, parse, plain, queues, read, records, today, tokens, where, write, zone)
from validate import QUEUE, SENT

OWN = config()["campaigns"]              # what brain.json says, and scripts/data/defaults.json for the rest. It changes in Settings
RECENT = OWN["spoken_days"]              # days since we last spoke with them that make a cold message absurd
AGAIN = 90                               # days before a second campaign may write to the same people
WINDOW = OWN["silence_days"]             # days we wait for an answer before a silence counts as a silence
STALE = 60                               # days after which somebody looks again if a reason is still true
LATER = OWN["later_days"]                # when to come back to a "not now" that gave no date
ENOUGH = 20                              # under this, a rate is a story
NEVER = "address,date,reason,source,until"
OUTCOMES = ("interested", "not-now", "no", "wrong-person", "auto-reply")
SOURCE = re.compile(r"https?://\S+|[\w/-]+\.(md|csv)\b|\b[CPDIF]\d{4,}\b")


# ---- reading ----

class Campaign:
    def __init__(self, ref):
        ids = [q.split("/")[1] for q in queues()]
        found = [i for i in ids if i == ref] or [i for i in ids if ref in i]
        if len(found) != 1:
            sys.exit("%s. They are: %s" % ("No campaign %r" % ref if not found else "%r fits several" % ref, ", ".join(ids) or "none"))
        self.id = found[0]
        self.folder = "campaigns/" + self.id
        self.queue = self.folder + "/queue.csv"
        self.meta, _ = front_matter(read(self.folder + "/README.md"))
        self.phase = self.meta.get("phase", "draft")
        self.channel = self.meta.get("channel", "email")
        self.sender = self.meta.get("sender", "")
        self.pipeline = self.meta.get("pipeline", "")  # where a yes goes. Empty is the first one
        self.wrong = misread(self.meta)  # what cannot be read has its usual value here, and nothing goes out until it is corrected
        ok = lambda key, usual: self.meta[key] if self.meta.get(key) and not any(w.startswith(key + " ") for w in self.wrong) else usual
        self.limit = int(ok("daily_limit", OWN["daily_limit"]))
        self.wait = int(ok("second_after", OWN["second_after"]))
        self.hours = ok("hours", OWN["hours"]).split("-")
        self.places = {k: [x.strip() for x in v.split(",")] for k, v in self.pairs("segments")}  # segment: country, time zone
        self.days_off = {(k, d.strip()) for k, v in self.pairs("days_off") for d in v.split(",")}
        self.stop_if = {k: int(v) for k, v in self.pairs("stop_if") if re.fullmatch("0*[1-9][0-9]*", v)}
        self.market = self.meta.get("market", "")  # the segment of playbooks/market.json that it is for. `segments` are the places, with their hour
        self.only = self.meta.get("approved_by_only", "")  # who approves, when it is not anybody of the team
        self.rows = [dict(r) for r in records(self.queue)]  # these ones are changed
        self.gone = records(self.folder + "/sent.csv")  # every message as it went out, one row each
        self.main = None  # the queue as it is in main, when somebody asks for it

    def pairs(self, key):
        """'a = 1; b = 2, 3' in the header of the README."""
        return [tuple(x.strip() for x in part.split("=", 1)) for part in self.meta.get(key, "").split(";") if "=" in part]

    def texts(self):
        folder = os.path.join(ROOT, self.folder, "messages")
        return ["%s/messages/%s" % (self.folder, n) for n in sorted(os.listdir(folder)) if n.endswith(".md")] if os.path.isdir(folder) else []

    def row(self, qid):
        return next((r for r in self.rows if r["queue_id"] == qid), None) or sys.exit("No %s in %s" % (qid, self.id))

    def message(self, variant, step):
        """(meta, body) of messages/<variant>-<step>.md, or None."""
        text = read("%s/messages/%s-%s.md" % (self.folder, variant, step))
        return front_matter(text) if text else None

    def has_next(self, row):
        return bool(self.message(row["variant"], int(row["step"]) + 1))

    def edit(self, row, **values):
        values = {k: str(v) for k, v in values.items()}
        edit_row(self.queue, row["queue_id"], values)
        row.update(values)

    def head(self, **values):
        """Change some lines of the header of the page. The rest of it keeps its bytes."""
        path = self.folder + "/README.md"
        write(path, header(read(path), {**values, "updated": today().isoformat()}))
        self.meta.update(values)
        self.phase = self.meta.get("phase", "draft")


def header(text, values):
    lines = text.split("\n")
    end = lines.index("---", 1)
    for key, value in values.items():
        at = next((i for i in range(1, end) if lines[i].split(":", 1)[0].strip() == key), None)
        if at is None:
            lines.insert(end, "")
            at, end = end, end + 1
        lines[at] = ("%s: %s" % (key, value)).rstrip()
    return "\n".join(lines)


def section(text, title):
    """What a page says under one of its headings, or nothing if it still says Unknown."""
    m = re.search(r"^## %s[^\n]*\n(.*?)(?=^## |\Z)" % re.escape(title), text, re.M | re.S)
    said = m.group(1).strip() if m else ""
    return "" if said.startswith("Unknown") else said


def coming(row):
    """The number of the message that would go out next. A sent row is waiting for the following one."""
    return int(row["step"]) + (row["status"] == "sent")


def render(c, row, step=None):
    """(subject, body, problems). The text is exactly what the reader would get."""
    step = step or coming(row)
    found = c.message(row["variant"], step)
    if not found:
        return "", "", ["there is no text in messages/%s-%s.md" % (row["variant"], step)]
    meta, body = found
    holes = []

    def fill(m):
        value = row.get(m.group(1), "")
        if not value:
            holes.append(m.group(1))
        return value or m.group(0)
    subject, body = (re.sub(r"\{(\w+)\}", fill, t).strip() for t in (meta.get("subject", ""), body))
    problems = ["{%s} is not filled in" % h for h in dict.fromkeys(holes)]
    if meta.get("language") != row["language"]:
        problems.append("they read %s and the text is in %s" % (row["language"] or "we do not know what", meta.get("language")))
    if c.channel == "email" and not subject:
        problems.append("it has no subject")
    return subject, body, problems


def fingerprint(subject, body):
    """What approved_by said yes to. One comma more and it is another text."""
    return hashlib.sha256((subject + "\n\n" + body).encode()).hexdigest()[:12]


# ---- checking ----

def same(a, b):
    return bool(a) and "".join(tokens(a)) == "".join(tokens(b))


class World:
    """What the rest of the brain knows about the people in a queue."""

    def __init__(self):
        self.companies, self.people = records(COMPANIES), records(PEOPLE)
        self.deals, self.log, self.follow_ups = records(DEALS), records(LOG), records(FOLLOW_UPS)
        self.closed = {s["id"] for s in config()["stages"] if s.get("closed")}
        self.rules, self.about = guard.rules(), {}  # what the rules for messages know, by company
        self.never = {r["address"].lower(): r for r in records(DO_NOT_CONTACT)}
        self.market = market.World()
        self.queued = [(q.split("/")[1], r) for q in queues() for r in records(q)]
        self.gone = [(q.split("/")[1], r) for q in queues() for r in records(q.replace("queue.csv", "sent.csv"))]

    def company(self, row):
        """The id in the CRM, by id, by any name or by the address of one of its people."""
        if row["company_id"]:
            return row["company_id"]
        for c in self.companies:
            if any(same(n, row["company"]) for n in (c["name"], *c["aliases"].split(";"))):
                return c["company_id"]
        return next((p["company_id"] for p in self.people if p["email"] and p["email"].lower() == row["email"].lower()), "")


def ago(day):
    return (today() - datetime.date.fromisoformat(day)).days


def stopped_by(never, email):
    """[(level, text)]: what crm/do-not-contact.csv says of an address and of everybody at its domain. A date that has passed only warns."""
    out = []
    for key in dict.fromkeys((email, email.split("@")[-1])):
        r = never.get(key) if key else None
        if not r:
            continue
        until = r.get("until", "")
        if until and until <= today().isoformat():
            out.append(("warn", "until %s they were on the list of people we do not write to. %s" % (until, r["reason"])))
        else:
            out.append(("block", "on the list of people we do not write to since %s%s. %s" % (r["date"], ", until " + until if until else "", r["reason"])))
            break
    return out


def about(c, row, world):
    """What the rules for messages need to know of a row. The other checks of a campaign are below, so what they say is not repeated."""
    cid = world.company(row)
    if cid not in world.about:
        world.about[cid] = guard.about_company(cid, world.rules, (world.companies, world.people, world.log, world.deals, world.follow_ups))
    of, ours = world.about[cid], " ".join((row["company"], row["reason"], row["evidence"]))
    country = (c.places.get(row["segment"]) or [""])[0]
    return {"company": row["company"], "country": country, "place": " ".join(filter(None, (of.get("place", ""), country))), "others": [n for n in of["others"] if not same(n, row["company"])],
            "names": [n for n in (row["name"], row["greeting"]) if n], "prefers": row["language"], "notes": " ".join((ours, of.get("notes", ""))),
            "known": "\n".join((ours, of.get("known", "\n".join(read(f) for r in world.rules for f in r.get("files", []))))),
            "when": "first" if coming(row) == 1 else "again", "cold": True,
            "sent": [{"date": s["date"], "text": s["text"]} for s in c.gone if s["queue_id"] == row["queue_id"]]}


def check(c, row, world):
    """[(level, text, about)] with everything wrong with writing to this row today. block or warn, like the guard."""
    out, step = [], coming(row)
    block, warn = (lambda k, t: out.append(("block", t, k))), (lambda k, t: out.append(("warn", t, k)))
    subject, body, holes = render(c, row)
    for h in holes:
        block("text", h)
    if body:
        for p in guard.check(guard.whole(subject, body) if c.channel == "email" else body, c.channel, about(c, row, world), world.rules):
            if p["id"] == "placeholder" and holes:  # said above, with its name
                continue
            (block if p["level"] == "block" else warn)("words", "%s, found \"%s\". %s" % (p["id"], p["found"], " ".join(filter(None, (p["why"], p.get("do"))))))
    if row["segment"] not in c.places:
        block("place", "the header of the README.md does not say where %r is, so nobody knows what time it is there" % row["segment"])
    email = row["email"].lower()
    if not re.match(r"[^@\s]+@[^@\s]+\.[^@\s]+$", email) and c.channel == "email":
        block("address", "%s is not an address" % row["email"] if email else "no address")
    for level, text in stopped_by(world.never, email):
        (block if level == "block" else warn)("never", text)
    if not row["reason"] or not row["evidence"]:
        block("reason", "nothing says why them. It needs a reason and its evidence")
    elif not SOURCE.search(row["evidence"]):
        block("reason", "the evidence does not say where it comes from. A link, a file or an id")

    earlier = c.rows[:c.rows.index(row)] if row in c.rows else c.rows
    before, twins = [r for r in earlier if r["status"] != "skipped"], []
    for r in before:
        if (email and r["email"].lower() == email) or same(r["company"], row["company"]):
            block("twice", "already in this queue, %s" % r["queue_id"])
        elif r["segment"] == row["segment"] and plain(r["reason"]) == plain(row["reason"]) and step == 1:
            twins.append(r["queue_id"])
    if twins:
        warn("twice", "the same reason as %s. If it is true for all, it may be true for anybody" % ", ".join(twins))
    for other, r in world.queued:
        if other != c.id and r["sent_at"] and ((email and r["email"].lower() == email) or same(r["company"], row["company"])):
            say = "%s wrote to them %d days ago (%s, %s)" % (other, ago(r["sent_at"]), r["queue_id"], r["outcome"] or r["status"])
            (block if ago(r["sent_at"]) < AGAIN else warn)("other", say)

    cid = world.company(row)
    if cid:
        contacts = [i for i in world.log if i["company_id"] == cid and i["direction"] != "draft"]
        if step > 1:
            since = [i for i in contacts if i["direction"] != "out" and i["date"] >= row["sent_at"]]
            if since:
                block("talking", "they have spoken to us since our message (%s)" % since[-1]["interaction_id"])
        elif contacts and ago(max(i["date"] for i in contacts)) < RECENT:
            block("talking", "we spoke with them %d days ago. This is not a cold message any more" % ago(max(i["date"] for i in contacts)))
        for d in world.deals:
            if d["company_id"] == cid:
                if d["stage"] not in world.closed:
                    block("deal", "in conversation already, %s in %s" % (d["deal_id"], where(d["stage"])))
                elif d["lost_reason"]:
                    warn("deal", "we lost them before. %s" % d["lost_reason"])
                else:
                    block("deal", "they are a customer (%s)" % d["deal_id"])
        waiting = [f for f in world.follow_ups if f["company_id"] == cid and f["status"] in ("open", "waiting")]
        if waiting and step == 1:
            block("followUp", "somebody has an open follow-up with them (%s)" % waiting[0]["followup_id"])
        for level, text in world.market.before_writing(cid, row["person_id"], email, c.market):
            (block if level == "block" else warn)("known", text)
    return out


def tell(row, problems, always=True):
    bad = [t for l, t, _ in problems if l == "block"]
    if problems or always:
        print("%s %s, message %d: %s" % (row["queue_id"], row["company"], coming(row), "NO" if bad else "look at this" if problems else "ok"))
        for level, t, _ in problems:
            print("  %s %s" % (level.upper(), t))
    return not bad


# ---- when ----

def workday(c, segment, day):
    return day.weekday() < 5 and (segment, day.isoformat()) not in c.days_off


def after(c, row, days, start=None):
    day = (datetime.date.fromisoformat(start) if start else today()) + datetime.timedelta(days=days)
    while not workday(c, row["segment"], day):
        day += datetime.timedelta(days=1)
    return day.isoformat()


def window(c, row, now):
    """('now' | 'later' | 'closed', their hour, our hour when it opens). A message at five in the morning is a message nobody planned."""
    theirs = now.astimezone(zone((c.places.get(row["segment"]) or [""])[-1]) or now.tzinfo)
    first, last = (theirs.replace(hour=int(h[:2]), minute=int(h[3:5]), second=0, microsecond=0) for h in c.hours)
    if not workday(c, row["segment"], theirs.date()) or theirs > last:
        return "closed", theirs, None
    return ("now" if theirs >= first else "later"), theirs, first.astimezone(now.tzinfo)


def why_stopped(c):
    """The rule that says that this campaign must not go on, if there is one."""
    count = {"bounced": sum(r["status"] == "bounced" for r in c.rows), **collections.Counter(r["outcome"] for r in c.rows)}
    return next(("%d %s, and the limit is %d" % (count.get(k, 0), k, n) for k, n in c.stop_if.items() if count.get(k, 0) >= n), None)


# ---- commands ----

def listing():
    for q in queues():
        c = Campaign(q.split("/")[1])
        by = collections.Counter(r["status"] for r in c.rows)
        due = len(second_due(c)) if c.phase == "running" else 0
        print("%-32s %-9s %3d rows. %s%s" % (c.id, c.phase, len(c.rows), ", ".join("%d %s" % (n, s) for s, n in by.most_common()),
                                           ". %d second messages due" % due if due else ""))
    if not queues():
        print("No campaigns yet. Start with: campaign.py new <name> --sender <who>")


# ---- a new one ----

PAGE = """---
{head}
---

# {name}

## Who, and why now

Unknown. Which companies, and what happened that makes this the week to write to them.{previous}

## The one thing we ask

Unknown. One thing they can say yes to without a meeting.

## Where the list came from

Unknown.

## What we expect

Unknown. Write it before the first message goes out. Afterwards everybody expected what happened.

## When we stop

Unknown. The numbers go in `stop_if`, in the header, and the script obeys them. The rest goes here.

## What we will change if it fails

Unknown.
"""
MESSAGE = """---
title: {title}
updated: {day}
source: first draft
status: live
language: {language}
subject:
---

"""
COPIED = ("channel", "approved_by_only", "type", "pipeline", "daily_limit", "hours", "second_after", "segments", "days_off", "stop_if")


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", plain(name)).strip("-")[:LONGEST_ID].rstrip("-")


def new_folder(name):
    """Where a new campaign goes. An alphabet that is not the Latin one gives no letters for the id, so it is "campaign" and a number, and its title says the rest."""
    base = i = "campaigns/%s-%s" % (today().isoformat(), slug(name) or "campaign")
    n = 2
    while not slug(name) and os.path.exists(os.path.join(ROOT, i)):
        i, n = "%s-%d" % (base, n), n + 1
    return i


def new_files(name, sender, segment="first-segment", country="Unknown", place="", language="English", old=None, inside=""):
    """{path: text} of a campaign that starts. From another one it takes the settings and the texts, and not the people."""
    day, folder = today().isoformat(), new_folder(name)
    own = {"days_off": "", **{k: v for k, v in OWN.items() if k in COPIED}, "segments": "%s = %s, %s" % (segment, country, place or config().get("timezone") or "UTC")}
    if old:
        own = {k: old.meta[k] for k in COPIED if k in old.meta}
        ahead = [(k, [d.strip() for d in v.split(",") if d.strip() >= day]) for k, v in old.pairs("days_off")]
        own["days_off"] = "; ".join("%s = %s" % (k, ", ".join(ds)) for k, ds in ahead if ds)
    head = {"title": name[:1].upper() + name[1:], "updated": day, "source": "conversation with %s, %s" % (sender, day), "status": "live",
            "phase": "draft", "channel": own.get("channel", "email"), "sender": sender, **{k: own[k] for k in COPIED[1:] if k in own}, **({"market": inside} if inside else {})}
    previous = "\n\nIt starts with the settings and the texts of [%s](../%s/README.md)." % (old.meta.get("title", old.id), old.id) if old else ""
    files = {folder + "/README.md": PAGE.format(head="\n".join(("%s: %s" % x).rstrip() for x in head.items()), name=head["title"], previous=previous),
             folder + "/queue.csv": QUEUE + "\n"}
    if old:
        for path in old.texts():
            files[folder + path[len(old.folder):]] = header(read(path), {"updated": day, "source": "copied from " + path})
    else:
        for n in (1, 2):
            files["%s/messages/%s-%d.md" % (folder, segment, n)] = MESSAGE.format(title="Message %d" % n, day=day, language=language)
    return folder, files


def new(a):
    if not re.search(r"\w", a.name):
        sys.exit("It needs a name")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", a.segment):
        sys.exit("The name of a segment has small letters, numbers and dashes, like %s" % (slug(a.segment) or "first-segment"))
    folder, files = new_files(a.name, a.sender, a.segment, a.country, a.zone, a.language, Campaign(a.old) if a.old else None, a.market)
    if os.path.exists(os.path.join(ROOT, folder)):
        sys.exit("%s is there already" % folder)
    for path, text in files.items():
        write(path, text)
    print("%s is there. Write its README.md first. It is a draft until a person starts it: campaign.py start %s" % (folder, folder.split("/")[1]))


def not_ready(c):
    """What is missing before anything can go out."""
    out = []
    if c.sender not in {p["id"] for p in config()["people"]}:
        out.append("nobody of the team sends it")
    if not c.rows:
        out.append("the queue is empty")
    live = [r for r in c.rows if r["status"] in ("proposed", "approved", "sent")]
    for s in dict.fromkeys(r["segment"] for r in live):
        if s not in c.places:
            out.append("nobody knows where %r is, and what time it is there" % s)
    for v in dict.fromkeys(r["variant"] for r in live):
        found = c.message(v, 1)
        if not found or not found[1].strip():
            out.append("there is no text in messages/%s-1.md" % v)
    out += c.wrong
    if not c.meta.get("stop_if"):
        out.append("no rule says when it stops")
    if c.phase == "draft" and not section(read(c.folder + "/README.md"), "What we expect"):
        out.append("nobody has written what we expect")
    return out


def start(c, a):
    if c.phase == "running":
        sys.exit("It is running already")
    why = not_ready(c)
    if why:
        sys.exit("NOT STARTED.\n- " + "\n- ".join(why))
    page = {c.id: hashlib.sha256(read(c.folder + "/README.md").encode()).hexdigest()[:12]}
    if not yes.standing("start", c.id, page[c.id]):
        print("NOT STARTED YET. " + yes.request("start", "start the campaign %s, with its page as it is now" % c.id, page, "python3 scripts/campaign.py start %s" % c.id))
        return
    c.head(phase="running")
    print("%s is running. Each text still waits for its yes" % c.id)


def pause(c, a):
    if c.phase != "running":
        sys.exit("It is %s, so there is nothing to pause" % c.phase)
    c.head(phase="paused")
    print("%s is paused. Nothing goes out until somebody starts it again. Answers can still be noted" % c.id)


# ---- who goes in ----

# How other programs call the same thing. Names are compared without capitals, spaces or dashes.
CALLED = {
    "company": "company companyname organisation organization organisationname organizationname account accountname business",
    "name": "name fullname contact contactname person personname",
    "first": "firstname givenname forename",
    "last": "lastname surname familyname",
    "greeting": "greeting salutation",
    "email": "email emailaddress mail workemail businessemail",
    "country": "country companycountry",
    "segment": "segment list group",
    "reason": "reason why whythem",
    "evidence": "evidence source link url",
    "language": "language lang",
    "variant": "variant text template",
    "notes": "notes note comment comments",
    "next_date": "nextdate plannedday planned",
    "company_id": "companyid",
    "person_id": "personid",
}
OURS = ("queue_id", "status", "approved_by", "sent_at", "text_hash")


def named_columns(heads):
    """{field: column} for each column that we understand. The first one wins."""
    out = {}
    for h in heads:
        field = next((f for f, names in CALLED.items() if "".join(tokens(h)) in names.split()), None)
        if field and field not in out:
            out[field] = h
    return out


def new_row(c, given, segment="", evidence=""):
    """A row for the queue from what a list says. What it does not say comes from the campaign when there is only one answer."""
    v = {k: " ".join((given.get(k) or "").split()) for k in CALLED}
    name = v["name"] or " ".join(x for x in (v["first"], v["last"]) if x)
    where = v["segment"] or segment
    if not where and v["country"]:
        fits = [s for s, p in c.places.items() if plain(p[0]) == plain(v["country"])]
        where = fits[0] if len(fits) == 1 else ""
    if not where and len(c.places) == 1:
        where = next(iter(c.places))
    firsts = [p.split("/")[-1][:-5] for p in c.texts() if p.endswith("-1.md")]
    variant = v["variant"] or (where if where in firsts or len(firsts) != 1 else firsts[0])
    found = c.message(variant, 1)
    row = {"company_id": v["company_id"], "person_id": v["person_id"], "company": v["company"], "segment": where, "reason": v["reason"],
           "evidence": v["evidence"] or evidence, "language": v["language"] or (found[0].get("language", "") if found else ""), "variant": variant,
           "status": "proposed", "step": "1", "next_date": v["next_date"], "notes": v["notes"], "name": name,
           "greeting": v["greeting"] or v["first"] or name.split(" ")[0], "email": v["email"].lower()}
    return {k: row.get(k, "") for k in QUEUE.split(",")}


def read_list(text):
    """(columns, rows) of a table with commas, semicolons or tabs, which is what a spreadsheet leaves when it is copied."""
    first = text.lstrip("\ufeff").split("\n", 1)[0]
    mark = max(",;\t", key=first.count)
    rows = [r for r in csv.reader(io.StringIO(text.lstrip("\ufeff"), newline=""), delimiter=mark) if any(x.strip() for x in r)]
    return ([h.strip() for h in rows[0]], rows[1:]) if rows else ([], [])


def from_crm(c, world, p, segment=""):
    """The row of somebody who is in the CRM. The reason to write to them now is for a person or an agent to find."""
    company = next((x for x in world.companies if x["company_id"] == p["company_id"]), {})
    speaks = re.search(r"\bin ([A-Z][a-z]+)", p["prefers"])
    known = world.market.facts.now(p["person_id"], "email", cell=p["email"])  # a guess comes too, and check() stops it until a person knows
    return new_row(c, {"company_id": p["company_id"], "person_id": p["person_id"], "company": company.get("name", ""), "name": p["name"],
                       "email": p["email"] or known and known["value"], "country": company.get("country", ""), "language": speaks.group(1) if speaks else "",
                       "evidence": ", ".join(x for x in (p["company_id"], p["person_id"]) if x)}, segment)


# What makes it wrong to write to somebody, whatever the text says.
WHO = ("address", "never", "twice", "other", "talking", "deal", "followUp", "known")


def cannot(c, row, world):
    return [t for l, t, about in check(c, row, world) if l == "block" and about in WHO]


def find(c, a):
    world, good, bad = World(), [], []
    inside = a.inside or c.market
    if inside and inside not in world.market.by:
        sys.exit("There is no segment %s in playbooks/market.json. There are %s" % (inside, ", ".join(world.market.by) or "none"))
    companies = {x["company_id"]: x for x in world.companies}
    for p in world.people:
        x = companies.get(p["company_id"])
        if not x or p["name"] == market.GONE or any(getattr(a, k) and plain(getattr(a, k)) != plain(x[k]) for k in ("country", "type")) or a.fit and plain(a.fit) != plain(world.market.tier(x) or x["fit"]):
            continue
        if inside and inside not in world.market.segments_of(x):
            continue
        why = cannot(c, from_crm(c, world, p), world)
        (bad if why else good).append((p, x, why))
    print("COULD GET A MESSAGE (%d)" % len(good))
    for p, x, _ in good:
        print("- %s %s, %s. %s" % (p["person_id"], p["name"], x["name"], ", ".join(v for v in (x["type"], x["country"], x["fit"]) if v)))
    print("\nCANNOT (%d)" % len(bad))
    for p, x, why in bad:
        print("- %s %s, %s: %s" % (p["person_id"], p["name"], x["name"], ". ".join(why)))
    if good:
        print("\nEach one needs a reason. campaign.py add %s --people %s" % (c.id, good[0][0]["person_id"]))


def add(c, a):
    left = []
    if a.segment and a.segment not in c.places:
        sys.exit("NOT ADDED. There is no segment %r. They are: %s" % (a.segment, ", ".join(c.places) or "none"))
    if a.people:
        world = World()
        people = [next((p for p in world.people if p["person_id"] == i), None) or sys.exit("NOT ADDED. No %s in the CRM" % i) for i in a.people]
        rows = [from_crm(c, world, p, a.segment) for p in people]
        for p, r in zip(people, rows):
            why = cannot(c, r, world)
            if why:
                sys.exit("NOT ADDED. %s: %s" % (p["name"], ". ".join(why)))
    else:
        heads, cells = read_list(sys.stdin.read())
        columns = named_columns(heads)
        ours = [h for h in heads if h in OURS]
        if ours or not cells:
            sys.exit("NOT ADDED. %s" % ("Take out the column %s" % ", ".join(ours) if ours else "There are no rows"))
        if any(len(r) != len(heads) for r in cells):
            sys.exit("NOT ADDED. A row has a different number of cells. A comma without quotes?")
        if "company" not in columns and "email" not in columns:
            sys.exit("NOT ADDED. No column says the company or the email")
        left = [h for h in heads if h not in columns.values()]
        rows = [new_row(c, {f: dict(zip(heads, r))[h] for f, h in columns.items()}, a.segment, a.evidence) for r in cells]
        rows = [r for r in rows if r["company"] or r["email"]]
    for r in rows:
        print("%s %s" % (add_row(c.queue, {k: v for k, v in r.items() if k != "queue_id"}), r["company"]))
    if left:
        print("Left out, because no column of the queue is for them: %s" % ", ".join(left))
    print("Now: campaign.py check %s" % c.id)


ALWAYS, BEFORE = ("name", "greeting", "language", "segment", "variant", "reason", "evidence", "next_date"), ("company", "email")


def editable(row):
    """What can be corrected. After a message has gone, its company and its address are history."""
    if row["status"] not in ("proposed", "approved", "sent"):
        return ()
    return ALWAYS if row["sent_at"] else BEFORE + ALWAYS


def corrected(c, row, values):
    """The cells that change. Another address is another person, so the yes does not go with it."""
    values = {k: " ".join(v.split()) for k, v in values.items()}
    if "email" in values:
        values["email"] = values["email"].lower()
    values = {k: v for k, v in values.items() if v != row[k]}
    if values and row["status"] == "approved" and "email" in values:
        values.update(taken_back(c, row))
    elif values and sent_back(c, row):  # somebody has done something about the note, so it can be read again
        values["text_hash"] = ""
    return values


def editing(c, a):
    row = c.row(a.ids)
    values = dict(v.split("=", 1) if "=" in v else sys.exit("%r is not like greeting=Ana" % v) for v in a.values)
    wrong = [k for k in values if k not in editable(row)]
    if wrong:
        sys.exit("NOT CHANGED. %s" % ("%s is %s" % (row["queue_id"], row["status"]) if not editable(row) else
                                      "%s cannot change. These can: %s" % (", ".join(wrong), ", ".join(editable(row)))))
    if values.get("next_date") and not re.fullmatch(r"\d{4}-\d\d-\d\d", values["next_date"]):
        sys.exit("NOT CHANGED. The day is like 2027-10-01")
    values = corrected(c, row, values)
    if values:
        c.edit(row, **values)
    print("%s %s" % (row["queue_id"], "changed: %s" % ", ".join(k for k in values if k in BEFORE + ALWAYS) if values else "says that already"))
    if row["status"] == "approved" and altered(c, row):
        print("Its text is another one now, so it needs a new yes")
    tell(row, check(c, row, World()))


def second_due(c):
    day = today().isoformat()
    return [r for r in c.rows if r["status"] == "sent" and r["next_date"] and r["next_date"] <= day and c.has_next(r)]


def finished(c):
    day = today().isoformat()
    return [r for r in c.rows if r["status"] == "sent" and r["next_date"] and r["next_date"] <= day and not c.has_next(r)]


def show(c):
    print("%s\n%s, by %s, %s. %d a day at most, %s in the reader's time. Second message after %d days." % (
        c.meta.get("title", c.id), c.phase, c.sender, c.channel, c.limit, "-".join(c.hours), c.wait))
    print("Stops at: %s" % (", ".join("%d %s" % (n, k) for k, n in c.stop_if.items()) or "nothing. Write a stop rule"))
    order = ("proposed", "approved", "sent", "replied", "stopped", "bounced", "skipped")
    segments = list(dict.fromkeys(r["segment"] for r in c.rows))
    print("\n%-18s %s" % ("", "".join("%10s" % s for s in order)))
    for s in segments + ["ALL"]:
        by = collections.Counter(r["status"] for r in c.rows if s in ("ALL", r["segment"]))
        print("%-18s %s" % (s, "".join("%10s" % (by[k] or "-") for k in order)))
    returned = [r for r in c.rows if sent_back(c, r)]
    todo = [(sum(r["status"] == "proposed" and r not in returned for r in c.rows), "to approve. campaign.py check, then approve"),
            (len(returned), "sent back with a note. Read it in its notes and correct them: %s" % ", ".join(r["queue_id"] for r in returned)),
            (len(second_due(c)), "second messages due. campaign.py due"),
            (sum(r["status"] == "approved" for r in c.rows), "approved. campaign.py next"),
            (len(finished(c)), "at the end without an answer. campaign.py due")]
    if c.phase == "running":
        print("\nNOW\n" + ("\n".join("- %d %s" % t for t in todo if t[0]) or "Nothing."))
        if why_stopped(c):
            print("STOPPED by its own rule. %s." % why_stopped(c))
    elif c.phase in ("draft", "paused"):
        print("\nBEFORE IT STARTS\n" + ("\n".join("- " + t for t in not_ready(c)) or "Nothing is missing. A person starts it: campaign.py start %s" % c.id))


def checking(c, ids):
    world = World()
    rows = [c.row(i) for i in ids] or [r for r in c.rows if r["status"] in ("proposed", "approved")] + second_due(c)
    good = sum([tell(r, check(c, r, world)) for r in rows])
    print("%d can go, %d cannot." % (good, len(rows) - good))
    return good == len(rows)


def preview(c, row):
    subject, body, _ = render(c, row)
    print("To: %s, %s <%s>\nSubject: %s\n\n%s\n" % (row["name"] or "nobody", row["company"], row["email"], subject, body))
    print("Why them: %s\nEvidence: %s\n" % (row["reason"], row["evidence"]))
    tell(row, check(c, row, World()))


def said(row, subject, body):
    """What a yes is for: this text, to this address."""
    return "%s to %s" % (fingerprint(subject, body), row["email"].lower())


def vouched(c, row):
    """Whether a person is behind an approved row: they said it here (scripts/yes.py), or it is in main, where only a yes gets it."""
    if c.main is None:
        ref = "refs/remotes/origin/main" if git("remote").strip() else "HEAD"
        head, rows = parse(git("show", "%s:%s" % (ref, c.queue)))
        c.main = {r["queue_id"]: r for r in (dict(zip(head, x)) for x in rows)}
    same = c.main.get(row["queue_id"], {})
    return all(same.get(k) == row.get(k) for k in ("status", "step", "text_hash", "email", "approved_by")) or (
        row["approved_by"] and yes.standing("message", row["queue_id"], "%s to %s" % (row["text_hash"], row["email"].lower())) == row["approved_by"])


NO_YES = "it says that %s approved it, and nobody said so in the chat or in the app. Take it back (campaign.py back) and ask"


def approve(c, a):
    if a.by not in {p["id"] for p in config()["people"]}:
        sys.exit("NOT APPROVED. Only a person approves: %s" % ", ".join(p["id"] for p in config()["people"]))
    if bool(a.ids) == a.all:
        sys.exit("Say which rows, or --all")
    if c.only and a.by != c.only:
        sys.exit("NOT APPROVED. In this campaign only %s approves" % c.only)
    if a.by != c.sender:
        print("These go out signed by %s, and %s approves them." % (c.sender, a.by))
    world, due, done, waits = World(), {r["queue_id"] for r in second_due(c)}, collections.Counter(), {}
    for r in [c.row(i) for i in a.ids] or [r for r in c.rows if (r["status"] == "proposed" or r["queue_id"] in due) and not sent_back(c, r)]:
        if r["status"] not in ("proposed", "approved") and r["queue_id"] not in due:
            print("%s NOT APPROVED. It is %s, and nothing of it is due today" % (r["queue_id"], r["status"]))
            continue
        if tell(r, check(c, r, world), always=False):
            subject, body, _ = render(c, r)
            mark = said(r, subject, body)
            who = yes.standing("message", r["queue_id"], mark)
            if who and (not c.only or who == c.only):
                c.edit(r, step=coming(r), status="approved", approved_by=who, text_hash=fingerprint(subject, body))
                done[who] += 1
            else:
                waits[r["queue_id"]] = mark
    if waits:
        ids = " ".join(waits)
        print("NOT APPROVED YET: %s." % ids.replace(" ", ", "))
        for r in (r for r in c.rows if r["queue_id"] in waits):
            print("- %s, to %s <%s>: %s" % (r["queue_id"], r["company"], r["email"], render(c, r)[0] or c.channel))
        print(yes.request("message", "approve %d message%s of %s (%s), each with its text and its address as they are now" % (
            len(waits), "" if len(waits) == 1 else "s", c.id, ids), waits, "python3 scripts/campaign.py approve %s --by %s %s" % (c.id, a.by, ids)))
    if done or not waits:
        print("%s. Nothing has been sent. What can go out today: campaign.py next %s" % (
            ", ".join("%d approved by %s" % (n, p) for p, n in done.items()) or "0 approved", c.id))


def altered(c, row):
    return fingerprint(*render(c, row)[:2]) != row["text_hash"]


def taken_back(c, row):
    """An approved row without its yes. If a message had gone already, it goes back to waiting for the next one."""
    if not row["sent_at"]:
        return {"status": "proposed", "approved_by": "", "text_hash": ""}
    step = int(row["step"]) - 1
    went = next((s for s in c.gone if s["sent_id"] == "%s-%d" % (row["queue_id"], step)), None)
    return {"status": "sent", "step": str(step), "text_hash": fingerprint(went["subject"], went["text"]) if went else ""}


def sent_back(c, row):
    """A person read it, wrote what is wrong, and it still says the same."""
    return row["status"] in ("proposed", "sent") and ", sent back by " in row["notes"] and bool(row["text_hash"]) and not altered(c, row)


def more_notes(row, text):
    return (row["notes"] + " " if row["notes"] else "") + text


def back(c, a):
    if a.by not in {p["id"] for p in config()["people"]}:
        sys.exit("NOT DONE. Only a person takes back a yes or sends a text back")
    due = {r["queue_id"] for r in second_due(c)}
    for r in [c.row(i) for i in a.ids]:
        if r["status"] not in ("proposed", "approved") and r["queue_id"] not in due:
            print("%s NOT DONE. It is %s, and nothing of it waits" % (r["queue_id"], r["status"]))
            continue
        if r["status"] != "approved" and not a.why:
            print("%s NOT DONE. It had no yes. Say what is wrong with it" % r["queue_id"])
            continue
        was = r["status"]
        values = taken_back(c, r) if was == "approved" else {}
        if a.why:
            values.update(text_hash=fingerprint(*render(c, r)[:2]), notes=more_notes(r, "%s, sent back by %s. %s" % (today().isoformat(), a.by, a.why)))
        c.edit(r, **values)
        print("%s %s" % (r["queue_id"], "sent back: %s" % a.why if a.why else "has no yes any more"))


def read_on(row):
    """When somebody read the reason of a row, as its evidence says, or nothing."""
    said = re.findall(r"\bread (?:on|in|by)?\s*(20\d\d-\d\d-\d\d)", row["evidence"])
    return said[-1] if said else ""


def days(n):
    return "%d %s" % (n, "day" if n == 1 else "days")


def turn(c, row, world):
    """(key, why): the place of a row in the queue of today, and what gives it that place. The smallest key goes first.

    Second messages, because that conversation has begun, the most late first. Then the new ones: who fits us best, and among
    those the reason that somebody read last. A tie keeps the order of the list."""
    if int(row["step"]) > 1:
        late = ago(row["next_date"]) if row["next_date"] else 0
        return (0, -late, 0), "second message, due %s" % ("today" if late < 1 else "yesterday" if late == 1 else days(late) + " ago")
    fits = [f["id"] for f in config()["fits"]]
    cid = world.company(row)
    fit = next((x["fit"] for x in world.companies if cid and x["company_id"] == cid), "")
    day = read_on(row)
    old = ago(day) if day else None
    say = ["new"] + (["fit %s" % fit] if fit in fits else [])
    if old is None:
        say.append("nobody wrote when the reason was read")
    else:
        say.append("the reason was read %s" % ("today" if old < 1 else "yesterday" if old == 1 else days(old) + " ago") + (". Look if it is still true" if old > STALE else ""))
    return (1, fits.index(fit) if fit in fits else len(fits), 10 ** 6 if old is None else max(old, 0)), ", ".join(say)


def not_now(c, row, now):
    """Why it cannot go out at this hour of the reader."""
    theirs = window(c, row, now)[1]
    if theirs.weekday() > 4:
        return "it is %s there" % theirs.strftime("%A")
    if not workday(c, row["segment"], theirs.date()):
        return "it is a day off there"
    return "it is %s for them, and we write until %s" % (theirs.strftime("%H:%M"), c.hours[1])


def to_answer(c, world):
    """The rows whose people wrote to us and have nothing of ours after it. They go before any message to a stranger."""
    out = []
    for r in c.rows:
        if r["status"] == "replied" and r["outcome"] in ("interested", "wrong-person") and r["company_id"]:
            said = sorted((i for i in world.log if i["company_id"] == r["company_id"] and i["direction"] != "draft"), key=in_order)
            if said and said[-1]["direction"] == "in":
                out.append((r, said[-1]))
    return out


def pace(c, rows, now):
    """Minutes between two messages, so that the ones of today are spread over the hours that are left. Never a burst."""
    if len(rows) < 2:
        return 0
    left = min(int(c.hours[1][:2]) * 60 + int(c.hours[1][3:5]) - t.hour * 60 - t.minute for t in (window(c, r, now)[1] for r in rows))
    return max(3, min(30, left // len(rows)))


def going(c, a):
    if c.phase != "running":
        sys.exit("NOTHING GOES OUT. This campaign is %s. The header of its README.md says so." % c.phase)
    if c.wrong:
        sys.exit("NOTHING GOES OUT. The header of its README.md says something that nobody can obey.\n- " + "\n- ".join(c.wrong))
    if why_stopped(c):
        sys.exit("NOTHING GOES OUT. %s. Read \"When we stop\" in its README.md." % why_stopped(c))
    now, day, world = clock(a.at), today().isoformat(), World()
    done = sum(r["sent_at"] == day for r in c.rows)
    ready = [r for r in c.rows if r["status"] == "approved" and (r["next_date"] or day) <= day]
    turns = {r["queue_id"]: turn(c, r, world) for r in ready}
    ready.sort(key=lambda r: turns[r["queue_id"]][0])
    groups, held = {"now": [], "later": [], "closed": []}, []
    for r in ready:
        why = [t for l, t, _ in check(c, r, world) if l == "block"]
        if altered(c, r):
            why.insert(0, "the text changed after %s approved it. It needs a new yes" % r["approved_by"])
        elif not vouched(c, r):
            why.insert(0, NO_YES % r["approved_by"])
        held.append((r, why)) if why else groups[window(c, r, now)[0]].append(r)
    room = max(0, c.limit - done)
    print("%s, %s here. %d sent today, room for %d more." % (day, now.strftime("%H:%M"), done, room))
    fit = (groups["now"] + groups["later"])[:room]
    first = to_answer(c, world)
    if first:
        print("\nANSWER THESE FIRST (%d)" % len(first))
        for r, i in first:
            print("- %s %s, %s. They wrote on %s and nobody has answered (%s)" % (r["queue_id"], r["name"], r["company"], i["date"], i["interaction_id"]))
    for key, title in (("now", "CAN GO NOW"), ("later", "LATER TODAY")):
        rows = [r for r in groups[key] if r in fit]
        print("\n%s (%d)" % (title, len(rows)))
        for r in rows:
            _, theirs, opens = window(c, r, now)
            hour = "%s for them" % theirs.strftime("%H:%M") if key == "now" else "from %s here" % opens.strftime("%H:%M")
            print("- %s %s, %s <%s>. Message %s, %s\n  Here because: %s" % (r["queue_id"], r["name"], r["company"], r["email"], r["step"], hour, turns[r["queue_id"]][1]))
            if a.text:
                print("\nSubject: %s\n\n%s\n" % render(c, r)[:2])
        if key == "now" and pace(c, rows, now):
            print("Leave about %d minutes between two of them. All at once looks like a machine to the filter." % pace(c, rows, now))
    full = "the limit is %d a day" % c.limit + (", and %d go before" % len(fit) if fit else "")
    rest = [(r, full) for r in groups["now"] + groups["later"] if r not in fit] + [(r, not_now(c, r, now)) for r in groups["closed"]]
    if rest:
        print("\nNOT TODAY (%d). They keep their turn for the next working day" % len(rest))
        for r, why in rest:
            print("- %s %s: %s. Its turn: %s" % (r["queue_id"], r["company"], why, turns[r["queue_id"]][1]))
    if held:
        print("\nHELD BACK (%d)" % len(held))
        for r, why in held:
            print("- %s %s: %s" % (r["queue_id"], r["company"], ". ".join(why)))
    if config()["mail"]["send"] == "after_yes" and c.channel == "email":
        print("\nThese texts have their yes. Send each one with the mail tool of %s, plain and exactly like this. It is noted by itself." % c.sender)
    else:
        print("\nNothing here sends them. %s does, from the mailbox of %s, and then: campaign.py sent %s <Q...>" % (c.sender, c.sender, c.id))


def door(email, subject, body):
    """An email that is about to leave from Claude Code: the approved row that says exactly this to them, as (campaign, row, [why not now]).

    None if no campaign has a yes for that text and that address. The limit of the day and their hours hold here too.
    """
    for q in queues():
        c = Campaign(q.split("/")[1])
        for r in c.rows:
            if r["status"] != "approved" or r["email"].lower() != email.lower() or c.channel != "email":
                continue
            if [" ".join(t.split()) for t in render(c, r)[:2]] != [" ".join(t.split()) for t in (subject, body)]:
                continue
            day = today().isoformat()
            why = [t for l, t, _ in check(c, r, World()) if l == "block"] + ["%s: %s" % (c.id, w) for w in c.wrong]
            if altered(c, r):
                why.append("the text changed after %s approved it. It needs a new yes" % r["approved_by"])
            elif not vouched(c, r):
                why.append(NO_YES % r["approved_by"])
            if c.phase != "running":
                why.append("the campaign is %s" % c.phase)
            if why_stopped(c):
                why.append("the campaign stopped by its own rule. %s" % why_stopped(c))
            if r["next_date"] > day:
                why.append("it is for %s" % r["next_date"])
            if sum(x["sent_at"] == day for x in c.rows) >= c.limit:
                why.append("%d went out today, and that is the limit" % c.limit)
            if window(c, r, clock())[0] != "now":
                why.append("it is not the hour of the reader now")
            return c, r, why
    return None


def went_out(c, row, day):
    """Keeps the message as this person got it. A text can change later, and this row does not."""
    subject, body, _ = render(c, row)
    path, key = c.folder + "/sent.csv", "%s-%s" % (row["queue_id"], row["step"])
    cells = dict(zip(SENT.split(","), (key, row["queue_id"], row["step"], day, c.sender, row["email"], subject, body)))
    text = read(path) or SENT + "\n"
    if key in {r["sent_id"] for r in c.gone}:
        edit_row(path, key, cells)
    else:
        write(path, text + ("" if text.endswith("\n") else "\n") + line(cells.values()))
    c.gone.append(cells)


def sent(c, a):
    if a.date > today().isoformat():
        sys.exit("NOT NOTED. %s has not come yet" % a.date)
    for r in [c.row(i) for i in a.ids]:
        if r["status"] != "approved":
            print("%s NOT NOTED. Nobody approved it, it is %s. If it did go out, tell %s before anything else" % (r["queue_id"], r["status"], c.sender))
            continue
        if altered(c, r):
            print("%s NOT NOTED. The text is not the one %s approved" % (r["queue_id"], r["approved_by"]))
            continue
        if not vouched(c, r):
            print("%s NOT NOTED. %s" % (r["queue_id"], NO_YES % r["approved_by"]))
            continue
        more = c.has_next(r)
        went_out(c, r, a.date)
        c.edit(r, status="sent", sent_at=a.date, next_date=after(c, r, c.wait if more else WINDOW, a.date))
        if r["company_id"]:
            add_row(LOG, {"date": a.date, "company_id": r["company_id"], "person_id": r["person_id"], "channel": c.channel, "direction": "out",
                          "summary": "Message %s of %s, %s." % (r["step"], c.id, r["queue_id"]), "by": c.sender})
        print("%s sent. %s on %s if they say nothing" % (r["queue_id"], "Second message" if more else "We let it go", r["next_date"]))
    if why_stopped(c):
        print("STOP. %s." % why_stopped(c))


def due(c):
    world, rows = World(), second_due(c)
    ready = [r for r in c.rows if r["status"] == "approved" and int(r["step"]) > 1]
    print("SECOND MESSAGES TO APPROVE (%d)" % len(rows))
    for r in rows:
        print("- first one on %s, planned for %s" % (r["sent_at"], r["next_date"]))
        tell(r, check(c, r, world))
    print("\nSECOND MESSAGES APPROVED, NOT SENT (%d)" % len(ready))
    for r in ready:
        print("- %s %s, by %s" % (r["queue_id"], r["company"], r["approved_by"]))
    over = finished(c)
    print("\nNO ANSWER TO THE LAST MESSAGE (%d)" % len(over))
    for r in over:
        print("- %s %s, sent on %s" % (r["queue_id"], r["company"], r["sent_at"]))
    if over:
        print("Two messages and no answer is an answer. campaign.py mark %s %s --as stopped \"No answer\"" % (
            c.id, " ".join(r["queue_id"] for r in over)))


def history(c, row, world):
    """Every message that this person got from us, of any campaign, as (day, text, by), the oldest first."""
    email = row["email"].lower()
    found = [(cid, s) for cid, s in world.gone if (cid == c.id and s["queue_id"] == row["queue_id"]) or (email and s["address"].lower() == email)]
    out = [(s["date"], "Message %s of %s, %s." % (s["step"], cid, s["queue_id"]), s["by"]) for cid, s in found]
    if row["sent_at"] and not any(s["queue_id"] == row["queue_id"] for _, s in found):  # it went out before we kept the texts
        out.append((row["sent_at"], "Message %d of %s, %s." % (last_sent(row), c.id, row["queue_id"]), c.sender))
    return sorted(out, key=lambda x: x[0])


def last_sent(row):
    """The number of the last message that went out. An approved one has not gone yet."""
    return int(row["step"]) - (row["status"] == "approved")


def into_crm(c, row):
    """Somebody who answers stops being a row in a list. Returns (company_id, person_id)."""
    world = World()
    cid, pid, where = world.company(row), row["person_id"], "%s, %s" % (c.folder, row["queue_id"])
    if not cid:
        country = (c.places.get(row["segment"]) or [""])[0]
        cid = add_row(COMPANIES, {"name": row["company"], "type": c.meta.get("type", ""), "country": country, "source": where,
                                  "notes": "%s. Fit not judged yet" % row["evidence"].rstrip(".")})
        print("%s %s is in the CRM now. Judge its fit with the skill qualify" % (cid, row["company"]))
    if not pid:
        pid = next((p["person_id"] for p in world.people if row["email"] and p["email"].lower() == row["email"].lower()), "")
    if not pid and row["name"]:
        pid = add_row(PEOPLE, {"name": row["name"], "company_id": cid, "email": row["email"], "prefers": "%s, in %s" % (c.channel, row["language"])})
    if not row["company_id"]:  # until now nobody had written down in the CRM what we sent them
        known = {(i["date"], i["summary"]) for i in world.log if i["company_id"] == cid}
        for day, text, by in history(c, row, world):
            if (day, text) not in known:
                add_row(LOG, {"date": day, "company_id": cid, "person_id": pid, "channel": c.channel, "direction": "out", "summary": text, "by": by})
    c.edit(row, company_id=cid, person_id=pid)
    return cid, pid


# ---- who we do not write to ----

ADDRESS = re.compile(r"([^@\s]+@)?[^@\s]+\.[^@\s]+")


def set_never(address, values):
    """A new row of crm/do-not-contact.csv, or other cells in the one that is there. The column until appears the first time it is needed."""
    if not read(DO_NOT_CONTACT):
        write(DO_NOT_CONTACT, NEVER + "\n")
    heads, rows = parse(read(DO_NOT_CONTACT))
    if "until" not in heads and values.get("until"):
        heads = heads + ["until"]
        write(DO_NOT_CONTACT, dump(heads, [r + [""] for r in rows]))
    there = next((r[0] for r in rows if r[0].lower() == address), None)
    if there:
        edit_row(DO_NOT_CONTACT, there, values)
    else:
        text = read(DO_NOT_CONTACT)
        write(DO_NOT_CONTACT, text + ("" if text.endswith("\n") else "\n") + line([{**values, "address": address}.get(h, "") for h in heads]))


def never_again(row, day, why, source):
    email = row["email"].lower()
    there = World().never.get(email)
    if email and (not there or there.get("until")):
        set_never(email, {"date": day, "reason": why, "source": source, "until": ""})
        print("%s goes to %s. Nobody writes to it again" % (row["email"], DO_NOT_CONTACT))


def never(a):
    words, day = a.words, today().isoformat()
    if words[:1] not in (["add"], ["remove"]):
        q = plain(" ".join(words))
        for r in records(DO_NOT_CONTACT):
            if q in plain(" ".join(r.values())):
                until = r.get("until", "")
                print("- %s, %s%s. %s" % (r["address"], "until %s, so not any more" % until if until and until <= day else "since " + r["date"],
                                          ", until " + until if until > day else "", r["reason"]))
        return
    if len(words) != 2 or not a.why:
        sys.exit("Like this: campaign.py never %s person@example.com --why \"What they said\"" % words[0])
    address = words[1].lower().lstrip("@")
    there = {r["address"].lower(): r for r in records(DO_NOT_CONTACT)}.get(address)
    if words[0] == "add":
        if not ADDRESS.fullmatch(address):
            sys.exit("NOT ADDED. %r is not an address or a domain" % address)
        if there and not there.get("until"):
            sys.exit("%s is there since %s. %s" % (address, there["date"], there["reason"]))
        set_never(address, {"date": day, "reason": a.why, "source": a.source, "until": a.until or ""})
        print("Nobody writes to %s %s" % (address, "until " + a.until if a.until else "again"))
    else:
        if a.by not in {p["id"] for p in config()["people"]}:
            sys.exit("NOT DONE. Only a person takes somebody off this list. Say who with --by")
        if not there or there.get("until") and there["until"] <= day:
            sys.exit("%s is not on the list" % address)
        set_never(address, off_the_list(there, a.by, a.why))
        print("%s is off the list from today. Its row stays, with the reason" % address)


def off_the_list(row, by, why):
    """Nothing is deleted. The row says until when it was true, and why it stopped."""
    return {"until": today().isoformat(), "reason": "%s Taken off on %s by %s. %s" % (row["reason"].rstrip(".") + ".", today().isoformat(), by, why)}


# ---- what came back ----

ASKED = ("Answer ", "Write to ", "Find who decides at ")  # how the follow-ups that this script writes begin


def left_open(row, follow_ups):
    """The follow-ups that an earlier answer of the same row left. The new answer takes their place."""
    logs = set(re.findall(r"\bI\d{4,}\b", row["notes"]))
    return [f for f in follow_ups if f["status"] in ("open", "waiting") and f["source"] in logs and f["what"].startswith(ASKED)]


def reply(c, a):
    r = c.row(a.ids)
    if not r["sent_at"]:
        sys.exit("NOT NOTED. We never wrote to %s, so this is not an answer to it. Use crm.py log" % r["company"])
    said = re.sub(r"\s*\n\s*", " / ", a.text.strip())
    noted = re.search(re.escape(a.date) + r", (I\d{4,})\b", r["notes"])  # what they answered that day, if it is here already
    if (noted and r["outcome"] == a.outcome) or (a.outcome == "auto-reply" and "%s, automatic reply. %s" % (a.date, said) in r["notes"]):
        sys.exit("NOT NOTED. The answer of %s on %s is here already, as %s%s. If they wrote again, use crm.py log" % (
            r["company"], a.date, a.outcome, " (%s)" % noted[1] if noted else ""))
    if a.outcome == "auto-reply":  # a machine answered. Nobody has read anything, so the row goes on
        back = a.again or after(c, r, c.wait)
        c.edit(r, outcome="auto-reply", next_date=back, notes=more_notes(r, "%s, automatic reply. %s" % (a.date, said)))
        print("%s goes on. A machine answered, not a person. Next look on %s" % (r["queue_id"], back))
        return
    if r["status"] == "approved":  # its next message had a yes and does not go out any more
        c.edit(r, step=last_sent(r))
        r["status"] = "sent"
    cid, pid = into_crm(c, r)
    old = left_open(r, records(FOLLOW_UPS))
    same = noted and next((i for i in records(LOG) if i["interaction_id"] == noted[1] and i["summary"] == said), None)
    if same:  # the same words with another kind of answer: the kind was wrong, and they did not speak twice
        log, notes = noted[1], r["notes"]
    else:
        log = add_row(LOG, {"date": a.date, "company_id": cid, "person_id": pid, "channel": c.channel, "direction": "in", "summary": said, "by": a.by or c.sender})
        notes = more_notes(r, "%s, %s" % (a.date, log))
    c.edit(r, status="replied", outcome=a.outcome, next_date="", notes=notes)
    print("%s stopped, no more messages. Noted as %s" % (r["queue_id"], log))
    for f in old:
        edit_row(FOLLOW_UPS, f["followup_id"], {"status": "dropped"})
        print("%s was for the answer before this one, so it is dropped: %s" % (f["followup_id"], f["what"]))
    if a.outcome == "no":
        never_again(r, a.date, "Said no. " + said, log)
    else:
        what, when = {
            "interested": ("Answer %s of %s, who is interested. %s" % (r["name"], r["company"], said), today().isoformat()),
            "not-now": ("Write to %s of %s again. They said: %s" % (r["name"], r["company"], said), a.again or after(c, r, LATER)),
            "wrong-person": ("Find who decides at %s. %s" % (r["company"], said), after(c, r, 1)),
        }[a.outcome]
        print("%s for %s on %s: %s" % (add_row(FOLLOW_UPS, {"due": when, "owner": c.sender, "company_id": cid, "what": what, "kind": c.channel,
                                                           "status": "open", "source": log}), c.sender, when, what))
        if any(level == "block" for level, _ in stopped_by(World().never, r["email"].lower())):
            print("They are still on the list of people we do not write to. If this answer changes that, a person takes them off")
    if a.outcome == "interested":
        print('Answer today. When you know the next step, open a deal: crm.py deal %s "what it is about" --by %s%s' % (cid or '"%s"' % r["company"], c.sender, ' --pipeline "%s"' % c.pipeline if c.pipeline else ""))
    if why_stopped(c):
        print("STOP. %s." % why_stopped(c))


def mark(c, a):
    for r in [c.row(i) for i in a.ids]:
        outcome = "no-answer" if a.status == "stopped" and not r["outcome"] else r["outcome"]
        c.edit(r, status=a.status, outcome=outcome, next_date="", step=last_sent(r) if r["sent_at"] else r["step"], notes=more_notes(r, a.why))
        print("%s %s: %s" % (r["queue_id"], a.status, a.why))
        if a.status == "bounced":
            never_again(r, today().isoformat(), "The address does not exist", "%s, %s" % (c.folder, r["queue_id"]))
    if why_stopped(c):
        print("STOP. %s." % why_stopped(c))


def interval(k, n, z=1.96):
    """Wilson. With few cases it is wide, and that is the message."""
    p, d = k / n, 1 + z * z / n
    middle, half = (p + z * z / (2 * n)) / d, z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0, middle - half), min(1, middle + half)


def in_numbers(c):
    wrote = [r for r in c.rows if r["sent_at"]]
    arrived = [r for r in wrote if r["status"] != "bounced"]
    answered = [r for r in arrived if r["status"] == "replied"]
    return "%d in the queue, %d written to, %d bounced, %d arrived.\n%d answered: %s." % (
        len(c.rows), len(wrote), len(wrote) - len(arrived), len(arrived), len(answered),
        ", ".join("%d %s" % (sum(r["outcome"] == o for r in answered), o.replace("-", " ")) for o in OUTCOMES[:4]))


def afterwards(c, world):
    """[(deal, queue_id)]: the deals of whoever answered, opened after our first message."""
    out = []
    for d in world.deals:
        for r in c.rows:
            if r["status"] == "replied" and r["company_id"] and r["company_id"] == d["company_id"]:
                first = min([s["date"] for s in c.gone if s["queue_id"] == r["queue_id"]] + [r["sent_at"]])
                if not d["opened"] or d["opened"] >= first:
                    out.append((d, r["queue_id"]))
                break
    return out


def how_it_ended(d):
    return next((s["result"] for s in config()["stages"] if s["id"] == d["stage"] and s.get("result")), "open")


def money(deals):
    return sum(float(d["value_eur"] or 0) for d in deals)


def results(c):
    wrote = [r for r in c.rows if r["sent_at"]]
    arrived = [r for r in wrote if r["status"] != "bounced"]
    answered = [r for r in arrived if r["status"] == "replied"]
    print("%s, %s\n%s" % (c.id, c.phase, in_numbers(c)))
    early = [r for r in arrived if r["status"] in ("sent", "approved") and ago(r["sent_at"]) < WINDOW]
    if early:
        print("%d of them got our last message less than %d days ago. It is too early to call that a silence." % (len(early), WINDOW))

    def table(title, key):
        print("\n%-22s%8s%10s%12s   %s" % (title, "arrived", "answered", "interested", "answered, 95% interval"))
        for name in dict.fromkeys(key(r) for r in arrived):
            row(name, [r for r in arrived if key(r) == name])

    def row(name, rs):
        k, n = sum(r in answered for r in rs), len(rs)
        trust = "too few to tell" if n < ENOUGH else "%.0f%% to %.0f%%" % tuple(100 * x for x in interval(k, n))
        print("%-22s%8d%10d%12d   %s" % (name, n, k, sum(r["outcome"] == "interested" for r in rs), trust))
    if arrived:
        table("BY SEGMENT", lambda r: r["segment"])
        table("BY VARIANT", lambda r: r["variant"])
        print("%-22s" % "")
        row("ALL", arrived)
    if answered:
        print("\nThey answered to: %s." % ", ".join("message %s, %d" % x for x in sorted(collections.Counter(r["step"] for r in answered).items())))
    expected = section(read(c.folder + "/README.md"), "What we expect")
    print("\nWHAT WE EXPECTED\n%s" % (expected or "Nobody wrote it."))
    world = World()
    deals = [(d, q, how_it_ended(d)) for d, q in afterwards(c, world)]
    print("\nWHAT CAME AFTERWARDS")
    for d, q, end in deals:
        print("- %s %s, %s, %s, %.0f. From %s" % (d["deal_id"], d["name"], where(d["stage"]), end, money([d]), q))
    print("%d deals. %s." % (len(deals), ". ".join("%d %s, %.0f" % (sum(e == end for _, _, e in deals), end, money([d for d, _, e in deals if e == end]))
                                                 for end in ("won", "open", "lost"))))


# ---- the end ----

def under(text, title, said):
    """Adds a paragraph at the end of a section of a page. The section is made if it is not there."""
    m = re.search(r"^## %s[^\n]*\n" % re.escape(title), text, re.M)
    if not m:
        return "%s\n\n## %s\n\n%s\n" % (text.rstrip("\n"), title, said)
    after_it = re.search(r"^## ", text[m.end():], re.M)
    end = m.end() + after_it.start() if after_it else len(text)
    was, rest = text[m.end():end].strip("\n"), text[end:]
    was = "" if was.startswith("Unknown") else was + ("\n" if was.startswith("- ") and said.startswith("- ") else "\n\n") if was else ""
    return "%s\n%s%s\n%s" % (text[:m.end()], was, said, "\n" + rest if rest else "")


LESSONS, WRITING, TAUGHT = "context/lessons.md", "playbooks/outreach.md", "What our campaigns taught us"


def close(c, a):
    if c.phase not in ("running", "paused"):
        sys.exit("It is %s, so there is nothing to close" % c.phase)
    if bool(a.title) != bool(a.rule):
        sys.exit("NOT CLOSED. A lesson needs --title and --rule")
    for need, path in ((a.rule, LESSONS), (a.writing, WRITING)):
        if need and not read(path):
            sys.exit("NOT CLOSED. There is no %s" % path)
    day, link = today(), "[%s](../%s/README.md)" % (c.meta.get("title", c.id), c.folder)
    for r in c.rows:
        if r["status"] in ("proposed", "approved", "sent"):
            gone = bool(r["sent_at"])
            c.edit(r, status="stopped" if gone else "skipped", outcome=(r["outcome"] or "no-answer") if gone else r["outcome"], next_date="",
                   step=last_sent(r) if gone else r["step"], notes=more_notes(r, "No answer when we closed it" if gone else "The campaign closed before its turn"))
    page = under(read(c.folder + "/README.md"), "What happened", "Closed on %s. %s" % (day.isoformat(), in_numbers(c).replace("\n", " ")))
    write(c.folder + "/README.md", under(page, "What we learned", a.learned.strip()))
    c.head(phase="finished")
    if a.rule:
        text = read(LESSONS)
        number = max([int(n) for n in re.findall(r"^## (\d+)\.", text, re.M)] or [0]) + 1
        said = "\n\n## %d. %s\n\n%s, %s. %s\n**%s**\n" % (number, a.title.strip().rstrip("."), day.strftime("%B %Y"), link, " ".join(a.learned.split()), a.rule.strip())
        write(LESSONS, header(text.rstrip("\n") + said, {"updated": day.isoformat()}))
    if a.writing:
        write(WRITING, header(under(read(WRITING), TAUGHT, "- %s (%s)" % (a.writing.strip(), link)), {"updated": day.isoformat()}))
    print("%s is finished. %s\nIts page says what happened and what we learned%s" % (
        c.id, in_numbers(c).split("\n")[1], "".join(", and so does " + p for n, p in ((a.rule, LESSONS), (a.writing, WRITING)) if n)))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    day = {"type": lambda d: datetime.date.fromisoformat(d).isoformat(), "metavar": "YYYY-MM-DD"}
    sub.add_parser("list")
    people = [x["id"] for x in config()["people"]]
    s = sub.add_parser("new")
    s.add_argument("name")
    s.add_argument("--sender", required=True, choices=people)
    s.add_argument("--from", dest="old", help="another campaign, to start with its settings and its texts")
    s.add_argument("--segment", default="first-segment", help="who they are, in a word or two: chair-shops")
    s.add_argument("--country", default="Unknown")
    s.add_argument("--zone", default="", help="their time zone, like Europe/Madrid")
    s.add_argument("--language", default="English")
    s.add_argument("--market", default="", help="the segment of the market it is for, one of market.py segments")
    s = sub.add_parser("never")
    s.add_argument("words", nargs="*")
    s.add_argument("--why", default="")
    s.add_argument("--until", help="the first day when we may write again", **day)
    s.add_argument("--source", default="")
    s.add_argument("--by", choices=people)
    for name in ("add", "find", "start", "pause", "show", "check", "preview", "edit", "approve", "back", "next", "sent", "due", "reply", "mark", "results", "close"):
        s = sub.add_parser(name)
        s.add_argument("campaign")
        if name in ("check", "approve"):
            s.add_argument("ids", nargs="*")
        elif name in ("sent", "mark", "back"):
            s.add_argument("ids", nargs="+")
        elif name in ("preview", "reply", "edit"):
            s.add_argument("ids", metavar="queue_id")
        if name == "approve":
            s.add_argument("--by", required=True)
            s.add_argument("--all", action="store_true")
        elif name == "back":
            s.add_argument("--by", required=True)
            s.add_argument("why", nargs="?", help="what is wrong with it")
        elif name == "edit":
            s.add_argument("values", nargs="+", metavar="field=value")
        elif name == "add":
            s.add_argument("--segment", default="")
            s.add_argument("--evidence", default="", help="where the list comes from, when it has no column that says it")
            s.add_argument("--people", nargs="+", metavar="P0012")
        elif name == "find":
            for k in ("country", "type", "fit"):
                s.add_argument("--" + k)
            s.add_argument("--in", dest="inside", default="", metavar="SEGMENT", help="only one segment of the market, like rooms. Without it, the one of the campaign")
        elif name == "close":
            s.add_argument("--learned", required=True, help="for its page")
            s.add_argument("--title", default="", help="the name of the lesson, if it is one for context/lessons.md")
            s.add_argument("--rule", default="", help="the rule of that lesson, in one sentence")
            s.add_argument("--writing", default="", help="what changes in how we write, for playbooks/outreach.md")
        elif name == "next":
            s.add_argument("--at", help="another hour of today, in your time")
            s.add_argument("--text", action="store_true", help="with the whole messages")
        elif name == "mark":
            s.add_argument("--as", dest="status", choices=("bounced", "skipped", "stopped"), required=True)
            s.add_argument("why", nargs="?", help="in one sentence")
        elif name == "reply":
            s.add_argument("--outcome", choices=OUTCOMES, required=True)
            s.add_argument("--again", help="when to come back to them", **day)
            s.add_argument("--by", choices=people + ["agent"])
            s.add_argument("text", help="what they said, in one sentence")
        if name in ("sent", "reply"):
            s.add_argument("--date", default=today().isoformat(), **day)
    a, more = p.parse_known_args()  # what comes after an option: approve <id> --by ana Q0012
    if any(m.startswith("-") for m in more) or more and a.cmd not in ("approve", "mark", "back"):
        p.error("I do not understand %s" % " ".join(more))
    if a.cmd in ("approve", "mark", "back"):
        words = a.ids + more + ([a.why] if a.cmd != "approve" and a.why else [])
        a.ids = [w for w in words if re.fullmatch(r"Q\d{4,}", w)]
        words = [w for w in words if w not in a.ids]
        if a.cmd != "approve":
            a.why = " ".join(words)
        if a.cmd != "back" and bool(words) != (a.cmd == "mark"):
            p.error("Say why, in one sentence" if a.cmd == "mark" else "%s is not a row" % words[0])
    if a.cmd == "list":
        return listing()
    if a.cmd == "new":
        return new(a)
    if a.cmd == "never":
        return never(a)
    c = Campaign(a.campaign)
    if a.cmd == "check":
        sys.exit(0 if checking(c, a.ids) else 1)
    {"add": lambda: add(c, a), "find": lambda: find(c, a), "start": lambda: start(c, a), "pause": lambda: pause(c, a), "edit": lambda: editing(c, a),
     "back": lambda: back(c, a), "close": lambda: close(c, a), "show": lambda: show(c), "preview": lambda: preview(c, c.row(a.ids)), "approve": lambda: approve(c, a),
     "next": lambda: going(c, a), "sent": lambda: sent(c, a), "due": lambda: due(c), "reply": lambda: reply(c, a), "mark": lambda: mark(c, a),
     "results": lambda: results(c)}[a.cmd]()


if __name__ == "__main__":
    main()
