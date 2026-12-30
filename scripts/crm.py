#!/usr/bin/env python3
"""The CRM from the command line. The tables are the CSV files in crm/, this only saves typing and mistakes.

  crm.py find "acme"                       search companies and people by any of their names
  crm.py show C0001 | "Ana Ruiz"           everything about one company or person, in one page
  crm.py next-id deals                     the next free id of a table
  crm.py log --company C0001 --person P0001 --channel call --direction in --by ana "What was said"
  crm.py draft --person P0002 --channel email --by ana [--subject "..."] < message.txt     check a message and note it as not sent
  crm.py draft --id I0123 < message.txt    the same draft with another text, checked again. The rest of its row stays
  crm.py sent I0123 [--remind 2027-03-19]  the person says it went out. With --remind, what asked for it is done and the deal waits for them
  crm.py move D0001 "Proposal" --value 900 --date 2027-03-18      to a stage, by its name or id. Refuses if it lacks its data
  crm.py move D0001 "Intro call" --pipeline Partners    to a stage of another pipeline
  crm.py deal "Acme" "Forty seats" --by ana [--pipeline Expansion] [--stage Discovery] [--value 900] [--next "Call Ana" --on 2027-03-18]     a new deal
  crm.py move D0001 lost --reason "He pays 25% less next door" --kind Price
  crm.py move D0001 won --set order_number=4417                   any other column, also your own fields
  crm.py step "Ana Ruiz" "Yes, all six" --by ben --stage won --set order_number=4417 --done F0012 --next "Order them" --on 2027-03-18 --owner kim
                                           one thing that happened: notes it, moves the deal, closes what was waiting and opens what comes next
  crm.py task kim "Check the box" --from ben --on 2027-03-18 --company C0001     something for somebody of the team, or for yourself
  crm.py done F0012                        a follow-up is done. With --dropped, nobody has to do it any more
  crm.py answer N0002 "It is five weeks now, in the note and in STATE.md" --by agent     what was done with a correction, and it is closed
                                           --dropped if it was not right, --ask if it is a question to who wrote it, and it stays open
  crm.py merge C0012 C0031                 the same company, or person, twice: what would change if the second one goes into the first. --write does it
  crm.py undo | undo 12                    takes back the last change of this script, or the one with that number
  crm.py funnel [--pipeline Partners]      deals and value per stage, one pipeline after another
  crm.py check                             what does not add up
"""
import argparse
import collections
import datetime
import re
import sys

import guard
import join_rows
import proposals
import kept
import undo
from outside import flat, quoted, warning
from common import (BUYERS, COMMENTS, COMPANIES, DEALS, DO_NOT_CONTACT, EXPENSES, FOLLOW_UPS, LOG, PEOPLE, ROUTINE_LOG, ROUTINE_SETTLED, SUBSCRIPTIONS, add_row, closed, config, days_from_now,
                    edit_row, first_stage, in_pipeline, in_order, my_turn, named, need_columns, next_id, own_tables, parse, pipeline_of, plain, queues, read, records, said_before, stage_name,
                    today, tokens, where, with_words)
from validate import CLOSING, PIPELINE, bad_value, custom_fields, is_date

SHORT = {"companies": COMPANIES, "people": PEOPLE, "deals": DEALS, "interactions": LOG, "follow-ups": FOLLOW_UPS,
         "expenses": EXPENSES, "subscriptions": SUBSCRIPTIONS, "routine-log": ROUTINE_LOG, "routine-settled": ROUTINE_SETTLED, "queue": "queue"}


def index(path):
    rows = records(path)
    return {r[next(iter(r))]: r for r in rows}


def find(query):
    q = plain(query)
    hits = [(r, k) for path, k in ((COMPANIES, "company_id"), (PEOPLE, "person_id")) for r in records(path)
            if q in plain(" ".join((r["name"], r["aliases"], r[k], r.get("email", ""))))]
    for r, k in hits:
        print("%s %s. %s" % (r[k], r["name"], r["notes"]))
    if not hits:
        print("Nobody called %r. Try a shorter form before you create it." % query)
    return hits


def resolve(ref):
    """An id or a name -> (company row or None, person row or None). Stops when it is not clear who is meant."""
    companies, people, doubts = named(ref)
    if doubts or len(companies) > 1 or len(people) > 1:
        who = [p for l in doubts.values() for p in l] + people + companies
        sys.exit("%r could be %s. Use the id." % (ref, ", ".join(
            "%s (%s)" % (w["name"], w.get("person_id") or w["company_id"]) for w in who)))
    if not companies and not people:
        sys.exit("Nobody called %r. Try: crm.py find" % ref)
    person = people[0] if people else None
    company = companies[0] if companies else index(COMPANIES).get(person["company_id"]) if person else None
    return company, person


def mentions(*names):
    wanted = ["  %s  " % "  ".join(tokens(n)) for n in names if n]
    for path, d in kept.documents().items():
        if any(w in d["body"] for w in wanted):
            yield path, d["meta"].get("title", path)


def contacts(mine, last):
    log = sorted(mine, key=in_order)
    return ["LAST %d OF %d CONTACTS" % (min(last, len(log)), len(log)),
            *("  %s %s %s %s: %s%s" % (i["interaction_id"], i["date"], i["channel"], i["direction"], quoted(i["summary"]),
                                       (warning(i["summary"]) if i["direction"] != "out" else "") + ("\n    Translated: " + quoted(i["translation"]) if i.get("translation") else ""))
              for i in log[-last:])]


def own(table, row, indent="  "):
    """The fields this company added, in one line, when there is something in them."""
    said = ["%s: %s" % (f["name"], quoted(row[f["id"]])) for f in custom_fields(table) if row.get(f["id"])]
    return [indent + ". ".join(said)] if said else []


