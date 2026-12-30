"""What each command of crm.py changed in the tables, so that it can be taken back.

It is kept in the .git folder of this copy, with the last fifty changes. A row that somebody changed after that is left alone, and
it says so: taking back our change must never take back theirs.
"""
import csv
import json
import os
import time

import kept
from common import DO_NOT_CONTACT, TABLES, line, lines_of, parse, read, write

WATCHED = (*TABLES, DO_NOT_CONTACT)
KEEP = 50


def texts(more=()):
    out = {}
    for path in dict.fromkeys((*WATCHED, *more)):
        try:
            out[path] = read(path)
        except OSError:
            pass
    return out


def rows(text):
    header, cells = parse(text)
    return {r[0]: dict(zip(header, r)) for r in cells}


def journal():
    try:
        with open(os.path.join(kept.folder(), "brain-undo.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, TypeError):
        return []


def keep(entries):
    try:
        with open(os.path.join(kept.folder(), "brain-undo.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump(entries[-KEEP:], f, ensure_ascii=False)
    except (OSError, TypeError):
        pass


def noted(before, what):
    """Write down what changed since `before`. Returns its number, or None if nothing did."""
    changes = []
    for path, now in texts(before).items():
        if now == before.get(path):
            continue
        old, new = rows(before.get(path, "")), rows(now)
        changes += [[path, k, old.get(k), v] for k, v in new.items() if {c: x for c, x in v.items() if x} != {c: x for c, x in (old.get(k) or {}).items() if x}]
        changes += [[path, k, v, None] for k, v in old.items() if k not in new]
    if not changes:
        return None
    entries = journal()
    number = (entries[-1]["n"] if entries else 0) + 1
    keep([*entries, {"n": number, "at": time.time(), "what": what, "rows": changes}])
    return number


def without(path, key):
    """The text of a table without one row. The rest keeps its bytes."""
    lines = lines_of(read(path))
    reader, start, out = csv.reader(lines), 0, []
    for cells in reader:
        raw, start = "".join(lines[start:reader.line_num]), reader.line_num
        if not cells or cells[0] != key:
            out.append(raw)
    return "".join(out)


def put_back(path, row):
    """A row that went away, in its place, with the id it had."""
    lines, header = [], None
    reader = csv.reader(lines_of(read(path)))
    source, start, placed = lines_of(read(path)), 0, False
    for cells in reader:
        raw, start = "".join(source[start:reader.line_num]), reader.line_num
        if header and not placed and cells and cells[0] > next(iter(row.values())):
            lines.append(line([row.get(c, "") for c in header]))
            placed = True
        header = header or cells
        lines.append(raw if raw.endswith("\n") else raw + "\n")
    return "".join(lines) + ("" if placed else line([row.get(c, "") for c in header]))


def back(number=None):
    """Take back one change, the last one if no number is given. Returns what it did, in one line."""
    from common import edit_row
    entries = journal()
    one = next((e for e in reversed(entries) if number in (None, e["n"])), None)
    if not one:
        raise SystemExit("There is no change %s here to take back. A change made in another copy is taken back there, or by saying what the row should be." % (number or ""))
    now, blocked = {p: rows(t) for p, t in texts([r[0] for r in one["rows"]]).items()}, []
    for path, key, _, after in one["rows"]:
        row = now.get(path, {}).get(key)
        if after is None:  # it went away, so it must still be away
            blocked += [key] if row else []
        elif row is None or any(row.get(c, "") != v for c, v in after.items()):
            blocked.append(key)
    if blocked:
        raise SystemExit("NOTHING TAKEN BACK. %s changed after that. Look at it and say what it should be." % ", ".join(blocked))
    for path, key, before, after in reversed(one["rows"]):
        if after is None:
            write(path, put_back(path, before))
        elif before is None:
            write(path, without(path, key))
        else:
            edit_row(path, key, {c: before.get(c, "") for c in after})
    keep([e for e in entries if e is not one])
    return "Taken back: %s" % one["what"]
