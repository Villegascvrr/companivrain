#!/usr/bin/env python3
"""The fairs and evenings where our customers are, from crm/events.csv: what is coming, what is not settled, and what each one brought.

  python3 scripts/events.py                what is coming, who goes, and what they already have that day
  python3 scripts/events.py check          dates nobody has checked, decisions that are late, trips without a goal. Exit 1 if there are any
  python3 scripts/events.py result X0001   what it cost, who we met, how long we took to write, and what became of them

A cost belongs to an event when its text has the words of `match` or its id. A company, when its `source` has them.
"""
import argparse
import datetime
import sys

from common import COMPANIES, DEALS, EVENTS, EXPENSES, FOLLOW_UPS, LOG, config, records, today
from sources import became, matches, said

SOON, CHECKED = 30, 45  # with less than 30 days to go, a date checked more than 45 days ago is checked again


def day(v):
    try:
        return datetime.date.fromisoformat(v)
    except ValueError:
        return None


def last(e):
    return day(e["ends"]) or day(e["starts"])


def coming():
    rows = [e for e in records(EVENTS) if e["status"] in ("idea", "going") and (not last(e) or last(e) >= today())]
    return sorted(rows, key=lambda e: e["starts"] or "9999")


def clashes(e):
    """What the ones who go already have on those days: other events, and follow-ups of other places."""
    start, end, out = day(e["starts"]), last(e), []
    for who in filter(None, e["going"].split(";")):
        for o in records(EVENTS):
            if o["event_id"] != e["event_id"] and o["status"] == "going" and who in o["going"].split(";") and day(o["starts"]) and day(o["starts"]) <= end and last(o) >= start:
                out.append("%s is also going to %s" % (who, o["name"]))
        for f in records(FOLLOW_UPS):
            if f["owner"] == who and f["status"] == "open" and day(f["due"]) and start <= day(f["due"]) <= end and not matches(e["match"], f["what"]):
                out.append("%s has %s that day: %s" % (who, f["followup_id"], f["what"]))
    return out


def faults():
    out, now = [], today()
    for e in records(EVENTS):
        say = lambda what: out.append("- %s %s: %s" % (e["event_id"], e["name"], what))
        start, checked = day(e["starts"]), day(e["checked"])
        if e["status"] == "idea" and e["decide_by"] and day(e["decide_by"]) and day(e["decide_by"]) <= now:
            say("somebody had to decide by %s" % e["decide_by"])
        if e["status"] == "idea" and start and start <= now:
            say("it has passed and it is still an idea. Mark it skipped, with why")
        if e["status"] == "going":
            if not start:
                say("we are going, and there is no day")
            elif last(e) < now:
                say("it has passed. Is it done? What did it bring?")
            elif not checked:
                say("nobody has checked the day on their own page")
            elif (start - now).days <= SOON and (now - checked).days > CHECKED:
                say("the day was checked on %s. Look at their page again before you pay for anything else" % e["checked"])
            for need in ("goal", "going"):
                if not e[need]:
                    say("no %s" % ("goal" if need == "goal" else "names of who goes"))
        for who in filter(None, e["going"].split(";")):
            if who not in {p["id"] for p in config()["people"]}:
                say("%s is not in brain.json" % who)
    return out


def costs(e):
    """(what is surely of this event, what could be: trips and stands paid around those days that name no other place)."""
    mine = lambda x: e["event_id"] in x["notes"] or matches(e["match"], "%s %s %s" % (x["what"], x["supplier"], x["notes"]))
    sure = [x for x in records(EXPENSES) if mine(x)]
    others = [o for o in records(EVENTS) if o["event_id"] != e["event_id"]]
    near = lambda x: day(e["starts"]) and day(x["date"]) and -14 <= (day(x["date"]) - day(e["starts"])).days <= 7
    maybe = [x for x in records(EXPENSES) if x not in sure and near(x) and x["category"] in ("events", "travel")
             and not any(o["event_id"] in x["notes"] or matches(o["match"], "%s %s" % (x["what"], x["notes"])) for o in others)]
    return sure, maybe


def result(e):
    money = config()["currency"]
    start, end = day(e["starts"]), last(e)
    if not start:
        sys.exit("%s has no day." % e["name"])
    sure, maybe = costs(e)
    paid = sum(float(x["amount_eur"] or 0) for x in sure)
    out = ["%s, %s" % (e["name"], e["starts"]), "It cost %.0f %s: %s" % (paid, money, ", ".join("%s %.0f (%s)" % (x["what"], float(x["amount_eur"] or 0), x["expense_id"]) for x in sure) or "nothing written")]
    if maybe:
        out.append("Perhaps also: %s. If it was for this, write %s in its notes" % (", ".join("%s %s" % (x["expense_id"], x["what"]) for x in maybe), e["event_id"]))
    days = lambda i: (day(i["date"]) - end).days
    log = records(LOG)
    met = [i for i in log if i["channel"] in ("event", "meeting") and start <= day(i["date"]) <= end]
    ids = {i["company_id"] for i in met}
    companies = [c for c in records(COMPANIES) if c["company_id"] in ids or matches(e["match"], c["source"])]
    out.append("We spoke with %d and it brought %s." % (len(ids), said(became(companies))))
    late, never = [], []
    for c in companies:
        wrote = min((days(i) for i in log if i["company_id"] == c["company_id"] and i["direction"] in ("out", "both") and days(i) > 0), default=None)
        if wrote is None:
            never.append(c["name"])
        elif wrote > 2:
            late.append("%s after %d days" % (c["name"], wrote))
    out.append("By the log, written to within two days: %d of %d.%s%s" % (len(companies) - len(late) - len(never), len(companies),
                                                              " Late: %s." % ", ".join(late) if late else "", " Never: %s." % ", ".join(never) if never else ""))
    b = became(companies)
    if paid and companies:
        out.append("%.0f %s for each company, and %s" % (paid / len(companies), money, "%.0f for each one that bought." % (paid / b["won"]) if b["won"] else "nobody has bought yet."))
    return out


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    s.add_parser("check")
    s.add_parser("result").add_argument("event")
    a = a.parse_args()
    if a.what == "check":
        out = faults()
        print("\n".join(out) or "Nothing to settle.")
        sys.exit(1 if out else 0)
    if a.what == "result":
        e = next((x for x in records(EVENTS) if x["event_id"] == a.event), None) or sys.exit("There is no event %s." % a.event)
        print("\n".join(result(e)))
        return
    for e in coming():
        start = day(e["starts"])
        print("- %s %s, %s. %s%s" % (e["event_id"], e["name"], e["place"], "%s, in %d days" % (e["starts"], (start - today()).days) if start else "No day yet",
                                     ". Goes: %s" % e["going"].replace(";", ", ") if e["going"] else ". To decide by %s" % e["decide_by"] if e["decide_by"] else ""))
        if e["goal"]:
            print("  For: %s" % e["goal"])
        for c in clashes(e) if start else ():
            print("  %s" % c)
        there = {f["company_id"] for f in records(FOLLOW_UPS) if matches(e["match"], f["what"]) and f["status"] == "open"} | {d["company_id"] for d in records(DEALS) if matches(e["match"], d["next_step"])}
        if there - {""}:
            print("  We expect to see: %s" % ", ".join(c["name"] for c in records(COMPANIES) if c["company_id"] in there))
    if not coming():
        print("Nothing is coming. The skill event looks for where your customers go.")


if __name__ == "__main__":
    main()