def card(ref, last=6):
    company, person = resolve(ref)
    out = []
    never = {r["address"].lower(): r for r in records(DO_NOT_CONTACT)}
    people = [p for p in records(PEOPLE) if company and p["company_id"] == company["company_id"]]
    if company:
        out.append("%s %s, %s %s, fit %s. %s" % (company["company_id"], flat(company["name"], 120), company["type"],
                                               company["country"], company["fit"], quoted(company["notes"]) + warning(company["notes"])))
        out += own("companies", company)
        import market
        out += market.short(company)
    for p in people or ([person] if person else []):
        out.append("  %s %s, %s. Prefers %s. %s" % (p["person_id"], flat(p["name"], 120), flat(p["role"], 80), p["prefers"] or "unknown", quoted(p["notes"]) + warning(p["notes"])))
        stop = never.get(p["email"].lower()) or never.get(p["email"].lower().split("@")[-1]) if p["email"] else None
        if stop:
            out.append("    DO NOT WRITE TO THEM. %s, %s" % (stop["date"], quoted(stop["reason"])))
        out += own("people", p, "    ")
    if company:
        cid = company["company_id"]
        for d in records(DEALS):
            if d["company_id"] == cid:
                out.append("DEAL %s %s, stage %s, %s %s, move is on %s. Next: %s %s" % (
                    d["deal_id"], flat(d["name"], 120), where(d["stage"]), d["value_eur"] or "no value yet",
                    config()["currency"] if d["value_eur"] else "", d["their_move"], d["next_date"], quoted(d["next_step"])))
                out += own("deals", d)
                names = {p["person_id"]: p["name"] for p in people}
                who = [b["role"] + " " + flat(names.get(b["person_id"]) or b["who"], 80) + (" (%s)" % b["stance"] if b["stance"] else "") for b in records(BUYERS) if b["deal_id"] == d["deal_id"]]
                if who:
                    out.append("  WHO IS WHO " + ", ".join(who))
        out += ["FOLLOW-UP %s %s %s: %s (%s)" % (f["followup_id"], f["due"], f["owner"], quoted(f["what"]) + warning(f["what"]), f["status"])
                for f in records(FOLLOW_UPS) if f["company_id"] == cid and f["status"] in ("open", "waiting")]
        for path, t in own_tables().items():
            out += ["%s %s %s. %s" % (t["name"].upper(), r["row_id"], r[t["columns"][0]["id"]], ", ".join(
                "%s: %s" % (c["name"], r[c["id"]]) for c in t["columns"][1:] if r.get(c["id"]) and c["type"] != "company"))
                for r in (records(path) if any(c["type"] == "company" for c in t["columns"]) else []) if r.get("company_id") == cid]
        out += contacts((i for i in records(LOG) if i["company_id"] == cid), last)
        files = list(mentions(company["name"], *company["aliases"].split(";"), *(p["name"] for p in people)))
        if files:
            out.append("FILES THAT MENTION THEM")
            out += ["  %s (%s)" % (path, flat(title, 120)) for path, title in files]
    else:
        out += contacts((i for i in records(LOG) if i["person_id"] == person["person_id"]), last)
    return "\n".join(out)


def words(col):
    """The name of a column: the one a field of this company was given, or its own."""
    return next((f["name"] for f in custom_fields("deals") if f["id"] == col), col.replace("_", " "))


def stage_gaps(deal, stage):
    needs = next((s["needs"] for s in config()["stages"] if s["id"] == stage), [])
    return [n for n in needs if not deal.get(n)]


def pick(items, said, what, where):
    """One of a list by its id or its name. Stops with the list when it is none of them."""
    live = [x for x in items if not x.get("off")]
    for same in (lambda x: x["id"] == said, lambda x: plain(x["name"]) == plain(said), lambda x: plain(x["id"]) == plain(said)):
        hits = [x["id"] for x in live if same(x)]
        if len(hits) == 1:
            return hits[0]
    sys.exit("There is no %s %r. They are: %s. They are changed in %s." % (what, said, ", ".join(
        x["name"] if plain(x["name"]) == plain(x["id"]) else "%s (%s)" % (x["name"], x["id"]) for x in live), where))


def what_it_takes(stage):
    """What a stage means and what they have to have done to get there, in the words of brain.json."""
    s = next((s for s in config()["stages"] if s["id"] == stage), {})
    return " ".join("%s: %s." % (k, s[c].rstrip(".")) for k, c in (("It means", "about"), ("What they did to get there", "proof")) if s.get(c))


def goes_to(said, pipeline, here, refused, what):
    """The id of the stage somebody said, looked for in one pipeline. Two of them can have a stage with the same name, and nobody changes pipeline by accident."""
    pipes = config()["pipelines"]
    settings = "Settings, Pipeline, or with scripts/settings.py"
    to = next(p for p in pipes if p["id"] == pick(pipes, pipeline, "pipeline", settings)) if pipeline else here
    if not said:
        return first_stage(to["id"])
    same = lambda s: plain(said) in (plain(s["name"]), plain(s["id"]))
    if to and not any(map(same, to["stages"])):
        others = [p for p in pipes if any(map(same, p["stages"]))]
        if len(others) == 1 and what == "a new deal" and not pipeline:  # nothing crosses, and there is only one place it can be
            to = others[0]
        elif others:
            sys.exit('%s. %s is a stage of %s, and %s is in %s. If it goes there: %s' % (
                refused, next(s["name"] for s in others[0]["stages"] if same(s)), " and of ".join(p["name"] for p in others), what, to["name"],
                " or ".join('--pipeline "%s"' % p["name"] for p in others)))
    return pick(to["stages"] if to else [], said, "stage", settings)


