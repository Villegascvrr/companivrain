#!/usr/bin/env python3
"""A gate in front of the tools that cost money. It is closed only for the ones that have "gate": {"on": true} in settings/tools.json.

Two things open it, and the agent can do neither by writing a phrase:
- the free tool failed on that site today. scripts/tools/scrape.py writes that down, and a no of the site does not count;
- a person asked for that tool in this session, with its name. This hook also hears each message to know it.

It is a brake and not a wall: whoever can run commands on a machine can change its files. The limit that nobody can pass is
the one in the account of the paid tool.
"""
import datetime
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "scripts", "tools"))
NO = re.compile(r"\b(don'?t|do not|not|never|no|without|stop|avoid|instead of|nunca|sin|pas|kein|nicht)\b", re.I)
YES = re.compile(r"\b(use|try|go ahead|yes|ok|okay|run|with|open|allow|spend|usa|prueba|con|adelante|utilise|oui|nutze|ja)\b", re.I)


def closed(text):
    return [t for t in json.loads(text) if isinstance(t.get("gate"), dict) and t["gate"].get("on") is True]


def gates():
    """The tools with a closed gate. When nobody can read settings/tools.json, they are the ones of the last version that was saved: a comma out of place opens nothing."""
    try:
        with open(os.path.join(HERE, "..", "..", "settings/tools.json"), encoding="utf-8-sig") as f:
            return closed(f.read())
    except FileNotFoundError:
        return []
    except (OSError, ValueError, AttributeError, TypeError):
        was = subprocess.run(["git", "show", "HEAD:settings/tools.json"], cwd=os.path.join(HERE, "..", ".."), capture_output=True).stdout
        try:
            return closed(was.decode("utf-8-sig"))
        except (ValueError, AttributeError, TypeError):
            return []


def words_of_a_person(prompt):
    """What somebody typed. Pasted text, and the messages of other agents and sessions, come between marks and do not count."""
    if prompt.lstrip().startswith("<"):
        return ""
    return re.sub(r"(?s)<([\w-]+)[^>]*>.*?</\1[^>]*>", " ", prompt)


def heard(prompt, gate):
    """True or False if this message says yes or no to the tool, None if it does not talk about it."""
    answer = None
    for said in re.split(r"[.!?\n]+", words_of_a_person(prompt)):
        if any(re.search(r"\b%s\b" % re.escape(n), said, re.I) for n in {gate["name"], gate["id"]}):
            if NO.search(said):
                answer = False
            elif YES.search(said):
                answer = True
    return answer


def behind(call, tools):
    """The gated tool that this call would use, or None."""
    name, given = call.get("tool_name", ""), call.get("tool_input") or {}
    for t in tools:
        g = t["gate"]
        if any(name.startswith(p) for p in g.get("tools", [])) and not any(name.endswith(f) for f in g.get("free", [])):
            return t
        if name in ("Bash", "PowerShell") and any(c in given.get("command", "") for c in g.get("commands", [])):
            return t
    return None


def sites_in(value):
    from web import host_of
    return {host_of(u) for u in re.findall(r"https?://[^\s\"'\\)>]+", json.dumps(value, ensure_ascii=False))} - {""}


def main():
    call = json.load(sys.stdin)
    tools = gates()
    if not tools or "cursor_version" in call:  # in Cursor, elsewhere.py calls this with what it needs
        return
    from base import cache, load, slug, store
    file = cache("permissions", slug(call.get("session_id") or "none") + ".json")
    given = load(file, {})
    if call.get("hook_event_name") == "UserPromptSubmit":
        answers = {t["id"]: heard(call.get("prompt") or "", t) for t in tools}
        new = {**given, **{k: v for k, v in answers.items() if v is not None}}
        if new != given:
            store(file, new)
        return
    tool = behind(call, tools)
    if not tool or given.get(tool["id"]):
        return
    from web import reads
    own = {c.split("/")[0] for c in tool["gate"].get("commands", [])}
    sites, day = sites_in(call.get("tool_input") or {}) - own, datetime.date.today().isoformat()
    failed = {r["site"] for r in reads() if r["date"] == day and r["result"] in ("scripts", "error")}
    if sites and sites <= failed:
        return
    free = tool["gate"].get("first") or "the free tool"
    why = "%s costs money, and its gate is closed in settings/tools.json. Try first with %s%s. If it fails there, the gate opens for that site. " \
          "If you need it anyway, tell the person what you would use it for and what it costs, and wait. Do not look for a way around." % (
              tool["name"], free, " on " + ", ".join(sorted(sites - failed)) if sites - failed else "")
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": why}}))


if __name__ == "__main__":
    try:
        main()
    except (Exception, SystemExit) as e:
        print("paid_tool hook failed: %s" % e, file=sys.stderr)
