#!/usr/bin/env python3
"""The door of the mailbox. Before a tool sends, answers, forwards or invites, and after it has. The rules are in scripts/mail.py.

It gets every tool of every server, because their names change with the account, and lets go at once the ones that LOOKS does not know.

If this file breaks, the email does not leave: it refuses by itself, and "onFailure": "block" in settings.json says the same to
Claude Code. Then no connected tool goes on, so the command in settings.json ends with the words that say how to repair it, and
they do not need this file. It also stops the agent when it writes with its own hand what only a person can say.
"""
import contextlib
import io
import json
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))


# The names worth a look, in any capitals. scripts/mail.py says what each one does: reading and drafts are always free.
LOOKS = re.compile(r"send|repl[yi]|respond|answer|forward|invit|broadcast|notif|announce|schedul|post|message|draft|event|meeting|attendee|guest|appointment|booking|calendar|share|outbound|tweet|run|exec|call|invoke|use|action"
                   r"|__(dm|e?mail|text|sms)", re.I)


def say(event, **what):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": event, **what}}))


def by_hand(call):
    """The agent is about to write with its own hand what only a person can say: a yes in a queue, or in the files that keep it."""
    given = call.get("tool_input") or {}
    path = (given.get("file_path") or "").replace("\\", "/")
    if re.search(r"(^|/)brain-(yes|apart)\.json$|(^|/)brain-yes-used|(^|/)brain-heard-[^/]*$|/\.claude/projects/.*\.jsonl$", path):
        return "This is where the yes of a person is kept. Only what they type counts."
    if not re.search(r"campaigns/[^/]+/queue\.csv$", path):
        return ""
    approved = lambda *keys: len(re.findall(r"\bapproved\b", json.dumps([given.get(k) for k in keys])))
    before = approved("old_string")
    if given.get("content"):
        with contextlib.suppress(OSError):
            with open(path, encoding="utf-8") as f:
                before = len(re.findall(r"\bapproved\b", f.read()))
    return ("An approved message is one that a person has read, so it is not written by hand. Run python3 scripts/campaign.py approve, which asks them."
            if approved("new_string", "content", "edits") > before else "")


def main(call):
    event = call.get("hook_event_name", "PreToolUse")
    if call.get("tool_name") in ("Edit", "Write", "MultiEdit"):
        why = by_hand(call)
        if why:
            say(event, permissionDecision="deny", permissionDecisionReason=why)
        return
    if not LOOKS.search(call.get("tool_name") or ""):
        return
    import mail
    there = "cursor_version" in call  # Cursor runs this and elsewhere.py too, and that one hears the yes and notes what went out
    if there and event == "PostToolUse":
        return
    quiet = io.StringIO()
    if event == "PostToolUse":
        try:
            with contextlib.redirect_stdout(quiet):
                text = mail.after(call)
        except (Exception, SystemExit) as e:
            text = "The email went out and could not be noted: %s. Note it with python3 scripts/crm.py." % e
        if text:
            say(event, additionalContext=text)
        return
    try:
        with contextlib.redirect_stdout(quiet):
            answer, why = mail.judge(call)
    except (Exception, SystemExit) as e:
        answer, why = "deny", "The check of the mailbox failed, so nothing leaves: %s. python3 scripts/validate.py says if a file has a mistake. If it is a script, git stash push -- .claude/hooks scripts puts back the last saved version, and git stash keeps what you had." % str(e).rstrip(".")
    if answer and not (there and answer == "ask"):
        say(event, permissionDecision=answer, permissionDecisionReason=why)


if __name__ == "__main__":
    try:
        main(json.load(sys.stdin))
    except Exception as e:
        print("The door of the mailbox failed, so nothing leaves: %s" % e, file=sys.stderr)
        sys.exit(2)
