#!/usr/bin/env python3
"""What works and what does not, counted from the CRM, with how much each figure can be trusted.

  python3 scripts/works.py                    who goes on after the first contact, by channel, country, type, place where we found them, tier, segment and what had just happened to them
  python3 scripts/works.py --count answered   the same with another question: answered, moved (past the first stage) or won
  python3 scripts/works.py stalls             where deals stop, and for how long
  python3 scripts/works.py changes            the changes proposed in playbooks/changes.md: what holds, what a person answered, what to take out
  python3 scripts/works.py compare "moved channel=event"      one group against all the others

It counts companies and not messages, only the ones first contacted 14 days ago or more, and with campaigns apart (campaign.py counts those).
`answered` is the one the app shows in Numbers, and a test compares them. In a CRM it is always high, because whoever never answered was
often never written down. `moved` and `won` count only the companies that have a deal.
"""
import argparse
import collections
import datetime
import math
import re
import statistics
import sys

import market
from common import COMPANIES, DEALS, LOG, PROPOSALS, SOURCES, bought, closed, config, first_stage, in_order, read, records, selling, today, where
from proof import table
from sources import matches

CHANGES = "playbooks/changes.md"
ENOUGH, MATURE_DAYS = 20, 14  # the same as in web/src/lib/gtm/metrics.ts
CAMPAIGN = re.compile(r"^Message \d+ of \S+, Q\d+\.$")
BY = ("channel", "country", "type", "source", "tier", "segment", "signal")
COUNT = ("answered", "moved", "won")
Z = 1.959964


def interval(k, n):
    """Wilson, 95%. With few cases it is wide, and that is the message."""
    p, d = k / n, 1 + Z * Z / n
    middle, half = (p + Z * Z / (2 * n)) / d, Z * math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n)) / d
    return max(0, middle - half), min(1, middle + half)


def difference(a, b):
    """The range of the difference between two rates (Newcombe, from the two Wilson ranges). If it has the zero inside, there may be none."""
    (k1, n1), (k2, n2) = a, b
    p1, p2, (l1, u1), (l2, u2) = k1 / n1, k2 / n2, interval(*a), interval(*b)
    return p1 - p2 - math.sqrt((p1 - l1) ** 2 + (u2 - p2) ** 2), p1 - p2 + math.sqrt((u1 - p1) ** 2 + (p2 - l2) ** 2)


def day(v):
    try:
        return datetime.date.fromisoformat(v)
    except ValueError:
        return None


def contacted():
    """One row for each company that we wrote to or met: {company_id, channel, country, type, source, answered, won}. Like contactedOf in the app."""
    threads, out = collections.defaultdict(list), []
    for i in sorted(records(LOG), key=in_order):
        if i["company_id"] and i["direction"] != "draft" and day(i["date"]):
            threads[i["company_id"]].append(i)
    companies, places = {c["company_id"]: c for c in records(COMPANIES)}, records(SOURCES)
    ends, over, ours = bought(), closed(), selling()
    later = ours - {first_stage(p["id"]) for p in config()["pipelines"]}
    deals = collections.defaultdict(list)
    for d in records(DEALS):
        if d["stage"] in ours:  # a partner that says yes is not a customer that says yes
            deals[d["company_id"]].append(d)
    known = market.World()
    main = next((d["id"] for d in known.market["divisions"] if d.get("main")), "")
    lasts = {s["id"]: s.get("days") or 30 for s in known.market["signals"]}

    def heard(c, first):
        """What had just happened to them when we wrote for the first time."""
        before = [r for r in known.facts.of.get((c, "signal"), ()) if r["value"] in lasts and day(r["date"]) and 0 <= (day(first) - day(r["date"])).days <= lasts[r["value"]]]
        return max(before, key=lambda r: r["date"])["value"] if before else "none"

    far = lambda d: d["stage"] in ends or (d.get("lost_from") or d["stage"]) in later and (d["stage"] not in over or bool(d.get("lost_from")))
    for c, rows in threads.items():
        first = next((r for r in rows if r["direction"] != "in"), None)
        if not first or CAMPAIGN.match(rows[0]["summary"]) or (today() - day(first["date"])).days < MATURE_DAYS:
            continue
        who = companies.get(c, {})
        found = next((p["name"] for p in places if p["match"] and matches(p["match"], who.get("source", ""))), "")
        out.append({"company_id": c, "channel": rows[0]["channel"], "country": who.get("country", ""), "type": who.get("type", ""), "source": found, "tier": known.tier(who) if who else "",
                    "segment": next(iter(known.placed(who).get(main, ([], []))[0]), "") if who else "", "signal": heard(c, first["date"]), "deal": bool(deals[c]),
                    "answered": any(r["direction"] == "both" for r in rows) or any(r["direction"] == "in" for r in rows),
                    "moved": any(map(far, deals[c])), "won": any(d["stage"] in ends for d in deals[c])})
    return out


def split(rows, by, what="answered"):
    out = collections.defaultdict(list)
    for r in counted(rows, what):
        out[r[by] or "no data"].append(r)
    return {k: (sum(r[what] for r in v), len(v)) for k, v in sorted(out.items(), key=lambda x: (-len(x[1]), x[0]))}


def counted(rows, what):
    return rows if what == "answered" else [r for r in rows if r["deal"]]


def shown(k, n, say=True):
    low, high = interval(k, n)
    return "%d of %d, %.0f%% (%.0f to %.0f)%s" % (k, n, 100 * k / n, 100 * low, 100 * high, "" if n >= ENOUGH or not say else ". Too few to tell")


