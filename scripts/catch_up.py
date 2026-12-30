#!/usr/bin/env python3
"""What the others did since you were last here, the most important first, and only what is new for you.

  catch_up.py                              for whoever is speaking
  catch_up.py tom                          for Tom. --since 2027-03-10 to begin on that day
  catch_up.py tom --about "Northwind"      only what has to do with them
  catch_up.py --of tom [--about "Northwind"] [--since 2027-03-10]     what Tom has been doing, with everybody or with them

"Last here" is the last time that this said it in this copy, or the last thing that you saved.
"""
import argparse
import csv
import datetime
import json
import re
import sys

import ways
from common import (COMPANIES, DEALS, EXPENSES, FOLLOW_UPS, LOG, WAYS, a_day, addresses_of, bought, config, front_matter, in_order, git, lost, named, parse,
                    person_with, read, records, same_row, speaker, stage_text, today, won)
from outside import flat, quoted, warning

ROOM = 5  # lines in each part
KINDS = {"in": "they said", "out": "we said", "both": "we talked"}


def place():
    return ways.place().replace("brain-ways", "brain-catch-up")


def load():
    try:
        with open(place(), encoding="utf-8") as f:
            return dict(json.load(f))
    except (OSError, ValueError, TypeError):
        return {}


def short(text, room=170):
    return flat(text, room) + warning(text)


def said_in(contact, room=170):
    """What a contact says, between the marks of what somebody else wrote (scripts/outside.py)."""
    return quoted(contact["summary"], room) + (warning(contact["summary"]) if contact["direction"] != "out" else "")


def money(v):
    try:
        return "{:,.0f}".format(float(v))
    except ValueError:
        return v or "nothing"


def table(commit, path):
    """{id: row} of a table as it was then."""
    header, rows = parse(git("show", "%s:%s" % (commit, path)))
    return {r[0]: dict(zip(header, r)) for r in rows}


def start_of(who, since=""):
    """The commit where this person stopped looking."""
    if since:
        return git("rev-list", "-1", "--before=%s 00:00" % since, "HEAD").strip() or git("rev-list", "--max-parents=0", "HEAD").split("\n")[0]
    told = load().get(who["id"], "")
    if told and git("rev-parse", "-q", "--verify", told + "^{commit}") and git("merge-base", told, "HEAD").strip() == told:
        return told
    mine = git("log", "-1", "--format=%H", "--fixed-strings", "--regexp-ignore-case", *("--author=<%s>" % a for a in addresses_of(who))).strip() if addresses_of(who) else ""
    return mine or git("rev-list", "-1", "--before=7 days ago", "HEAD").strip() or git("rev-list", "--max-parents=0", "HEAD").split("\n")[0]


class Did:
    """Who, not this person, wrote what since then. In a table it is told box by box: one raises the price and another one only
    says whose move it is, and the news of the price is of the first one."""

    def __init__(self, base, who, paths):
        self.lines, self.boxes, self.new = {}, {}, {}
        author, path, was, now = "", "", {}, {}

        def commit():
            for (p, i), row in now.items():
                before = was.get((p, i))
                i = same_row(p, i, row, before is None)
                if before is None:
                    self.new[p, i] = row
                for c, v in row.items():
                    if before is None or before.get(c, "") != v:
                        self.boxes[p, i, c] = author
            was.clear()
            now.clear()

        heads = {p: parse(read(p))[0] for p in paths if p.endswith(".csv")}
        for l in git("log", "--no-merges", "--reverse", "--no-color", "--no-ext-diff", "--unified=0", "--format=%x1e%ae%x1f%an", "-p", base + "..HEAD", "--", *paths).split("\n"):
            if l.startswith("\x1e"):
                commit()
                email, name = l[1:].split("\x1f")
                p = person_with(email, name) or {"id": "", "name": name}
                author = None if p["id"] == who["id"] else p["name"]
            elif l.startswith("--- "):
                path = l[6:].strip() if l[4:6] == "a/" else path
            elif l.startswith("+++ "):
                path = l[6:].strip() if l[4:6] == "b/" else path
            elif path in heads and l[:1] in ("+", "-"):
                cells = next(csv.reader([l[1:]]), [])
                if cells and re.match(r"[A-Z]\d+$", cells[0]):
                    (now if l[0] == "+" else was)[path, cells[0]] = dict(zip(heads[path], cells))
            elif l.startswith("+") and author:
                self.lines[path, l[1:].strip()] = self.lines[path, ""] = author
        commit()

    def __bool__(self):
        return bool(self.lines or any(self.boxes.values()))

    def box(self, path, i, *columns):
        """Who changed these boxes the last, if it was somebody else. None if it was this person."""
        return next((self.boxes[path, i, c] for c in columns if self.boxes.get((path, i, c))), None)