def closing(was, deal):
    """What follows from a move to or from a closed stage: when it closed, where it was lost, and nothing next."""
    if was["stage"] == deal["stage"]:
        return {}
    stage = {s["id"]: s for s in config()["stages"]}
    shut = lambda d: bool(stage.get(d["stage"], {}).get("closed"))
    lost = lambda d: stage.get(d["stage"], {}).get("result") == "lost"
    gone = {"lost_reason": ""} if lost(was) and not lost(deal) else {}
    if not shut(deal):
        return {**dict.fromkeys(CLOSING, ""), **gone}
    needs = stage[deal["stage"]]["needs"]
    out = {"closed": was.get("closed", "") if shut(was) else today().isoformat(), "lost_from": "", **gone, **{c: "" for c in ("their_move", "next_step", "next_date") if c not in needs}}
    if lost(deal):
        out["lost_from"] = was.get("lost_from", "") if shut(was) else was["stage"]
        if stage.get(out["lost_from"], stage[deal["stage"]])["pipeline"] != stage[deal["stage"]]["pipeline"]:
            out["lost_from"] = ""  # it was lost in this pipeline, and no stage of another one says where
    else:
        out["lost_kind"] = ""
    return out


def message_of(summary):
    """The message itself, out of the note around it: DRAFT, not sent: "Hi..." """
    text = re.sub(r'^draft[^:"]*:\s*', "", summary, flags=re.I).strip()
    quoted = re.match(r'^"(.*)"$', text, re.S)
    return quoted.group(1) if quoted else text


def then_of(stage):
    """What a stage asks to do as soon as a deal comes in: (what, the day, the kind), or None. It is chosen in Settings, Pipeline."""
    then = next((s.get("then") for s in config()["stages"] if s["id"] == stage), None)
    return then and (then["what"].strip(), (today() + datetime.timedelta(days=then["days"])).isoformat(), then.get("kind") or "admin")


def opened_by(deal, new):
    """A deal that has closed has nothing next, so what the stage asks for is a task of its owner. The new row, or None."""
    then = then_of(new["stage"]) if new["stage"] in closed() and deal["stage"] not in closed() else None
    if not then:
        return None
    owner = {**deal, **new}["owner"]
    return '%s for %s on %s: "%s"' % (add_row(FOLLOW_UPS, {"due": then[1], "owner": owner, "company_id": deal["company_id"], "what": then[0], "kind": then[2],
                                                      "status": "open", "source": deal["deal_id"]}), member(owner), then[1], then[0])


def moved(a, refused="NOT MOVED"):
    """(the deal as it is, what changes in it). Writes nothing, and stops if something is wrong.

    If nobody said what comes next, and what was next is done or late, it is what the new stage asks for."""
    deal = index(DEALS).get(a.deal) or sys.exit("No deal %s" % a.deal)
    here = pipeline_of(deal)
    stage = goes_to(a.stage, a.pipeline, here, refused, a.deal) if a.stage or a.pipeline else deal["stage"]
    new = {"stage": stage, **in_pipeline(stage, deal)}
    if PIPELINE in new and any(s["id"] == deal["stage"] and s.get("result") == "won" for s in here["stages"]):
        sys.exit('%s. %s was won in %s, and that stays. What comes now is another deal: crm.py deal "%s" "what it is" --pipeline "%s"' % (
            refused, a.deal, here["name"], deal["company_id"], pipeline_of({"stage": stage})["name"]))
    for col, v in (("next_step", a.next), ("next_date", a.date), ("value_eur", a.value), ("their_move", a.move),
                   ("decision_maker", a.decides), ("lost_reason", a.reason), ("lost_kind", a.kind)):
        if v:
            new[col] = v
    columns = parse(read(DEALS))[0]
    for pair in a.set or []:
        col, eq, v = pair.partition("=")
        col = next((f["id"] for f in custom_fields("deals") if plain(f["name"]) == plain(col)), col.strip())
        fixed = ("deal_id", "stage", *([PIPELINE] if len(config()["pipelines"]) > 1 else []))
        if not eq or col not in columns or col in fixed:
            sys.exit("%s. --set is column=value, and the columns are: %s" % (refused, ", ".join(c for c in columns if c not in fixed)))
        new[col] = v.strip()
    wrong = [w for w in (bad_value("deals", col, v) for col, v in new.items()) if w]
    if new.get("lost_kind"):
        kinds = config().get("lost_reasons") or []
        new["lost_kind"] = next((k for k in kinds if plain(k) == plain(new["lost_kind"])), new["lost_kind"])
        if new["lost_kind"] not in kinds:
            wrong.append("--kind is one of these, and the words of the customer go in --reason: %s" % ", ".join(kinds))
    if wrong:
        sys.exit("%s. %s" % (refused, ". ".join(wrong)))
    then = then_of(stage) if stage != deal["stage"] and stage not in closed() else None
    if then and "next_step" not in new and "next_date" not in new and (not deal["next_step"] or deal["next_date"] <= today().isoformat()):
        new.update(next_step=then[0], next_date=then[1])
    missing = stage_gaps({**deal, **new}, stage)
    if missing:
        sys.exit(" ".join(filter(None, ("%s. A deal in %s needs: %s." % (refused, stage_name(stage), ", ".join(map(words, missing))), what_it_takes(stage)))))
    return deal, {**new, **closing(deal, {**deal, **new})}


def move(a):
    deal, new = moved(a)
    need_columns(DEALS, [c for c in (*CLOSING, PIPELINE) if new.get(c)])
    edit_row(DEALS, a.deal, new)
    name = where if PIPELINE in new else stage_name
    also = opened_by(deal, new)
    comes = "Next, %s: %s" % (new["next_date"], new["next_step"]) if new.get("next_step") and not a.next else also
    print("%s: %s -> %s%s" % (a.deal, name(deal["stage"]), name(new["stage"]), ". " + comes if comes else ""))
    proof = next((s.get("proof") for s in config()["stages"] if s["id"] == new["stage"]), "")
    if proof and new["stage"] != deal["stage"]:
        print("A deal is there because of what they did: %s. If that has not happened, take it back with crm.py undo." % proof.rstrip("."))


