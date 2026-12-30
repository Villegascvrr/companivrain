#!/usr/bin/env python3
"""What the others saved while this session was open: it brings it in, and says who, what and where.

  python3 scripts/others.py          look now, bring it in if nobody's work is in the way, and say what came
  python3 scripts/others.py watch    look every 45 seconds, in the background, while the session waits for its person

No message waits for the network. `watch` keeps looking while the session is open, and a message only uses what it found. What
came goes in only when nothing here is half written. If something is, it is announced and comes in with the next save. Without a
network or a remote, nothing happens. BRAIN_WATCH=off turns the watching off.
"""
import csv
import json
import os
import re
import subprocess
import sys
import time

import alone
import apart
import kept
from outside import flat, quoted, warning
from common import COMPANIES, DEALS, FOLLOW_UPS, LOG, PEOPLE, ROOT, config, git, parse, person_with, read, records, rows_by_id, same_row, speaker, stage_name, unsaved

THEIRS = "refs/brain/theirs"  # apart from origin/main, so that a look and a save at the same time do not get in each other's way
EVERY = 45  # seconds, the same as the app
CALM = 30 * 60  # after half an hour with nobody writing, one look every five minutes
SLOW, ENOUGH = 5 * 60, 2 * 3600
HOUR, BUSY = 3600, 2 * 3600  # who is on the same customer, and how long a session is still about the customers it named
LINES, FILES, MANY, ROOM = 6, 5, 30, 24
WAITS = "It is not in the files yet"
ID = re.compile(r"[A-Z]\d+$")
NOUN = {COMPANIES: "company", PEOPLE: "person", DEALS: "deal", LOG: "contact", FOLLOW_UPS: "follow-up"}


def place(name):
    folder = kept.folder()
    return folder and os.path.join(folder, "brain-%s.json" % name)


def load(name):
    try:
        with open(place(name), encoding="utf-8") as f:
            value = json.load(f)
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError, TypeError):
        return {}


def store(name, value):
    try:
        with open("%s.%d" % (place(name), os.getpid()), "w", encoding="utf-8", newline="\n") as f:
            json.dump(value, f)
        os.replace("%s.%d" % (place(name), os.getpid()), place(name))
    except OSError:
        pass


