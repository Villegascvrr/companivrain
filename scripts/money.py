#!/usr/bin/env python3
"""What was spent, what renews soon and which receipts are missing, from money/expenses.csv and money/subscriptions.csv.

  python3 scripts/money.py                 everything
  python3 scripts/money.py --days 60       renewals further ahead
"""
import argparse
import collections

from common import config, days_from_now, records

EXPENSES, SUBSCRIPTIONS = "money/expenses.csv", "money/subscriptions.csv"


def by_month():
    """{month: {category: total}}, in the currency of brain.json."""
    out = collections.defaultdict(lambda: collections.defaultdict(float))
    for e in records(EXPENSES):
        out[e["date"][:7]][e["category"]] += float(e["amount_eur"] or 0)
    return out


def renewals(days):
    last = days_from_now(days).isoformat()
    return sorted((s for s in records(SUBSCRIPTIONS) if s["status"] == "active" and s["next_date"] <= last),
                  key=lambda s: s["next_date"])


def owed():
    """{person: total} that the company still has to give back."""
    out = collections.defaultdict(float)
    for e in records(EXPENSES):
        if e["refund"] == "pending":
            out[e["paid_by"]] += float(e["amount_eur"] or 0)
    return out


def text(days=30):
    unit, out = config()["currency"], ["BY MONTH (%s)" % config()["currency"]]
    for month, cats in sorted(by_month().items()):
        parts = ", ".join("%s %.0f" % (c, v) for c, v in sorted(cats.items(), key=lambda x: -x[1]))
        out.append("- %s  %8.0f   %s" % (month, sum(cats.values()), parts))
    out.append("\nRENEWS IN %d DAYS" % days)
    out += ["- %s %s, %s %s a %s, %s. %s" % (s["next_date"], s["name"], s["amount"], s["currency"], s["every"], s["owner"],
                                            s["notes"]) for s in renewals(days)] or ["Nothing."]
    out.append("\nTO GIVE BACK")
    out += ["- %s %.2f %s" % (who, v, unit) for who, v in sorted(owed().items())] or ["Nothing."]
    out.append("\nWITHOUT A RECEIPT")
    out += ["- %s %s %s, %s %s, paid by %s" % (e["expense_id"], e["date"], e["what"], e["amount"], e["currency"], e["paid_by"])
            for e in records(EXPENSES) if e["receipt"] == "missing"] or ["Nothing."]
    return "\n".join(out)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--days", type=int, default=30)
    print(text(a.parse_args().days))
