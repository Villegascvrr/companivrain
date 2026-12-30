#!/usr/bin/env python3
"""What an agent proposes, and what a person said to it: crm/proposals.csv.

  proposals.py add "Say the price in the first message" --why "Four of nine asked for it first" --file playbooks/outreach.md
                                 a change in how we work. It waits in Learnings, in the app, for a yes or a no
  proposals.py list              what waits, what has a yes and nobody has done yet, and every no with its reason
  proposals.py yes L0003 --by ana [--note "Only in France"]
  proposals.py no L0003 --by ana --why "We tried it in January and nobody answered"
  proposals.py done L0003        the change is made

`add` refuses what a person has already said no to, and says why they did. If something is different now, --again says what.
The app also writes here the answers to what does not add up in the tables, and `crm.py check` does not ask those twice.
"""
import argparse
import os
import re
import sys

from common import DEALS, LOG, PROPOSALS, ROOT, add_row, config, edit_row, need_columns, plain, read, records, today, write

COLUMNS = "proposal_id,date,action,decision,by,note"
CHANGE = ("title", "why", "file", "answered")  # what a change in how we work adds
RENEWS = ("quiet", "move", "late", "no date", "missing", "no contact", "fact", "fit")  # a new contact with them makes the question a new one


def key(kind, row_id):
    return "%s-%s" % (re.sub(r"\s", "-", kind), row_id)


def rows():
    return records(PROPOSALS) if read(PROPOSALS) else []


def said_no(checks):
    """The ones of `crm.py check` that a person said no to: {position: the row with their reason}.

    A no stands until something new happens: a contact with that company after it, or a next step with a later day.
    web/src/lib/docs/learnings.ts does the same, and a test compares both.
    """
    answers = {r["action"]: r for r in rows()}
    if not answers:
        return {}
    last, next_date, out = {}, {d["deal_id"]: d["next_date"] for d in records(DEALS)}, {}
    for i in records(LOG):
        if i["direction"] != "draft":
            last[i["company_id"]] = max(i["date"], last.get(i["company_id"], ""))
    for n, c in enumerate(checks):
        r = answers.get(key(c["kind"], c["id"]))
        if not r or r["decision"] != "rejected":
            continue
        new = c["kind"] in RENEWS and last.get(c["company_id"], "") > r["date"] or c["kind"] == "late" and next_date.get(c["id"], "") > r["date"]
        if not new:
            out[n] = r
    return out


def who(person):
    return next((p["name"] for p in config()["people"] if p["id"] == person), person or "Somebody")


def reason(r):
    return "%s said no on %s%s" % (who(r["by"]), r.get("answered") or r["date"], ': "%s"' % r["note"] if r["note"] else ", without a reason")


SMALL = set("the and for that this with from before after every each all our their you your not have has when one".split())


def words(text):
    return {w for w in re.findall(r"[^\W_]+", plain(text)) if len(w) > 2 and w not in SMALL}


def alike(title, r):
    a, b = words(title), words(r.get("title", ""))
    return bool(a and b) and len(a & b) >= 0.6 * min(len(a), len(b))


def add(a):
    for r in reversed(rows()):
        if r["action"] != "change" or not alike(a.title, r):
            continue
        if r["decision"] == "proposed":
            sys.exit("NOT ADDED. %s says the same and is waiting for an answer: %s" % (r["proposal_id"], r["title"]))
        if r["decision"] == "rejected" and not a.again:
            sys.exit('NOT ADDED. "%s" (%s) was proposed before, and %s.\nPropose it again only if something is different, and say what: --again "..."' % (r["title"], r["proposal_id"], reason(r)))
    if a.file and not os.path.exists(os.path.join(ROOT, a.file)):
        sys.exit("NOT ADDED. There is no file %s" % a.file)
    if not read(PROPOSALS):
        write(PROPOSALS, COLUMNS + "\n")
    need_columns(PROPOSALS, CHANGE)
    flat = lambda t: " ".join(t.split())
    new = add_row(PROPOSALS, {"date": today().isoformat(), "action": "change", "decision": "proposed", "title": flat(a.title),
                              "why": flat(a.why + (" What is different now: " + a.again if a.again else "")), "file": a.file or ""})
    print("%s waits for a yes or a no, in Learnings. Do not make the change before." % new)


def answer(a, decision, note):
    r = next((r for r in rows() if r["proposal_id"] == a.id), None) or sys.exit("There is no proposal %s" % a.id)
    if a.by not in {p["id"] for p in config()["people"]}:
        sys.exit("Only a person can answer, and nobody has the id %r. They are: %s" % (a.by, ", ".join(p["id"] for p in config()["people"])))
    if r["decision"] != "proposed":
        sys.exit("%s already has an answer: %s" % (a.id, r["decision"]))
    need_columns(PROPOSALS, CHANGE)
    edit_row(PROPOSALS, a.id, {"decision": decision, "by": a.by, "note": " ".join((note or "").split()), "answered": today().isoformat()})
    print("%s %s. %s" % (a.id, decision, "Make the change, and then: proposals.py done %s" % a.id if decision == "approved" else "Nobody proposes it again without something new."))


def show():
    changes = [r for r in rows() if r["action"] == "change"]
    where = lambda r: ", in %s" % r["file"] if r.get("file") else ""
    parts = (
        ("WAITING FOR A YES OR A NO", "proposed", lambda r: "%s%s. %s" % (r["title"], where(r), r["why"])),
        ("APPROVED, AND NOBODY HAS DONE IT YET", "approved", lambda r: "%s%s. %s%s" % (r["title"], where(r), r["why"], " %s added: %s" % (who(r["by"]), r["note"]) if r["note"] else "")),
        ("A PERSON SAID NO. Do not propose it again", "rejected", lambda r: "%s. %s" % (r["title"], reason(r))),
    )
    for title, state, text in parts:
        found = [r for r in changes if r["decision"] == state]
        if found:
            print("%s\n%s\n" % (title, "\n".join("- %s %s" % (r["proposal_id"], text(r)) for r in found)))
    if not any(r["decision"] in ("proposed", "approved", "rejected") for r in changes):
        print("No change is waiting, and nobody has said no to any.")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("add")
    s.add_argument("title")
    s.add_argument("--why", required=True, help="the evidence, with its number")
    s.add_argument("--file", help="the file that would change")
    s.add_argument("--again", help="what is different since a person said no")
    sub.add_parser("list")
    for name in ("yes", "no", "done"):
        s = sub.add_parser(name)
        s.add_argument("id")
        if name != "done":
            s.add_argument("--by", required=True)
            s.add_argument("--note" if name == "yes" else "--why", default="")
    a = p.parse_args()
    if a.cmd == "add":
        add(a)
    elif a.cmd == "list":
        show()
    elif a.cmd == "yes":
        answer(a, "approved", a.note)
    elif a.cmd == "no":
        answer(a, "rejected", a.why)
    else:
        r = next((r for r in rows() if r["proposal_id"] == a.id), None) or sys.exit("There is no proposal %s" % a.id)
        if r["action"] != "change" or r["decision"] != "approved":
            sys.exit("%s has no yes from a person, so it is not done" % a.id)
        edit_row(PROPOSALS, a.id, {"decision": "done"})
        print("%s done" % a.id)


if __name__ == "__main__":
    main()
