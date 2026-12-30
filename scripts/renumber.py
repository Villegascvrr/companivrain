#!/usr/bin/env python3
"""After a merge, put right what each side could not know about the other: ids that both used, and stages that are gone.

If our C0004 became C0005, the interactions and notes that came from our side still say C0004, which now
belongs to somebody else. Only rows and lines written by our side are changed: in the other side's work,
C0004 is right.
"""
import json
import os
import re
import sys

from common import DEALS, SEEN, all_tables, config, dump, edit_row, git, in_pipeline, moved_to, parse, read, records, stage_name, write


def table(commit, path):
    header, rows = parse(git("show", "%s:%s" % (commit, path)))
    return {r[0]: r for r in rows}


def move_on():
    """Somebody removed a stage while somebody else put a deal in it. The deal goes where the others went."""
    for d in records(DEALS):
        to = moved_to(d["stage"])
        if to:
            # with one pipeline left nobody writes it, but this deal still says the one that went
            of = next(s["pipeline"] for s in config()["stages"] if s["id"] == to)
            edit_row(DEALS, d["deal_id"], {"stage": to, **({"pipeline": of} if d.get("pipeline") and json.loads(read("brain.json")).get("pipelines") else in_pipeline(to, d))})
            print("%s was in %s, which is not a stage any more. It is in %s now" % (d["deal_id"], stage_name(d["stage"]), stage_name(to)))


def main():
    move_on()
    gitdir = git("rev-parse", "--absolute-git-dir").strip()
    log = os.path.join(gitdir, "brain-renumbered.json")
    if not os.path.exists(log):
        return 0
    if os.path.exists(os.path.join(gitdir, "MERGE_HEAD")):
        print("renumber: finish the merge first")
        return 1
    with open(log, encoding="utf-8") as f:
        by_table = json.load(f)
    parents = git("rev-list", "--parents", "-n", "1", "HEAD").split()[1:]
    if len(parents) != 2:
        print("renumber: HEAD is not the merge that renumbered these ids, nothing changed")
        return 1
    ours, base = parents[0], git("merge-base", *parents).strip()
    ids = {old: new for m in by_table.values() for old, new in m.items()}
    pattern = re.compile(r"\b(%s)\b" % "|".join(map(re.escape, ids)))
    fix = lambda text: pattern.sub(lambda m: ids[m.group(1)], text)

    for path in all_tables():
        mine, before = table(ours, path), table(base, path)
        touched = {i for i, r in mine.items() if before.get(i) != r}
        here = by_table.get(path, {})
        touched = (touched - set(here)) | set(here.values())
        header, rows = parse(read(path))
        first = fix if path.endswith("/sent.csv") or path == SEEN else str  # Q0012-1 belongs to Q0012, and W0004@ana to W0004
        fixed = [[first(r[0])] + [fix(c) for c in r[1:]] if r[0] in touched else r for r in rows]
        if fixed != rows:
            write(path, dump(header, fixed))

    added = {}
    # One file at a time, with its name as it is. In a whole diff git writes the names with accents, spaces or quotes in another way.
    for path in filter(None, git("diff", "--name-only", "-z", "--diff-filter=d", base, ours, "--", "*.md").split("\0")):
        changes = git("diff", "--unified=0", base, ours, "--", ":(literal)" + path).split("\n@@ ", 1)[1:]
        added[path] = {l[1:] for c in changes for l in c.split("\n") if l.startswith("+")}
    for path, lines in added.items():
        text = read(path)
        new = "\n".join(fix(l) if l in lines else l for l in text.split("\n"))
        if new != text:
            write(path, new)
    os.remove(log)
    print("Two sessions created the same id. Renumbered ours: " + ", ".join("%s -> %s" % p for p in ids.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
