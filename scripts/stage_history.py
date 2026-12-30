#!/usr/bin/env python3
"""Write down each time that a deal changed stage: crm/stage-history.csv. Nobody has to remember it.

  python3 scripts/stage_history.py          save.sh runs it before each save, whoever moved the deal and however they did it

The app adds the same rows when somebody moves a deal there. With them, Numbers says how long a deal usually stays in each stage.
"""
import os

from common import DEALS, ROOT, STAGE_HISTORY, add_row, config, git, my_turn, parse, read, records, speaker, today, write

HEADER = "move_id,date,deal_id,from,to,by\n"


def at(ref, path):
    header, rows = parse(git("show", "%s:%s" % (ref, path)))
    return [dict(zip(header, cells)) for cells in rows]


def new_ones():
    """[(deal, from, to)] that moved here since what is shared, and are not written. A deal that is new did not come from
    another stage, and one whose stage was removed in Settings did not move."""
    if not read(DEALS):
        return []
    shared = git("merge-base", "origin/main", "HEAD").strip() or "HEAD"
    was = {d["deal_id"]: d.get("stage", "") for d in at(shared, DEALS)}
    deals = [d for d in records(DEALS) if d["deal_id"] in was]
    if os.path.exists(os.path.join(ROOT, STAGE_HISTORY)):
        known = {m["move_id"] for m in at(shared, STAGE_HISTORY)}
        was.update((m["deal_id"], m["to"]) for m in records(STAGE_HISTORY) if m["move_id"] not in known)
    stages = {s["id"] for s in config()["stages"]}
    return [(d["deal_id"], was[d["deal_id"]], d["stage"]) for d in deals if d["stage"] != was[d["deal_id"]] and was[d["deal_id"]] in stages]


def main():
    found = new_ones()
    if not found:
        return
    my_turn()
    if not read(STAGE_HISTORY):
        write(STAGE_HISTORY, HEADER)
    me = speaker()
    for deal, old, new in found:
        add_row(STAGE_HISTORY, {"date": today().isoformat(), "deal_id": deal, "from": old, "to": new, "by": me["id"] if me else ""})


if __name__ == "__main__":
    main()
