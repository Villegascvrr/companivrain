#!/usr/bin/env python3
"""Stop: do not let the agent finish with things it learned and did not save. Asks once per turn, never in a loop.

While the agent `filer` saves behind the answer, this hook is silent: the person has what they asked for, and the files that
are half written are the filer's. When it has ended, git says how it went and not the filer: is there anything unsaved, is there
a commit of ours since it was asked, and did the person say something that it never received?
"""
import datetime
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))
import kept
import messages
import phrases
import said
import ways
from common import DO_NOT_CONTACT, ROOT, addresses_of, bash, git, speaker, unsaved

WAITING = " If somebody is waiting for a text, give this to the agent `filer` in the background, and end with the whole text again."
TOO_LONG = 15 * 60  # seconds. Only for the versions of Claude Code that do not say what is running


def conversation(path):
    """([(text, time)] that the person typed, the last filer or None), from the transcript of the session."""
    typed, filer = [], None
    try:
        with open(path, encoding="utf-8") as f:
            lines = f.readlines()
    except OSError:
        lines = []
    for l in lines:
        ours = filer and (filer["id"] in l or (filer["agent"] and filer["agent"] in l))
        if not ours and not any(mark in l for mark in ('"user"', "queued_command", '"filer"')):
            continue  # most of a long session, and reading it whole takes a second
        try:
            e = json.loads(l)
        except ValueError:
            continue
        time, content = e.get("timestamp", ""), (e.get("message") or {}).get("content")
        if e.get("type") == "assistant":
            for b in content if isinstance(content, list) else []:
                given = b.get("input") if b.get("type") == "tool_use" else None
                if given and b.get("name") in ("Agent", "Task") and given.get("subagent_type") == "filer":
                    filer = {"id": b["id"], "agent": "", "asked": time, "ended": "", "nothing": False, "told": False}
                elif given and filer and b.get("name") == "SendMessage" and given.get("to") in (filer["agent"] or "filer", "filer"):
                    filer.update(asked=time, ended="", nothing=False, told=False)  # what was said until now, it has it too
            continue
        text = messages.typed(e)
        if text:
            typed.append((text, time))
        elif ours:
            filer["told"] = filer["told"] or "Stop hook feedback" in l
            launched = re.search(r"agentId: (\w+)", l)
            if launched:
                filer["agent"] = launched.group(1)
            if "<task-notification>" in l or "<agent-message" in l or (
                    '"tool_result"' in l and filer["id"] in l and "Async agent launched" not in l):
                filer["ended"] = time
                filer["nothing"] = filer["nothing"] or "NOTHING NEW" in l
    return typed, filer


def saved_since(time):
    # Only a commit of ours counts. One that a colleague made and we just pulled in proves nothing.
    me = speaker()
    mine = addresses_of(me) if me else [git("config", "user.email").strip().lower()]
    return time and next((l for l in git("log", "-50", "--no-merges", "--format=%ae", "--since=" + time).split() if l.lower() in mine), "")


def seconds_since(time):
    try:
        return (datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(time.replace("Z", "+00:00"))).total_seconds()
    except ValueError:
        return 0


def pending(data):
    typed, filer = conversation(data.get("transcript_path") or "")
    if "background_tasks" in data:
        working = any(t.get("agent_type") == "filer" for t in data["background_tasks"] or [])
    else:
        working = bool(filer) and not filer["ended"] and seconds_since(filer["asked"]) < TOO_LONG
    if working:
        return ""
    if unsaved():
        return 'There are changes that are not saved. Run: bash scripts/save.sh "what changed"'
    if git("rev-parse", "-q", "--verify", "origin/main") and git("rev-list", "origin/main..HEAD").strip():
        return "There are commits that did not reach main. Run scripts/save.sh again and read what it says."
    if filer and not filer["told"]:
        saved = saved_since(filer["asked"])
        if not saved and not filer["nothing"]:
            return ("The agent filer %s and nothing was saved (%s). Look at what it was given, write down what is missing, save, and "
                    "say so in one line. If everything was already in the files, finish without touching anything." % (
                        "ended" if filer["ended"] else "was lost", filer["id"]))
        late = [t for t, at in typed if filer["asked"] < at < filer["ended"]]
        if any(phrases.happened(t) or len(t) > phrases.LONG for t in late) and not saved_since(filer["ended"]):
            return ("While the agent filer worked, the person told you something that it did not receive (%s). If there is a fact, a "
                    "date or a decision in it, put it in its file, save, and say so in one line. If not, finish without touching "
                    "anything." % filer["id"])
    text, since = typed[-1] if typed else ("", "")
    if filer and since <= filer["asked"]:  # the filer had it
        return ""
    saved = saved_since(since)
    asks = said.missing(text, data.get("transcript_path"), saved)
    if asks:
        return asks + WAITING
    if not saved and ways.sounds(text):
        return ("The person said \"%s\". If that is how things are done from now on, and not only this time, it is not written anywhere: "
                "use the skill correct, and then repeat your whole answer. If it was only about this case, finish without touching "
                "anything." % ways.sounds(text) + WAITING)
    return ""


PLAIN = ("crm/", "meetings/", "notes/")  # the memory of every day. Anything else may be waiting for a yes on purpose


def save_anyway():
    """It was asked to save and ended without doing it. What everybody needs to know does not depend on that: it is saved behind."""
    changed = unsaved(whole=True)
    waits = git("rev-list", "origin/main..HEAD").strip() if git("rev-parse", "-q", "--verify", "origin/main") else ""
    if os.environ.get("BRAIN_WATCH") == "off" or not (changed or waits) or not git("remote").strip() or not all(f.startswith(PLAIN) and f != DO_NOT_CONTACT for f in changed):
        return
    names = ", ".join(sorted({f.split("/")[-1] for f in changed})[:4]) or "what was left"
    with open(os.path.join(kept.folder(), "brain-save.log"), "w", encoding="utf-8", newline="\n") as log:
        subprocess.Popen([bash(), os.path.join(ROOT, "scripts", "save.sh"), "Saved by itself at the end of a turn: " + names], cwd=ROOT,
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)


if __name__ == "__main__":
    try:
        data = json.load(sys.stdin)
        there = "cursor_version" in data  # in Cursor, elsewhere.py does this
        if data.get("stop_hook_active") and not there:
            _, filer = conversation(data.get("transcript_path") or "")
            if not filer or filer["ended"]:
                save_anyway()
        what = "" if there or data.get("stop_hook_active") else pending(data)
        if what:
            print(json.dumps({"decision": "block", "reason": what}))
    except (Exception, SystemExit) as e:
        print("stop hook failed: %s" % e, file=sys.stderr)
