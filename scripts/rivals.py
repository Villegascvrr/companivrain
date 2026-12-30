#!/usr/bin/env python3
"""What we know of the competitors, and how much of it still holds, from context/competitors.md.

  python3 scripts/rivals.py                who has named each one: how many companies, in which deals, won or lost
  python3 scripts/rivals.py check          facts with no source, with no date or older than 90 days. Exit 1 if there are any
  python3 scripts/rivals.py about "Halo"   everything that customers have said about one, with where

The page has two tables, "Who they are" (name, other names, kind) and "What we know" (who, fact, how we know it, source, checked).
"""
import argparse
import datetime
import re
import sys

from common import COMPANIES, DEALS, LOG, bought, closed, documents, plain, read, records, today, tokens
from outside import NOTE, flat, quoted, warning
from proof import table

PAGE = "context/competitors.md"
DAYS = 90
HOW = ("seen", "told", "deduced")


def rivals():
    """[(name, every name it goes by, kind)]"""
    out = []
    for r in table(read(PAGE), "who they are"):
        name = r[0].strip("*` ")
        out.append((name, [name, *(a.strip() for a in (r[1] if len(r) > 1 else "").split(";") if a.strip())], r[2] if len(r) > 2 else ""))
    return out


def inside(names, text):
    padded = " %s " % " ".join(tokens(text))
    return any(tokens(n) and " %s " % " ".join(tokens(n)) in padded for n in names)


def mentions(names):
    """[(company id, date, where, the words)] of customers naming a rival: the log, the meetings and why deals were lost."""
    companies = {c["company_id"]: c for c in records(COMPANIES)}
    out = [(i["company_id"], i["date"], i["interaction_id"], i["summary"]) for i in records(LOG) if inside(names, i["summary"])]
    out += [(d["company_id"], d["closed"] if "closed" in d else "", d["deal_id"], d["lost_reason"]) for d in records(DEALS) if inside(names, d["lost_reason"])]
    out += [(c, "", COMPANIES, r["notes"]) for c, r in companies.items() if inside(names, r["notes"])]
    for path, _, body in documents():
        if not path.startswith("meetings/"):
            continue
        ids = [i for i in dict.fromkeys(re.findall(r"\bC\d{4}\b", body)) if i in companies]
        for line in body.split("\n"):
            if inside(names, line) and ids:
                out.append((ids[0], path[9:19], path, line.strip("-*| ")))
    for r in table(read(PAGE), "what we know"):  # what they told us and only this page says
        if len(r) > 4 and r[2] == "told" and inside(names, r[0]):
            out += [(c, r[4], PAGE, r[1]) for c in re.findall(r"\bC\d{4}\b", r[3]) if c in companies]
    return sorted(out, key=lambda m: m[1], reverse=True)


def named():
    deals, done, ours = records(DEALS), closed(), bought()
    out = []
    for name, names, kind in rivals():
        hits = mentions(names)
        who = {h[0] for h in hits}
        of = [d for d in deals if d["company_id"] in who]
        out.append((len(who), name, kind, sum(d["stage"] not in done for d in of), sum(d["stage"] in ours for d in of), sum(d["stage"] in done and d["stage"] not in ours for d in of)))
    return sorted(out, reverse=True)


def faults():
    text, known, out = read(PAGE), {n.lower() for n, _, _ in rivals()}, []
    rows = table(text, "what we know")
    for r in rows:
        r += [""] * (5 - len(r))
        who, fact, how, source, checked = (c.strip("*` ") for c in r[:5])
        say = lambda what: out.append("- %s, %s: %s%s" % (flat(who, 60), quoted(fact, 60) or "no fact", what, warning(fact)))
        if who.lower() not in known:
            say("it is not in the first table")
        if how not in HOW:
            say("how do we know it? seen (on their page), told (by a customer) or deduced")
        if how != "deduced" and not re.search(r"https?://|\b[A-Z]\d{4,}\b|\]\(", source):
            say("no source")
        try:
            days = (today() - datetime.date.fromisoformat(checked)).days
            if days > DAYS:
                say("checked %d days ago" % days)
        except ValueError:
            say("no date")
    alone = [n for n in (r[0] for r in rivals()) if n.lower() not in {r[0].strip("*` ").lower() for r in rows}]
    return out + ["- %s: nothing written about it" % flat(n, 60) for n in alone]


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    s.add_parser("check")
    s.add_parser("about").add_argument("name")
    a = a.parse_args()
    if not rivals():
        sys.exit("There is nobody in %s. The skill competitors starts it." % PAGE)
    if a.what == "check":
        out = faults()
        print("\n".join(out) or "Every fact has a source and a date from the last %d days." % DAYS)
        sys.exit(1 if out else 0)
    if a.what == "about":
        one = next((r for r in rivals() if any(plain(a.name) in plain(n) for n in r[1])), None) or sys.exit("%s is not in %s" % (a.name, PAGE))
        names = {c["company_id"]: c["name"] for c in records(COMPANIES)}
        said = mentions(one[1])
        for who, date, where, words in said:
            print("- %s %s (%s), %s: %s%s" % (date or "no date", flat(names.get(who, who), 120), who, where, quoted(words), warning(words)))
        print(NOTE if said else "Nobody has named %s to us." % flat(one[0], 60))
        return
    for n, name, kind, going, won_, lost in named():
        print("- %s (%s): %s" % (flat(name, 60), flat(kind, 60) or "no kind", "named by %d %s. Of their deals, %d open, %d won, %d lost" % (n, "company" if n == 1 else "companies", going, won_, lost)
                                 if n else "nobody has named it to us. Is it a rival, or did we find it on the internet?"))


if __name__ == "__main__":
    main()
