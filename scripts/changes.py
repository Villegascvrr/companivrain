#!/usr/bin/env python3
"""What a save changes, box by box, so that a mistake is seen the moment it is made and not in a month.

  python3 scripts/changes.py                    what is here and is not saved yet
  python3 scripts/changes.py origin/main HEAD   what goes from one point to another. save.sh says it before it shares

After the changes it says what does not add up in the rows that were touched, with the same rules as crm.py check.
"""
import os
import sys

import crm
from common import DEALS, ROOT, SEEN, STAGE_HISTORY, all_tables, git, parse, read, stage_name

MOST, LOOKS, ROOM, NAME = 12, 5, 90, 60
BY_THEMSELVES = (SEEN, STAGE_HISTORY)  # the scripts write them behind each save, and nobody changed them


def rows(text):
    header, cells = parse(text)
    return {r[0]: dict(zip(header, r)) for r in cells if r}


def short(v, room=ROOM):
    v = " ".join(v.split()) or "nothing"
    return v if len(v) <= room else v[:room].rsplit(" ", 1)[0].rstrip(" .,;:") + "..."


def title(row):
    first = next(iter(row.values()))
    name = next((row[c] for c in ("name", "who", "what", "rule", "summary", "comment", "company", "address") if row.get(c)), "")
    return first + (" " + short(name, NAME) if name and name != first else "")


def told(path, was, now):
    """One line for a row that is new, gone or different. "" if it says the same."""
    if was is None:
        said = [short(v) for c, v in list(now.items())[1:] if v and c in ("date", "due", "company_id", "deal_id", "role", "call", "stage", "channel", "direction", "status", "amount")]
        return "%s, new%s" % (title(now), ": " + ", ".join(said) if said else "")
    if now is None:
        return "%s, REMOVED" % title(was)
    say = lambda c, v: stage_name(v) if c == "stage" and path == DEALS and v else short(v)
    fields = ["%s: %s -> %s" % (crm.words(c) if path == DEALS else c.replace("_", " "), say(c, was.get(c, "")), say(c, now.get(c, ""))) for c in {**was, **now} if was.get(c, "") != now.get(c, "")]
    return "%s. %s" % (title(now).rstrip("."), "; ".join(fields)) if fields else ""


def between(old, new):
    """([line], {ids that changed}, [documents]) between two commits, or between a commit and the files as they are if `new` is None."""
    ends = [old, new] if new else [old]
    files = [f for f in git("diff", "--name-only", "-z", *ends).split("\0") if f]
    if not new:
        files += [f for f in git("ls-files", "-z", "--others", "--exclude-standard").split("\0") if f]
    at = lambda ref, path: git("show", "%s:%s" % (ref, path)) if ref else read(path) if os.path.exists(os.path.join(ROOT, path)) else ""
    lines, ids = [], set()
    for path in all_tables():
        if path not in files or path in BY_THEMSELVES:
            continue
        was, now = rows(at(old, path)), rows(at(new, path))
        for i in {**was, **now}:
            line = told(path, was.get(i), now.get(i)) if was.get(i) != now.get(i) else ""
            if line:
                lines.append(line)
                ids.add(i)
    return lines, ids, [f for f in files if f.endswith(".md")]


def text(old, new):
    lines, ids, documents = between(old, new)
    if not lines:
        return ""
    lines.sort(key=lambda l: ", REMOVED" not in l)  # what is gone goes first, or nobody would see it
    out = ["WHAT CHANGED"] + ["- " + l for l in lines[:MOST]]
    if len(lines) > MOST:
        out.append("  and %d more rows" % (len(lines) - MOST))
    if documents:
        out.append("  and %s" % (documents[0] if len(documents) == 1 else "%d documents" % len(documents)))
    looks = [c for c in crm.check() if c["id"] in ids]
    if looks:
        out += ["LOOK AT THIS, in what you have just changed"] + ["- %s %s" % (c["id"], c["text"]) for c in looks[:LOOKS]]
    return "\n".join(out)


if __name__ == "__main__":
    if len(sys.argv) not in (1, 3):
        sys.exit(__doc__)
    try:
        said = text(*(sys.argv[1:] or ("HEAD", None)))
    except Exception as e:  # it only tells. Nothing stops because of it
        said = "What changed could not be read: %s" % e
    print(said or "No row of a table has changed.") if said or len(sys.argv) == 1 else None
