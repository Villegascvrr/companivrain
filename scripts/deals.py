#!/usr/bin/env python3
"""Who is who in a deal, the plan to close it with the days of both sides, and which deals only look alive.

  python3 scripts/deals.py D0002                    who decides, uses, pays, defends and can stop it, the plan, and what is weak
  python3 scripts/deals.py check                    every open deal with something weak in it, the most money first
  python3 scripts/deals.py who D0002 P0033 --role pays --stance neutral --why "I0103, signs the invoices"
  python3 scripts/deals.py who D0002 "whoever runs the second kitchen" --role uses      somebody whose name we do not have yet
  python3 scripts/deals.py plan D0002 --theirs "Elodie reads the terms" --on 2027-03-22
  python3 scripts/deals.py plan D0002 --ours "Send the invoice" --by manolo --on 2027-03-24

Who is who is crm/buyers.csv, one row for each thing somebody does: the owner of a small place decides, pays and uses, and that is three rows.
The plan is rows of crm/follow-ups.csv, `waiting` for theirs, so the radar brings them out on their day. How to work a deal is in playbooks/deal.md.
"""
import argparse
import datetime
import re
import sys

from common import BUYERS, COMPANIES, DEALS, FOLLOW_UPS, LOG, PEOPLE, add_row, closed, config, edit_row, first_stage, pipeline_of, plain, read, records, stage_text, stages_of, talked_to, today, write
from outside import flat, quoted, warning
from proof import table
from validate import COLUMNS, ROLES, is_date

DOES = {"decides": "decides", "uses": "uses it", "pays": "pays", "defends": "defends us", "can-stop": "can stop it"}
STANCES = ("for", "neutral", "against", "unknown")
NEGOTIATION = "playbooks/negotiation.md"
UNSURE = re.compile(r"\(inferred\)|\bunknown\b|\bask\b", re.I)
FEW = 8  # people in a company from which one contact is too few. Our choice


def deal_of(ref):
    """A deal by its id, or the open one of a company said by id or by name."""
    deals, over = records(DEALS), closed()
    hit = [d for d in deals if d["deal_id"] == ref]
    if not hit:
        named = {c["company_id"] for c in records(COMPANIES) if ref == c["company_id"] or plain(ref) in plain(";".join((c["name"], c["aliases"])))}
        hit = [d for d in deals if d["company_id"] in named]
        hit = [d for d in hit if d["stage"] not in over] or hit
    if len(hit) != 1:
        sys.exit("No deal is %r. Look with crm.py find." % ref if not hit else "That is %s. Say which one." % ", ".join("%s (%s)" % (d["deal_id"], d["name"]) for d in hit))
    return hit[0]


def people_in(company):
    """How many people work there, from what the CRM says about its size, or None."""
    n = re.match(r"\D{0,12}(\d+)\s*(people|staff|employees)", company.get("size", ""))
    return int(n[1]) if n else None


def spoke(company_id):
    """{person: the last day they said or did something} at one company."""
    return talked_to(i for i in records(LOG) if i["company_id"] == company_id)


def group(deal):
    return [b for b in records(BUYERS) if b["deal_id"] == deal["deal_id"]]


def given(deal):
    """What we gave in this deal and got nothing for, as the page of negotiation says."""
    return [(r + [""] * 5)[1] for r in table(read(NEGOTIATION), "what we have given") if r and deal["deal_id"] in r[0] and not re.search(r"\w", (r + [""] * 5)[2].replace("nothing", ""))]


def asks_for_money(deal):
    """Is the price already on the table? From the first stage that needs a value."""
    stages = stages_of(deal)
    first = next((n for n, s in enumerate(stages) if "value_eur" in s["needs"]), len(stages))
    return next((n for n, s in enumerate(stages) if s["id"] == deal["stage"]), -1) >= first