def look(limit=20, everything=False):
    """Ask the shared repository what is new. True if it answered. It never asks for a password and never waits more than the limit.

    `everything` brings the branches too, for the start of a session."""
    if not git("remote").strip():
        return False
    quiet = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never",
             "GIT_SSH_COMMAND": os.environ.get("GIT_SSH_COMMAND") or "ssh -oBatchMode=yes -oConnectTimeout=10"}
    try:
        return subprocess.run(["git", "-c", "gc.auto=0", "-c", "maintenance.auto=false", "fetch", "-q", "--no-tags", "--no-write-fetch-head",
                               "--refmap=", "origin", "+refs/heads/main:" + THEIRS, *(["+refs/heads/*:refs/remotes/origin/*"] if everything else [])], cwd=ROOT, env=quiet, timeout=limit,
                              stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    except (subprocess.TimeoutExpired, OSError):
        return False


def newest():
    """The last thing that this copy knows of main, from a look or from a save."""
    refs = dict(l.split(" ") for l in git("for-each-ref", "--format=%(refname) %(objectname)", THEIRS, "refs/remotes/origin/main").splitlines())
    a, b = refs.get(THEIRS, ""), refs.get("refs/remotes/origin/main", "")
    return b if not a or (b and has(a, b)) else a


def has(old, new):
    """Whether `new` already has everything in `old`."""
    return old == new or subprocess.run(["git", "merge-base", "--is-ancestor", old, new], cwd=ROOT, capture_output=True).returncode == 0


def bring():
    """Put it in when it cannot touch anybody's work. Returns why not, or ""."""
    new = newest()
    if not new or has(new, "HEAD"):
        return ""
    if not alone.hold(0):
        return "something is being saved here now"
    if unsaved():
        return "there are changes here that are not saved yet"
    if not has("HEAD", new):
        return "a save from here has not reached the others yet"
    if not apart.bring(new):  # all but what runs, which waits for a yes
        return "git could not put it in"
    git("update-ref", "refs/remotes/origin/main", new)
    return ""


def cells(line):
    return next(csv.reader([line]), [])


def rows_of(diff, heads):
    """[(table, id, the row before or None, the row after)] of what a commit adds or changes."""
    was, now, path = {}, {}, ""
    for l in diff.split("\n"):
        if l.startswith(("+++ ", "--- ")):
            path = l[6:].strip() if l[4:6] in ("a/", "b/") else path
        elif l[:1] in ("+", "-") and path in heads:
            row = cells(l[1:])
            if row and ID.match(row[0]):
                (now if l[0] == "+" else was)[path, row[0]] = dict(zip(heads[path], row))
    return [(t, i, was.get((t, i)), r) for (t, i), r in now.items()]


def short(text, room=260):
    text = flat(text)
    return text if len(text) <= room else text[:room].rsplit(" ", 1)[0] + "..."


def told_row(table, ref, was, now, team):
    """What a row says now, in words, so that nobody has to open the file to know."""
    if table == LOG:
        how = {"in": "they said", "out": "we said", "both": "we talked", "draft": "written, not sent"}.get(now["direction"], now["direction"])
        return "%s, %s of %s, %s: %s%s" % (ref, now["channel"], now["date"], how, quoted(now["summary"], 260), warning(now["summary"]))
    if table == FOLLOW_UPS and not was:
        return '%s, new, for %s on %s: "%s"' % (ref, team.get(now["owner"], now["owner"]), now["due"], short(now["what"]))
    name = now.get("name") or now.get("what", "")
    if not was:
        return "%s, new %s: %s" % (ref, NOUN[table], short(name + (". " + now["notes"] if now.get("notes") else "")))
    say = lambda c, v: (stage_name(v) if c == "stage" else team.get(v, v) if c == "owner" else short(v, 120)) or "nothing"
    return "%s %s: %s" % (ref, short(name, 60), "; ".join("%s %s -> %s" % (c.replace("_", " "), say(c, was.get(c, "")), say(c, v))
                                                       for c, v in now.items() if v != was.get(c, "")) or "the same")


def commits(old, new, more=(), mine=False):
    """What was saved between two points, the newest first, with what it says. What this copy made is left out, unless `mine`."""
    made_here = set() if mine else set(re.findall(r"^(\w+) commit", git("reflog", "show", "-n", "300", "--format=%H %gs", "HEAD"), re.M))
    me = speaker()
    out, heads = [], {t: parse(read(t))[0] for t in NOUN}
    where = {t: {next(iter(r.values())): r for r in records(t)} for t in (COMPANIES, PEOPLE)}
    for line in git("log", "--no-merges", "--format=%H%x1f%ae%x1f%an%x1f%ct%x1f%s", *more, "%s..%s" % (old, new) if old else new).splitlines():
        sha, email, author, when, subject = line.split("\x1f")
        if sha in made_here:
            continue
        p = person_with(email, author)
        # With nobody known in front of this copy, nothing is said to be theirs.
        c = {"sha": sha, "id": p["id"] if p else "", "who": p["name"] if p else author, "mine": bool(p and me and p["id"] == me["id"]), "when": int(when), "subject": short(subject, 160).rstrip("."), "about": {}, "docs": {}}
        c["files"] = [f for f in git("show", "--format=", "--name-only", sha).splitlines() if f]
        c["rows"] = rows_of(git("show", "--format=", "--unified=0", sha, "--", *NOUN), heads) if mine or len(out) < MANY else []
        c["rows"] = [(t, same_row(t, i, now, not was), was, now) for t, i, was, now in c["rows"]]  # two people can take one number at the same time
        for t, i, _, now in c["rows"]:
            now = {**now, "company_id": rows_by_id(t).get(i, now)["company_id"]} if i and "company_id" in now and t != COMPANIES else now
            cid = i if t == COMPANIES else now.get("company_id", "")
            c["about"].setdefault(cid, []).append((t, i, _, now))
        for f in [f for f in c["files"] if f.endswith(".md")][:FILES] if len(out) < MANY else []:
            added = [l[1:] for l in git("show", "--format=", "--unified=0", sha, "--", f).split("\n") if l.startswith("+") and not l.startswith("+++")]
            c["docs"][f] = "\n".join(l for l in added if l.strip() and not re.match(r"(---$|(updated|source|status|title): )", l))
        out.append(c)
    return out, where


def ago(seconds):
    m = max(0, int(seconds // 60))
    return "just now" if m < 1 else "%d min ago" % m if m < 90 else "%d hours ago" % round(m / 60) if m < 36 * 60 else "%d days ago" % round(m / 1440)


def news(session="", on=(), files=(), why=None):
    """What this session has not been told yet. First what touches what it is about, with its content. "" if there is nothing.

    `on` are the companies that the message names, and `files` the documents about it. What the session has been about in the last
    two hours counts too: "and the price?" does not name anybody.
    """
    why = bring() if why is None else why
    new, told = newest(), load("told")
    if not new:
        return ""
    now = time.time()
    mine = told.get(session) if isinstance(told.get(session), dict) else {}
    old = mine.get("at") or told.get("last", "")
    before = {c for c, t in mine.get("on", {}).items() if now - t < BUSY}
    seen, said = mine.get("said", []), []
    subject = set(on) | before
    lines, rest, hour = [], [], []
    if old and old != new and has(old, new):
        team = {p["id"]: p["name"] for p in config()["people"]}
        found, where = commits(old, new)
        name = lambda cid: where[COMPANIES].get(cid, {}).get("name", "")
        dirty = set(unsaved())
        for c in found:
            who = "You, somewhere else" if c["mine"] else c["who"]
            its = [cid for cid in c["about"] if cid in subject]
            its += [cid for cid in subject if cid not in its and name(cid) and any(name(cid) in text for text in c["docs"].values())]
            docs = [f for f in c["docs"] if f in files or any(name(cid) and name(cid) in c["docs"][f] for cid in its)]
            if not its and not docs:
                rest.append((who, c))
                continue
            near = its and not c["mine"] and now - c["when"] < HOUR
            lines.append("- %s%s, %s: %s" % (who, ", ON THE SAME CUSTOMER AS YOU" if near else "", ago(now - c["when"]), c["subject"]))
            said += ["%s %s" % (c["who"], cid) for cid in its]
            for cid in its:
                lines += ["    %s. %s" % (name(cid), told_row(*r, team)) for r in c["about"].get(cid, [])[:LINES]]
            lines += ['    %s now says: "%s"' % (f, short(c["docs"][f], 500)) for f in docs[:2]]
            clash = sorted(dirty & set(c["files"]))
            if clash:
                lines.append("    You have %s half written here too" % ", ".join(clash[:3]))
        lines = lines[:ROOM]
    if on:  # somebody was on this customer in the last hour, and it came in before this message named it
        found, where = commits("", new, ("--since=1.hour", "-n", "40"))
        for c in found:
            for cid in on:
                mark = "%s %s" % (c["who"], cid)
                if cid in c["about"] and not c["mine"] and mark not in seen + said:
                    said.append(mark)
                    hour.append("- %s is on %s too: %s, %s" % (c["who"], where[COMPANIES].get(cid, {}).get("name", cid), c["subject"], ago(now - c["when"])))
    kept_on = {**{c: t for c, t in mine.get("on", {}).items() if c in before}, **{c: now for c in on}}
    others_told = [(k, v) for k, v in told.items() if k not in (session, "last")][-20:]
    entry = {session: {"at": new, "on": kept_on, "said": (seen + said)[-50:]}} if session else {}
    if entry.get(session) != mine or told.get("last") != new:
        store("told", {**dict(others_told), **entry, "last": new})
    state = "It is in the files now, so what you read before may be old" if not why else "%s, because %s. It comes in with the next save" % (WAITS, why)
    out = []
    if lines:
        out.append("NEW, AND ABOUT WHAT YOU ARE ON. Start your answer with it, by name. %s\n%s" % (state, "\n".join(lines)))
    if hour:
        out.append("THE SAME CUSTOMER IN THE SAME HOUR. Say it, by name, before you change anything\n" + "\n".join(hour))
    if rest:
        some = ["%s, %s: %s" % (who, ago(now - c["when"]), c["subject"]) for who, c in rest[:3]]
        out.append("ALSO SAVED BY THE OTHERS, about something else: %s%s.%s" % (
            "; ".join(some), "; and %d more" % (len(rest) - 3) if len(rest) > 3 else "", "" if lines else " %s." % state))
    return "\n".join(out)


def waiting():
    """The person has just written, or has just got an answer: somebody has to be watching from now on."""
    if os.environ.get("BRAIN_WATCH") == "off" or not git("remote").strip():
        return
    store("since", {"at": time.time()})
    if time.time() - load("watch").get("beat", 0) > SLOW + 60:
        subprocess.Popen([sys.executable, os.path.abspath(__file__), "watch"], cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)


def watch():
    """Look every 45 seconds until the session closes, or until nobody has written for two hours. One for each copy."""
    mine = "%d-%d" % (os.getpid(), time.time())
    store("watch", {"who": mine, "beat": time.time()})
    while True:
        quiet = time.time() - load("since").get("at", 0)
        if quiet > ENOUGH:
            break
        time.sleep(EVERY if quiet < CALM else SLOW)
        if load("watch").get("who") != mine:
            return
        look()
        store("watch", {"who": mine, "beat": time.time()})
    store("watch", {})


if __name__ == "__main__":
    asked = sys.argv[1] if len(sys.argv) > 1 else ""
    if asked == "watch":
        watch()
    elif asked:
        sys.exit(__doc__)
    else:
        answered = look()
        print(news() or ("Nothing new from the others." if answered else "The shared repository did not answer. Work goes on without it."))
