"""Joins two versions of brain.json by what they say and not by lines: stages, people, fields and your own tables by their id.

merge_csv.py calls it. Two people who add a table, or one who renames a stage while another adds a person, have nothing to
decide. When both changed the same thing in two ways, there is a conflict and git writes both in the file, as always.
"""
import json
import subprocess

GONE = object()


class Both(Exception):
    pass


def by_id(v):
    return isinstance(v, list) and all(isinstance(x, dict) and isinstance(x.get("id"), str) for x in v) and len({x["id"] for x in v}) == len(v)


def in_order(b, o, t):
    """The ids of both sides. Whoever changed the order wins, and what is new goes after the one that it had before."""
    first, second = (o, t) if [i for i in o if i in b] != [i for i in b if i in o] else (t, o)
    out = list(first)
    for n, i in enumerate(second):
        if i not in out:
            before = next((x for x in reversed(second[:n]) if x in out), None)
            at = out.index(before) + 1 if before else 0
            while at < len(out) and out[at] not in second and out[at] not in b:
                at += 1  # what the other one added there goes first
            out.insert(at, i)
    return out


def join(b, o, t, where=""):
    if o == t or t == b:
        return o
    if o == b:
        return t
    if isinstance(o, dict) and isinstance(t, dict):
        base = b if isinstance(b, dict) else {}
        every = {k: join(base.get(k, GONE), o.get(k, GONE), t.get(k, GONE), "%s %s" % (where, k)) for k in dict.fromkeys([*o, *t])}
        return {k: v for k, v in every.items() if v is not GONE}
    if isinstance(o, list) and isinstance(t, list):
        base = b if isinstance(b, list) else []
        if by_id(o) and by_id(t) and by_id(base):
            of = [{x["id"]: x for x in v} for v in (base, o, t)]
            every = {i: join(*(m.get(i, GONE) for m in of), "%s %s" % (where, i)) for i in in_order(*(list(m) for m in of))}
            return [v for v in every.values() if v is not GONE]
        if all(isinstance(x, (str, int, float)) for x in [*base, *o, *t]):
            return [x for x in in_order(base, o, t) if (x in o and x in t) or x not in base]
    raise Both(where.strip() or "the file")


def main(base, ours, theirs):
    from settings import write_json
    text = {}
    for name, path in (("b", base), ("o", ours), ("t", theirs)):
        with open(path, encoding="utf-8") as f:
            text[name] = f.read()
    try:
        both = join(*(json.loads(text[n]) if text[n].strip() else {} for n in "bot"))
    except (Both, ValueError) as e:
        subprocess.run(["git", "merge-file", "-L", "yours", "-L", "before", "-L", "theirs", ours, base, theirs], stderr=subprocess.DEVNULL)
        print("CONFLICT brain.json: %s was changed in two ways" % e if isinstance(e, Both) else "CONFLICT brain.json", flush=True)
        return 1
    with open(ours, "w", encoding="utf-8", newline="") as f:
        f.write(write_json(text["o"], both))
    return 0
