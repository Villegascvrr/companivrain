#!/usr/bin/env python3
"""What will close by a day, from what the customers have said and done, and how right we were the other times.

  python3 scripts/forecast.py                     until the end of this quarter
  python3 scripts/forecast.py --until 2027-06-30
  python3 scripts/forecast.py --keep --by manolo  writes it in crm/forecasts.csv, so that it can be judged later
  python3 scripts/forecast.py score               the forecasts whose day has come, against what happened

Nobody gives a percentage. Each open deal is in one of four places, by facts that anybody can check in the CRM:
  in       they said yes, they have done something lately, and there is time for the rest
  likely   whoever decides has spoken to us and has the price, there is a next step with a day, and there is time
  could    something of that is missing, and there is still time. It says what
  out      a deal like the others does not get there in the days that are left, or nobody has heard from them
"In" and "likely" are the forecast. A deal climbs when the customer does something, and not when we write to them.
Only the pipeline that brings new customers is here. A renewal and a partner take other steps, and their days say nothing of a new sale.
"""
import argparse
import collections
import datetime
import statistics
import sys

import deals
from common import BUYERS, COMPANIES, DEALS, FORECASTS, STAGE_HISTORY, add_row, closed, config, lost, pipeline_of, read, records, sales, speaker, stage_name, stage_of, stages_of, today, won, write
from validate import CALLS, COLUMNS, is_date

FEW = 3  # won deals with a history from which their days say something. Our choice


def end_of_quarter(day):
    last = (day.month - 1) // 3 * 3 + 3
    return datetime.date(day.year + (last == 12), last % 12 + 1, 1) - datetime.timedelta(days=1)


def place(stage):
    """Where a stage is on the way of its own pipeline. The won ones are at the end, and the lost ones nowhere."""
    s = stage_of(stage)
    if not s or s.get("result"):
        return 999 if s and s["result"] == "won" else -1
    return next(n for n, x in enumerate(x for x in config()["stages"] if x["pipeline"] == s["pipeline"] and not x["closed"]) if x["id"] == s["id"])


def arrivals(rows=None):
    """{deal: {place of a stage: the first day it got there}}, from the history and the day it was opened. The new sales, or the deals it is given."""
    rows = [d for d in (sales() if rows is None else rows) if is_date(d["opened"])]
    out, own = {d["deal_id"]: {0: d["opened"]} for d in rows}, {d["deal_id"]: (pipeline_of(d) or {}).get("id") for d in rows}
    for m in sorted(records(STAGE_HISTORY), key=lambda m: m["date"]):
        if m["deal_id"] in out and place(m["to"]) not in (-1, 999) and stage_of(m["to"])["pipeline"] == own[m["deal_id"]]:
            out[m["deal_id"]].setdefault(place(m["to"]), m["date"])
    return out


def days_left():
    """{place of a stage: (days from getting there to the yes in the fastest won deal, in the middle one)}. Empty with too few won.
    A deal that skipped a stage got there the day that it was in a later one."""
    ends, out = {d["deal_id"]: d.get("closed", "") for d in sales() if d["stage"] in won()}, collections.defaultdict(list)
    for deal, got in arrivals().items():
        for n in range(max(got) + 1) if is_date(ends.get(deal, "")) else ():
            when = min(day for p, day in got.items() if p >= n)
            out[n].append((datetime.date.fromisoformat(ends[deal]) - datetime.date.fromisoformat(when)).days)
    return {n: (min(v), statistics.median(v)) for n, v in out.items() if len(v) >= FEW}


def judged(deal, until, usual, got):
    """(in, likely, could or out, why) of an open deal."""
    now, here = today(), place(deal["stage"])
    open_ = [s for s in stages_of(deal) if not s["closed"]]
    talked, who = deals.spoke(deal["company_id"]), deals.group(deal)
    last = max(talked.values(), default="")
    stage = next((s for s in open_ if s["id"] == deal["stage"]), {})
    quiet = int(stage.get("quiet_days") or config().get("quiet_days") or 14)
    silent = (now - datetime.date.fromisoformat(last)).days if last else None
    left = (until - now).days
    been = (now - datetime.date.fromisoformat(got.get(deal["deal_id"], {}).get(here) or now.isoformat())).days
    fastest, middle = usual.get(here, (0, 0))
    agreed = is_date(deal["next_date"]) and now.isoformat() <= deal["next_date"] <= until.isoformat()
    if fastest > left + been:
        return "out", "no time. From %s to a yes, the fastest took %d days, and this one would have %d" % (stage_name(deal["stage"]), fastest, left + been)
    if silent is None:
        return "out", "nobody there has spoken to us"
    if silent > quiet and not (agreed and deal["their_move"] == "them"):
        return "out" if silent > 2 * quiet else "could", "their last word was %d days ago" % silent
    if stage == open_[-1]:
        return "in", "they said yes, and spoke %d days ago" % silent
    missing = ["it would have to be faster than the middle one, %g days from %s" % (middle, stage_name(deal["stage"]))] if middle > left + been else []
    decides = [b for b in who if b["role"] == "decides"]
    if any(b["person_id"] in talked and not deals.UNSURE.search(b["why"]) for b in decides) or not decides and deal["decision_maker"] and not deals.UNSURE.search(deal["decision_maker"]):
        pass
    elif decides:
        b = decides[0]
        missing.append("%s decides, and that is nobody we can ask by name" % b["who"] if not b["person_id"] else "nobody has told us that %s decides" % b["who"] if b["person_id"] in talked else "%s decides, and has not spoken to us" % b["who"])
    else:
        missing.append("nobody knows who decides")
    if not deals.asks_for_money(deal):
        missing.append("the price is not on the table yet")
    if not agreed:
        missing.append("no next step with a day that is still to come")
    return ("could", "; ".join(missing)) if missing else ("likely", "whoever decides has the price and spoke %d days ago" % silent)


