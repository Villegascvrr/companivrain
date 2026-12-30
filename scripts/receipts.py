#!/usr/bin/env python3
"""The receipts that somebody sent from the app and nobody has written down yet: money/inbox.csv.

  receipts.py list                                 what waits, with its file and what they said
  receipts.py done B0003 --expense E0074 --text "146 EUR, paid by you, to give back"
                                                   it is in money/expenses.csv. Two rows are --expense "E0074; E0075"
  receipts.py ask B0003 --text "Which trip was it for?"
                                                   it cannot be written yet. They see it in Money, answer, and it waits again
  receipts.py drop B0003 --text "It was there already, E0070"

The answer is read in the app by whoever sent the receipt, so it is one sentence for them.
"""
import argparse
import re
import sys

from common import EXPENSES, INBOX, config, edit_row, read, records, today

WAITING = ("new", "asked")


def rows():
    return records(INBOX) if read(INBOX) else []


def name(person):
    return next((p["name"] for p in config()["people"] if p["id"] == person), person)


def show():
    new, asked = ([r for r in rows() if r["status"] == s] for s in WAITING)
    for r in new:
        print("%s %s, from %s. %s\n  %s" % (r["receipt_id"], r["date"], name(r["by"]), r["note"] or "Nothing said", r["file"]))
        if r["answer"]:
            print("  You had asked: %s" % r["answer"])
    if asked:
        print("ASKED, AND THEY HAVE NOT ANSWERED YET")
        for r in asked:
            print("- %s, to %s: %s" % (r["receipt_id"], name(r["by"]), r["answer"]))
    if not new and not asked:
        print("No receipt is waiting.")


def close(a, status, expenses=""):
    r = next((r for r in rows() if r["receipt_id"] == a.id), None) or sys.exit("There is no receipt %s" % a.id)
    if r["status"] not in WAITING:
        sys.exit("%s is already %s. Nothing was changed." % (a.id, r["status"]))
    if not a.text.strip():
        sys.exit("Say it in one sentence. %s reads it in the app." % name(r["by"]))
    ids = re.findall(r"[^\s;,]+", expenses)
    there = {e["expense_id"]: e for e in records(EXPENSES)} if ids else {}
    for i in ids:
        if i not in there:
            sys.exit("There is no expense %s. Write its row first, with the skill expense." % i)
        if there[i]["receipt"] != "yes":
            sys.exit("%s says that its receipt is missing, and it is this one. Change that first." % i)
    edit_row(INBOX, a.id, {"status": status, "answer": " ".join(a.text.split()), "answered_by": a.by, "answered_on": today().isoformat(), "expenses": "; ".join(ids)})
    print("%s %s. %s reads it in Money, in the app." % (a.id, status, name(r["by"])))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    for cmd in ("done", "ask", "drop"):
        s = sub.add_parser(cmd)
        s.add_argument("id")
        s.add_argument("--text", required=True, help="one sentence for whoever sent it")
        s.add_argument("--by", default="agent", choices=["agent", *(x["id"] for x in config()["people"])])
        if cmd == "done":
            s.add_argument("--expense", required=True, help="the id of its row in money/expenses.csv")
    a = p.parse_args()
    if a.cmd == "list":
        show()
    else:
        close(a, {"done": "done", "ask": "asked", "drop": "dropped"}[a.cmd], a.expense if a.cmd == "done" else "")


if __name__ == "__main__":
    main()
