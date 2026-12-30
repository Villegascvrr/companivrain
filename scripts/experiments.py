#!/usr/bin/env python3
"""One change at a time, with what we expect and the day it is decided, and no winner without enough answers.

  python3 scripts/experiments.py                       all of them, with what a script can count today
  python3 scripts/experiments.py size --from 10 --to 20          how many people each group needs to see that difference
  python3 scripts/experiments.py size --from 10 --people 40      and the other way: what can be seen with 40 in each group
  python3 scripts/experiments.py new --name "..." --kind message --hypothesis "..." --a "campaign=... variant=..." --b "campaign=... variant=..." \\
                                     --count answered --from 10 --to 30 --decide 2027-04-30 --owner ana
  python3 scripts/experiments.py close Y0001 --learned "..."     the script says who won, or that nobody did

A group is `campaign=<id> variant=<v>` or `campaign=<id> segment=<s>`, one of the CRM as works.py writes it (`channel=event`, `country=Ireland`),
or what you counted by hand (`3 of 12`). The size is for seeing a real difference 8 times out of 10, and being fooled by chance 1 in 20.
"""
import argparse
import datetime
import math
import re
import sys

import works
from common import EXPERIMENTS, add_row, config, edit_row, front_matter, plain, read, records, today, with_time, with_words, write
from validate import COLUMNS, VALUES, is_date

COUNTS = ("answered", "interested", "moved", "won")
Z = (1.959964 + 0.841621) ** 2  # one in twenty of being fooled, and eight in ten of seeing it


def size(p1, p2):
    """People in each group to tell one rate from another (the usual sum for two shares)."""
    return math.ceil(Z * (p1 * (1 - p1) + p2 * (1 - p2)) / (p1 - p2) ** 2) if p1 != p2 else 0


def seen(p1, n):
    """The smallest rate above p1 that can be told from it with n in each group, or None."""
    return next((p / 100 for p in range(int(p1 * 100) + 1, 100) if size(p1, p / 100) <= n), None)


def parts(group):
    return dict(re.findall(r"(\w+)=(.+?)(?=\s+\w+=|$)", group.strip()))


def counted(group, count):
    """{k, n, young, mix} of a group today, or a sentence that says why it cannot be counted. `mix` is who is in it."""
    by_hand = re.fullmatch(r"(\d+) of (\d+)", group.strip())
    if by_hand:
        k, n = map(int, by_hand.groups())
        return {"k": k, "n": n, "young": 0, "mix": {}} if k <= n else "%s cannot be, there are more answers than people" % group
    p = parts(group)
    if "campaign" in p:
        queue = "campaigns/%s/queue.csv" % p["campaign"]
        if not read(queue):
            return "there is no campaign %s" % p["campaign"]
        if count not in ("answered", "interested"):
            return "in a campaign we count answered or interested"
        ripe, recent = ([r for r in rows if all(plain(r.get(k, "")) == plain(v) for k, v in p.items() if k != "campaign")] for rows in with_time(queue))
        mix = {}
        for r in ripe + recent:
            mix[r["segment"]] = mix.get(r["segment"], 0) + 1
        good = lambda r: r["status"] == "replied" and (count == "answered" or r["outcome"] == "interested")
        return {"k": sum(map(good, ripe)), "n": len(ripe), "young": len(recent), "mix": mix}
    if len(p) == 1 and list(p)[0] in works.BY and count in works.COUNT:
        (by, key), = p.items()
        rows = [r for r in works.counted(works.contacted(), count) if plain(r[by]) == plain(key)]
        return {"k": sum(r[count] for r in rows), "n": len(rows), "young": 0, "mix": {}}
    return "%r is not a group that can be counted" % group


def other_people(a, b):
    """The two groups are not the same kind of people, so what changes could be them and not the change."""
    if not a["mix"] or not b["mix"]:
        return False
    share = lambda m, s: m.get(s, 0) / sum(m.values())
    return sum(abs(share(a["mix"], s) - share(b["mix"], s)) for s in {*a["mix"], *b["mix"]}) / 2 > 0.25