BATCH = re.compile(r"Message \d+ of \d{4}-")  # a campaign writes one row for each, and the campaign already tells it


def parts(who, base, about=(), skip=()):
    """[(title, [lines])], the most important first."""
    me, names = who["id"], {c["company_id"]: c["name"] for c in records(COMPANIES)}
    team = {p["id"]: p["name"] for p in config()["people"]}
    paths = (DEALS, FOLLOW_UPS, LOG, WAYS, EXPENSES, "decisions.md", "meetings")
    did = Did(base, who, paths)
    if not did:
        return []
    news = {}  # the rows with a box that somebody else changed: as it was, as it is, and who changed each box
    for path in (DEALS, FOLLOW_UPS, LOG, WAYS, EXPENSES):
        was, news[path] = table(base, path), []
        for r in records(path):
            i = next(iter(r.values()))
            key = next(iter(r))
            by = lambda *columns, i=i, path=path: did.box(path, i, *columns)
            before = was.get(i) or (did.new.get((path, i)) if (path, i, key) in did.boxes and not by(key) else None)  # new, and this person's own
            if before != r and by(*r):
                news[path].append((before, r, by))
    on = lambda r: not about or r.get("company_id") in about
    where = lambda r: names[r["company_id"]] + ". " if r.get("company_id") in names else ""

    you = []
    for was, w, by in news[WAYS]:
        if was and was["status"] == "waiting" and w["status"] in ("live", "dropped") and w["by"] == me:
            you.append('%s said %s to "%s"' % (by("status") or by(*w), "yes" if w["status"] == "live" else "no", short(w["rule"])))
    you += ['%s waits for your yes or no: "%s" (%s)' % (team.get(w["by"], w["by"]), short(w["rule"]), w["way_id"])
            for w in records(WAYS) if w["status"] == "waiting" and me in ways.waits_for(w) and w["way_id"] not in skip]
    you += ['You changed "%s" in the app, and the other places may still say it in the old way: skill correct, from step 3 (%s)' % (short(w["rule"]), w["way_id"])
            for w in records(WAYS) if w["status"] == "live" and ways.NOT_YET in ways.split(w["changed"]) and me == (ways.split(w["decided_by"]) or [w["by"]])[-1]]
    asked = [(f["due"], "%s, for %s: %s%s (%s)" % (by("owner") or by(*f), f["due"], where(f), short(f["what"]), f["followup_id"]))
             for was, f, by in news[FOLLOW_UPS] if f["owner"] == me and f["status"] == "open" and on(f) and (not was or was["owner"] != me) and f["followup_id"] not in skip
             and not re.search(r"\(W\d+\)$", f["what"])]  # it is already above
    you += [t for _, t in sorted(asked)]

    how = []
    for was, w, by in news[WAYS]:
        if w["by"] == me or (w["status"] == "waiting") or (was and was["status"] == w["status"]):
            continue
        customers = [f for f in ways.split(w["for"]) if re.fullmatch(r"[CP]\d+", f)]
        if customers or ways.reaches(w, who) is not None:
            before = ways.old_way(w)
            if w["status"] == "live":
                how.append("%s: %s%s.%s (%s)" % (team.get(w["by"], by(*w)), short(w["rule"]).rstrip("."), ", " + ways.for_words(w) if ways.for_words(w) else "", " Before: %s." % short(before, 90) if before else "", w["way_id"]))
            elif w["status"] == "dropped" and was and was["status"] == "live":
                how.append("%s does not hold any more: %s (%s)" % (short(w["rule"]).rstrip("."), short(w["why"], 90), w["way_id"]))

    cash, moved = [], []
    for was, d, by in news[DEALS]:
        if not on(d):
            continue
        old, name = (was or {}).get("stage", ""), "%s, %s" % (names.get(d["company_id"], d["company_id"]), d["name"])
        placed, priced = by("stage") if d["stage"] != old else None, by("value_eur") if was and was["value_eur"] != d["value_eur"] else None
        if placed and d["stage"] in bought() | lost():  # a partner who says yes has paid nothing, so it goes with the ones that moved
            cash.append((0, "%s: %s %s, %s%s" % (placed, "LOST" if d["stage"] in lost() else "WON", name, money(d["value_eur"]), ". " + short(d["lost_reason"], 90) if d["stage"] in lost() else "")))
            continue
        if priced:
            cash.append((1, "%s: %s goes from %s to %s%s" % (priced, name, money(was["value_eur"]), money(d["value_eur"]), ", now in " + stage_text(d["stage"]) if placed == priced else "")))
        if placed and placed != priced:
            moved.append("%s: %s %s" % (placed, name, "is in %s, it was in %s" % (stage_text(d["stage"]), stage_text(old)) if old else "is new, in " + stage_text(d["stage"])))
    spent = [(float(e["amount_eur"] or 0), e, by) for was, e, by in news[EXPENSES] if not was and by("expense_id")] if not about else []
    if spent:
        top = max(spent, key=lambda s: s[0])
        cash.append((2, "Spent: %s in %d expense%s. The largest is %s, %s" % (money(sum(s[0] for s in spent)), len(spent), "" if len(spent) == 1 else "s", short(top[1]["what"], 60), money(top[0]))))

    before = set(re.findall(r"^## (.+)$", git("show", base + ":decisions.md"), re.M))
    ruled = {plain_rule(w["rule"]) for _, w, _ in news[WAYS]}  # a way that was changed is already above
    decided = ["%s: %s" % (did.lines["decisions.md", "## " + h], short(h.partition(". ")[2] or h)) for h in re.findall(r"^## (.+)$", read("decisions.md"), re.M)
               if h not in before and ("decisions.md", "## " + h) in did.lines and plain_rule(h.partition(". ")[2]) not in ruled
               and (not about or any(names[c].lower() in read("decisions.md").partition("## " + h)[2].split("\n## ")[0].lower() for c in about))]

    promised = [(f["due"], "%s, %s: %s%s (%s)" % (f["due"], team.get(f["owner"], f["owner"]), where(f), short(f["what"], 110), f["followup_id"]))
                for was, f, by in news[FOLLOW_UPS] if f["owner"] != me and f["company_id"] and f["status"] in ("open", "waiting") and on(f)
                and by(*(c for c in ("due", "what") if not was or was[c] != f[c]))]
    mine = {d["company_id"] for d in records(DEALS) if d["owner"] == me}
    talks = [(i["company_id"] not in mine, i["date"], "%s, %s of %s, %s: %s" % (i["by"] and team.get(i["by"]) or by("interaction_id"), i["channel"], i["date"], KINDS[i["direction"]], where(i) + said_in(i)))
             for was, i, by in news[LOG] if i["direction"] in KINDS and on(i) and not was and by("interaction_id") and not BATCH.match(i["summary"])]
    talks.sort(key=lambda t: t[1], reverse=True)
    talks.sort(key=lambda t: t[0])
    sat = []
    for path in dict.fromkeys(p for p, k in did.lines if p.startswith("meetings/") and k == ""):
        meta, body = front_matter(read(path))
        if meta and not git("ls-tree", "--name-only", base, path) and (not about or any(names[c].lower() in (body + meta.get("title", "")).lower() for c in about)):
            sat.append("%s: %s (%s)" % (did.lines[path, ""], short(meta.get("title", path), 90), path))
    return [(t, l) for t, l in (("FOR YOU", you), ("HOW WE WORK HAS CHANGED", how), ("MONEY", [t for _, t in sorted(cash)]), ("DECIDED", decided),
                                ("PROMISED, WITH A DAY", [t for _, t in sorted(promised)]), ("DEALS THAT MOVED", moved),
                                ("WHAT WAS SAID WITH CUSTOMERS", [t[2] for t in talks]), ("MEETINGS WRITTEN DOWN", sat)) if l]


