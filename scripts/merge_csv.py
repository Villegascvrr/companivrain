#!/usr/bin/env python3
"""A git merge driver that merges CSV tables row by row, using the first column as the id.

Git merges line by line. When one agent edits row I0016 and another one adds I0017 right below it, git
reports a conflict although there is nothing to decide. This driver looks at rows instead:

  only one side changed a row          keep that change
  both changed different columns       keep both changes, field by field
  both created the same id             two different rows. Theirs keeps the id, ours gets the next free one
  both created the same address        the same thing twice (crm/do-not-contact.csv). Theirs stays
  both met the same way of working     one person in two sessions (playbooks/ways-seen.csv). The first day and the last one stay
  both noted the same sent message     the same thing twice (sent.csv), if it went to the same address
  one side has a new column            merge using the union of both headers
  both changed the same cell           a real conflict: exit 1 and let someone decide

Renumbered ids are written to .git/brain-renumbered.json. renumber.py then fixes the references to them.

Registered by the session hook and by save.sh:
  git config merge.csvrows.driver "python3 scripts/merge_csv.py %O %A %B %P"
"""
import json
import os
import re
import sys

from common import dump, git, parse


def load(path):
    with open(path, encoding="utf-8", newline="") as f:
        header, rows = parse(f.read())
    table = {}
    for r in rows:
        if r[0] in table:
            raise ValueError("duplicate id %s" % r[0])
        if len(r) != len(header):
            raise ValueError("row %s has %d cells, expected %d" % (r[0], len(r), len(header)))
        table[r[0]] = dict(zip(header, r))
    return header, table


def split_id(i):
    m = re.match(r"^(.*?)(\d+)$", i)
    return (m.group(1), int(m.group(2)), len(m.group(2))) if m else (i, 0, 1)


def merge_tables(base, ours, theirs):
    """Each argument is (header, {id: row}). Returns (header, rows, renumbered, conflicts)."""
    header = list(dict.fromkeys(ours[0] + theirs[0]))
    key = ours[0][0]
    b, o, t = base[1], ours[1], theirs[1]
    top = {}
    for i in [*b, *o, *t]:
        prefix, n, _ = split_id(i)
        top[prefix] = max(top.get(prefix, 0), n)
    rows, moved, renumbered, conflicts = [], [], {}, []
    for i in list(o) + [i for i in t if i not in o]:
        rb, ro, rt = b.get(i), o.get(i), t.get(i)
        if ro == rt or rt == rb:
            pick = ro
        elif ro == rb:
            pick = rt
        elif ro and rt and {"first", "last"} <= set(header):
            pick = {**rt, "first": min(ro["first"], rt["first"]), "last": max(ro["last"], rt["last"])}
        elif rb is None and re.search(r"[@.]", i):  # an address is not a number somebody else took
            pick = rt
        elif rb is None and re.search(r"\d-\d+$", i):  # Q0012-1 is a message that went out, and not a number
            if ro.get("address") != rt.get("address"):
                conflicts.append((i, "it went to %s and to %s" % (ro.get("address"), rt.get("address"))))
            pick = rt
        elif rb is None:  # the same new id on both sides: these are two different things
            prefix, _, width = split_id(i)
            top[prefix] = top.get(prefix, 0) + 1
            new = "%s%0*d" % (prefix, width, top[prefix])
            renumbered[i] = new
            moved.append({**ro, key: new})
            pick = rt
        elif ro is None or rt is None:  # edited on one side, deleted on the other
            conflicts.append((i, "deleted on one side, edited on the other"))
            pick = ro or rt
        else:
            pick = {}
            for c in header:
                vb, vo, vt = (r.get(c, "") for r in (rb, ro, rt))
                if vo != vt and vo != vb and vt != vb:
                    conflicts.append((i, "%s: %r or %r" % (c, vo, vt)))
                pick[c] = vt if vo == vb else vo
        if pick is not None:
            rows.append(pick)
    return header, [[r.get(c, "") for c in header] for r in rows + moved], renumbered, conflicts


def main(base, ours, theirs, path=""):
    if path.endswith(".json"):
        import merge_json
        return merge_json.main(base, ours, theirs)
    try:
        tb, to, tt = load(base), load(ours), load(theirs)
    except (ValueError, UnicodeDecodeError) as e:
        print("merge_csv: %s: %s" % (path, e), file=sys.stderr)
        return 1
    if not to[0] or not tt[0] or to[0][0] != tt[0][0]:
        return 1  # not the same kind of table, do not guess
    header, rows, renumbered, conflicts = merge_tables(tb, to, tt)
    with open(ours, "w", encoding="utf-8", newline="") as f:
        f.write(dump(header, rows))
    if renumbered:
        log = os.path.join(git("rev-parse", "--absolute-git-dir").strip(), "brain-renumbered.json")
        old = json.load(open(log, encoding="utf-8")) if os.path.exists(log) else {}
        old[path] = renumbered
        with open(log, "w", encoding="utf-8", newline="\n") as f:
            json.dump(old, f)
    for i, why in conflicts:
        print("CONFLICT %s %s, %s (ours was kept in the file)" % (path, i, why), file=sys.stderr)
    return 1 if conflicts else 0


if __name__ == "__main__":
    if len(sys.argv) not in (4, 5):
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
