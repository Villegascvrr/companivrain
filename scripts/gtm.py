#!/usr/bin/env python3
"""Go to market in one place: the way from the first customer to the next one, what yours has, and what the numbers say.

  python3 scripts/gtm.py              the map: each step, what is there and what is missing
  python3 scripts/gtm.py goal         from the goal back to the deals, the talks and the messages it takes, with your own rates
  python3 scripts/gtm.py bets         the bets of the quarter in playbooks/plan.md, against the data
  python3 scripts/gtm.py numbers      each number, what it is, what it hides, and if there are enough cases
  python3 scripts/gtm.py say decides  the words for one person in the purchase (decides, uses, pays, defends or can-stop)
  python3 scripts/gtm.py week         the lines that changed something, for the review of the week

The steps and the definitions are in scripts/data/gtm.json, and the screen "Go to market" of the app reads the same file and counts the same.
A bet is right or wrong by a sentence that this script can count, like "reached won country=Ireland since 2027-03-01 >= 2".
"""
import argparse
import collections
import datetime
import json
import math
import re
import statistics
import sys

import accounts
import deals
import forecast
import inbound
import market
import works
from common import (COMPANIES, DEALS, EXPENSES, EXPERIMENTS, FORECASTS, LOG, SOURCES, bought, closed, config, first_stage, front_matter, in_order, lost, pipeline_of, plain, queues, read, records,
                    sales, sales_pipeline, stage_name, stage_of, today, with_time, won)
from proof import CLAIMS, table
from sources import introduced, matches
from validate import ROLES, is_date

PLAN, POSITION = "playbooks/plan.md", "playbooks/positioning.md"
MONTHS = "january february march april may june july august september october november december".split()
MOST_BETS = 4  # more than these at once, and none of them gets the week. Our choice


def definitions():
    return json.loads(read("scripts/data/gtm.json"))


# ---- the goal ----