def open_deal(a):
    """A new deal, in the first stage of a pipeline or in the one that is said, with the same rules as a move."""
    refused = "NOT OPENED"
    a.name = with_words(a.name, "a name for the deal, like Forty seats")
    company, _ = resolve(a.who)
    if not company:
        sys.exit("%s. %s is of no company" % (refused, a.who))
    pipes = config()["pipelines"]
    if not pipes:
        sys.exit("%s. There is no pipeline. Add one: python3 scripts/settings.py pipeline add --from software" % refused)
    stage = goes_to(a.stage, a.pipeline, pipes[0], refused, "a new deal")
    owner = one_of_us(a.owner, "--owner") if a.owner else one_of_us(a.by, "--by")
    if bool(a.next) != bool(a.on):
        sys.exit("%s. The next step and its day go together: --next and --on" % refused)
    row = {"company_id": company["company_id"], "name": a.name.strip(), "stage": stage, "value_eur": a.value or "", "owner": owner, "their_move": a.move or "us",
           "next_step": a.next or "", "next_date": day(a.on, "--on") if a.on else "", "decision_maker": a.decides or "", "opened": today().isoformat(), **in_pipeline(stage)}
    wrong = bad_value("deals", "value_eur", row["value_eur"])
    if wrong:
        sys.exit("%s. %s" % (refused, wrong))
    if stage in closed():
        sys.exit("%s. A deal starts open, and %s is where one ends" % (refused, stage_name(stage)))
    missing = stage_gaps(row, stage)
    if missing:
        sys.exit(" ".join(filter(None, ("%s. A deal in %s needs: %s." % (refused, stage_name(stage), ", ".join(map(words, missing))), what_it_takes(stage)))))
    of = pipeline_of(row)["id"]
    also = [d["deal_id"] for d in records(DEALS) if d["company_id"] == company["company_id"] and d["stage"] not in closed() and pipeline_of(d)["id"] == of]
    need_columns(DEALS, [PIPELINE] if PIPELINE in row else [])
    new = add_row(DEALS, row)
    return "%s: %s %s is open in %s%s" % (company["name"], new, a.name.strip(), where(stage), ". They already had %s open there" % ", ".join(also) if also else "")


def checked(body, subject, channel, about):
    """A message with its subject above, once the rules let it through. Stops if they do not."""
    body = "Subject: %s\n\n%s" % (" ".join(subject.split()), body) if subject.strip() else body
    problems = guard.check(body, channel, about)
    print(guard.report(problems))
    if any(x["level"] == "block" for x in problems):
        sys.exit("NOT NOTED. Fix the message first.")
    return body


def redraft(a):
    """Another text for a draft that is there, instead of a second draft next to the first one."""
    row = index(LOG).get(a.id) or sys.exit("No interaction %s" % a.id)
    if row["direction"] != "draft":
        sys.exit("NOT CHANGED. %s went out on %s, so what it says stays. Note a new draft." % (a.id, row["date"]))
    body = (a.text or sys.stdin.read()).strip()
    if not body:
        sys.exit("NOT CHANGED. The new text is empty.")
    old = re.match(r"Subject: (.+?) / ", row["summary"])
    subject = a.subject or (old[1] if old and not body.startswith("Subject: ") else "")
    body = checked(body, subject, row["channel"], guard.about_person(row["person_id"], row["company_id"], a.id))
    translation = re.sub(r"\s*\n\s*", " / ", (a.translation or "").strip())  # the old one was of the text before
    need_columns(LOG, ["translation"] if translation else [])
    edit_row(LOG, a.id, {"translation": translation, "summary": re.sub(r"\s*\n\s*", " / ", body), "date": today().isoformat() if row.get("expired") else row["date"], "expired": ""})
    return "%s has the new text, and it is still a draft. When it goes out: crm.py sent %s" % (a.id, a.id)


def reply(a):
    """What was done with a correction that somebody left in the app. Whoever wrote it reads it there."""
    row = next((c for c in (records(COMMENTS) if read(COMMENTS) else []) if c["comment_id"] == a.ref), None) or sys.exit("No correction %s" % a.ref)
    by = "agent" if a.by == "agent" else one_of_us(a.by, "--by")
    if not a.text.strip():
        sys.exit("Say what you did, or what you need to know.")
    status = "open" if a.ask else "dropped" if a.dropped else "done"
    need_columns(COMMENTS, ["answer", "answered_by", "answered_on"])
    edit_row(COMMENTS, a.ref, {"answer": " ".join(a.text.split()), "answered_by": by, "answered_on": today().isoformat(), "status": status})
    return "%s, of %s, is %s: %s" % (a.ref, member(row["by"]), "answered with a question, and open" if a.ask else status, " ".join(a.text.split()))


def merge(a):
    """Two rows that are the same, into the first one. Without --write it only says what would change."""
    path = COMPANIES if a.keep.startswith("C") else PEOPLE
    _, counts, row, apart = join_rows.plan(path, a.keep, a.drop)
    if a.write:
        join_rows.merge(path, a.keep, a.drop)
        return "%s is now part of %s %s" % (a.drop, a.keep, row["name"])
    print("%s stays as %s. Also known as: %s" % (a.keep, row["name"], row["aliases"]))
    for p, n in counts.items():
        print("  %d %s of %s would name %s" % (n, "row" if n == 1 else "rows", p, a.keep))
    for col, ours, theirs in apart:
        print("  THEY DISAGREE in %s: %s stays, and %r goes. If it is the other way, correct it after" % (col.replace("_id", "").replace("_", " "), repr(ours), theirs))
    print("Nothing is written yet. If they are the same: python3 scripts/crm.py merge %s %s --write" % (a.keep, a.drop))


