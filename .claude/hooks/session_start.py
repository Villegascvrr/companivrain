#!/usr/bin/env python3
"""SessionStart: the agent starts knowing the state of the company, what is due and which mistakes not to repeat."""
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))
import apart
import catch_up
import long
import others
import radar
import routines
from common import ROOT, active_people, compose, config, document_paths, front_matter, git, person_with, read, said_by, settle, unsaved


def update(session):
    """Bring in what the others saved, only when it cannot touch anybody's work, and say what it was."""
    try:
        others.look(everything=True)
        news = others.news(session)
        others.waiting()
        return news
    except (Exception, SystemExit) as e:
        return "What the others saved could not be read: %s" % e


def who(p):
    if p:
        return "SESSION OF %s (%s). What they tell you is theirs, sign rows with their id.%s" % (
            p["name"], p["id"], " Their work: %s." % p["role"].rstrip(".") if p.get("role") else "")
    names = ", ".join("%s (%s)" % (p["name"], p["id"]) for p in active_people())
    account = (os.environ.get("CLAUDE_CODE_USER_EMAIL") or git("config", "user.email")).strip()
    return "SESSION OF: unknown%s. The people are %s. Ask who is speaking before you write anything in their name, and add that address to " \
           "`emails` of the person in brain.json, so that the next session knows." % (", with the account %s" % account if account else "", names)


def left_behind():
    """What an earlier session did not get to main. Nobody else can see it, and in the cloud its machine may be gone tomorrow."""
    out, new = [], others.newest()
    files = unsaved()
    if files:
        out.append("Files with changes that nobody saved: %s%s." % (", ".join(files[:5]), " and %d more" % (len(files) - 5) if len(files) > 5 else ""))
    if new and git("rev-list", new + "..HEAD").strip():
        out.append("Commits of this copy that did not reach main. Run scripts/save.sh.")
    for l in git("for-each-ref", "--no-merged=" + new, "--sort=-committerdate", "--count=20", "--format=%(refname:lstrip=3)%09%(committerdate:unix)%09%(authorname)%09%(authoremail:trim)%09%(subject)",
                 "refs/remotes/origin").splitlines() if new else []:
        name, at, author, email, subject = l.split("\t", 4)
        author = (person_with(email, author) or {"name": author})["name"]
        if name not in ("main", "HEAD") and time.time() - int(at) < 30 * 86400 and len(out) < 6:
            out.append("%s, of %s, %s: %s." % ("Waits for a person in the branch " + name if name.endswith("-review") else "The branch " + name, author,
                                               others.ago(time.time() - int(at)), subject[:120].rstrip(".")))
    return "NOT IN MAIN YET. Say it in one line and offer to finish it\n" + "\n".join("- " + l for l in out) if out else ""


def example():
    c = config()
    return "This is the example company, %s. It lives on %s. Take that as today's date in everything you " \
           "write." % (c["company"], c["today"]) if c.get("example") else ""


def rules():
    """Only the bold sentence of each lesson. The story behind it stays in the file."""
    bold = re.findall(r"\*\*(.+?)\*\*", front_matter(read("context/lessons.md"))[1], re.S)
    return "LESSONS, the rules. The stories are in context/lessons.md\n" + "\n".join(
        "- " + " ".join(b.split()) for b in bold) if bold else ""


def tools():
    """Install what settings/environment.json asks for and this machine lacks, in the background. The example never installs anything."""
    try:
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts", "tools"))
        import install
        return "" if config().get("example") else install.at_start()
    except Exception:  # an extra. Without it the rest is the same
        return ""


def since(person, news):
    """What the others did since this person was last here, thing by thing. Where that says nothing, what they saved, in one line.

    What somebody left for this person comes in the radar, so it is not said twice."""
    try:
        said = re.findall(r"\b[FW]\d{4,}\b", "\n".join(line for _, line, _ in radar.handed(person["id"]))) if person else []
        did = catch_up.text(person, remember=True, skip=said)
    except (Exception, SystemExit) as e:
        did = "What the others did could not be read: %s. Try python3 scripts/catch_up.py" % e
    return "\n\n".join(filter(None, [did, news if not did or others.WAITS in news else ""]))


def prepare():
    """In a big brain, work out in the background what each message needs to know, so that the first one does not wait."""
    try:
        if sum(1 for _ in document_paths()) > 300:
            sys.path.insert(0, os.path.join(ROOT, "scripts", "tools"))
            from base import in_background
            in_background(os.path.join(ROOT, "scripts", "kept.py"))
    except Exception:  # the first message will do it
        pass


BROKEN = []  # why a part of this could not be made. A table that is odd takes away its part, and not the rest


def part(make, *args, instead=""):
    try:
        return make(*args)
    except (Exception, SystemExit) as e:
        why = said_by(e)
        if why not in BROKEN:
            BROKEN.append(why)
        return instead


def broken():
    return "SOMETHING HERE IS NOT RIGHT, so part of this is missing. Say it, and put it right first: python3 scripts/validate.py\n%s" % "\n".join(BROKEN) if BROKEN else ""


def main():
    try:
        given = json.load(sys.stdin)
    except ValueError:  # somebody ran it in a terminal
        given = {}
    if "cursor_version" in given:  # Cursor reads settings.json too, and there elsewhere.py does this
        return
    person = part(settle, instead=None)
    news = part(update, given.get("session_id") or "")
    # Order matters: when something has to be cut, it is never the deadlines. The shares add up to less than LIMIT.
    parts = [
        ("example", part(example), 300),
        ("who", part(who, person), 300),
        ("what the others did", part(since, person, news), 1500),
        ("what runs here", "\n".join(filter(None, (part(apart.theirs), part(apart.mine)))), 800),
        ("not in main", part(left_behind), 400),
        ("radar", part(radar.for_person, person["id"]) if person else part(radar.text), 2350),
        ("handed over", part(long.open_ones, person["id"] if person else ""), 350),
        ("routines", part(routines.line), 250),
        ("STATE.md", part(lambda: front_matter(read("STATE.md"))[1]), 1750),
        ("lessons", part(rules), 980),
        ("tools", tools(), 250),
    ]
    print(compose([("what is not right", broken(), 700), *parts]), flush=True)
    prepare()  # the last thing, so that it does not take the computer from the rest


if __name__ == "__main__":
    try:
        main()
    except (Exception, SystemExit) as e:  # a broken hook must never block the session, but it must say that it is broken
        print("session_start hook failed: %s. Read STATE.md and crm/follow-ups.csv yourself." % e)
