#!/usr/bin/env python3
"""Every message a person typed in a session, numbered, from the log of Claude Code. For the skill "handover".

  python3 scripts/messages.py                          the newest session of this folder
  python3 scripts/messages.py --check notes/FILE.md    which numbers the handover does not mention

A long session has forgotten its own beginning. The log has not.
"""
import argparse
import glob
import json
import os
import re
import sys

from common import ROOT, git_folder, read

SHORT = 12  # "yes", "ok, go on"


def folder():
    """Where Claude Code keeps the sessions of this folder."""
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    return os.path.join(base, "projects", re.sub(r"[^A-Za-z0-9]", "-", ROOT))


def heard():
    """Where .claude/hooks/elsewhere.py keeps what a person typed in Codex, Cursor or Antigravity."""
    return git_folder() or ""


def newest():
    logs = glob.glob(os.path.join(folder(), "*.jsonl")) + (glob.glob(os.path.join(heard(), "brain-heard-*.jsonl")) if heard() else [])
    return max(logs, key=os.path.getmtime) if logs else sys.exit("No session of this folder was found on this computer.")


def ours(path):
    """The same path if it is a session of this folder. It runs without asking, so it does not open what was said in another one."""
    if not os.path.isfile(path):
        sys.exit("There is no file %s. Without --log it takes the newest session of this folder." % path)
    other = heard() and os.path.realpath(path).startswith(os.path.join(os.path.realpath(heard()), "brain-heard-"))
    if not other and not os.path.realpath(path).startswith(os.path.realpath(folder()) + os.sep):
        sys.exit("%s is not a session of this folder, and this only reads those. They are in %s" % (path, folder()))
    return path


def typed(e):
    """What a person typed in this row of the log, or "". Notices of agents and results of tools also arrive as messages of the user."""
    extra = e.get("attachment") or {}
    if extra.get("type") == "queued_command":  # written while the agent was working
        content, origin = extra.get("prompt"), extra.get("origin")
    elif e.get("type") == "user" and not e.get("isMeta") and not e.get("isCompactSummary"):
        content, origin = (e.get("message") or {}).get("content"), e.get("origin")
    else:
        return ""
    if extra.get("commandMode", "prompt") != "prompt" or (origin or {}).get("kind", "human") != "human":
        return ""
    if isinstance(content, list):
        content = "\n".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text")
    return content.strip() if content and not content.lstrip().startswith("<") else ""


def tail(path, size=3_000_000):
    """The last lines of the log, as they are, without reading a long one whole."""
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            whole = f.tell() <= size
            f.seek(0 if whole else f.tell() - size)
            lines = f.read().decode("utf-8", "replace").split("\n")
    except OSError:
        return []
    return lines if whole else lines[1:]


def newest_first(lines):
    """The rows of the conversation from the end. Each one is read only when somebody asks for it, so the last turn costs nothing."""
    for l in reversed(lines):
        try:
            e = json.loads(l)
        except ValueError:
            continue
        if isinstance(e, dict) and not e.get("isSidechain"):
            yield e


def last_rows(path, size=3_000_000):
    return list(newest_first(tail(path, size)))[::-1]


def messages(path):
    out = []
    with open(path, encoding="utf-8", errors="replace") as f:
        for l in f:
            try:
                e = json.loads(l)
            except ValueError:  # the last line can be half written
                continue
            text = "" if e.get("isSidechain") else typed(e)
            if text:
                out.append((e.get("timestamp", "")[:16], text))
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--log", help="another session of this folder")
    a.add_argument("--check")
    a = a.parse_args()
    found = messages(ours(a.log) if a.log else newest())
    if a.check:
        cited = {int(n) for n in re.findall(r"#(\d+)", read(a.check))}
        missing = [n for n, (_, t) in enumerate(found, 1) if n not in cited and len(t) > SHORT]
        print("%d messages, %d not mentioned%s" % (len(found), len(missing), "".join("\n- #%d %s" % (
            n, " ".join(found[n - 1][1].split())[:140]) for n in missing)))
        sys.exit(1 if missing else 0)
    for n, (day, text) in enumerate(found, 1):
        print("#%d %s\n%s\n" % (n, day, text))