def one_of_us(who, flag):
    """The id of somebody who works here now, by id or name."""
    return pick([{**p, "off": bool(p.get("left"))} for p in config()["people"]], who, "person", "Settings, People. Give it in " + flag)


def happened(v, flag):
    """The day of something that has happened. Tomorrow is still fine: it can be tomorrow already where they are."""
    if day(v, flag) > days_from_now(1).isoformat():
        sys.exit("%s in %s has not come yet, and only what has happened is noted. What there is to do goes in: crm.py task" % (v, flag))
    return v


def theirs(person, company):
    """Is the person of that company? A contact with somebody of another one would say something false of both."""
    if person and company and person["company_id"] and person["company_id"] != company["company_id"]:
        sys.exit("NOTHING WRITTEN. %s %s is of %s, and not of %s %s" % (person["person_id"], person["name"], person["company_id"], company["company_id"], company["name"]))


def day(v, flag):
    if not is_date(v):
        sys.exit("%r in %s is not a date. They look like %s" % (v, flag, today().isoformat()))
    return v


def open_task(ref):
    f = index(FOLLOW_UPS).get(ref) or sys.exit("No follow-up %s" % ref)
    if f["status"] not in ("open", "waiting"):
        sys.exit("%s is already %s" % (ref, f["status"]))
    return f


def task(owner, what, by, on, company, kind, source=""):
    """A row with an owner and a day. When somebody gives it to somebody else, the row says who, and it comes out first for them."""
    with_words(what, "what there is to do")
    return add_row(FOLLOW_UPS, {"due": on, "owner": owner, "company_id": company, "what": what, "kind": kind, "status": "open",
                                "source": source or ("from " + by if by and by != owner else "")})


def step(a):
    """One thing that happened, whole or not at all. It looks at everything first and only then writes."""
    refused = "NOTHING WRITTEN"
    deals = index(DEALS)
    if a.who in deals:
        company, person = index(COMPANIES).get(deals[a.who]["company_id"]), None
    else:
        company, person = resolve(a.who)
    if a.person:
        person = resolve(a.person)[1]
        theirs(person, company)
    cid = company["company_id"] if company else ""
    by = one_of_us(a.by, "--by")
    owner = one_of_us(a.owner, "--owner") if a.owner else by
    on = day(a.on, "--on") if a.on else ""
    when = happened(a.date, "--date")
    if a.next is not None and not a.next.strip():
        sys.exit("%s. Say what comes next in --next" % refused)
    if a.next and not on:
        sys.exit("%s. The next step needs its day: --on" % refused)
    done = [open_task(f) for f in a.done or []]
    other = [f["followup_id"] for f in done if cid and f["company_id"] not in ("", cid)]
    if other:
        sys.exit("%s. %s is of another company" % (refused, ", ".join(other)))
    kind = pick(config()["kinds"], a.what_kind, "kind", "Settings, Lists")
    live = [d for d in deals.values() if cid and d["company_id"] == cid and d["stage"] not in closed()]
    if a.who in deals:
        live = [deals[a.who]]
    about_deal = a.stage or a.pipeline or a.value or a.set or a.reason or a.kind or a.decides or a.move
    if about_deal and len(live) != 1:
        sys.exit("%s. %s has %s. %s" % (refused, company["name"] if company else a.who, "%d open deals" % len(live) if live else "no open deal",
                                        "Give the one it is about instead of the name: " + ", ".join("%(deal_id)s %(name)s" % d for d in live) if live
                                        else "Open one first: crm.py deal"))
    deal = new = None
    if len(live) == 1 and (about_deal or a.next):
        # What somebody else of us does next is their row. The deal keeps the next step of its owner.
        ours = a.next and owner == live[0]["owner"]
        asked = argparse.Namespace(**{**vars(a), "deal": live[0]["deal_id"], "next": a.next if ours else None, "date": on if ours else None})
        deal, new = moved(asked, refused)
    channel, said = a.channel, (a.text or "").strip()
    if said and a.direction == "in" and not a.move and len(live) == 1 and live[0]["their_move"] == "them" and (not deal or new["stage"] == deal["stage"]):
        deal, new = live[0], {**(new or {"stage": live[0]["stage"]}), "their_move": "us"}  # they have spoken, so now it is ours
    if said and not channel:  # typed in a hurry. Their usual way, and it says that nobody told us
        before = [i for i in records(LOG) if i["company_id"] == cid and (not person or i["person_id"] == person["person_id"])]
        channel = sorted(before, key=in_order)[-1]["channel"] if before else ""
        said += " (channel not said)"
        if not channel:
            sys.exit("%s. Say how it was: --channel" % refused)
    channel = pick(config()["channels"], channel, "channel", "Settings, Lists") if channel else ""
    if not (said or deal or done or a.next):
        sys.exit("Nothing to write. Say what happened, or what changes.")

    line = []
    if said:
        line.append("noted as %s" % add_row(LOG, {
            "date": when, "company_id": cid, "person_id": person["person_id"] if person else "", "channel": channel,
            "direction": a.direction, "summary": re.sub(r"\s*\n\s*", " / ", said), "by": by}))
    if deal:
        need_columns(DEALS, [c for c in (*CLOSING, PIPELINE) if new.get(c)])
        edit_row(DEALS, deal["deal_id"], new)
        say = {"value_eur": lambda v: "%s %s" % (v, config()["currency"]), "their_move": lambda v: "it is our move" if v == "us" else "it waits for them"}
        changed = [say[c](v) if c in say else "%s %s" % (words(c), v) for c, v in new.items()
                   if c not in ("stage", PIPELINE, *CLOSING, "next_step", "next_date") and v and v != deal.get(c)]
        if new["stage"] != deal["stage"]:
            name = where if PIPELINE in new else stage_name
            line.append("%s %s -> %s" % (deal["deal_id"], name(deal["stage"]), name(new["stage"])))
        if changed:
            line.append("%s %s" % (deal["deal_id"], ", ".join(changed)))
        if not a.next:
            also = opened_by(deal, new)
            line += ['next, on %s: "%s"' % (new["next_date"], new["next_step"])] if new.get("next_step") else [also] if also else []
    for f in done:
        edit_row(FOLLOW_UPS, f["followup_id"], {"status": "done"})
    if done:
        line.append("%s done" % ", ".join(f["followup_id"] for f in done))
    if a.next:
        line.append('%s for %s on %s: "%s"' % (task(owner, a.next, by, on, cid, kind), member(owner), on, a.next))
    rest = [f for f in records(FOLLOW_UPS) if cid and f["company_id"] == cid and f["status"] in ("open", "waiting") and not (a.next and f["what"] == a.next)]
    return "%s: %s" % (company["name"] if company else person["name"] if person else a.who, ", ".join(line)), rest