def a_day(text, now):
    """The day that a sentence says: 2027-06-30, 30 June 2027, June 30, or June (its last day). Without a year, the next one."""
    m = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text)
    if m and is_date(m[1]):
        return datetime.date.fromisoformat(m[1])
    names = "|".join(x[:3] for x in MONTHS)
    for rule in (r"\b(?P<d>\d{1,2})(?:st|nd|rd|th)?(?: of)? (?P<m>%s)[a-z]*\.?(?:,? (?P<y>\d{4}))?", r"\b(?P<m>%s)[a-z]*\.? (?P<d>\d{1,2})(?:st|nd|rd|th)?\b(?:,? (?P<y>\d{4}))?", r"\b(?P<m>%s)[a-z]*\.?(?P<d>)(?:,? (?P<y>\d{4}))?"):
        for m in re.finditer(rule % names, text, re.I):
            month = [x[:3] for x in MONTHS].index(m["m"].lower()) + 1
            for year in [int(m["y"])] if m["y"] else [now.year, now.year + 1]:
                try:
                    day = datetime.date(year, month, int(m["d"])) if m["d"] else datetime.date(year + month // 12, month % 12 + 1, 1) - datetime.timedelta(days=1)
                except ValueError:
                    break
                if m["y"] or day >= now:
                    return day
    return None


def goal():
    """{text, target, now, by} from goals.md, or None. How many we have is counted in the CRM. The app reads it the same (goalOf)."""
    said = re.search(r"^##\s+(?:the\s+)?goal\s*\n+(.*?)(?=\n#|\Z)", front_matter(read("goals.md"))[1], re.S | re.M | re.I)
    bold = said and re.search(r"\*\*(.+?)\*\*", said[1], re.S)
    if not bold:
        return None
    text = " ".join(re.sub(r"\s*\btoday:.*$", "", bold[1], flags=re.I | re.S).split())
    day = a_day(text, today())
    number = re.search(r"\d[\d.,]*\d|\d", text)
    if not number:
        return None
    target = int(re.sub(r"[.,](?=\d{3}\b)", "", number[0]).split(".")[0].split(",")[0])
    return {"text": text, "target": target, "now": len(accounts.customers()), "by": day}


def talking():
    """The open deals where they have gone past the first stage."""
    over, first = closed(), first_stage(sales_pipeline())
    return [d for d in sales() if d["stage"] not in over and d["stage"] != first]


def ended():
    return [d for d in sales() if d["stage"] in closed()]


def cycles():
    return [(datetime.date.fromisoformat(d["closed"]) - datetime.date.fromisoformat(d["opened"])).days for d in sales() if d["stage"] in won() and is_date(d.get("closed", "")) and is_date(d["opened"])]


def cold():
    """(arrived, answered, interested, recent) of the first messages to people who did not know us, in all the campaigns. Only the ones with time to be
    answered are counted, and `recent` is how many are not there yet."""
    parts = [with_time(q) for q in queues()]
    rows = [r for counted, _ in parts for r in counted]
    return len(rows), sum(r["status"] == "replied" for r in rows), sum(r["outcome"] == "interested" for r in rows), sum(len(young) for _, young in parts)


def need(n, share):
    """How many to begin to end with n, or None when nobody has ever got there."""
    return math.ceil(round(n / share, 6)) if share else None


def arithmetic():
    """Everything that `goal` says, in numbers."""
    g = goal()
    if not g:
        return None
    done, w = ended(), won()
    k, n = sum(d["stage"] in w for d in done), len(done)
    missing = max(0, g["target"] - g["now"])
    out = {**g, "missing": missing, "days": (g["by"] - today()).days if g["by"] else None, "won": k, "ended": n, "open": len(talking()),
           "first": sum(d["stage"] not in closed() for d in sales()) - len(talking())}
    if n and k:
        low, high = works.interval(k, n)
        out.update(rate=k / n, low=low, high=high, deals=need(missing, k / n), fewest=need(missing, high), most=need(missing, low),
                   give=round(out["open"] * k / n), give_low=math.floor(out["open"] * low), give_high=math.ceil(out["open"] * high))
    days = cycles()
    if days:
        out.update(cycle=statistics.median(days), quickest=min(days), slowest=max(days))
        if g["by"]:
            out["last_day"] = g["by"] - datetime.timedelta(days=math.ceil(out["cycle"]))
    arrived, answered, interested, recent = cold()
    out.update(arrived=arrived, answered=answered, interested=interested, recent=recent)
    return out


def rounded(n):
    return "%d" % round(n) if n < 100 else "%d" % (round(n / 10) * 10)


def goal_text():
    x = arithmetic()
    if not x:
        return "There is no goal with a number. Write it in goals.md, in bold, like **10 paying customers by 30 June 2027**."
    out = ["GOAL   %s. There are %d and %d are missing%s" % (x["text"].rstrip("."), x["now"], x["missing"], ", with %d days left" % x["days"] if x["days"] is not None else ". IT HAS NO DATE, so nobody can say if there is time")]
    if not x["missing"]:
        return out[0] + ". You are there. Write the next one."
    if "rate" not in x:
        return "\n".join(out + ["No deal has been won yet, so there is no rate of yours to count with. Until then, count talks and not percentages: %d open now." % x["open"]])
    out.append("RATE   %s of the deals that ended were won%s" % (works.shown(x["won"], x["ended"], False), ". Too few to trust, so look at the range and not at the middle" if x["ended"] < works.ENOUGH else ""))
    out.append("SO     %d more customers are about %d deals that come to an end, between %d and %d" % (x["missing"], x["deals"], x["fewest"], x["most"]))
    out.append("NOW    %d open deals where they have talked to us. At that rate they give %d, between %d and %d%s" % (
        x["open"], x["give"], x["give_low"], x["give_high"], ". The other %d of the %d open are only in %s" % (x["first"], x["open"] + x["first"], stage_name(first_stage(sales_pipeline()))) if x["first"] else ""))
    short = x["missing"] - x["give"]
    out.append("       " + ("ENOUGH if they end in time and the rate holds" if short <= 0 else "%d SHORT. That is about %d new deals" % (short, need(short, x["rate"]))))
    if "cycle" in x:
        out.append("TIME   From opening a deal to the yes: %g days in the middle one, %d the quickest, %d the slowest" % (x["cycle"], x["quickest"], x["slowest"]))
        if "last_day" in x:
            left = (x["last_day"] - today()).days
            out.append("       A new deal has to begin by %s to count for this goal%s" % (x["last_day"], ", %d days from now" % left if left >= 0 else ". THAT DAY HAS PASSED, so only what is open can get there"))
    recent = ". %d more are too recent to count" % x["recent"] if x["recent"] else ""
    if x["interested"]:
        per = x["arrived"] / x["interested"]
        out.append("COLD   %d first messages arrived and had time to be answered. %d were answered and %d were interested%s" % (x["arrived"], x["answered"], x["interested"], recent))
        out.append("       One who is interested costs about %s first messages%s" % (rounded(per), ", and with so few it can be twice that" if x["interested"] < 10 else ""))
        out.append("       One more customer from there is about %s messages, if they become deals as the others do" % rounded(per / x["rate"]))
    elif x["arrived"]:
        out.append("COLD   %d first messages arrived and had time to be answered. %d were answered and nobody was interested, so this way has not given a deal yet%s" % (x["arrived"], x["answered"], recent))
    elif x["recent"]:
        out.append("COLD   %d first messages arrived, and they are too recent to count" % x["recent"])
    return "\n".join(out)


# ---- the bets ----

RULE = re.compile(r"(?P<what>opened|reached (?P<stage>[\w-]+)|lost|spent)(?P<by>(?: \w+=[^=<>]+?)*)(?: since (?P<since>\d{4}-\d{2}-\d{2}))? (?P<op>>=|<=) (?P<n>\d+)")
KEYS = ("country", "type", "source", "channel", "fit", "owner", "category")


def has_profile(d):
    return any(c["kind"] == "must" for c in d["criteria"])


def of_company(fit=False):
    """{company: {country, type, source, channel, fit}}, to choose deals with. With `fit`, the tier is the one of the evidence, as in "Who we sell to", and the one of the table only without a profile."""
    first, places, world = {}, records(SOURCES), market.World() if fit else None
    tier = world.tier if world and has_profile(world.market) else lambda c: c["fit"]
    for i in sorted(records(LOG), key=in_order):
        if i["direction"] != "draft":
            first.setdefault(i["company_id"], i["channel"])
    return {c["company_id"]: {"country": c["country"], "type": c["type"], "fit": tier(c), "channel": first.get(c["company_id"], ""),
                              "source": next((p["name"] for p in places if p["match"] and matches(p["match"], c["source"])), "")} for c in records(COMPANIES)}


def fits(deal, wanted, known):
    about = {**known.get(deal["company_id"], {}), "owner": deal["owner"]}
    return all(plain(about.get(k, "")) in [plain(x.strip()) for x in v.split("|")] for k, v in wanted.items())


def measure(rule, since, until):
    """(how many, holds) of a sentence like the ones of the bets, or None when it is not one."""
    m = RULE.fullmatch(rule.strip().strip("`"))
    if not m:
        return None
    wanted = dict(p.split("=", 1) for p in re.findall(r"\w+=[^=<>]+?(?= \w+=|$)", m["by"].strip()))
    since = m["since"] or since
    if any(k not in KEYS for k in wanted) or m["stage"] and forecast.place(m["stage"]) == -1:
        return None
    if m["what"] == "spent":
        n = sum(float(e["amount_eur"] or 0) for e in records(EXPENSES) if since <= e["date"] <= until and plain(e["category"]) in [plain(x) for x in wanted.get("category", e["category"]).split("|")])
    else:
        # "reached active" is about partners and "reached won" about new sales: a stage says of which pipeline it is.
        there = m["stage"] and stage_of(m["stage"])["pipeline"]
        rows = [d for d in records(DEALS) if pipeline_of(d)["id"] == there] if there else sales()
        known, got = of_company("fit" in wanted), forecast.arrivals(rows)
        rows = [d for d in rows if fits(d, wanted, known)]
        inside = lambda v: since <= (v or "") <= until
        if m["what"] == "opened":
            n = sum(inside(d["opened"]) for d in rows)
        elif m["what"] == "lost":
            n = sum(d["stage"] in lost() and inside(d.get("closed")) for d in rows)
        elif forecast.place(m["stage"]) == 999:
            n = sum(d["stage"] in won() and inside(d.get("closed")) for d in rows)
        else:
            there = forecast.place(m["stage"])
            n = sum(inside(min([day for p, day in got.get(d["deal_id"], {}).items() if p >= there], default="") or (d.get("closed") if d["stage"] in won() else "")) for d in rows)
    return n, n >= int(m["n"]) if m["op"] == ">=" else n <= int(m["n"])


def bets():
    """[{bet, starts, right, stop, by, owner, state, says}] of the plan. The state is right, wrong, stop, open, later or unclear."""
    out, now = [], today().isoformat()
    for r in table(read(PLAN), "the bets"):
        bet, starts, right, stop, by, owner = (r + [""] * 6)[:6]
        x = {"bet": bet, "starts": starts, "right": right.strip("`"), "stop": stop.strip("`"), "by": by, "owner": owner}
        if not is_date(starts) or not is_date(by):
            out.append({**x, "state": "unclear", "says": "it needs the day it starts and the day it is decided"})
            continue
        got, against = measure(right, starts, min(by, now)), measure(stop, starts, min(by, now))
        if not got:
            out.append({**x, "state": "unclear", "says": "\"%s\" cannot be counted, so nobody will know if it was right" % right})
            continue
        n = "%g so far, and it needs %s" % (got[0], x["right"].split(" ", 1)[1].split(">=")[-1].split("<=")[-1].strip())
        state = "later" if now < starts else "stop" if against and against[1] else "right" if got[1] and (">=" in right or now > by) else "wrong" if now > by else "open"
        says = {"later": "it starts on %s" % starts, "stop": "STOP. What you said would stop it has happened: %s" % x["stop"], "right": "RIGHT, %s" % n, "wrong": "WRONG. The day has passed: %s" % n,
                "open": "%s, with %d days left" % (n, (datetime.date.fromisoformat(by) - today()).days)}[state]
        out.append({**x, "state": state, "says": says})
    return out


def beachhead():
    """(deals inside, all the open ones, value inside, value of all) of the group that the plan says goes first, or None."""
    said = front_matter(read(PLAN))[0].get("beachhead", "")
    wanted = dict((k.strip(), v.strip()) for k, v in (p.split("=", 1) for p in said.split(";") if "=" in p))
    if not wanted or any(k not in KEYS for k in wanted):
        return None
    known, open_ = of_company("fit" in wanted), [d for d in sales() if d["stage"] not in closed()]
    inside, money = [d for d in open_ if fits(d, wanted, known)], lambda rows: sum(float(d["value_eur"] or 0) for d in rows)
    return len(inside), len(open_), money(inside), money(open_)


def bets_text():
    rows, out = bets(), []
    if not rows:
        return "There are no bets in %s. A quarter with no bet is a quarter of doing the same." % PLAN
    going = [b for b in rows if b["state"] in ("open", "later", "unclear")]
    for b in rows:
        out.append("- %s (%s, by %s)\n  %s%s" % (b["bet"], b["owner"] or "NOBODY", b["by"], b["says"], ". Stop if: %s" % b["stop"] if b["state"] == "open" and b["stop"] else ". IT DOES NOT SAY WHEN TO STOP" if not b["stop"] else ""))
    if len(going) > MOST_BETS:
        out.append("%d bets at once. With more than %d, none of them gets the week." % (len(going), MOST_BETS))
    there = beachhead()
    if there:
        main = [p["name"] for p in config()["pipelines"] if p["id"] == sales_pipeline()] if len(config()["pipelines"]) > 1 else []
        out.append("The group that goes first is %d of %d open deals%s, and %s of %s %s." % (there[0], there[1], " in " + main[0] if main else "", "{:,.0f}".format(there[2]), "{:,.0f}".format(there[3]), config()["currency"]))
    elif read(PLAN):
        out.append("The plan does not say which group goes first, so nobody can tell if you are working on it (`beachhead` in its header, like type=restaurant; fit=A).")
    age = front_matter(read(PLAN))[0].get("updated", "")
    if is_date(age) and (today() - datetime.date.fromisoformat(age)).days > 45:
        out.append("Nobody has touched the plan since %s." % age)
    return "\n".join(out)


# ---- the numbers ----

def median(v):
    return statistics.median(v) if v else None


def numbers():
    """{id: {value, n, says}} of each number of gtm.json. `value` is None when it cannot be counted, and `says` why."""
    done, w, currency = ended(), won(), config()["currency"]
    signed = [d for d in done if d["stage"] in w]
    worth = [float(d["value_eur"] or 0) for d in signed]
    rule = config()["gtm"]
    out = {}

    def put(i, value, n, says):
        out[i] = {"value": value, "n": n, "says": says}
    if done:
        put("win_rate", len(signed) / len(done), len(done), works.shown(len(signed), len(done), False))
    else:
        put("win_rate", None, 0, "no deal has ended yet")
    days = cycles()
    put("cycle", median(days), len(days), "%g days, from %d to %d, in %d deals" % (median(days), min(days), max(days), len(days)) if days else "no deal has been won yet")
    put("value", median(worth), len(worth), "%s %s, in %d customers" % ("{:,.0f}".format(median(worth)), currency, len(worth)) if worth else "no deal has been won yet")
    per = collections.Counter()
    for c, own in accounts.customers():
        per[c["name"]] = sum(float(d["value_eur"] or 0) for d in own)
    top = min(per.items(), key=lambda x: (-x[1], x[0])) if per and sum(per.values()) else None
    put("biggest", top[1] / sum(per.values()) if top else None, len(per), "%.0f%%, %s, of %d customers" % (100 * top[1] / sum(per.values()), top[0], len(per)) if top else "there are no customers yet")
    g, open_ = goal(), talking()
    missing = max(0, g["target"] - g["now"]) if g else 0
    put("coverage", len(open_) / missing if missing else None, len(open_), "%.1f, %d open deals for the %d that are missing" % (len(open_) / missing, len(open_), missing) if missing else "the goal is reached" if g else "there is no goal to compare with")
    alone = market.hanging(market.World())
    put("alone", len(alone) / len(open_) if open_ else None, len(open_), "%d of %d" % (len(alone), len(open_)) if open_ else "no open deal is past the first stage")
    paid = [e for e in records(EXPENSES) if e["category"] in rule["cost_categories"] and is_date(e["date"])]
    since = min((e["date"] for e in records(EXPENSES) if is_date(e["date"])), default="")
    got = [d for d in signed if since and since <= d.get("closed", "")]
    total = sum(float(e["amount_eur"] or 0) for e in paid)
    cost = total / len(got) if got and total else None
    put("cost", cost, len(got), "%s %s: %s in %s since %s, for %d customers" % ("{:,.0f}".format(cost), currency, "{:,.0f}".format(total), " and ".join(rule["cost_categories"]), since, len(got)) if cost else
        "nothing is spent in %s, or nobody was won since the first expense" % " or ".join(rule["cost_categories"] or ["any kind"]))
    leaves = median(worth) * rule["margin"] / 100 / 12 if worth and rule["margin"] else None
    back = cost / leaves if cost and leaves else None
    put("payback", back, len(got) if back else 0, "%.1f months, with a customer that leaves %s %s a month" % (back, "{:,.0f}".format(leaves), currency) if back else "the margin is not in Settings, Go to market" if not rule["margin"] else "it needs the cost and the value")
    yearly = [d for d in signed if is_date(d.get("closed", "")) and (today() - datetime.date.fromisoformat(d["closed"])).days >= 365 or d.get("ended")]
    stay = [d for d in yearly if not d.get("ended")]
    put("kept", len(stay) / len(yearly) if yearly else None, len(yearly), works.shown(len(stay), len(yearly), False) if yearly else "nobody has been a customer for a year yet")
    brought = {c["company_id"] for _, rows in introduced() for c in rows}
    came = [d for d in signed if d["company_id"] in brought]
    put("referred", len(came) / len(signed) if signed else None, len(signed), "%d of %d" % (len(came), len(signed)) if signed else "no deal has been won yet")
    strangers = inbound.strangers()
    waited = median([s["waited"] for s in strangers])
    put("answer", waited, len(strangers), "%g working days, in %d companies" % (waited, len(strangers)) if strangers else "nobody has written first yet")
    return out


def numbers_text():
    got, out = numbers(), []
    for d in definitions()["numbers"]:
        x = got[d["id"]]
        few = x["value"] is not None and x["n"] < d["enough"]
        out.append("%s: %s%s\n  Is: %s\n  Hides: %s" % (d["name"], x["says"], ". Too few, it needs %d" % d["enough"] if few else "", d["exactly"], d["hides"]))
    return "\n".join(out)


# ---- the map ----

def said(path):
    """A page that somebody has filled in. A new brain has them with the word Unknown."""
    body = front_matter(read(path))[1]
    return bool(re.sub(r"^#.*$", "", body, flags=re.M).strip()) and not re.search(r"^Unknown\b", body, re.M)


def holds(check):
    if "goal" in check:
        g = goal()
        return bool(g and g["by"])
    if "setting" in check:
        return bool(config()["gtm"].get(check["setting"]))
    if "profile" in check:
        return has_profile(market.load())
    if "said" in check:
        return said(check["said"])
    if "table" in check:
        return len(table(read(check["table"]), check["under"])) >= check["rows"]
    rows = records(check["file"]) if read(check["file"]) else []
    only = {"talks": lambda r: r["direction"] == "both", "won": lambda r: r["stage"] in bought()}.get(check.get("only"), bool)
    return sum(map(only, rows)) >= check["rows"]


def facts():
    """{step: what the data says of it today, in a few words}. Only what can be counted, and nothing for the rest."""
    s = lambda n, one, many=None: "%d %s" % (n, one if n == 1 else many or one + "s")
    now, companies, open_ = today().isoformat(), records(COMPANIES), [d for d in sales() if d["stage"] not in closed()]
    fresh = lambda days: (today() - datetime.timedelta(days=days)).isoformat()
    out = {}
    world = market.World()
    if companies and has_profile(world.market):
        n, buyers = market.best(world)
        out["who"] = "%d of the %s that could buy %s %s" % (n, s(buyers, "company", "companies"), "is" if n == 1 else "are", world.levels[0])
    if companies:
        out["find"] = "%s, and %d came through somebody" % (s(len(companies), "company", "companies"), len({c["company_id"] for _, rows in introduced() for c in rows}))
    say = [(r + [""] * 6)[4] for r in table(read(POSITION), "words for each")]
    if say:
        out["why"] = "%d of %s for the people who buy have a proof" % (sum(bool(p) and not p.lower().startswith("none") for p in say), s(len(say), "sentence"))
    count = collections.Counter(b["state"] for b in bets())
    if count:
        out["plan"] = ", ".join("%d %s" % (count[k], w) for k, w in (("open", "open"), ("right", "right"), ("wrong", "wrong"), ("stop", "to stop"), ("later", "later"), ("unclear", "nobody can count")) if count[k])
    gave = [d for d in records(DEALS) if any(d["deal_id"] in r[0] for r in table(read(deals.NEGOTIATION), "what we have given"))]
    if gave:
        out["price"] = "something was given in %s, and in %d of them for nothing" % (s(len(gave), "deal"), sum(bool(deals.given(d)) for d in gave))
    arrived, answered, _, _ = cold()
    if arrived:
        out["reach"] = "%d of %s answered" % (answered, s(arrived, "first message"))
    waiting = [x["waited"] for x in inbound.strangers() if not x["answered"]]
    out["inbound"] = "%s now, %s %s" % (s(len(waiting), "waits", "wait"), "the longest for" if len(waiting) > 1 else "for", s(max(waiting), "working day")) if waiting else "nobody is waiting"
    talks = sum(i["direction"] == "both" and fresh(30) < i["date"] <= now for i in records(LOG))
    out["talk"] = "%s in the last 30 days" % s(talks, "talk")
    if open_:
        unsure = sum(not any(b["role"] == "decides" for b in deals.group(d)) and (not d["decision_maker"] or bool(deals.UNSURE.search(d["decision_maker"]))) for d in open_)
        out["deal"] = "%s, and in %d nobody knows who decides" % (s(len(open_), "open deal"), unsure)
    kept = sorted({f["date"] for f in records(FORECASTS)}) if read(FORECASTS) else []
    if kept:
        done = [r for f, r in forecast.scored() if f["call"] in ("in", "likely")]
        out["close"] = "the last forecast is from %s%s" % (kept[-1], ". Of what it gave as sure, %d of %d came" % (sum(r == "won" for r in done), len(done)) if done else "")
    out["start"] = "%s in the last 90 days" % s(sum(d["stage"] in won() and fresh(90) < d.get("closed", "") <= now for d in sales()), "new customer")
    left = len({d["company_id"] for d in records(DEALS) if d.get("ended") and d["stage"] in bought()})
    out["grow"] = "%s, and %s left" % (s(len(accounts.customers()), "customer"), left or "nobody has")
    tests = collections.Counter(e["status"] for e in (records(EXPERIMENTS) if read(EXPERIMENTS) else []))
    if tests:
        out["learn"] = "%s running, %d finished" % (s(tests["running"], "test"), tests["done"])
    return out


def steps():
    """Each step of gtm.json with its state (there, half or missing), what it lacks and what the data says of it today."""
    out, today_ = [], facts()
    for s in definitions()["steps"]:
        lacks = [c["need"] for c in s["checks"] if not holds(c)]
        out.append({**s, "now": today_.get(s["id"], ""), "lacks": lacks, "state": "there" if not lacks else "missing" if len(lacks) == len(s["checks"]) else "half"})
    return out


def map_text():
    rows = steps()
    out = ["%d of %d steps are there" % (sum(s["state"] == "there" for s in rows), len(rows))]
    for n, s in enumerate(rows, 1):
        out.append(("%2d. %-28s %-8s %s" % (n, s["name"], {"there": "there", "half": "HALF", "missing": "MISSING"}[s["state"]], "; ".join(s["lacks"]) or s["now"])).rstrip())
        if s["lacks"]:
            out.append("    Say: \"%s\"" % s["fill"])
    if any(s["lacks"] for s in rows):
        out.append("Begin with the first one that is not there. The ones below use it.")
    return "\n".join(out)


# ---- the words ----

def words(role):
    page = read(POSITION)
    rows = [r + [""] * 6 for r in table(page, "words for each")]
    hit = [r for r in rows if plain(r[0]).replace(" ", "-").startswith(role)]  # "Can stop it" is can-stop
    if not hit:
        sys.exit("%s has no words for \"%s\" yet. They go in the table \"Words for each one\", with the skill position." % (POSITION, role))
    out = []
    for r in hit:
        out.append("%s, %s\n  Worries about: %s\n  Say: %s\n  Proof: %s\n  Ask: %s" % (r[0].upper(), r[1], r[2], r[3], r[4] or "NONE. Do not say it as a fact", r[5]))
    return "\n".join(out)


def unproved():
    """The proofs of the page of positioning that are not a sentence of claims.md, nor a page of this brain."""
    may, out = [plain(r[0]) for r in table(read(CLAIMS), "what we may say")], []
    for heading, cell in (("why us", 2), ("words for each", 4)):
        for r in table(read(POSITION), heading):
            text = (r + [""] * 6)[cell]
            bare = plain(re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)).strip(" .\"")
            if bare and bare != "none yet" and "](" not in text and not any(bare in m for m in may):
                out.append("%s: \"%s\"" % (r[0], text))
    return out


