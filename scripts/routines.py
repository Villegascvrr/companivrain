#!/usr/bin/env python3
"""Routines: what runs without anybody asking, and whether it really did its work.

A scheduler says "success" when a session ends. That includes a session that had no access to the repository and
gave up in thirty seconds. So each run writes one line in routines/routine-log.csv, and here we look at what it left.

  routines.py list                        each one, when it runs next, how the last run went and whether it is scheduled
  routines.py check [--days 7]            what did not run, failed, was late, or ended well and left nothing
  routines.py stats [--days 30]           how many times each one had to run, ran, failed and left something
  routines.py log sweep --result ok --left "crm/follow-ups.csv; I0012" --notes "Two late steps, one question for Tom"

  routines.py settle friday-review --run R0044 --how again --by manolo --left "STATE.md; goals.md"
  routines.py settle sweep --slot "2027-03-14 19:17" --how not-needed --by manolo --why "Nobody worked on Sunday"
  routines.py hour sweep "0 15 * * *"     changes its hours and keeps the old ones for the days that have passed
  routines.py scheduled sweep --by manolo --where cloud      it is in Claude Code as it is written here
  routines.py pause signals --by manolo --why "No time to read them" --until 2027-04-05       and later: resume signals
  routines.py delete stock --by tom --why "We buy once a year now"

Results: ok, it changed or found something and says where. nothing, it looked and there was nothing to do. failed, it could not.
The hours are in the time zone of each routine, or in the one of brain.json if it says none. This file changes what is written
here. The real task lives in Claude Code, and it has to be changed there too.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys

import zones
from common import Damaged, ROOT, ROUTINE_LOG, ROUTINE_SETTLED, a_day, add_row, all_tables, clock, config, read, read_json, records, write, zone

ROUTINES = "routines/routines.json"
LATE = 45  # minutes. Before that, it is the queue of the scheduler
DAYS = 7  # what is still worth looking at
AHEAD = 400  # days. A routine can run once a year
HEADER = "run_id,date,time,routine,result,left,notes\n"
SETTLED_HEADER = "settled_id,date,by,routine,slot,run_id,how,left,why\n"
HOW = ("again", "seen", "not-needed")
FOREVER = datetime.datetime.max
MINUTE = datetime.timedelta(minutes=1)
# The worst first. web/src/screens/work/routines.ts has the same ones in the same order, and a test compares both.
GROUPS = {
    "missing": "DID NOT RUN",
    "failed": "FAILED",
    "lost": "SAID IT LEFT SOMETHING THAT IS NOT THERE",
    "cron": "ITS HOUR CANNOT BE READ",
    "stray": "RAN WHEN IT SHOULD NOT",
    "ended": "ITS PAUSE HAS ENDED",
    "changed": "CHANGED SINCE IT WAS SCHEDULED",
    "late": "LATE",
    "empty": "SAID OK AND LEFT NOTHING",
    "unknown": "NOT IN routines/routines.json",
}


# ---- cron, the five fields of always ----

def field(text, low, high):
    """'1-5', '12,19', '*/15' or '*' as a set of numbers."""
    out = set()
    for part in text.split(","):
        m = re.fullmatch(r"(\*|\d+)(?:-(\d+))?(?:/(\d+))?", part)
        if not m:
            raise ValueError(text)
        first = low if m.group(1) == "*" else int(m.group(1))
        last = int(m.group(2)) if m.group(2) else high if m.group(1) == "*" or m.group(3) else first
        if not low <= first <= last <= high or m.group(3) == "0":
            raise ValueError(text)
        out |= set(range(first, last + 1, int(m.group(3) or 1)))
    return out


def read_cron(cron):
    """(minutes, hours, days, months, weekdays), each one a set. ValueError if nobody can read it."""
    parts = cron.split()
    if len(parts) != 5:
        raise ValueError(cron)
    minutes, hours, days, months = (field(p, *r) for p, r in zip(parts, ((0, 59), (0, 23), (1, 31), (1, 12))))
    if parts[2] != "*" and parts[4] == "*" and min(days) > max({2: 29, 4: 30, 6: 30, 9: 30, 11: 30}.get(m, 31) for m in months):
        raise ValueError(cron)  # the 30th of February never comes
    return minutes, hours, days, months, {d % 7 for d in field(parts[4], 0, 7)}  # 0 and 7 are both Sunday


def can_read(cron):
    try:
        return bool(read_cron(cron))
    except ValueError:
        return False


def each_slot(cron, first, last):
    """Every moment between two dates and times, without time zone, in which this cron starts, one by one."""
    minutes, hours, days, months, weekdays = read_cron(cron)
    parts, day = cron.split(), first.date()
    while day <= last.date():
        in_month, in_week = day.day in days, day.isoweekday() % 7 in weekdays
        # With both fields set, cron runs when either is true. It surprises everybody once.
        right = (in_month or in_week) if parts[2] != "*" and parts[4] != "*" else in_month and in_week
        if right and day.month in months:
            for h in sorted(hours):
                for m in sorted(minutes):
                    slot = datetime.datetime.combine(day, datetime.time(h, m))
                    if first <= slot <= last:
                        yield slot
        day += datetime.timedelta(days=1)


def slots(cron, first, last):
    return list(each_slot(cron, first, last))


def joined(words):
    return words[0] if len(words) == 1 else "%s and %s" % (", ".join(words[:-1]), words[-1])


def nth(n):
    return "%d%s" % (n, "th" if 10 < n < 14 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th"))


WEEKDAYS = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def in_words(cron):
    """'41 7 * * 1-5' is 'Working days at 07:41'. The sentence comes from the cron, so it cannot say something else."""
    if not can_read(cron):
        return "Its hour cannot be read"
    minutes, hours, days, months, weekdays = read_cron(cron)
    parts = cron.split()
    times = ["%02d:%02d" % (h, m) for h in sorted(hours) for m in sorted(minutes)]
    if len(times) <= 4:
        at = "at " + joined(times)
    else:
        at = "%d times a day, from %s to %s" % (len(times), times[0], times[-1])
    week = "Every day" if len(weekdays) == 7 else "Working days" if weekdays == {1, 2, 3, 4, 5} else "Weekends" if weekdays == {0, 6} \
        else joined([WEEKDAYS[d % 7] + "s" for d in range(1, 8) if d % 7 in weekdays])
    if parts[2] != "*":
        some = [m for m in range(1, 13) if m in months]
        month = "The %s of %s" % (joined([nth(d) for d in sorted(days)]), "each month" if len(some) == 12 else joined([MONTHS[m - 1] for m in some]))
        day = month if parts[4] == "*" else "%s, and %s" % (month, week.lower() if week in ("Every day", "Working days", "Weekends") else week)
    else:
        day = week if len(months) == 12 else "%s in %s" % (week, joined([MONTHS[m - 1] for m in sorted(months)]))
    return "%s %s" % (day, at) if len(times) <= 4 else "%s, %s" % (day, at)


def note_of(r):
    """What the field `when` says besides the hours, like "before the morning page"."""
    said, words = (r.get("when") or "").strip(), in_words(r.get("cron", ""))
    if said.lower().startswith(words.lower()):
        return said[len(words):].strip(" ,.")
    return "" if wrong_when(r) else said


def wrong_when(r):
    """The hours that the note of a routine says and its cron does not have."""
    if not can_read(r.get("cron", "")):
        return []
    minutes, hours = read_cron(r["cron"])[:2]
    said = re.findall(r"\b([01]?\d|2[0-3]):([0-5]\d)\b", r.get("when") or "")
    return ["%s:%s" % t for t in said if int(t[0]) not in hours or int(t[1]) not in minutes]


# ---- reading ----

def everything():
    """Every entry of the file, also the deleted ones. They keep their name for the runs they left."""
    found = read_json(ROUTINES, [])
    if not all(isinstance(r, dict) for r in found):
        raise Damaged("%s has to be a list of routines" % ROUTINES)
    return found


def routines():
    return [r for r in everything() if not r.get("deleted")]


def setting(name, default):
    return (config().get("routines") or {}).get(name) or default


def late_after(r):
    return datetime.timedelta(minutes=r.get("late_minutes") or setting("late_minutes", LATE))


def moment(text):
    """'2027-03-16' or '2027-03-16T09:30', on the clock of the routine."""
    return datetime.datetime.fromisoformat(text).replace(tzinfo=None)


def when(run):
    return datetime.datetime.fromisoformat("%sT%s" % (run["date"], run["time"] or "00:00"))


def zone_of(r):
    return r.get("timezone") or config().get("timezone") or "UTC"


def local(r):
    return clock().astimezone(zone(zone_of(r))).replace(tzinfo=None, second=0, microsecond=0)


def runs(r):
    return sorted((x for x in records(ROUTINE_LOG) if x["routine"] == r["id"]), key=when)


def nowhere(left):
    """The files and ids that a run says it left and that do not exist."""
    ids = None
    out = []
    for item in filter(None, (x.strip() for x in left.split(";"))):
        if re.fullmatch(r"[A-Z]\d{4,}", item):
            ids = ids if ids is not None else {next(iter(r.values())) for t in all_tables() for r in records(t)}
            if item not in ids:
                out.append(item)
        elif re.fullmatch(r"[\w./-]+(\.(md|csv|json)|/)", item) and not os.path.exists(os.path.join(ROOT, item)):
            out.append(item)
    return out


# ---- when it had to run ----

def off(r):
    """[(from, to)] in which it did not have to run: its pauses, and all the time since it was deleted."""
    out = [(moment(p["since"]), moment(p["until"])) for p in r.get("pauses") or []]
    out += [(moment(r[k][at]), FOREVER) for k, at in (("paused", "since"), ("deleted", "on")) if r.get(k)]
    return out


def due(r, first, last, asleep=True):
    """Every moment in which it had to start, with the hours that it had on each day. ValueError if nobody can read its cron."""
    out, start = [], first
    for old in sorted(r.get("before") or [], key=lambda b: b["until"]):
        until = moment(old["until"])
        try:
            out += slots(old["cron"], start, min(last, until - MINUTE))
        except ValueError:
            pass
        start = max(start, until)
    out += slots(r.get("cron", ""), start, last)
    return [s for s in out if not (asleep and any(a <= s < b for a, b in off(r)))]


def on_time(r, run, asleep=True):
    """The moment that explains a run which started at its hour, or None."""
    return (due(r, when(run) - late_after(r), when(run), asleep) or [None])[-1]


def begins(r, done):
    """Since when it runs by itself: the day somebody said that it is scheduled, or its first run at its hour. None if nobody
    has scheduled it, and then nothing is missing."""
    known = [moment(r["scheduled"]["on"])] if r.get("scheduled") else []
    known += [s for s in (on_time(r, x) for x in done) if s][:1]
    return min(known, default=None)


def next_slot(r, now):
    """The next time it runs, or None if there is none in more than a year."""
    if r.get("paused") or r.get("deleted"):
        return None
    return next(each_slot(r.get("cron", ""), now + MINUTE, now + datetime.timedelta(days=AHEAD)), None)


def matched(r, done, first, last):
    """[(slot, the run that answers it or None)]. A run answers the last slot before it, and never one from before a pause."""
    all_slots = due(r, first, last)
    after = next(each_slot(r["cron"], last + MINUTE, last + datetime.timedelta(days=AHEAD)), FOREVER)  # it also closes the last one
    limits = sorted([*all_slots, *(a for a, _ in off(r)), after])
    out = []
    for slot in all_slots:
        following = next((x for x in limits if x > slot), FOREVER)
        out.append((slot, next((x for x in done if slot <= when(x) < following), None)))
    return out


def stamp_of(r):
    """What was scheduled, in twelve letters. If it changes, the task in Claude Code is no longer the one of this file."""
    text = "\n".join((r.get("name") or r["id"], r.get("cron", ""), zone_of(r), r.get("prompt", "")))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def state(r):
    if r.get("deleted"):
        return "deleted"
    if r.get("paused"):
        return "paused"
    if r.get("scheduled"):
        return "changed" if r["scheduled"].get("as") not in (None, "", stamp_of(r)) else "scheduled"
    return "runs" if can_read(r.get("cron", "")) and begins(r, runs(r)) else "new"


# ---- what went wrong ----

def day_in_words(at):
    return "%s %d %s" % (WEEKDAYS[at.isoweekday() % 7], at.day, MONTHS[at.month - 1])


def in_full(at):
    return "%s at %s" % (day_in_words(at), at.strftime("%H:%M"))


def slot_key(at):
    return at.strftime("%Y-%m-%d %H:%M")


def settled():
    """(the runs, the slots) that somebody has already settled."""
    rows = records(ROUTINE_SETTLED)
    return {x["run_id"] for x in rows if x["run_id"]}, {(x["routine"], x["slot"]) for x in rows if x["slot"]}


def trouble(group, r, text, at, run=None, missing=()):
    return {"group": group, "routine": r["id"], "name": r.get("name") or r["id"], "owner": r.get("owner", ""), "text": text.strip(),
            "at": at, "run": run["run_id"] if run else "", "slots": list(missing)}


def full(text):
    """With its full stop, so that another sentence can follow."""
    text = text.strip()
    return text if not text or text[-1] in ".!?" else text + "."


def quoted(notes):
    return 'It wrote "%s".' % notes.rstrip(".") if notes else "It wrote nothing."


def problems(r, days=None, done=None, closed=None):
    """What is not settled in one routine, over the last days."""
    now, done, closed = local(r), runs(r) if done is None else done, settled() if closed is None else closed
    window = now - datetime.timedelta(days=min(days or setting("look_days", DAYS), 36500))
    recent = [x for x in done if when(x) >= window and x["run_id"] not in closed[0]]
    out = []
    say = lambda *a, **k: out.append(trouble(*a, **k))
    if r.get("deleted"):
        for x in recent:
            if when(x) > moment(r["deleted"]["on"]):
                say("stray", r, "It ran on %s, after it was deleted here. Delete it in Claude Code too." % in_full(when(x)), when(x), x)
        return out
    fine = can_read(r.get("cron", ""))
    if not fine:
        say("cron", r, 'Nobody can read its hours, "%s". Write them again.' % r.get("cron", ""), now)
    begin = begins(r, done) if fine else None
    expected = matched(r, done, max(window, begin), now) if begin else []
    missing = [s for s, x in expected if not x and now - s > late_after(r) and (r["id"], slot_key(s)) not in closed[1]]
    if missing:
        after = next((x for x in done if when(x) > missing[-1]), None)
        last = [x for x in done if when(x) < missing[0]]
        times = "on " + in_full(missing[0]) if len(missing) == 1 else \
            "%d times, the first on %s and the last on %s" % (len(missing), in_full(missing[0]), in_full(missing[-1]))
        then = "It ran again on %s." % in_full(when(after)) if after else "The last run was on %s." % in_full(when(last[-1])) if last else "It has never run."
        say("missing", r, "It did not run %s. %s" % (times, then), missing[-1], missing=missing)
    for slot, x in expected:
        if x and when(x) - slot > late_after(r) and x["run_id"] not in closed[0]:
            say("late", r, "On %s it ran at %s instead of %s. %s" % (
                day_in_words(when(x)), x["time"], slot.strftime("%H:%M") if slot.date() == when(x).date() else in_full(slot), full(x["notes"])), when(x), x)
    for x in recent:
        at = "On %s" % in_full(when(x))
        if x["result"] == "failed":
            say("failed", r, "%s it failed. %s" % (at, full(x["notes"]) or "It does not say why."), when(x), x)
        elif x["result"] == "ok" and not x["left"].strip():
            say("empty", r, "%s it said that all went well and left nothing. %s" % (at, quoted(x["notes"])), when(x), x)
        lost = nowhere(x["left"])
        if lost:
            say("lost", r, "%s it said that it left %s, and %s not there." % (at, joined(lost), "it is" if len(lost) == 1 else "they are"), when(x), x)
        if r.get("paused") and fine and when(x) >= moment(r["paused"]["since"]) and on_time(r, x, asleep=False):
            say("stray", r, "It ran on %s, and here it is paused. Pause it in Claude Code too." % in_full(when(x)), when(x), x)
    if r.get("paused") and r["paused"].get("until") and moment(r["paused"]["until"]) <= now:
        say("ended", r, "Its pause ended on %s. Start it again, or pause it for longer." % day_in_words(moment(r["paused"]["until"])), moment(r["paused"]["until"]))
    if state(r) == "changed":
        say("changed", r, "It has changed here since it was scheduled on %s. Update it in Claude Code too." % day_in_words(moment(r["scheduled"]["on"])),
            moment(r["scheduled"]["on"]))
    return out


def all_problems(days=None):
    """The worst first, and inside each kind the newest first."""
    entries, log, closed = everything(), sorted(records(ROUTINE_LOG), key=when), settled()
    found = [p for r in entries for p in problems(r, days, [x for x in log if x["routine"] == r["id"]], closed)]
    known = {r["id"] for r in entries}
    for x in {x["routine"]: x for x in log if x["routine"] not in known and x["run_id"] not in closed[0]}.values():
        found.append(trouble("unknown", {"id": x["routine"]}, "It ran on %s, and it is not in routines/routines.json. If the account is lost, nobody will know "
                             "that it existed." % in_full(when(x)), when(x), x))
    order = list(GROUPS)
    return sorted(found, key=lambda p: (order.index(p["group"]), -(p["at"] - datetime.datetime(2000, 1, 1)).total_seconds(), p["routine"]))


def counts(r, days):
    """How many times it had to run in the last days, and what came of it. Counts and never a percentage."""
    now, done = local(r), runs(r)
    first = now - datetime.timedelta(days=min(days, 36500))
    begin = begins(r, done) if can_read(r.get("cron", "")) else None
    pairs = matched(r, done, max(first, begin), now) if begin else []
    pairs = [(s, x) for s, x in pairs if x or now - s > late_after(r)]
    ran = [(s, x) for s, x in pairs if x]
    recent = [x for x in done if when(x) >= first]
    return {"due": len(pairs), "ran": len(ran), "missed": len(pairs) - len(ran), "late": sum(when(x) - s > late_after(r) for s, x in ran),
            "failed": sum(x["result"] == "failed" for x in recent), "left": sum(x["result"] == "ok" and bool(x["left"].strip()) for x in recent),
            "by_hand": len(recent) - sum(when(x) >= first for _, x in ran)}


def line(owner=None):
    """One line for the start of a session and for the radar. Empty when there is nothing to look at."""
    try:
        found = [p for p in all_problems() if not owner or p["owner"] in (owner, "")]
    except (SystemExit, Exception) as e:
        return "ROUTINES: they cannot be read. %s" % e
    if not found:
        return ""
    said = {"missing": "did not run", "failed": "failed", "lost": "left something that is not there", "cron": "has hours nobody can read",
            "stray": "ran when it should not", "ended": "has a pause that ended", "changed": "changed since it was scheduled", "late": "ran late",
            "empty": "said ok and left nothing", "unknown": "is not in routines/routines.json"}
    shown = ["%s %s, %s%s" % (p["name"], said[p["group"]], p["at"].date().isoformat(), " (%s)" % p["owner"] if p["owner"] else "") for p in found[:3]]
    return "ROUTINES (%d to look at): %s%s. See python3 scripts/routines.py check" % (
        len(found), "; ".join(shown), " and %d more" % (len(found) - 3) if len(found) > 3 else "")


# ---- what validate.py refuses ----

def wrong(people):
    """What cannot be saved in routines/routines.json. The app refuses the same."""
    try:
        entries = everything()
    except Damaged as e:
        return [str(e)]
    out, seen = [], set()
    for r in entries:
        key = r.get("id")
        if not key or not isinstance(key, str):
            out.append("%s: a routine has no id" % ROUTINES)
            continue
        where = "%s: %s" % (ROUTINES, key)
        if key in seen:
            out.append("%s is there twice" % where)
        seen.add(key)
        if r.get("owner") and r["owner"] not in people:
            out.append("%s has the owner %r, who is not in brain.json" % (where, r["owner"]))
        if r.get("timezone"):
            try:
                zones.zone(r["timezone"])
            except ValueError:
                out.append("%s has the time zone %r, which does not exist" % (where, r["timezone"]))
        late = r.get("late_minutes")
        if late is not None and (not isinstance(late, int) or isinstance(late, bool) or late < 1):
            out.append("%s has late_minutes %r. It is a number of minutes" % (where, late))
        dates = [(k, r[k], needed, maybe) for k, needed, maybe in (("paused", ("since",), ("until",)), ("scheduled", ("on",), ()), ("deleted", ("on",), ())) if r.get(k)]
        dates += [(k, x, needed, ()) for k, needed in (("before", ("until",)), ("pauses", ("since", "until"))) for x in r.get(k) or []]
        for k, x, needed, maybe in dates:
            for col in (*needed, *(c for c in maybe if isinstance(x, dict) and x.get(c))):
                try:
                    moment(x[col])
                except (TypeError, KeyError, ValueError):
                    out.append("%s has a bad date in %s.%s" % (where, k, col))
        for k in ("paused", "deleted"):
            if r.get(k) and not (isinstance(r[k], dict) and str(r[k].get("why") or "").strip()):
                out.append("%s is %s and does not say why" % (where, k))
    for x in records(ROUTINE_SETTLED):
        if x.get("how") in HOW and not settled_well(x["how"], x.get("left", ""), x.get("why", "")):
            out.append("%s: %s does not say %s" % (ROUTINE_SETTLED, x["settled_id"], "what it left" if x["how"] == "again" else "why"))
        if not x.get("run_id") and not x.get("slot"):
            out.append("%s: %s does not say which run it settles" % (ROUTINE_SETTLED, x["settled_id"]))
    return out


def to_look_at():
    """What can be saved and is probably a mistake."""
    try:
        entries = everything()
    except Damaged:  # wrong() says it
        return []
    out = []
    for r in entries:
        if r.get("deleted"):
            continue
        lies = wrong_when(r)
        if lies:
            out.append('%s: %s says "%s" and its cron does not run at %s. It runs: %s' % (ROUTINES, r["id"], r["when"], joined(lies), in_words(r["cron"])))
    return out


def settled_well(how, left, why):
    return bool(why.strip() or (how == "again" and left.strip()))


# ---- changing one entry ----

def spans(text):
    """[(start, end)] of each object of the list, so that one of them changes and the rest keep their exact bytes."""
    out, depth, start, inside, escaped = [], 0, 0, False, False
    for i, c in enumerate(text):
        if inside:
            escaped, inside = c == "\\" and not escaped, c != '"' or escaped
            continue
        if c == '"':
            inside = True
        elif c in "{[":
            depth += 1
            if depth == 2:
                start = i
        elif c in "}]":
            depth -= 1
            if depth == 1:
                out.append((start, i + 1))
    return out


def change(key, **changes):
    """Some fields of one routine. None removes the field."""
    text = read(ROUTINES)
    for start, end in spans(text):
        entry = json.loads(text[start:end])
        if entry.get("id") != key:
            continue
        entry.update(changes)
        entry = {k: v for k, v in entry.items() if v is not None or k not in changes}
        margin = re.search(r"[ \t]*$", text[:start]).group(0)
        new = json.dumps(entry, indent=2, ensure_ascii=False).replace("\n", "\n" + margin) if "\n" in text[start:end] else json.dumps(entry, ensure_ascii=False)
        write(ROUTINES, text[:start] + new + text[end:])
        return


# ---- commands ----

def one(key, but=""):
    known = {r["id"]: r for r in routines()}
    if key not in known:
        sys.exit("%s. There is no routine %r in routines/routines.json. They are: %s" % (but or "NOTHING CHANGED", key, ", ".join(known)))
    return known[key]


def person(key):
    known = [p["id"] for p in config()["people"]]
    if key not in known:
        sys.exit("NOTHING CHANGED. There is no person %r in brain.json. They are: %s" % (key, ", ".join(known)))
    return key


def listing():
    said = {"new": "Not scheduled yet", "scheduled": "Scheduled", "runs": "It runs, and nobody has noted where it is scheduled", "changed": "Changed since it was scheduled"}
    for r in routines():
        now, done = local(r), runs(r)
        try:
            at = next_slot(r, now)
            following = at.strftime("%a %d %b %H:%M") if at else "never, paused" if r.get("paused") else "nothing in the next year"
        except ValueError:
            following = "?, its hour cannot be read"
        last = "last %s %s, %s" % (done[-1]["date"], done[-1]["time"], done[-1]["result"]) if done else "never ran"
        how = "Paused since %s by %s: %s" % (r["paused"]["since"][:10], r["paused"].get("by", "?"), r["paused"].get("why", "")) if r.get("paused") else said[state(r)]
        print("%-18s next %s. %s. %s. Skill %s. %s" % (r["id"], following, in_words(r.get("cron", "")), last, r.get("skill") or "none", how))


def check(days):
    found = all_problems(days)
    for group, label in GROUPS.items():
        texts = ["%s%s. %s" % (p["routine"], ", " + p["run"] if p["run"] else "", p["text"]) for p in found if p["group"] == group]
        if texts:
            print("%s (%d)\n%s" % (label, len(texts), "\n".join("- " + t for t in texts)))
    new = [r["id"] for r in routines() if state(r) == "new"]
    if new:
        print("%sNOT SCHEDULED YET, so nobody expects them (%d): %s. The skill rebuild creates them in Claude Code." % ("\n" if found else "", len(new), ", ".join(new)))
    print("%s%d routines, last %d days, %d things to look at." % ("\n" if found or new else "", len(routines()), days or setting("look_days", DAYS), len(found)))
    return not found


def stats(days):
    for r in routines():
        c = counts(r, days)
        print("%-18s %d due, %d ran, %d missed, %d late, %d failed, %d left something, %d by hand" % (
            r["id"], c["due"], c["ran"], c["missed"], c["late"], c["failed"], c["left"], c["by_hand"]))
    print("\nLast %d days. One that never leaves anything may not be needed." % days)


def log(a):
    r = one(a.routine, "NOT NOTED")
    if a.result == "failed" and not a.notes:
        sys.exit("NOT NOTED. Say in --notes what failed, with its name")
    now = local(r)
    if not read(ROUTINE_LOG):
        write(ROUTINE_LOG, HEADER)
    lost = nowhere(a.left)
    print(add_row(ROUTINE_LOG, {"date": a.date or now.date().isoformat(), "time": a.time or now.strftime("%H:%M"), "routine": a.routine,
                                "result": a.result, "left": a.left, "notes": a.notes}))
    if a.result == "ok" and not a.left:
        print("It says ok and does not say what it left. If it left nothing, the result is \"nothing\".")
    if lost:
        print("This is not there: %s" % ", ".join(lost))


def settle(a):
    person(a.by)
    if bool(a.run) == bool(a.slot):
        sys.exit("NOT SETTLED. Say one of them: --run R0044, or --slot \"2027-03-14 19:17\" for a run that did not happen")
    if not settled_well(a.how, a.left, a.why):
        sys.exit("NOT SETTLED. Say %s" % ("in --left what it left, or in --why how it was done" if a.how == "again" else "in --why the reason"))
    if a.run and not any(x["run_id"] == a.run and x["routine"] == a.routine for x in records(ROUTINE_LOG)):
        sys.exit("NOT SETTLED. %s is not a run of %s" % (a.run, a.routine))
    if a.slot:
        try:
            a.slot = slot_key(datetime.datetime.fromisoformat(a.slot))
        except ValueError:
            sys.exit("NOT SETTLED. The slot is \"YYYY-MM-DD HH:MM\", and this is %r" % a.slot)
        if a.slot not in [slot_key(s) for s in due(one(a.routine, "NOT SETTLED"), datetime.datetime.fromisoformat(a.slot), datetime.datetime.fromisoformat(a.slot))]:
            sys.exit("NOT SETTLED. %s did not have to run at %s" % (a.routine, a.slot))
    if not read(ROUTINE_SETTLED):
        write(ROUTINE_SETTLED, SETTLED_HEADER)
    lost = nowhere(a.left)
    print(add_row(ROUTINE_SETTLED, {"date": clock().date().isoformat(), "by": a.by, "routine": a.routine, "slot": a.slot or "", "run_id": a.run or "",
                                    "how": a.how, "left": a.left, "why": a.why}))
    if lost:
        print("This is not there: %s" % ", ".join(lost))


def now_of(r):
    return local(r).strftime("%Y-%m-%dT%H:%M")


def hour(a):
    r = one(a.routine)
    try:
        read_cron(a.cron)
    except ValueError:
        sys.exit("NOTHING CHANGED. Nobody can read %r, or it is a day that never comes. A cron has five fields, like \"41 7 * * 1-5\"" % a.cron)
    if a.cron == r["cron"]:
        sys.exit("NOTHING CHANGED. It already has those hours")
    begin, before = begins(r, runs(r)) if can_read(r["cron"]) else None, r.get("before")
    # Hours that never came to be are not part of the past.
    if begin and due(r, max([begin, *(moment(b["until"]) for b in before or [])]), local(r), asleep=False):
        before = [*(before or []), {"cron": r["cron"], "until": now_of(r)}]
    change(r["id"], cron=a.cron, when=", ".join(filter(None, (in_words(a.cron), note_of(r)))), before=before)
    print("%s. %s, %s. Change it in Claude Code too, and then: routines.py scheduled %s" % (r["name"], in_words(a.cron), zone_of(r), r["id"]))


def scheduled(a):
    r = one(a.routine)
    change(r["id"], scheduled={"by": person(a.by), "on": now_of(r), "where": a.where, "as": stamp_of(r)})
    print("%s is scheduled as it is written here." % r["name"])


def pause(a):
    r = one(a.routine)
    if r.get("paused"):
        sys.exit("NOTHING CHANGED. It is already paused since %s" % r["paused"]["since"])
    change(r["id"], paused={"since": now_of(r), "by": person(a.by), "why": a.why, **({"until": a.until} if a.until else {})})
    print("%s is paused here. Pause it in Claude Code too, or it goes on running." % r["name"])


def resume(a):
    r = one(a.routine)
    if not r.get("paused"):
        sys.exit("NOTHING CHANGED. It is not paused")
    was = {**r["paused"], "until": now_of(r)}
    change(r["id"], paused=None, pauses=[*(r.get("pauses") or []), was])
    print("%s counts again from now. Start it in Claude Code too." % r["name"])


def delete(a):
    r = one(a.routine)
    change(r["id"], deleted={"on": now_of(r), "by": person(a.by), "why": a.why})
    print("%s is deleted here. Its old runs keep its name. Delete it in Claude Code too." % r["name"])


def an_hour(t):
    try:
        return datetime.time.fromisoformat(t).strftime("%H:%M")
    except ValueError:
        raise argparse.ArgumentTypeError("%r is not an hour. They look like 07:41" % t)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    s = sub.add_parser("check")
    s.add_argument("--days", type=int, help="%d if nobody says it" % DAYS)
    s = sub.add_parser("stats")
    s.add_argument("--days", type=int, default=30)
    s = sub.add_parser("log")
    s.add_argument("routine")
    s.add_argument("--result", choices=("ok", "nothing", "failed"), required=True)
    s.add_argument("--left", default="", help="files and ids, separated by ;")
    s.add_argument("--notes", default="", help="in one sentence")
    s.add_argument("--date", help="if it was not today", type=a_day, metavar="YYYY-MM-DD")
    s.add_argument("--time", help="when it began, if it was not now", type=an_hour, metavar="HH:MM")
    s = sub.add_parser("settle")
    s.add_argument("routine")
    s.add_argument("--run", help="the id of the run, R0044")
    s.add_argument("--slot", help="for one that did not run, \"YYYY-MM-DD HH:MM\"")
    s.add_argument("--how", choices=HOW, required=True, help="again, it was done again. seen, a person looked at it. not-needed, it was not needed")
    s.add_argument("--by", required=True)
    s.add_argument("--left", default="", help="files and ids, separated by ;")
    s.add_argument("--why", default="")
    s = sub.add_parser("hour")
    s.add_argument("routine")
    s.add_argument("cron")
    s = sub.add_parser("scheduled")
    s.add_argument("routine")
    s.add_argument("--by", required=True, help="in whose account")
    s.add_argument("--where", default="cloud", help="cloud, desktop, or the name of another scheduler")
    s = sub.add_parser("pause")
    s.add_argument("routine")
    s.add_argument("--by", required=True)
    s.add_argument("--why", required=True)
    s.add_argument("--until", type=a_day, metavar="YYYY-MM-DD")
    s = sub.add_parser("resume")
    s.add_argument("routine")
    s = sub.add_parser("delete")
    s.add_argument("routine")
    s.add_argument("--by", required=True)
    s.add_argument("--why", required=True)
    a = p.parse_args()
    if a.cmd == "list":
        listing()
    elif a.cmd == "stats":
        stats(a.days)
    elif a.cmd == "check":
        if not check(a.days):
            sys.exit(1)
    else:
        {"log": log, "settle": settle, "hour": hour, "scheduled": scheduled, "pause": pause, "resume": resume, "delete": delete}[a.cmd](a)


if __name__ == "__main__":
    main()