TO_SEND = re.compile(r"\b(send|write|written|answer|reply|resend|remind|email|message|tell)\b", re.I)
REMIND_DAYS = 3  # when to write again if there is no answer. The app proposes the same


def asked_for(row):
    """The follow-ups that a message settles. A call that is due is still a call. web/src/lib/gtm/sending.ts has the same rule."""
    return [f for f in records(FOLLOW_UPS) if row["company_id"] and f["company_id"] == row["company_id"] and f["status"] == "open" and (
        f["source"] == row["interaction_id"] or (f["due"] <= today().isoformat() and (f["kind"] == "email" or TO_SEND.search(f["what"]))
                                                 and not re.match(r"(call|ring|phone)\b", f["what"], re.I)))]


def gone_out(ref, remind=None, note="sent"):
    """A draft went out. With a day to remind them: what asked for it is done, and the deal waits for them until then. One line."""
    row = index(LOG).get(ref) or sys.exit("No interaction %s" % ref)
    if row["direction"] != "draft":
        sys.exit("%s is not a draft" % ref)
    line = ["%s %s" % (ref, note)]
    if remind:
        for f in asked_for(row):
            edit_row(FOLLOW_UPS, f["followup_id"], {"status": "done"})
            line.append("%s done" % f["followup_id"])
        live = [d for d in records(DEALS) if row["company_id"] and d["company_id"] == row["company_id"] and d["stage"] not in closed()]
        deal = next((d for d in live if d["their_move"] == "us" and TO_SEND.search(d["next_step"])), live[0] if live else None)
        by = row["by"] if row["by"] in {p["id"] for p in config()["people"]} else deal["owner"] if deal else ""
        if deal:
            channel = next((c["name"] for c in config()["channels"] if c["id"] == row["channel"]), row["channel"]).lower()
            edit_row(DEALS, deal["deal_id"], {"their_move": "them", "next_date": remind, "next_step": "Write again if there is no answer (%s)" % channel})
            line.append("%s waits for them, and we write again on %s" % (deal["deal_id"], remind))
        elif by:
            new = add_row(FOLLOW_UPS, {"due": remind, "owner": by, "company_id": row["company_id"], "what": "Write again if there is no answer",
                                       "kind": "email", "status": "waiting", "source": ref})
            line.append("%s opens for %s on %s" % (new, member(by), remind))
    late = said_before(row, today().isoformat())
    if late:
        need_columns(LOG, ["after"])
    edit_row(LOG, ref, {"direction": "out", "date": today().isoformat(), "summary": message_of(row["summary"]), "expired": "", **({"after": late} if late else {})})
    return ", ".join(line)


def member(who):
    return next((p["name"] for p in config()["people"] if p["id"] == who), who)


def funnel(pipeline=None):
    """One pipeline after another. A partner and a sale are not added up."""
    by, pipes = collections.defaultdict(list), config()["pipelines"]
    for d in records(DEALS):
        by[d["stage"]].append(float(d["value_eur"] or 0))
    parts = [(p, [(s["name"], by.pop(s["id"], [])) for s in p["stages"]]) for p in pipes]
    if pipeline:
        one = pick(pipes, pipeline, "pipeline", "Settings, Pipeline")
        parts = [x for x in parts if x[0]["id"] == one]
    elif by:
        parts.append(({"name": "Nowhere"}, [("%s (not a stage)" % stage_name(s), values) for s, values in by.items()]))
    wide = max([12, *(len(name) for _, rows in parts for name, _ in rows)])
    for n, (p, rows) in enumerate(parts):
        if len(parts) > 1:
            print("%s%s%s" % ("\n" if n else "", p["name"], ": " + p["about"] if p.get("about") else ""))
        for name, values in rows:
            print("%-*s %3d  %8.0f %s" % (wide, name, len(values), sum(values), config()["currency"]))