def weak(deal):
    """[(what is weak, what to do)] in an open deal, the worst first."""
    out, now = [], today()
    company = next((c for c in records(COMPANIES) if c["company_id"] == deal["company_id"]), {})
    who, talked = group(deal), spoke(deal["company_id"])
    names = {p["person_id"]: p["name"] for p in records(PEOPLE)}
    does = lambda role: [b for b in who if b["role"] == role]
    last = max(talked.values(), default="")
    stage = next((s for s in config()["stages"] if s["id"] == deal["stage"]), {})
    quiet = int(stage.get("quiet_days") or config().get("quiet_days") or 14)
    silent = (now - datetime.date.fromisoformat(last or deal["opened"])).days
    money, first = asks_for_money(deal), deal["stage"] == first_stage((pipeline_of(deal) or {}).get("id"))
    decides = does("decides")
    if first and not who:
        return [("their last word was %d days ago" % silent, "a question they can answer with no, or close it")] if silent > quiet else []
    if not decides and (not deal["decision_maker"] or UNSURE.search(deal["decision_maker"])):
        out.append(("nobody knows who decides", "ask how they bought the last thing like this, and who said yes"))
    for b in decides:
        if b["person_id"] and b["person_id"] not in talked:
            out.append(("%s decides and has never spoken to us" % names.get(b["person_id"], b["who"]), "ask who we talk to for a meeting with both"))
        elif UNSURE.search(b["why"]):
            out.append(("that %s decides is ours, nobody said it" % (b["who"] or names.get(b["person_id"])), "ask who else has to agree"))
    size = people_in(company)
    if money and len(talked) < 2 and (size is None or size >= FEW):
        out.append(("it hangs on one person%s" % (", in a company of %d" % size if size else ""), "ask to meet whoever uses it, or whoever pays"))
    for b in who:
        if b["stance"] == "against":
            out.append(("%s is against it" % (b["who"] or names.get(b["person_id"])), "ask what would have to be true"))
    if money and len({b["person_id"] or b["who"] for b in who}) > 1 and not does("defends"):
        out.append(("nobody there speaks for us when we are not in the room", "give the one who gains most the page to show"))
    agreed = deal["their_move"] == "them" and is_date(deal["next_date"]) and deal["next_date"] >= now.isoformat()  # they said "not before April", and it is not April
    if silent > quiet and not agreed:
        out.append(("their last word was %d days ago" % silent, "a question they can answer with no"))
    if not is_date(deal["next_date"]) or not deal["next_step"].strip():
        out.append(("it has no next step", "one thing with a day, or close it"))
    elif deal["next_date"] < now.isoformat():
        out.append(("its next step was for %s" % deal["next_date"], "do it today, or give it a day that is true"))
    out += [("we gave \"%s\" for nothing" % g, "nothing else without something in exchange") for g in given(deal)]
    return out


def plan(deal):
    """The rows of the plan, by day. Without a plan of its own, what is open with that company."""
    rows = [f for f in records(FOLLOW_UPS) if f["company_id"] == deal["company_id"]]
    own = [f for f in rows if "close plan " + deal["deal_id"] in f["source"]]
    return sorted(own or [f for f in rows if f["status"] in ("open", "waiting")], key=lambda f: f["due"]), bool(own)


def shown(deal):
    company = next((c for c in records(COMPANIES) if c["company_id"] == deal["company_id"]), {})
    out = ["%s %s, %s. %s %s in %s" % (deal["deal_id"], company.get("name", ""), deal["name"], deal["value_eur"] or "no value", config()["currency"], stage_text(deal["stage"]))]
    talked, names = spoke(deal["company_id"]), {p["person_id"]: p for p in records(PEOPLE)}
    out.append("\nWHO IS WHO")
    who = group(deal)
    for role in ROLES:
        rows = [b for b in who if b["role"] == role]
        out += ["- %s: %s, %s. %s%s" % (DOES[role], b["who"], b["stance"], quoted(b["why"]) + warning(b["why"]), " (last word %s)" % talked[b["person_id"]] if b["person_id"] in talked else "" if not b["person_id"] else " (has never spoken to us)") for b in rows]
        if not rows:
            out.append("- %s: UNKNOWN%s" % (DOES[role], ". The deal says %s" % deal["decision_maker"] if role == "decides" and deal["decision_maker"] else ""))
    rest = [p["name"] for i, p in names.items() if p["company_id"] == deal["company_id"] and i not in {b["person_id"] for b in who}]
    if rest:
        out.append("- also there, with no place yet: %s" % ", ".join(rest))
    if deal["stage"] in closed():
        return "\n".join(out)
    rows, own = plan(deal)
    out.append("\nTHE PLAN" if own else "\nTHERE IS NO PLAN WITH THEM. What is open:")
    out += ["- %s %-6s %s%s" % (f["due"], "THEY" if f["status"] == "waiting" else f["owner"], flat(f["what"]) + warning(f["what"]), "" if f["status"] in ("open", "waiting") else " (%s)" % f["status"]) for f in rows] or ["- nothing"]
    if own and not any(f["status"] == "waiting" for f in rows):
        out.append("  Nothing in it is theirs, so it is our list and not a plan.")
    bad = weak(deal)
    out.append("\nWEAK" if bad else "\nNothing weak that a count can see. It does not know what they think.")
    out += ["- %s. Do: %s" % x for x in bad]
    return "\n".join(out)


