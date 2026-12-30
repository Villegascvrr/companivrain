#!/usr/bin/env python3
"""A session that is getting long, and the sessions that somebody handed over.

  python3 scripts/long.py          the handovers of the last days, as the start of a session shows them

A long session answers slower and costs more, and once it has been compacted it does not remember its beginning. Nobody looks at
that, so the hook of each message does: it says it once for each mark, and the skill `handover` moves the work to a new session.
"""
import datetime
import glob
import os
import re

import others
from common import ROOT, front_matter, read, today
from messages import newest_first, tail

MARKS = (300_000, 600_000)  # tokens that the model reads with each message
DAYS = 3
NAME = re.compile(r"notes/(\d{4}-\d\d-\d\d)-handover-([^-/]+)-(.+)\.md$")


def size(lines):
    """(tokens of the last answer, whether it has been compacted) of the end of a session."""
    tokens = 0
    for e in newest_first([l for l in lines if '"usage"' in l]):
        used = (e.get("message") or {}).get("usage") if e.get("type") == "assistant" else None
        tokens = sum(used.get(k) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")) if isinstance(used, dict) else 0
        if tokens:
            break
    return tokens, any(e.get("subtype") == "compact_boundary" for e in newest_first([l for l in lines if "compact_boundary" in l]))


def warning(data):
    """What the hook says when this session passes a mark for the first time. "" nearly always."""
    session, path = data.get("session_id") or "", data.get("transcript_path") or ""
    if not session or not path:
        return ""
    tokens, compacted = size(tail(path))
    passed = [str(m) for m in MARKS if tokens >= m] + ["compacted"] * compacted
    said = others.load("long")
    new = [m for m in passed if m not in said.get(session, [])]
    if not new:
        return ""
    others.store("long", {**dict(list(said.items())[-20:]), session: sorted({*said.get(session, []), *passed})})
    why = "it has been compacted, so its beginning is only a summary" if new == ["compacted"] else "the model reads %d,000 tokens with each message" % (tokens // 1000)
    return ("THIS SESSION IS LONG: %s. Answer first what the person asks. Then, without waiting to be told, start the skill `handover`: it writes down what "
            "is open and gives them the sentence to go on in a new session. They decide whether they move. This is said once." % why)


def handovers(person=""):
    """[(day, who, path, title)] still open, of the last days, the newest first."""
    since = (today() - datetime.timedelta(days=DAYS)).isoformat()
    out = []
    for file in glob.glob(os.path.join(ROOT, "notes", "*-handover-*.md")):
        path = "notes/" + os.path.basename(file)
        m = NAME.match(path)
        if m and m[1] >= since and (not person or m[2] == person):
            meta = front_matter(read(path))[0]
            if meta.get("status") != "archived":
                out.append((m[1], m[2], path, meta.get("title", m[3])))
    return sorted(out, reverse=True)


def open_ones(person=""):
    """The lines for the start of a session."""
    found = handovers(person)
    return "LEFT HALF WAY IN ANOTHER SESSION. If they come to go on with one, read it whole before you answer\n" + "\n".join(
        "- %s, %s: %s (%s)" % (day, who, title, path) for day, who, path, title in found[:5]) if found else ""


if __name__ == "__main__":
    print(open_ones() or "Nobody has handed over a session in the last %d days." % DAYS)