def check():
    """Things that are valid one by one and wrong together: [{id, company_id, kind, text}]."""
    out, now, c = [], today(), config()
    stages, first = {s["id"]: s for s in c["stages"]}, {first_stage(p["id"]) for p in c["pipelines"]}
    closed = {s["id"] for s in c["stages"] if s["closed"]}
    left = {p["id"]: p["name"] for p in c["people"] if p.get("left")}
    names = {c["company_id"]: c["name"] for c in records(COMPANIES)}

    def ago(day):
        return (now - datetime.date.fromisoformat(day)).days

    def add(kind, row, text):
        out.append({"id": row[next(iter(row))], "company_id": row.get("company_id", ""), "kind": kind,
                    "text": "%s: %s" % (names.get(row.get("company_id"), "No company"), text)})

    log, last = sorted(records(LOG), key=in_order), {}
    for i in log:
        if i["direction"] != "draft":
            last[i["company_id"]] = i
        elif ago(i["date"]) > 2 and not i.get("expired"):
            add("draft", i, "a message has been written for %d days and nobody said it went out" % ago(i["date"]))
    place = lambda d: (d["company_id"], (pipeline_of(d) or {}).get("id"))  # a renewal and a new sale to the same company are two deals
    open_deals = collections.Counter(place(d) for d in records(DEALS) if d["stage"] not in closed)
    heard = {i["company_id"] for i in log if i["direction"] in ("in", "both")}
    for d in records(DEALS):
        gaps, seen, name = stage_gaps(d, d["stage"]), last.get(d["company_id"]), stage_name(d["stage"])
        if d["stage"] not in stages:
            add("stage", d, "in '%s', which is not a stage any more" % name)
        if gaps:
            add("missing", d, "in '%s' without %s" % (name, ", ".join(map(words, gaps))))
        if d["stage"] in closed:
            continue
        if d["owner"] in left:
            add("owner", d, "it belongs to %s, who has left" % left[d["owner"]])
        if not seen and d["stage"] not in first:
            add("no contact", d, "in '%s' and there is no contact with them on record" % name)
        elif d["company_id"] not in heard and stages.get(d["stage"], {}).get("proof"):
            add("no proof", d, "in '%s' and nothing from them is on record. That stage is for: %s" % (name, stages[d["stage"]]["proof"]))
        elif seen and ago(seen["date"]) > (stages.get(d["stage"], {}).get("quiet_days") or c["quiet_days"]):
            add("quiet", d, "%d days without a word" % ago(seen["date"]))
        elif seen and seen["direction"] == "in" and d["their_move"] == "them":
            add("move", d, "they spoke last on %s and the deal says it is their move" % seen["date"])
        if d["next_date"] and ago(d["next_date"]) > 0:
            add("late", d, "the next step was for %s" % d["next_date"])
        if not d["next_date"] and d["stage"] not in first:
            add("no date", d, "nobody knows when the next step is")
        if open_deals[place(d)] > 1:
            add("repeated", d, "has more than one open deal%s" % (" in " + pipeline_of(d)["name"] if len(c["pipelines"]) > 1 else ""))
    alike = collections.defaultdict(list)
    for c in records(COMPANIES):
        alike["".join(tokens(c["name"])), c["country"]].append(c)
    for same in alike.values():
        if len(same) > 1:
            add("repeated", same[0], "looks the same as %s" % ", ".join(c["company_id"] for c in same[1:]))
    import market
    return out + market.World().check()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("find", "show", "sent"):
        s = sub.add_parser(name)
        s.add_argument("ref")
        if name == "sent":
            s.add_argument("--remind", nargs="?", const=(today() + datetime.timedelta(days=REMIND_DAYS)).isoformat())
    sub.add_parser("next-id").add_argument("table", choices=SHORT)
    sub.add_parser("funnel").add_argument("--pipeline")
    sub.add_parser("check")
    for name in ("log", "draft"):
        s = sub.add_parser(name)
        s.add_argument("--company")
        s.add_argument("--person")
        s.add_argument("--translation", help="the same in the language of the team, for whoever reads it. It is never part of the message")
        s.add_argument("--channel", required=name == "log")
        s.add_argument("--by", required=name == "log")
        s.add_argument("--date", default=today().isoformat())
        if name == "draft":
            s.add_argument("--id", help="a draft that is there: its text changes and nothing else")
        if name == "log":
            s.add_argument("--direction", choices=("in", "out", "both"), required=True)
        else:
            s.add_argument("--subject", default="", help="of an email. It is kept above the text")
        s.add_argument("text", nargs="?")
    s = sub.add_parser("move")
    s.add_argument("deal")
    s.add_argument("stage", nargs="?", help="without it and with --pipeline, the first one of that pipeline")
    s.add_argument("--pipeline", help="when it goes to another one")
    for o in ("next", "date", "value", "decides", "reason", "kind"):
        s.add_argument("--" + o)
    s.add_argument("--set", action="append", metavar="COLUMN=VALUE", help="any other column. It can be given several times")
    s.add_argument("--move", choices=("us", "them"))
    s = sub.add_parser("deal")
    s.add_argument("who", help="the company, or a person of it")
    s.add_argument("name", help="what it is about, like Forty seats")
    s.add_argument("--by", required=True, help="who opens it, one of us")
    for o in ("pipeline", "stage", "value", "decides", "next", "on", "owner"):
        s.add_argument("--" + o)
    s.add_argument("--move", choices=("us", "them"))
    s = sub.add_parser("step")
    s.add_argument("who", help="the company, the person or the deal")
    s.add_argument("text", nargs="?", help="what was said, in one sentence")
    s.add_argument("--by", required=True, help="who tells it, one of us")
    s.add_argument("--done", action="append", metavar="F0000", help="the follow-up that this settles. It can be given several times")
    s.add_argument("--direction", choices=("in", "out", "both"), default="in")
    s.add_argument("--date", default=today().isoformat(), help="the day it happened")
    for o in ("person", "channel", "stage", "pipeline", "value", "decides", "reason", "kind", "next", "on", "owner"):
        s.add_argument("--" + o)
    s.add_argument("--set", action="append", metavar="COLUMN=VALUE")
    s.add_argument("--move", choices=("us", "them"))
    s.add_argument("--what-kind", default="call", help="the kind of the follow-up that opens")
    s = sub.add_parser("task")
    s.add_argument("owner")
    s.add_argument("text")
    s.add_argument("--from", dest="by", required=True)
    s.add_argument("--on", default=today().isoformat())
    s.add_argument("--company")
    s.add_argument("--what-kind", default="admin")
    s.add_argument("--source", default="")
    s = sub.add_parser("done")
    s.add_argument("ref", nargs="+")
    s.add_argument("--dropped", action="store_true")
    s = sub.add_parser("answer")
    s.add_argument("ref")
    s.add_argument("text")
    s.add_argument("--by", required=True)
    s.add_argument("--dropped", action="store_true")
    s.add_argument("--ask", action="store_true")
    s = sub.add_parser("merge")
    s.add_argument("keep")
    s.add_argument("drop")
    s.add_argument("--write", action="store_true")
    sub.add_parser("undo").add_argument("number", nargs="?", type=int)
    a = p.parse_args()
    if a.cmd in ("find", "show", "next-id", "funnel", "check"):
        return answer(a)
    if a.cmd == "undo":
        return print(undo.back(a.number))
    if a.cmd == "merge" and not a.write:
        return merge(a)
    my_turn()
    before = undo.texts([COMMENTS, *queues()] if a.cmd == "merge" else [COMMENTS] if a.cmd == "answer" else ())
    said = answer(a)
    number = undo.noted(before, said or " ".join(filter(None, (a.cmd, getattr(a, "ref", None) if a.cmd == "sent" else getattr(a, "deal", None)))))
    if said and number:
        print("%s. Undo: python3 scripts/crm.py undo %d" % (said.rstrip("."), number))


