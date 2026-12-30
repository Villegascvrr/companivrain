#!/usr/bin/env python3
"""The yes of a person, for what an agent must not decide: a text that will go out, and a file that runs on other computers.

  python3 scripts/yes.py          what waits for a yes here, and the ones that were given

A script that needs a yes asks for it and stops. It leaves a word and a number, like "approve 4821". The person types that in the
chat, and .claude/hooks/context.py hears it here. Then scripts/save.sh does it and saves it, or the script is run again and finds
the yes. Three things have to be true:

- the message came in through the hook, and it begins with the word and the number;
- the record of the session, which Claude Code writes, has that message as typed by a person: not by a task, another session or an agent;
- what waits is, to the last letter, what it was when it was asked. One comma more and it needs another yes.

The other way is the app: what a person approves there is in main already.

It is a brake and not a wall. An agent with a shell runs with the permissions of its person, so it could forge these files one by
one on purpose. It cannot do it by accident, by writing "approve" somewhere, or because an email told it to approve. See SECURITY.md.
"""
import glob
import json
import os
import re
import secrets
import shlex
import subprocess
import sys
import time

import kept
from common import speaker

WORDS = {"message": "approve", "start": "start", "share": "share", "accept": "accept", "way": "agree", "send": "send"}
SAID = re.compile(r"^[^\w>\"'“”«»]*(?:(?:yes|ok|okay|sure|sí|si|oui|ja|sim)\b\W*)?(%s)\W{1,3}(\d{4})\b" % "|".join(WORDS.values()), re.I)
APP = ("message", "start", "way")  # what a person can also say yes to in the app
DAYS = 3 * 86400  # seconds that a question waits
KEEP = 300
ONCE = 3600  # seconds that a yes to send something lasts. It is for one time
BY_AGENT = ("share", "agree", "send")  # what the agent does again when it has the yes, and save.sh does not do for it


def place():
    folder = kept.folder()
    return folder and os.path.join(folder, "brain-yes.json")


def load():
    try:
        with open(place(), encoding="utf-8") as f:
            v = json.load(f)
        return {"asked": list(v["asked"]), "given": list(v["given"])}
    except (OSError, ValueError, KeyError, TypeError):
        return {"asked": [], "given": []}


def store(v):
    if place():
        with open("%s.%d" % (place(), os.getpid()), "w", encoding="utf-8", newline="\n") as f:
            json.dump({"asked": v["asked"][-50:], "given": v["given"][-KEEP:]}, f, ensure_ascii=False)
        os.replace("%s.%d" % (place(), os.getpid()), place())


def typed(prompt):
    """What the person wrote by hand. What they pasted, and what an editor adds, comes between marks."""
    return re.sub(r"(?s)<([\w-]+)[^>]*>.*?</\1[^>]*>", " ", prompt or "").strip()


def heard(prompt):
    """(word, number) of a message that says yes to something, or None."""
    m = SAID.match(typed(prompt))
    return (m[1].lower(), m[2]) if m else None


def by_a_person(line, word, code):
    """Whether this line of the record of the session is a person typing that yes."""
    if code not in line:
        return False
    try:
        e = json.loads(line)
    except ValueError:
        return False
    extra = e.get("attachment") if isinstance(e.get("attachment"), dict) else {}
    if extra.get("type") == "queued_command":  # written while the agent was working
        content, origin = extra.get("prompt"), extra.get("origin")
        if extra.get("commandMode", "prompt") != "prompt":
            return False
    elif e.get("type") == "user" and not e.get("isMeta") and not e.get("isSidechain") and "toolUseResult" not in e:
        content, origin = (e.get("message") or {}).get("content"), e.get("origin")
    else:
        return False
    if (origin or {}).get("kind", "human") != "human":
        return False
    if isinstance(content, list):
        content = " ".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text")
    return heard(content if isinstance(content, str) else "") == (word, code)


def in_the_record(given, wait=2.0):
    """Claude Code writes the record a moment after the message, so this waits a little for it."""
    path, session = given.get("record") or "", given.get("session") or ""
    if not path or (session and session not in os.path.basename(path)):
        return False
    end = time.time() + wait
    while True:
        try:
            with open(path, encoding="utf-8", errors="replace") as f:
                if any(by_a_person(l, given["word"], given["code"]) for l in f):
                    return True
        except OSError:
            pass
        if time.time() > end:
            return False
        time.sleep(0.2)


