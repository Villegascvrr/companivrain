#!/usr/bin/env python3
"""What is overdue, what is due today and what comes next, from crm/follow-ups.csv and the deals.

  python3 scripts/radar.py                 everybody, three days ahead
  python3 scripts/radar.py --owner ana     one person, first what the others left for them
  python3 scripts/radar.py --days 14
  python3 scripts/radar.py --owner ana --older    also each thing that is overdue by more than a week

What is overdue by more than a week is only counted. A list that begins with a hundred old things hides the one of today.
"""
import argparse
import datetime

import kept
import market
import routines
from common import DEALS, FOLLOW_UPS, closed, config, days_from_now, records, today
from outside import flat, warning


def due(owner=None, days=3):
    """[(date, owner, company, text, id)] with everything open up to `days` ahead."""
    names = kept.called()
    over = closed()
    last = days_from_now(days).isoformat()
    out = [(f["due"], f["owner"], names.get(f["company_id"], ""), f["what"], f["followup_id"])
           for f in records(FOLLOW_UPS) if f["status"] == "open"]
    # They promised something and the day has passed. Nobody else is going to notice.
    out += [(f["due"], f["owner"], names.get(f["company_id"], ""), "Still waiting for them. " + f["what"], f["followup_id"])
            for f in records(FOLLOW_UPS) if f["status"] == "waiting" and f["due"] <= today().isoformat()]
    # The next step of a deal counts too. When the move is theirs, the day is when we remind them, so it counts once it has
    # come. A follow-up of the same company for the same day is the same job.
    covered = {(f["due"], f["company_id"]) for f in records(FOLLOW_UPS) if f["status"] in ("open", "waiting")}
    for d in records(DEALS):
        ours = d["their_move"] != "them"
        if d["next_date"] and d["stage"] not in over and (d["next_date"], d["company_id"]) not in covered:
            if ours or d["next_date"] <= today().isoformat():
                out.append((d["next_date"], d["owner"], names.get(d["company_id"], ""),
                            (d["next_step"] if ours else "Remind them. " + d["next_step"]).strip(), d["deal_id"]))
    return sorted(o for o in out if o[0] <= last and (not owner or o[1] == owner))


WEEK, MOST = 7, 12  # days that something overdue is still told one by one, and how many lines of each kind


def in_order(now, late, next_ones, days, owner=None, every_one=False):
    """Today first, then what is overdue since this week, then what comes. The rest of what is overdue is counted, so that it hides nothing."""
    out, since = [], (today() - datetime.timedelta(days=WEEK)).isoformat()
    recent = late if every_one else [l for l in late if l[2:12] >= since][-MOST:]
    older = late[:len(late) - len(recent)]  # they come by date, the oldest first
    for name, all_of_it in (("TODAY", now), ("OVERDUE", recent), ("NEXT %d DAYS" % days, next_ones)):
        some = all_of_it if every_one else all_of_it[:MOST]
        if some:
            out.append("%s (%d)\n%s%s" % (name, len(all_of_it), "\n".join(some), "\n  and %d more" % (len(all_of_it) - len(some)) if len(some) < len(all_of_it) else ""))
    if older:
        out.insert(2 if now and recent else 1 if now or recent else 0, "AND %d OLDER, overdue since %s. Do not list them. Say the number if it matters. They are in: python3 scripts/radar.py%s --older" % (
            len(older), older[0][2:12], " --owner " + owner if owner else ""))
    return "\n".join(out)


def handed(owner):
    """[(who gave it, line, id)]: what somebody else of the team left for this person, whatever its day is. crm.py task writes "from ben"."""
    team = {p["id"]: p["name"] for p in config()["people"]}
    names = kept.called()
    out = []
    for f in records(FOLLOW_UPS):
        by = f["source"][5:].split(",")[0].strip() if f["source"].startswith("from ") else ""
        if f["owner"] == owner and f["status"] == "open" and by in team and by != owner:
            company = names.get(f["company_id"], "")
            out.append((team[by], "- %s asks: %s%s (%s, for %s)" % (team[by], company + ". " if company else "", flat(f["what"]) + warning(f["what"]), f["followup_id"], f["due"]), f["followup_id"]))
    return out


def for_person(owner, days=3, older=False):
    """What a person sees first when they open: what the others left for them, what is theirs, and one line for each of the others."""
    given = handed(owner)
    mine = text(owner, days, [ref for _, _, ref in given], older)
    now, rest = today().isoformat(), {}
    for d in due(None, days):
        if d[1] != owner:
            rest.setdefault(d[1], []).append(d)
    team = {p["id"]: p["name"] for p in config()["people"]}
    others = ["- %s: %d late, %d today, %d in the next days" % (team.get(who, who or "Nobody"), sum(r[0] < now for r in rows), sum(r[0] == now for r in rows),
                                                          sum(r[0] > now for r in rows)) for who, rows in sorted(rest.items())]
    return "\n".join(filter(None, [
        "LEFT FOR %s BY THE OTHERS. Say it first\n%s%s" % (team.get(owner, owner).upper(), "\n".join(line for _, line, _ in given[-MOST:]),
                                                             "\n  and %d more, given before these" % (len(given) - MOST) if len(given) > MOST else "") if given else "", mine,
        "THE OTHERS HAVE. python3 scripts/radar.py --owner <id> says what\n" + "\n".join(others) if others else ""]))


def text(owner=None, days=3, skip=(), older=False):
    now = today().isoformat()
    groups = {"OVERDUE": [], "TODAY": [], "NEXT %d DAYS" % days: []}
    for date, who, company, what, ref in due(owner, days):
        if ref in skip:
            continue
        key = "OVERDUE" if date < now else "TODAY" if date == now else "NEXT %d DAYS" % days
        groups[key].append("- %s | %s | %s%s (%s)" % (date, who, company + ". " if company else "", flat(what) + warning(what), ref))
    body = in_order(groups["TODAY"], groups["OVERDUE"], groups["NEXT %d DAYS" % days], days, owner, older)
    happened = market.waiting(owner, days)
    if happened:
        body += "%sSOMETHING HAPPENED TO THEM. Act before the day\n%s" % ("\n" if body else "", "\n".join(happened))
    return "RADAR FOR %s%s\n%s" % (now, ", " + owner if owner else "", body or "Nothing due.")


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--owner")
    a.add_argument("--days", type=int, default=3)
    a.add_argument("--older", action="store_true")
    a = a.parse_args()
    if a.owner:
        import crm
        a.owner = crm.one_of_us(a.owner, "--owner")
    print("\n\n".join(filter(None, (for_person(a.owner, a.days, a.older) if a.owner else text(None, a.days, older=a.older), routines.line(a.owner)))))