def verdict(e):
    """(a, b, none or "", the sentence) of an experiment with what there is today."""
    a, b = counted(e["group_a"], e["count"]), counted(e["group_b"], e["count"])
    wrong = next((x for x in (a, b) if isinstance(x, str)), None)
    if wrong:
        return "", "CANNOT BE COUNTED: %s" % wrong
    need = int(e["size"] or 0)
    says = "A %d of %d, B %d of %d" % (a["k"], a["n"], b["k"], b["n"])
    if a["young"] + b["young"]:
        says += ", and %d messages still too young to count" % (a["young"] + b["young"])
    if other_people(a, b) and e["kind"] != "channel":
        says += ". THE GROUPS ARE NOT ALIKE (%s), so a difference could be the people" % " against ".join(", ".join(sorted(g["mix"])) for g in (a, b))
    few = max(works.ENOUGH, need)
    if min(a["n"], b["n"]) < few:
        return "none", "%s. Nobody has won: it needs %d in each group" % (says, few)
    low, high = works.difference((b["k"], b["n"]), (a["k"], a["n"]))
    if low <= 0 <= high:
        return "none", "%s. Nobody has won: the difference is between %.0f and %.0f points" % (says, 100 * low, 100 * high)
    return ("b" if low > 0 else "a"), "%s. %s has won, by between %.0f and %.0f points" % (says, "B" if low > 0 else "A", 100 * min(abs(low), abs(high)), 100 * max(abs(low), abs(high)))


def in_time(e):
    """At the pace so far, a sentence when it will not have enough people on its day, or nothing."""
    a, b = counted(e["group_a"], e["count"]), counted(e["group_b"], e["count"])
    gone, whole = ((datetime.date.fromisoformat(x) - datetime.date.fromisoformat(e["starts"])).days for x in (today().isoformat(), e["decide_by"]))
    if isinstance(a, str) or isinstance(b, str) or gone < works.MATURE_DAYS or today().isoformat() >= e["decide_by"]:
        return ""
    then = int(min(a["n"] + a["young"], b["n"] + b["young"]) * whole / gone)
    return ". AT THIS PACE it will have %d in the smaller group, so that day nobody will have won. Look for a bigger difference, or stop it" % then if then < max(works.ENOUGH, int(e["size"] or 0)) else ""


def listing():
    rows = records(EXPERIMENTS)
    if not rows:
        return "Nothing is being tested. An idea goes in with `new`, and `size` says first if you have enough people for it."
    out, day = [], today().isoformat()
    order = {"running": 0, "planned": 1, "done": 2, "stopped": 3}
    for e in sorted(rows, key=lambda e: (order.get(e["status"], 9), e["decide_by"])):
        out.append("%s [%s, %s] %s" % (e["experiment_id"], e["status"], e["kind"], e["name"]))
        if e["status"] == "running":
            ready = day >= e["decide_by"]
            out.append("  %s%s%s" % (verdict(e)[1], ". THE DAY HAS COME, close it" if ready else ". It is decided on %s, and not before" % e["decide_by"], in_time(e)))
        elif e["status"] == "planned":
            out.append("  From %s to %s, %s in each group" % (e["starts"], e["decide_by"], e["size"] or "?"))
        else:
            out.append("  %s Learned: %s" % ({"a": "A won.", "b": "B won.", "none": "Nobody won."}.get(e["result"], ""), e["learned"]))
    return "\n".join(out)


def clash(new, others):
    """A test that is running on the same people. Two changes at once cannot be told apart."""
    mine = {parts(new[g]).get("campaign") for g in ("group_a", "group_b")} - {None}
    for e in others:
        if e["status"] in ("running", "planned") and e["starts"] <= new["decide_by"] and new["starts"] <= e["decide_by"]:
            theirs = {parts(e[g]).get("campaign") for g in ("group_a", "group_b")} - {None}
            if mine & theirs or not mine and not theirs and e["count"] == new["count"]:
                return e
    return None


def per_day(group):
    """Messages a day of a campaign, from its page or from Settings."""
    meta = front_matter(read("campaigns/%s/README.md" % parts(group).get("campaign", "")))[0]
    return int(meta.get("daily_limit") or config()["campaigns"]["daily_limit"])