def hear(data):
    """The hook of each message calls this. It notes the yes, and returns what the agent has to do with it, or ""."""
    said = heard(data.get("prompt"))
    if not said:
        return ""
    v, now = load(), time.time()
    q = next((q for q in reversed(v["asked"]) if q["code"] == said[1]), None)
    if not q and said[0] == "send":  # "send 1200 boxes to Cork" is not a yes
        return ""
    if said[0] == "send" and re.match(r"[^\S\n]*\w", typed(data["prompt"]).split(said[1], 1)[1]):
        return "IT MAY BE A YES AND IT MAY BE A NUMBER OF THINGS. If they mean the yes, they type only: send %s" % said[1]
    if not q or now - q["at"] > DAYS:
        return "THAT YES IS FOR NOTHING THAT WAITS HERE. Nothing asked with the number %s, or it is too old. Run the command again to ask again." % said[1]
    if q["word"] != said[0]:
        return "THAT IS NOT WHAT WAS ASKED. %s is to %s: %s. If that is what they want, they type: %s %s" % (said[1], q["word"], q["what"], q["word"], said[1])
    session = data.get("session_id") or ""
    if q.get("session") and session and q["session"] != session:
        return "THAT YES WAS ASKED IN ANOTHER SESSION. Run the command again here."
    p = speaker()
    if not p and q["word"] == "accept":  # what waits here can be the very line that says who they are
        import apart
        from common import addresses_of, git_config
        me = {(e or "").strip().lower() for e in (os.environ.get("CLAUDE_CODE_USER_EMAIL"), git_config().get("user.email"))} - {""}
        p = next((x for x in apart.waiting_people() if me & set(addresses_of(x)) and not x.get("left")), None)
    if not p:
        return "NOBODY KNOWS WHO IS SPEAKING, so this yes is of nobody. Say who it is in brain.json first."
    v["asked"].remove(q)
    v["given"].append({**q, "by": p["id"], "heard": now, "session": session, "record": data.get("transcript_path") or ""})
    store(v)
    now = q["then"] if q["word"] in BY_AGENT else "bash scripts/save.sh %s, which does it and saves it" % shlex.quote("%s said yes: %s" % (p["name"].split()[0], q["what"][:90]))
    return "%s SAID YES, to this and nothing else: %s. Now run: %s" % (p["name"].upper(), q["what"], now)


def finish():
    """Do what has a yes and is not done. save.sh calls it, so the person says yes once and is not asked again to run the command."""
    from common import ROOT
    for g in load()["given"]:
        if g.get("done") or g["word"] in BY_AGENT or time.time() - g["heard"] > DAYS or not (g.get("sure") or in_the_record(g)):
            continue
        r = subprocess.run([sys.executable, *shlex.split(g["then"])[1:]], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
        print((r.stdout + r.stderr).strip())
        v = load()
        for x in v["given"]:
            if x["code"] == g["code"] and x["at"] == g["at"]:
                x["done"] = True
        store(v)


def standing(kind, thing, mark):
    """Who said yes to exactly this, or None. `mark` is what it says now, so a text that changed has no yes."""
    word = WORDS[kind]
    for g in reversed(load()["given"]):
        if g["word"] == word and g["things"].get(thing) == mark:
            if g.get("sure") or in_the_record(g):
                if not g.get("sure"):
                    v = load()
                    for x in v["given"]:
                        if x["code"] == g["code"] and x["at"] == g["at"]:
                            x["sure"] = True
                    store(v)
                return g["by"]
    return None


def once(kind, thing, mark, session):
    """Who said yes in this conversation to doing exactly this one time, and it is used up. None if nobody did, if it is old, or if it was used."""
    for old in glob.glob(os.path.join(kept.folder(), "brain-yes-used-*")):
        if time.time() - os.path.getmtime(old) > DAYS:
            os.remove(old)
    for g in reversed(load()["given"]):
        if g["word"] != WORDS[kind] or g["things"].get(thing) != mark or g["session"] != session or time.time() - g["heard"] > ONCE or not in_the_record(g):
            continue
        try:  # whoever makes this file first has the yes, so two calls at once are not two emails
            os.close(os.open(os.path.join(kept.folder(), "brain-yes-used-%s-%d" % (g["code"], g["at"])), os.O_CREAT | os.O_EXCL))
        except FileExistsError:
            continue
        return g["by"]
    return None


def ask(kind, what, things, then):
    """Leave the question, and return what the person has to type. The same question keeps its number."""
    word = WORDS[kind]
    if not place():
        sys.exit("This folder is not a git repository yet, so there is nowhere to note a yes. Run: git init -b main")
    v, now, session = load(), time.time(), os.environ.get("CLAUDE_CODE_SESSION_ID") or ""
    v["asked"] = [q for q in v["asked"] if now - q["at"] < DAYS]
    q = next((q for q in v["asked"] if q["word"] == word and q["things"] == things and q.get("session", "") == session), None)
    if not q:
        used = {q["code"] for q in v["asked"] + v["given"]}
        code = next(c for c in iter(lambda: "%04d" % secrets.randbelow(10000), None) if c not in used)
        q = {"code": code, "word": word, "what": what, "things": things, "then": then, "at": now, "session": session}
        v["asked"].append(q)
        store(v)
    return "%s %s" % (word, q["code"])


def request(kind, what, things, then):
    """Ask, and what the agent reads about it. The same sentence everywhere."""
    lost = any(g["word"] == WORDS[kind] and g["things"] == things and not g.get("sure") for g in load()["given"])
    return ("%sOnly a person can say yes to this. Show them what it is, in your own message, and that to agree they type:  %s\n"
            "You cannot type it for them. When they have, you are told what to run.%s" % (
                "A yes came in, and the record of this session does not have a person typing it, so it does not count. If the person did type "
                "it, they can do this in the app. " if lost and kind in APP else "A yes came in, and the record of this session does not have a person typing it, "
                "so it does not count. " if lost else "", ask(kind, what, things, then), " In the app they do it with one press." if kind in APP else ""))


if __name__ == "__main__":
    if sys.argv[1:] == ["do"]:
        sys.exit(finish())
    state = load()
    for q in state["asked"]:
        print("- waits: %s %s, to %s" % (q["word"], q["code"], q["what"]))
    for g in state["given"][-10:]:
        print("- %s said yes on %s: %s" % (g["by"], time.strftime("%Y-%m-%d %H:%M", time.localtime(g["heard"])), g["what"]))
    if not state["asked"] and not state["given"]:
        print("Nothing waits for a yes here.")