def check():
    names, out = {c["company_id"]: c["name"] for c in records(COMPANIES)}, []
    over = closed()
    for d in records(DEALS):
        bad = weak(d) if d["stage"] not in over else []
        if bad:
            out.append((float(d["value_eur"] or 0), d, bad))
    open_ = [d for d in records(DEALS) if d["stage"] not in over]
    print("%d of %d open deals have something weak." % (len(out), len(open_)))
    for value, d, bad in sorted(out, key=lambda x: (-asks_for_money(x[1]), -x[0], x[1]["deal_id"])):
        print("- %s %s, %.0f, %s: %s. Do: %s" % (d["deal_id"], names.get(d["company_id"], ""), value, stage_text(d["stage"]), "; ".join(b for b, _ in bad), bad[0][1]))


def add_who(a):
    deal = deal_of(a.deal)
    people = {p["person_id"]: p for p in records(PEOPLE)}
    if re.fullmatch(r"P\d{4,}", a.person) and a.person not in people:
        sys.exit("There is no person %s." % a.person)
    p = people.get(a.person) or next((p for p in people.values() if p["company_id"] == deal["company_id"] and plain(p["name"]) == plain(a.person)), None)
    if p and p["company_id"] != deal["company_id"]:
        print("CAREFUL: %s works at %s, and not at the company of the deal." % (p["name"], p["company_id"]))
    row = {"deal_id": deal["deal_id"], "person_id": p["person_id"] if p else "", "who": p["name"] if p else a.person, "role": a.role, "stance": a.stance, "why": a.why, "checked": today().isoformat()}
    if not read(BUYERS):
        write(BUYERS, COLUMNS[BUYERS] + "\n")
    old = next((b for b in group(deal) if b["role"] == a.role and (b["person_id"] or plain(b["who"])) == (row["person_id"] or plain(row["who"]))), None)
    if old:
        edit_row(BUYERS, old["buyer_id"], row)
    else:
        add_row(BUYERS, row)
    print("%s %s in %s, %s. %s" % (row["who"], DOES[a.role], deal["deal_id"], a.stance, a.why or "NO PROOF: write where we know it from, with --why"))


def add_plan(a):
    deal = deal_of(a.deal)
    if not (a.theirs or a.ours):
        rows, own = plan(deal)
        print("\n".join("%s  %-6s %s%s" % (f["due"], "they" if f["status"] == "waiting" else f["owner"], f["what"], "" if f["status"] in ("open", "waiting") else " (%s)" % f["status"]) for f in rows) or "Nothing is open with them.")
        return
    if deal["stage"] in closed():
        sys.exit("%s has ended." % deal["deal_id"])
    if not a.on or not is_date(a.on):
        sys.exit("A step of the plan needs its day, --on 2027-03-24.")
    if a.by and a.by not in {p["id"] for p in config()["people"] if not p.get("left")}:
        sys.exit("%s does not work here. The steps of the customer go with --theirs." % a.by)
    row = add_row(FOLLOW_UPS, {"due": a.on, "owner": a.by or deal["owner"], "company_id": deal["company_id"], "what": a.theirs or a.ours, "kind": "deal", "status": "waiting" if a.theirs else "open", "source": "close plan " + deal["deal_id"]})
    print("%s, %s: %s (%s)" % (a.on, "theirs" if a.theirs else a.by or deal["owner"], a.theirs or a.ours, row))


def main():
    if len(sys.argv) == 2 and sys.argv[1] not in ("check", "who", "plan", "-h", "--help"):
        print(shown(deal_of(sys.argv[1])))
        return
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what", required=True)
    s.add_parser("check")
    w = s.add_parser("who")
    w.add_argument("deal")
    w.add_argument("person")
    w.add_argument("--role", choices=ROLES, required=True)
    w.add_argument("--stance", choices=STANCES, default="unknown")
    w.add_argument("--why", default="", help="where we know it from: a contact, a meeting, their words")
    p = s.add_parser("plan")
    p.add_argument("deal")
    p.add_argument("--theirs")
    p.add_argument("--ours")
    p.add_argument("--by", default="")
    p.add_argument("--on", default="")
    a = a.parse_args()
    {"check": lambda a: check(), "who": add_who, "plan": add_plan}[a.what](a)


if __name__ == "__main__":
    main()
