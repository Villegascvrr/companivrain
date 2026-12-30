#!/usr/bin/env python3
"""How each customer is and why, who can be asked for a name today, and who left.

  python3 scripts/accounts.py                 every customer, the ones that need care first
  python3 scripts/accounts.py ask             who can be asked for a name, or for their story, and who cannot yet
  python3 scripts/accounts.py left C0005 --why "Price" --on 2027-04-01       a customer who goes. The deal stays won, with the day it ended

A customer is a company with a deal that was won, where a win is somebody who pays, and has not ended. A partner who says yes is not one. The reasons come from the CRM, from crm/follow-ups.csv and from the table
"Our customers" of playbooks/growth.md, where a person writes what a count cannot see: why they bought, what went well and what is open.
"""
import argparse
import datetime
import re
import sys

import deals
from common import COMPANIES, DEALS, FOLLOW_UPS, bought, config, edit_row, need_columns, pipeline_of, plain, read, records, sales_pipeline, today, with_words
from proof import table
from validate import LEAVING, is_date

PAGE = "playbooks/growth.md"
CARE, FRESH, REST, NEAR = 30, 60, 90, 45  # days: without a word from them, a good moment that is still warm, between two asks, before the year ends. Our choice
BLANK = re.compile(r"^(none|nothing|no|-|never|not yet)?\.?$", re.I)
DAY = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")


def customers():
    """[(company, its won deals that go on)], the oldest first."""
    live = [d for d in records(DEALS) if d["stage"] in bought() and not d.get("ended")]
    ids = list(dict.fromkeys(d["company_id"] for d in sorted(live, key=lambda d: d.get("closed") or d["opened"])))
    by_id = {c["company_id"]: c for c in records(COMPANIES)}
    return [(by_id[i], [d for d in live if d["company_id"] == i]) for i in ids if i in by_id]


def noted():
    """{company: {why, good, wrong, asked, next}} from the page."""
    out = {}
    for r in table(read(PAGE), "our customers"):
        r = (r + [""] * 6)[:6]
        for i in re.findall(r"\bC\d{4}\b", r[0]):
            out[i] = dict(zip(("why", "good", "wrong", "asked", "next"), r[1:]))
    return out


def anniversary(day, now):
    """The next time that a year ends."""
    d = datetime.date.fromisoformat(day)
    for y in range(now.year, now.year + 2):
        try:
            on = d.replace(year=y)
        except ValueError:
            on = datetime.date(y, 3, 1)
        if on >= now and on > d:
            return on


def days_ago(text, now):
    found = [d for d in DAY.findall(text) if is_date(d)]
    return (now - datetime.date.fromisoformat(max(found))).days if found else None


def about(company, own, note):
    """{reasons, ask, ends} of one customer. `reasons` are what needs care, the worst first. `ask` is why not to ask them today, or None."""
    now, reasons = today(), []
    talked = deals.spoke(company["company_id"])
    last = max(talked.values(), default="")
    late = [f for f in records(FOLLOW_UPS) if f["company_id"] == company["company_id"] and f["status"] == "open" and f["due"] < now.isoformat()]
    wrong = not BLANK.match(note.get("wrong", "").strip())
    if wrong:
        reasons.append("open: %s" % note["wrong"])
    reasons += ["late since %s: %s" % (f["due"], f["what"]) for f in late]
    silent = (now - datetime.date.fromisoformat(last)).days if last else None
    if silent is None or silent > CARE:
        reasons.append("no word from them for %d days" % silent if last else "no word from them on record")
    signed = lambda d: datetime.date.fromisoformat(d.get("closed") or d["opened"])
    renewed = [signed(d) for d in own if (pipeline_of(d) or {}).get("id") != sales_pipeline()]
    # Whoever renewed in the weeks before a year ends has settled that end.
    ends = min((e for e in (anniversary(signed(d).isoformat(), now) for d in own) if e and not any(0 <= (e - r).days <= NEAR for r in renewed)), default=None)
    near = ends is not None and (ends - now).days <= NEAR
    if near:
        reasons.append("their year ends on %s" % ends)
    size = deals.people_in(company)
    if len(talked) < 2 and (size or 0) >= deals.FEW:
        reasons.append("we only know one person, in a company of %d" % size)
    good, asked = days_ago(note.get("good", ""), now), days_ago(note.get("asked", ""), now)
    ask = ("something is open" if wrong else "their year is about to end, and that talk goes first" if near else
           "nobody has written what went well" if good is None else "what went well was %d days ago" % good if good > FRESH else
           "we asked %d days ago" % asked if asked is not None and asked < REST else None)
    return {"reasons": reasons, "ask": ask, "ends": ends, "good": note.get("good", ""), "asked": note.get("asked", ""), "care": bool(wrong or late or near or silent is None or silent > CARE)}


def everybody():
    notes = noted()
    return [(c, own, about(c, own, notes.get(c["company_id"], {}))) for c, own in customers()]


def left(a):
    a.why = with_words(a.why, "why they left, in --why")
    hit = [(c, own) for c, own in customers() if a.who == c["company_id"] or plain(a.who) in plain(";".join((c["name"], c["aliases"])))]
    if len(hit) != 1:
        sys.exit("%r is not one customer of ours. Say the id." % a.who)
    on = a.on or today().isoformat()
    if not is_date(on):
        sys.exit("--on is a day, like 2027-04-01.")
    c, own = hit[0]
    need_columns(DEALS, LEAVING)
    for d in own:
        edit_row(DEALS, d["deal_id"], {"ended": on, "ended_why": a.why})
    print("%s left on %s: %s. %s stays won, because it was, and it counts as a customer who did not stay. Now the skill win-loss." % (c["name"], on, a.why, ", ".join(d["deal_id"] for d in own)))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    s.add_parser("ask")
    l = s.add_parser("left")
    l.add_argument("who")
    l.add_argument("--why", required=True)
    l.add_argument("--on", default="")
    a = a.parse_args()
    if a.what == "left":
        left(a)
        return
    rows = everybody()
    if not rows:
        print("There are no customers yet.")
        return
    if a.what == "ask":
        for c, _, x in rows:
            print("- %s (%s): %s" % (c["name"], c["company_id"], "NOT YET, " + x["ask"] if x["ask"] else "ASK. %s" % x["good"]))
        return
    money = lambda own: sum(float(d["value_eur"] or 0) for d in own)
    print("%d customers, and they have bought for %s %s." % (len(rows), "{:,.0f}".format(sum(money(own) for _, own, _ in rows)), config()["currency"]))
    for c, own, x in sorted(rows, key=lambda r: (not r[2]["care"], -money(r[1]))):
        print("- %s (%s), %.0f. %s" % (c["name"], c["company_id"], money(own), "NEEDS CARE" if x["care"] else "Well"))
        for r in x["reasons"] or ["nothing stands out"]:
            print("  %s" % r)
    missing = [c["company_id"] for c, _, _ in rows if c["company_id"] not in noted()]
    if missing:
        print("\nNot in the table of %s, so what went well and what is open there is not known: %s" % (PAGE, ", ".join(missing)))


if __name__ == "__main__":
    main()