def calls(until):
    """[(deal, call, why)] of every open deal, the surest first."""
    over, usual, got = closed(), days_left(), arrivals()
    rows = [(d, *judged(d, until, usual, got)) for d in sales() if d["stage"] not in over]
    return sorted(rows, key=lambda r: (CALLS.index(r[1]), -float(r[0]["value_eur"] or 0), r[0]["deal_id"]))


def of(rows, *which):
    hit = [r for r in rows if r[1] in which]
    return "%d deal%s, %s %s" % (len(hit), "" if len(hit) == 1 else "s", "{:,.0f}".format(sum(float(r[0]["value_eur"] or 0) for r in hit)), config()["currency"])


def text(until):
    rows, names = calls(until), {c["company_id"]: c["name"] for c in records(COMPANIES)}
    if not rows:
        return "There are no open deals."
    out = ["UNTIL %s, %d days" % (until, (until - today()).days),
           "%s are in, and with the likely ones, %s" % (of(rows, "in"), of(rows, "in", "likely"))]
    for call in CALLS:
        here = [r for r in rows if r[1] == call]
        if here:
            out.append("\n%s: %s" % (call.upper(), of(rows, call)))
            out += ["- %s %s, %s, %s: %s" % (d["deal_id"], names.get(d["company_id"], ""), d["value_eur"] or "no value", stage_name(d["stage"]), why) for d, _, why in here]
    if not days_left():
        out.append("\nThere are fewer than %d won deals with a history, so nothing here knows how long a deal takes. Look at the days yourself." % FEW)
    if not read(BUYERS):
        out.append("\nNobody has written who decides in each deal. With deals.py who, this knows more.")
    return "\n".join(out + ["", *score_lines(short=True)])


def scored():
    """[(row of the forecast, "won", "lost" or "open" on its day)] of the ones whose day has come, or whose deal has ended. One that turned out to be a partner is not judged."""
    out, by_id = [], {d["deal_id"]: d for d in sales()}
    for f in records(FORECASTS):
        d = by_id.get(f["deal_id"])
        if not d:
            continue
        ended = d.get("closed", "")
        inside = is_date(ended) and ended <= f["until"]
        if inside and d["stage"] in won():
            out.append((f, "won"))
        elif inside and d["stage"] in lost():
            out.append((f, "lost"))
        elif f["until"] < today().isoformat():
            out.append((f, "open"))
    return out


def score_lines(short=False):
    done = scored()
    if not done:
        return ["No forecast has come to its day yet. Write this one down with --keep, and it will be judged."]
    out = ["HOW RIGHT WE WERE, %d deals in %d forecasts%s" % (len(done), len({f["date"] for f, _ in done}), ". Too few to trust or to correct it" if len(done) < 20 else "")]
    for call in CALLS:
        here = [r for r in done if r[0]["call"] == call]
        if here:
            out.append("- %s: %d of %d were won by their day" % (call, sum(r == "won" for _, r in here), len(here)))
    names = {c["company_id"]: c["name"] for c in records(COMPANIES)}
    company = {d["deal_id"]: names.get(d["company_id"], "") for d in records(DEALS)}
    wrong = [(f, r) for f, r in done if (f["call"] in ("in", "likely")) != (r == "won")]
    if short:
        return out
    out += ["", "WHERE IT WAS WRONG"] if wrong else ["", "It was never wrong."]
    out += ["- %s, until %s: %s %s was \"%s\" and is %s. It said: %s" % (f["date"], f["until"], f["deal_id"], company[f["deal_id"]], f["call"], "still open" if r == "open" else r, f["why"]) for f, r in wrong]
    return out


def keep(until, by):
    day = today().isoformat()
    if any(f["date"] == day and f["until"] == until.isoformat() for f in records(FORECASTS)):
        sys.exit("The forecast of today until %s is already written. One a day is enough, and nobody corrects it afterwards." % until)
    me = by or (speaker() or {}).get("id") or "agent"
    if me != "agent" and me not in {p["id"] for p in config()["people"]}:
        sys.exit("%s is not in brain.json." % me)
    if not read(FORECASTS):
        write(FORECASTS, COLUMNS[FORECASTS] + "\n")
    rows = calls(until)
    for d, call, why in rows:
        add_row(FORECASTS, {"date": day, "until": until.isoformat(), "deal_id": d["deal_id"], "call": call, "value_eur": d["value_eur"], "why": why, "by": me})
    print("\nWritten: %d deals in %s. On %s, `forecast.py score` says how right it was." % (len(rows), FORECASTS, until))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", nargs="?", choices=["score"])
    a.add_argument("--until", help="a day, like 2027-06-30")
    a.add_argument("--keep", action="store_true")
    a.add_argument("--by", default="")
    a = a.parse_args()
    if a.what == "score":
        print("\n".join(score_lines()))
        return
    if a.until and not is_date(a.until) or a.until and a.until < today().isoformat():
        sys.exit("--until is a day that has not passed, like 2027-06-30.")
    until = datetime.date.fromisoformat(a.until) if a.until else end_of_quarter(today())
    print(text(until))
    if a.keep:
        keep(until, a.by)


if __name__ == "__main__":
    main()