def new(a):
    for name, what in (("name", "a name"), ("hypothesis", "what you think will happen, in --hypothesis")):
        setattr(a, name, with_words(getattr(a, name), what))
    for group in (a.a, a.b):
        wrong = counted(group, a.count)
        if isinstance(wrong, str):
            sys.exit("NOT WRITTEN. %s" % wrong)
    p1, p2 = a.from_ / 100, a.to / 100
    row = {"name": a.name, "kind": a.kind, "hypothesis": a.hypothesis, "group_a": a.a, "group_b": a.b, "count": a.count, "size": str(size(p1, p2)), "starts": a.starts or today().isoformat(),
           "decide_by": a.decide, "status": "running" if (a.starts or "") <= today().isoformat() else "planned", "result": "", "learned": "", "owner": a.owner}
    if not is_date(row["decide_by"]) or not is_date(row["starts"]) or row["decide_by"] <= row["starts"]:
        sys.exit("It needs the day it starts and a later one to decide it, like 2027-04-30.")
    if a.owner not in {p["id"] for p in config()["people"] if not p.get("left")}:
        sys.exit("%s does not work here. A test without an owner is never closed." % a.owner)
    if a.a.strip() == a.b.strip():
        sys.exit("The two groups are the same.")
    other = clash(row, records(EXPERIMENTS))
    if other:
        sys.exit("NOT WRITTEN. %s, \"%s\", is running on the same people until %s. With two changes at once nobody can tell which one did it." % (other["experiment_id"], other["name"], other["decide_by"]))
    if not read(EXPERIMENTS):
        write(EXPERIMENTS, COLUMNS[EXPERIMENTS] + "\n")
    i = add_row(EXPERIMENTS, row)
    print("%s written. It needs %s in each group to see the step from %g%% to %g%%." % (i, row["size"], a.from_, a.to))
    if "campaign" in parts(a.a):
        days = math.ceil(2 * int(row["size"]) / per_day(a.a))
        have = sum(datetime.date.fromordinal(d).weekday() < 5 for d in range(datetime.date.fromisoformat(row["starts"]).toordinal(), datetime.date.fromisoformat(a.decide).toordinal()))
        print("At %d messages a day that is %d working days%s" % (per_day(a.a), days, ". There are %d until the day it is decided, so IT WILL NOT BE ENOUGH. Look for a bigger difference, or decide without a test and say so." % have if days > have else "."))


def close(a):
    e = next((e for e in records(EXPERIMENTS) if e["experiment_id"] == a.id), None) or sys.exit("There is no %s." % a.id)
    if e["status"] in ("done", "stopped"):
        sys.exit("%s was closed already." % a.id)
    if today().isoformat() < e["decide_by"] and not a.stop:
        sys.exit("NOT CLOSED. It is decided on %s. Looking every day until one wins finds a winner that is not there. If it has to stop, --stop, and it says that nobody won." % e["decide_by"])
    result, says = verdict(e)
    if a.stop:
        result = "none"
    edit_row(EXPERIMENTS, a.id, {"status": "stopped" if a.stop else "done", "result": result or "none", "learned": a.learned})
    print("%s\n%s" % (says, {"a": "Go on with A.", "b": "B is the way from now on: take it to its page with the skill correct."}.get(result, "Choose by what is cheaper or easier, and do not say that one works better.")))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    z = s.add_parser("size")
    z.add_argument("--from", dest="from_", type=float, required=True, help="the rate of today, in %%")
    z.add_argument("--to", type=float, help="the rate that would make you change, in %%")
    z.add_argument("--people", type=int, help="how many you can have in each group")
    n = s.add_parser("new")
    for f in ("name", "hypothesis", "a", "b", "decide", "owner"):
        n.add_argument("--" + f, required=True)
    n.add_argument("--kind", choices=sorted(VALUES[EXPERIMENTS, "kind"]), required=True)
    n.add_argument("--count", choices=COUNTS, required=True)
    n.add_argument("--from", dest="from_", type=float, required=True)
    n.add_argument("--to", type=float, required=True)
    n.add_argument("--starts", default="")
    c = s.add_parser("close")
    c.add_argument("id")
    c.add_argument("--learned", required=True)
    c.add_argument("--stop", action="store_true", help="before its day. It never gives a winner")
    a = a.parse_args()
    if a.what in ("size", "new") and not (0 < a.from_ < 100 and (a.to is None or 0 < a.to < 100 and a.to != a.from_)):
        sys.exit("The rates are between 0 and 100, and not the same.")
    if a.what == "size":
        if a.to:
            n = size(a.from_ / 100, a.to / 100)
            print("%d in each group, %d in all, to see the step from %g%% to %g%%. At %d a day, %d working days." % (n, 2 * n, a.from_, a.to, config()["campaigns"]["daily_limit"], math.ceil(2 * n / config()["campaigns"]["daily_limit"])))
        elif a.people:
            p = seen(a.from_ / 100, a.people)
            print("With %d in each group, from %g%% you can only see a step to %.0f%% or more. A smaller one will look like nothing." % (a.people, a.from_, 100 * p) if p else "With %d in each group you cannot see any difference." % a.people)
        else:
            sys.exit("Say --to, the rate that would make you change, or --people, how many you have.")
    elif a.what:
        {"new": new, "close": close}[a.what](a)
    else:
        print(listing())


if __name__ == "__main__":
    main()