def verdict(a, b):
    """What can be said of two groups. Three answers, and the first one is the usual one in a small company."""
    if min(a[1], b[1]) < ENOUGH:
        return "too few to tell. It needs %d in each group" % ENOUGH
    low, high = difference(a, b)
    if low <= 0 <= high:
        return "no difference that we can see. It is between %.0f and %.0f points" % (100 * low, 100 * high)
    return "a difference, of between %.0f and %.0f points" % (100 * low, 100 * high)


EVIDENCE = re.compile(r"(?:(%s) )?(%s)=(.+)" % ("|".join(COUNT), "|".join(BY)))


def sentence(text):
    return text[0].upper() + text[1:] + "."


def against(evidence, rows=None):
    """((k, n) of a group, (k, n) of the rest), or None if one of them is empty. `evidence` is like "moved channel=event"."""
    what, by, key = EVIDENCE.fullmatch(evidence).groups()
    what = what or "answered"
    rows = counted(contacted() if rows is None else rows, what)
    one = [r for r in rows if r[by].lower() == key.lower()]
    rest = [r for r in rows if r not in one]
    return ((sum(r[what] for r in one), len(one)), (sum(r[what] for r in rest), len(rest))) if one and rest else None


def stalls():
    """[(stage, open now, median days since they spoke with us, how many are silent for longer than quiet_days, lost from here)]"""
    last = {}
    for i in records(LOG):
        if i["direction"] != "draft" and day(i["date"]):
            last[i["company_id"]] = max(last.get(i["company_id"], ""), i["date"])
    deals, done, quiet = records(DEALS), closed(), int(config().get("quiet_days") or MATURE_DAYS)
    out = []
    for s in config()["stages"]:
        if s["id"] in done:
            continue
        here = [(today() - day(last[d["company_id"]])).days for d in deals if d["stage"] == s["id"] and d["company_id"] in last]
        gone = [d for d in deals if d.get("lost_from") == s["id"]]
        out.append((where(s["id"]), sum(d["stage"] == s["id"] for d in deals), statistics.median(here) if here else None, sum(x > quiet for x in here), gone))
    return out


def changes():
    """[(id, what it is, state, why)] of the page of proposed changes."""
    answers = {r["action"]: r for r in records(PROPOSALS)} if read(PROPOSALS) else {}
    rows, out, seen = contacted(), [], set()
    for r in table(read(CHANGES), "proposed"):
        r += [""] * (5 - len(r))
        key, what, evidence = r[0].strip("` "), r[1], r[3].strip("` ")
        said = answers.get("change-" + key)
        if key in seen:
            out.append((key, what, "wrong", "the id is twice"))
            continue
        seen.add(key)
        if said:
            out.append((key, what, said["decision"], "%s by %s%s. %s" % (said["date"], said["by"], ": " + said["note"] if said["note"] else "",
                        "Do it with the skill correct and take the row to \"Done\"" if said["decision"] == "approved" else "Take the row to \"No\", and do not propose it again")))
            continue
        if not EVIDENCE.fullmatch(evidence):
            out.append((key, what, "to decide", "no figure behind it, and the page says why" if evidence.lower().startswith("none") else "WRONG EVIDENCE. Write it like moved channel=event, or \"none\" and why"))
            continue
        pair = against(evidence, rows)
        out.append((key, what, "to decide" if pair else "wrong", "%s. The others %s. %s" % (shown(*pair[0], False), shown(*pair[1], False), sentence(verdict(*pair))) if pair else "nobody is in %s" % evidence))
    return out


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--count", choices=COUNT, default="moved")
    s = a.add_subparsers(dest="what")
    s.add_parser("stalls")
    s.add_parser("changes")
    s.add_parser("compare").add_argument("group")
    a = a.parse_args()
    if a.what == "stalls":
        if not records(DEALS):
            sys.exit("There are no deals yet.")
        for name, now, median, quiet, gone in stalls():
            print("- %s: %d now%s%s" % (name, now, ", %g days since the last contact in the middle one, %d silent for too long" % (median, quiet) if median is not None else "",
                                        ". %d lost from here: %s" % (len(gone), "; ".join(d["lost_reason"] for d in gone)) if gone else ""))
        return
    if a.what == "changes":
        out = changes()
        print("\n".join("- %s [%s] %s\n  %s" % (k, state, what, why) for k, what, state, why in out) or "Nothing is proposed in %s." % CHANGES)
        sys.exit(1 if any(state == "wrong" or "WRONG" in why for _, _, state, why in out) else 0)
    rows = contacted()
    if not rows:
        sys.exit("Nobody was contacted %d days ago or more. There is nothing to count yet." % MATURE_DAYS)
    if a.what == "compare":
        if not EVIDENCE.fullmatch(a.group):
            sys.exit("Write it like \"moved channel=event\". It can be %s, by %s." % (", ".join(COUNT), ", ".join(BY)))
        pair = against(a.group, rows) or sys.exit("Nobody is in %s, or everybody is." % a.group)
        print("%s: %s\nThe others: %s\n%s" % (a.group, shown(*pair[0], False), shown(*pair[1], False), sentence(verdict(*pair))))
        return
    base = counted(rows, a.count) or sys.exit("No company with a deal was contacted %d days ago or more." % MATURE_DAYS)
    print("How many %s, of the companies first contacted %d days ago or more. All together: %s" % (
        {"answered": "answered", "moved": "went past the first stage", "won": "bought"}[a.count], MATURE_DAYS, shown(sum(r[a.count] for r in base), len(base))))
    if a.count == "answered" and all(r["answered"] for r in base):
        print("Everybody answered. More likely, whoever did not is not in the CRM. Look at --count moved, and at campaign.py results.")
    for by in BY:
        print("\nBY %s" % by.upper())
        for key, (k, n) in split(rows, by, a.count).items():
            print("- %s: %s" % (key, shown(k, n)))


if __name__ == "__main__":
    main()