def answer(a):
    """Do it. The ones that change several things say it in one line."""
    if a.cmd == "find":
        find(a.ref)
    elif a.cmd == "show":
        print(card(a.ref))
    elif a.cmd == "next-id":
        print(next_id(SHORT[a.table]))
    elif a.cmd == "draft" and a.id:
        return redraft(a)
    elif a.cmd in ("log", "draft"):
        if a.cmd == "draft" and not (a.channel and a.by):
            sys.exit("A new draft needs --channel and --by. To change one that is there: --id")
        if not (a.company or a.person):
            sys.exit("Say who it was with: --company or --person")
        a.channel = pick(config()["channels"], a.channel, "channel", "Settings, Lists")
        if a.by not in {p["id"] for p in config()["people"]} | {"agent"}:
            sys.exit("Nobody has the id %r. --by is one of: %s" % (a.by, ", ".join([p["id"] for p in config()["people"]] + ["agent"])))
        happened(a.date, "--date")
        company, person = resolve(a.person or a.company)
        if a.company and company and a.company not in (company["company_id"], company["name"]):
            company, _ = resolve(a.company)
        theirs(person if a.person else None, company)
        body = (a.text or sys.stdin.read()).strip()
        if not body:
            sys.exit("Nothing to note. Write what was said.")
        if a.cmd == "draft":
            body = checked(body, a.subject, a.channel, guard.about_person(person["person_id"] if person else "", company["company_id"] if company else ""))
        body = re.sub(r"\s*\n\s*", " / ", body)
        extra = {"translation": re.sub(r"\s*\n\s*", " / ", a.translation.strip())} if a.translation else {}
        need_columns(LOG, extra)
        new = add_row(LOG, {**extra, "date": a.date, "company_id": company["company_id"] if company else "",
                            "person_id": person["person_id"] if person else "", "channel": a.channel,
                            "direction": "draft" if a.cmd == "draft" else a.direction, "summary": body, "by": a.by})
        print("%s noted%s" % (new, " as a draft. When it goes out: crm.py sent %s" % new if a.cmd == "draft" else ""))
    elif a.cmd == "sent":
        if a.remind:
            return gone_out(a.ref, day(a.remind, "--remind"))
        print(gone_out(a.ref))
    elif a.cmd == "move":
        if not a.stage and not a.pipeline:
            sys.exit("Say the stage where it goes")
        move(a)
    elif a.cmd == "deal":
        return open_deal(a)
    elif a.cmd == "merge":
        return merge(a)
    elif a.cmd == "answer":
        return reply(a)
    elif a.cmd == "step":
        said, rest = step(a)
        if rest:
            print("Still open for them: " + "; ".join("%(followup_id)s %(due)s %(owner)s %(what)s" % f for f in rest))
        return said
    elif a.cmd == "task":
        owner, by, on = one_of_us(a.owner, "the first place"), one_of_us(a.by, "--from"), day(a.on, "--on")
        company = resolve(a.company)[0] if a.company else None
        new = task(owner, a.text, by, on, company["company_id"] if company else "", pick(config()["kinds"], a.what_kind, "kind", "Settings, Lists"), a.source)
        return '%s for %s on %s%s: "%s"' % (new, member(owner), on, ", " + company["name"] if company else "", a.text)
    elif a.cmd == "done":
        rows = [open_task(r) for r in a.ref]
        for f in rows:
            edit_row(FOLLOW_UPS, f["followup_id"], {"status": "dropped" if a.dropped else "done"})
        return "%s %s" % (", ".join(a.ref), "dropped" if a.dropped else "done")
    elif a.cmd == "funnel":
        funnel(a.pipeline)
    elif a.cmd == "check":
        found = check()
        no = proposals.said_no(found)
        print("\n".join("- %(text)s (%(id)s)" % f for n, f in enumerate(found) if n not in no) or "Everything adds up.")
        if no:
            print("\nA person has already said no to these. Leave them as they are, and do not propose them again until there is something new:")
            print("\n".join("- %s (%s). %s" % (found[n]["text"], found[n]["id"], proposals.reason(r)) for n, r in no.items()))


if __name__ == "__main__":
    main()
