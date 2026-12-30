#!/usr/bin/env python3
"""A git merge driver for documents, so that two people can write in the same one.

Git stops when two people touch the same place, and almost always there is nothing to decide:

  the header                           each line apart. `source` keeps both, `updated` the newest
  both added something in one place     both stay, first what was already in main
  they changed lines that are next to each other     both changes stay
  both changed the same line           a real contradiction: it is marked, exit 1, and a person decides

Registered with merge_csv.py, by scripts/common.py: git config merge.documents.driver "python3 scripts/merge_md.py %O %A %B %P"
"""
import difflib
import os
import re
import subprocess
import sys
import tempfile

HEADER = re.compile(r"---\n(.*?\n)---\n", re.S)
FIELD = re.compile(r"([\w-]+):[ \t]*(.*)$")
CLASH = re.compile(r"^<<<<<<< [^\n]*\n(.*?)^\|\|\|\|\|\|\| [^\n]*\n(.*?)^=======\n(.*?)^>>>>>>> [^\n]*\n", re.S | re.M)


def split(text):
    """({field: value} or None, body)"""
    m = HEADER.match(text)
    lines = [FIELD.match(l) for l in m[1].splitlines()] if m else []
    if not m or not all(lines) or len({l[1] for l in lines}) < len(lines):
        return None, text
    return {l[1]: l[2] for l in lines}, text[m.end():]


def sources(ours, theirs):
    """Both lists in one, without saying anything twice."""
    out = []
    for part in re.split(r"[,;]\s+", theirs) + re.split(r"[,;]\s+", ours):
        if part and part.lower() not in [o.lower() for o in out]:
            out.append(part)
    return ", ".join(out)


def headers(base, ours, theirs):
    """The header with both changes, or None if two people said two different things."""
    out = {}
    for k in [*theirs, *(k for k in ours if k not in theirs)]:
        b, o, t = base.get(k), ours.get(k), theirs.get(k)
        if o == t or o == b:
            v = t
        elif t == b:
            v = o
        elif None in (o, t):
            return None
        elif k in ("source", "sent"):
            v = sources(o, t)
        elif k == "updated":
            v = max(o, t)
        else:
            return None
        if v is not None:
            out[k] = v
    return out


def join(ours, base, theirs):
    """What stays of a place that both touched, or None if a person has to decide."""
    if ours.strip() == theirs.strip() or ours.strip() and ours.strip() in theirs:
        return theirs
    if not base.strip():
        gap = "" if theirs.endswith("\n\n") or not re.match(r"#|\n", ours) else "\n"
        return theirs + gap + ours.lstrip("\n") if theirs.strip() else ours
    lines = base.splitlines(True)
    edits = [[(a, b, side.splitlines(True)[c:d]) for op, a, b, c, d in difflib.SequenceMatcher(None, lines, side.splitlines(True), autojunk=False).get_opcodes() if op != "equal"]
             for side in (theirs, ours)]
    for a, b, new in edits[0]:
        for c, d, other in edits[1]:
            if a < d and c < b or (a == b or c == d) and (a == c and b == d and new != other or a < c < b or c < a < d):
                return None
    out, at = [], 0
    for a, b, new in sorted(edits[0] + [e for e in edits[1] if e not in edits[0]], key=lambda e: (e[0], e[1])):
        out += [*lines[at:a], *new]
        at = max(at, b)
    return "".join(out + lines[at:])


def merge(base, ours, theirs):
    """(the document, whether it is finished)"""
    (hb, bb), (ho, bo), (ht, bt) = split(base), split(ours), split(theirs)
    head = headers(hb or {}, ho, ht) if ho is not None and ht is not None else None
    if head is None:
        bb, bo, bt = base, ours, theirs
    with tempfile.TemporaryDirectory() as folder:
        paths = []
        for name, text in (("ours", bo), ("base", bb), ("theirs", bt)):
            paths.append(os.path.join(folder, name))
            with open(paths[-1], "w", encoding="utf-8", newline="") as f:
                f.write(text if not text or text.endswith("\n") else text + "\n")
        r = subprocess.run(["git", "merge-file", "-p", "--diff3", "-L", "yours", "-L", "before", "-L", "theirs", *paths], capture_output=True)
    if r.returncode < 0 or r.returncode > 127:
        return ours, False
    left = []

    def one(m):
        done = join(m[1], m[2], m[3])
        if done is None:
            left.append(m)
            return m[0]
        return done

    body = CLASH.sub(one, r.stdout.decode("utf-8"))
    if head is not None:
        body = "---\n%s---\n%s" % ("".join("%s: %s\n" % kv for kv in head.items()), body)
    return body, not left


if __name__ == "__main__":
    texts = []
    for path in sys.argv[1:4]:
        with open(path, encoding="utf-8", newline="") as f:
            texts.append(f.read())
    text, finished = merge(*texts)
    with open(sys.argv[2], "w", encoding="utf-8", newline="") as f:
        f.write(text)
    sys.exit(0 if finished else 1)