def week():
    """What somebody has to know this week, and nothing that did not change."""
    out = [goal_text().split("\n")[0]]
    x = arithmetic()
    if x and "last_day" in x and x["missing"] and 0 <= (x["last_day"] - today()).days <= 21:
        out.append("A new deal has to begin by %s to count for the goal. Three weeks or less." % x["last_day"])
    out += ["BET %s. %s" % (b["bet"], b["says"]) for b in bets() if b["state"] in ("right", "wrong", "stop", "unclear")]
    waiting = [s for s in inbound.strangers() if not s["answered"] and s["waited"] > config()["gtm"]["answer_days"]]
    out += ["WAITING %s wrote first and has waited %d working days." % (s["name"], s["waited"]) for s in waiting]
    out += ["TEST %s %s: its day has come, close it." % (e["experiment_id"], e["name"]) for e in records(EXPERIMENTS) if e["status"] == "running" and e["decide_by"] <= today().isoformat()]
    out += ["CUSTOMER %s: %s." % (c["name"], a["reasons"][0]) for c, _, a in accounts.everybody() if a["care"]]
    return "\n".join(out)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", nargs="?", choices=["map", "goal", "bets", "numbers", "say", "week"], default="map")
    a.add_argument("role", nargs="?", choices=ROLES)
    a.add_argument("--json", action="store_true", help="for the app and its tests")
    a = a.parse_args()
    if a.json:
        plainly = lambda v: v.isoformat() if isinstance(v, datetime.date) else str(v)
        data = {"map": steps, "goal": arithmetic, "bets": bets, "numbers": numbers}.get(a.what)
        print(json.dumps(data() if data else None, default=plainly, ensure_ascii=False))
        return
    if a.what == "say":
        print(words(a.role) if a.role else "\n\n".join(words(r) for r in dict.fromkeys(plain(r[0]).replace(" ", "-") for r in table(read(POSITION), "words for each"))) or "There are no words yet.")
        loose = unproved()
        if loose:
            print("\nNOT CLEARED in %s, so it does not go outside as a fact:\n%s" % (CLAIMS, "\n".join("- " + x for x in loose)))
        return
    print({"map": map_text, "goal": goal_text, "bets": bets_text, "numbers": numbers_text, "week": week}[a.what]())


if __name__ == "__main__":
    main()
