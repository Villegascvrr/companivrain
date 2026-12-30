#!/usr/bin/env python3
"""Old things leave the list by themselves, so that the list is still worth reading.

  python3 scripts/expire.py            what would leave today. It changes nothing
  python3 scripts/expire.py --write    it leaves. The skill sweep runs this

- A task of the house, overdue for more than 14 days, that nobody outside or in the team waits for: dropped, with the day in `source`.
- One with a company, or that somebody of the team left for its owner, is a promise. It never goes by itself: all of the old ones of
  a person become one question to them, in one row that keeps itself up to date.
- A message written more than 7 days ago that nobody sent: it stays in the log, with the day in `expired`, and is not asked about again.

No row is ever deleted, and python3 scripts/crm.py undo takes all of it back.
"""
import datetime
import sys

import crm
import undo
from common import FOLLOW_UPS, LOG, add_row, config, edited, my_turn, need_columns, records, today, write

TASK, DRAFT = 14, 7  # days. After more than these
MINE = "scripts/expire.py"
LISTED = 8


def ago(day):
    return (today() - datetime.date.fromisoformat(day)).days


def promised(f):
    """Somebody waits for it: a company, or whoever of the team left it for its owner."""
    return bool(f["company_id"]) or f["source"].startswith("from ")


def old():
    """(tasks that leave, {owner: tasks to ask about}, messages that leave)"""
    here = {p["id"] for p in config()["people"] if not p.get("left")}
    tasks = sorted((f for f in records(FOLLOW_UPS) if f["status"] == "open" and f["source"] != MINE and ago(f["due"]) > TASK), key=lambda f: f["due"])
    ask = {}
    for f in tasks:
        if promised(f):
            ask.setdefault(f["owner"], []).append(f)
    return ([f for f in tasks if not promised(f)], {who: rows for who, rows in ask.items() if who in here},
            [i for i in records(LOG) if i["direction"] == "draft" and not i.get("expired") and ago(i["date"]) > DRAFT])


def question(rows):
    said = "; ".join("%s %s (%s)" % (f["followup_id"], f["what"][:60], f["due"]) for f in rows[:LISTED])
    return "Say a new day, done or drop for %d old %s: %s%s" % (len(rows), "promise" if len(rows) == 1 else "promises", said,
                                                               "" if len(rows) <= LISTED else "; and %d more" % (len(rows) - LISTED))


def main():
    if len(sys.argv) > 1 and sys.argv[1:] != ["--write"]:
        sys.exit(__doc__)
    going, ask, unsent = old()
    asked = {f["owner"]: f for f in records(FOLLOW_UPS) if f["source"] == MINE and f["status"] == "open"}
    changed = {who: question(rows) for who, rows in ask.items() if who not in asked or asked[who]["what"] != question(rows)}
    answered = [f for who, f in asked.items() if who not in ask]
    lines = ["%s leaves the list of %s: %s (%s)" % (f["followup_id"], crm.member(f["owner"]), f["what"], f["due"]) for f in going]
    lines += ["%s, written on %s and not sent, is not asked about again" % (i["interaction_id"], i["date"]) for i in unsent]
    lines += ["One question for %s. %s" % (crm.member(who), what) for who, what in changed.items()]
    lines += ["%s is answered: nothing old is left for %s" % (f["followup_id"], crm.member(f["owner"])) for f in answered]
    if not lines:
        return print("Nothing old.")
    print("\n".join("- " + l for l in lines))
    if len(sys.argv) == 1:
        return print("Nothing is written yet. To do it: python3 scripts/expire.py --write")
    my_turn()
    before, now = undo.texts(), today().isoformat()
    if going or answered or changed:
        ids, done = {f["followup_id"] for f in going}, {f["followup_id"] for f in answered}
        texts = {asked[who]["followup_id"]: what for who, what in changed.items() if who in asked}

        def change(f):
            i = f["followup_id"]
            if i in ids:
                return {"status": "dropped", "source": "%sexpired %s" % (f["source"] + ", " if f["source"] else "", now)}
            return {"status": "done"} if i in done else {"what": texts[i], "due": now} if i in texts else None
        write(FOLLOW_UPS, edited(FOLLOW_UPS, change)[0])
        for who, what in changed.items():
            if who not in asked:
                add_row(FOLLOW_UPS, {"due": now, "owner": who, "company_id": "", "what": what, "kind": "admin", "status": "open", "source": MINE})
    if unsent:
        need_columns(LOG, ["expired"])
        ids_ = {i["interaction_id"] for i in unsent}
        write(LOG, edited(LOG, lambda i: {"expired": now} if i["interaction_id"] in ids_ else None)[0])
    number = undo.noted(before, "%d old things" % len(lines))
    print("Done. Undo: python3 scripts/crm.py undo %s" % number)


if __name__ == "__main__":
    main()
