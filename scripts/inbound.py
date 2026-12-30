#!/usr/bin/env python3
"""Who wrote or rang first, and how long they waited for us.

  python3 scripts/inbound.py            who waits now, how long the others waited, and what came of them
  python3 scripts/inbound.py --all      every one of them, also the ones from long ago

A company counts when its first contact is theirs, it did not come from a campaign, and it could be a customer: it has a fit or a deal.
Days are working days, and the promise and who answers are in brain.json, under gtm (Settings, Go to market).
"""
import argparse
import collections
import datetime
import statistics

from common import COMPANIES, DEALS, LOG, PEOPLE, bought, closed, config, in_order, lost, records, sales, stage_text, today, won


def day(v):
    try:
        return datetime.date.fromisoformat(v)
    except ValueError:
        return None


def working(a, b):
    """Working days from one day to another. The same day is 0, and a message of Saturday starts to count on Monday."""
    n = 0
    while a < b:
        a += datetime.timedelta(days=1)
        n += a.weekday() < 5
    return n


def strangers():
    """[{company, name, day, channel, who, answered, waited, deal}], the newest first. `answered` is None while they wait."""
    threads, out = collections.defaultdict(list), []
    for i in sorted(records(LOG), key=in_order):
        if i["company_id"] and i["direction"] != "draft" and day(i["date"]):
            threads[i["company_id"]].append(i)
    people = {p["person_id"]: p["name"] for p in records(PEOPLE)}
    # What a stranger became is in the sale. A renewal comes after it and says nothing of that.
    deals = {d["company_id"]: d for d in [*sorted(records(DEALS), key=lambda d: d["opened"]), *sorted(sales(), key=lambda d: d["opened"])]}
    other = {"supplier", "partner", "authority"}
    for c in records(COMPANIES):
        rows = threads.get(c["company_id"])
        if not rows or c["type"] in other or not (c["fit"] or c["company_id"] in deals):
            continue
        # A call they made and we picked up is written as theirs. Whoever wrote it down had answered it.
        first = rows[0]
        if first["direction"] != "in":
            continue
        ours = next((r for r in rows[1:] if r["direction"] != "in"), None)
        if first["channel"] == "call":
            ours = first
        since, deal = day(first["date"]), deals.get(c["company_id"])
        out.append({"company": c["company_id"], "name": c["name"], "day": first["date"], "channel": first["channel"], "who": people.get(first["person_id"], ""),
                    "answered": ours["date"] if ours else None, "waited": working(since, day(ours["date"]) if ours else today()), "deal": deal})
    return sorted(out, key=lambda x: x["day"], reverse=True)


def became(rows):
    ended, no = bought(), lost()
    paid = sum(bool(r["deal"]) and r["deal"]["stage"] in ended for r in rows)
    gone = sum(bool(r["deal"]) and r["deal"]["stage"] in no for r in rows)
    partners = sum(bool(r["deal"]) and r["deal"]["stage"] in won() - ended for r in rows)
    return "%d bought, %d are open, %d said no, %d have no deal" % (paid, sum(bool(r["deal"]) and r["deal"]["stage"] not in closed() for r in rows), gone, sum(not r["deal"] for r in rows)) + (", %d work with us and buy nothing" % partners if partners else "")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--all", action="store_true")
    a = a.parse_args()
    rows, rule = strangers(), config()["gtm"]
    if not rows:
        print("Nobody has written or rung first, or it is not in crm/interactions.csv. When somebody does, note it with the skill take-in.")
        return
    people = {p["id"]: p["name"] for p in config()["people"]}
    who = people.get(rule["answered_by"])
    print("We answer in %d working day%s. %s" % (rule["answer_days"], "" if rule["answer_days"] == 1 else "s", "%s does it." % who if who else "NOBODY IS IN CHARGE. Choose who in Settings, Go to market."))
    waiting = [r for r in rows if not r["answered"]]
    print("\nWAITING NOW" if waiting else "\nNobody is waiting.")
    for r in sorted(waiting, key=lambda r: r["day"]):
        late = r["waited"] - rule["answer_days"]
        print("- %s (%s), %s, since %s: %d working days%s" % (r["name"], r["company"], r["who"] or "no name", r["day"], r["waited"], ", %d LATE" % late if late > 0 else ""))
    late = [r for r in rows if r["waited"] > rule["answer_days"]]
    print("\n%d wrote or rang first. The middle one waited %g working days, and %d of %d waited longer than we say." % (
        len(rows), statistics.median(r["waited"] for r in rows), len(late), len(rows)))
    print("Of them, %s." % became(rows))
    if any(r["waited"] > 10 and r["answered"] for r in rows):
        print("Where it says more than ten days, look first if the answer went out and nobody wrote it down.")
    for r in rows if a.all else [r for r in late if r["answered"]][:5]:
        print("- %s %s (%s) by %s: %s%s" % (r["day"], r["name"], r["company"], r["channel"], "answered after %d" % r["waited"] if r["answered"] else "waiting",
                                         ", now %s" % stage_text(r["deal"]["stage"]) if r["deal"] else ""))


if __name__ == "__main__":
    main()