def plain_rule(text):
    return " ".join(ways.tokens(text))


def written(found):
    out = []
    for title, lines in found:
        out.append(title + "\n" + "\n".join("- " + l for l in lines[:ROOM]) + ("\n- and %d more" % (len(lines) - ROOM) if len(lines) > ROOM else ""))
    return "\n".join(out)


def text(who, since="", about=(), remember=False, skip=()):
    """All of it, or "" when there is nothing new for them."""
    if not who:
        return ""
    head = git("rev-parse", "HEAD").strip()
    base = head if not since and load().get(who["id"]) == head else start_of(who, since)
    found = parts(who, base, about, skip) if base and base != head else []
    if remember and head:
        with open(place(), "w", encoding="utf-8", newline="\n") as f:
            json.dump({**load(), who["id"]: head}, f)
    if not found:
        return ""
    return "SINCE %s WAS LAST HERE, the others did this. Say what matters to them before anything else, in a few words and by name\n%s" % (who["name"].upper(), written(found))


def of(person, about=(), since=""):
    """What one person has been doing, by the days that the rows say."""
    since = since or ("2000-01-01" if about else (today() - datetime.timedelta(days=14)).isoformat())
    names = {c["company_id"]: c["name"] for c in records(COMPANIES)}
    on = lambda r: not about or r["company_id"] in about
    where = lambda r: names[r["company_id"]] + ". " if r["company_id"] in names and len(about) != 1 else ""
    me = person["id"]
    said = sorted((i for i in records(LOG) if i["by"] == me and i["date"] >= since and on(i) and (about or not BATCH.match(i["summary"]))), key=in_order, reverse=True)
    due = sorted((f for f in records(FOLLOW_UPS) if f["owner"] == me and f["status"] in ("open", "waiting") and on(f)), key=lambda f: f["due"])
    done = [f for f in records(FOLLOW_UPS) if f["owner"] == me and f["status"] == "done" and f["due"] >= since and on(f)]
    found = [("NOTED BY THEM, the newest first", ["%s, %s: %s%s (%s)" % (i["date"], i["channel"] + (", not sent" if i["direction"] == "draft" else ""), where(i), said_in(i, 220), i["interaction_id"]) for i in said]),
             ("DONE", ["%s: %s%s" % (f["due"], where(f), short(f["what"])) for f in sorted(done, key=lambda f: f["due"], reverse=True)]),
             ("HAS OPEN", ["%s: %s%s%s (%s)" % (f["due"], where(f), "waiting for them. " if f["status"] == "waiting" else "", short(f["what"]), f["followup_id"]) for f in due]),
             ("DEALS THEY OWN", ["%s, %s: %s" % (names.get(d["company_id"], ""), stage_text(d["stage"]), short("%s %s" % (d["next_date"], d["next_step"])) or "nothing next")
                                 for d in records(DEALS) if d["owner"] == me and on(d) and (about or d["stage"] not in won() | lost())]),
             ("CHANGED HOW WE WORK", ["%s: %s (%s)" % (w["date"], short(w["rule"]), w["way_id"]) for w in records(WAYS) if w["by"] == me and w["date"] >= since and w["status"] == "live"
                                      and (not about or set(ways.split(w["for"])) & set(about))])]
    body = written([(t, l) for t, l in found if l])
    return "%s%s\n%s" % (person["name"].upper(), ", with " + " and ".join(names.get(c, c) for c in about) if about else ", since " + since,
                         body or "Nothing with their name on it. Ask them.")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("who", nargs="?")
    a.add_argument("--of")
    a.add_argument("--about", default="")
    a.add_argument("--since", default="", type=lambda v: v and a_day(v))
    a = a.parse_args()
    find = lambda ref: next(p for p in config()["people"] if p["id"] == ways.someone(ref))
    about = []
    if a.about:
        companies, people, doubts = named(a.about)
        about = list(dict.fromkeys([c["company_id"] for c in companies] + [p["company_id"] for p in people if p["company_id"]]))
        if doubts or not about:
            sys.exit("%r is not clear. Use the name of the company or its id" % a.about)
    if a.of:
        print(of(find(a.of), about, a.since))
        return
    who = find(a.who) if a.who else speaker() or sys.exit("Nobody in brain.json has the email of this computer. Say who: catch_up.py tom")
    print(text(who, a.since, about) or "Nothing new for %s." % who["name"])


if __name__ == "__main__":
    main()
