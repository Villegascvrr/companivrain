#!/usr/bin/env python3
"""Forget a person who asks for it, in every table and page, and make sure that no list brings them back.

  python3 scripts/forget.py P0044                         what would change, and nothing is touched
  python3 scripts/forget.py P0044 --by manolo --write     does it

What stays: the row, with no name, so that what happened with the company still adds up. The address alone in crm/do-not-contact.csv, so that
nobody writes to it again. And a mark made from the name and the company, from which the name cannot be read, that stops a list from
adding them. What was saved before is still in the history of git: it says so at the end, because a person decides about that.
"""
import argparse
import hashlib
import re
import sys

from common import COMPANIES, DO_NOT_CONTACT, FACTS, PEOPLE, add_row, all_tables, config, documents, dump, my_turn, parse, read, records, today, tokens, write
from market import GONE

WORD = "[forgotten]"


def mark(name, company):
    """The mark of a person at a company, or "" without a name. The same for any way of writing the two."""
    from facts import tool
    who = " ".join(tokens(name))
    return hashlib.sha256(("%s|%s" % (who, tool("scrape").bare(company))).encode()).hexdigest()[:20] if who else ""


def marks():
    return {r["value"] for r in records(FACTS) if r["field"] == "forgotten"} if read(FACTS) else set()


def back():
    """People in the CRM who asked to be forgotten. validate.py does not let them in."""
    known = marks()
    if not known:
        return []
    names = {c["company_id"]: c["name"] for c in records(COMPANIES)}
    return ["%s: %s asked to be forgotten, and is in the table again. Take the row out" % (PEOPLE, p["person_id"]) for p in records(PEOPLE) if mark(p["name"], names.get(p["company_id"], "")) in known]


def plan(person):
    """({path: new text}, {path: how many places}, [pages to read by eye])."""
    company = next((c for c in records(COMPANIES) if c["company_id"] == person["company_id"]), {"name": "", "aliases": ""})
    full = [person["name"], *(a.strip() for a in person["aliases"].split(";"))]
    sure = [x for x in [*full, person["email"], person["phone"]] if len(x) > 3 and not re.fullmatch(r"P\d+", x)]
    everywhere = re.compile("|".join(r"(?<!\w)%s(?!\w)" % re.escape(x) for x in sorted(sure, key=len, reverse=True)), re.I)
    of_company = set(tokens(company["name"] + " " + company["aliases"]))
    alone = [w for w in person["name"].split() if len(w) > 2 and not set(tokens(w)) & of_company]
    near = re.compile("|".join(r"(?<!\w)%s(?!\w)" % re.escape(w) for w in alone)) if alone else None
    out, places = {}, {}
    for path in all_tables():
        header, rows = parse(read(path))
        new, n = [], 0
        for r in rows:
            d = dict(zip(header, r))
            if path == PEOPLE and d["person_id"] == person["person_id"]:
                new.append([{"person_id": d["person_id"], "company_id": d["company_id"], "name": GONE}.get(c, "") for c in header])
                n += 1
                continue
            if path == FACTS and d["person_id"] == person["person_id"]:
                n += 1
                continue
            theirs = d.get("person_id") == person["person_id"] or d.get("company_id") == person["company_id"]
            row = []
            for c, v in d.items():
                if path == DO_NOT_CONTACT and c == "address":
                    row.append(v)
                    continue
                if d.get("person_id") == person["person_id"] and c in ("name", "greeting", "email", "address") and "queue_id" in d:
                    changed = ""
                else:
                    changed = everywhere.sub(WORD, v)
                    changed = near.sub(WORD, changed) if near and theirs else changed
                n += changed != v
                row.append(changed)
            if "text_hash" in d and d.get("person_id") == person["person_id"] and d["status"] in ("proposed", "approved", "sent"):
                row[header.index("status")], n = "stopped", n + 1
            new.append(row)
        if n:
            out[path], places[path] = dump(header, new), n
    look = []
    for path, _, _ in documents():
        text = read(path)
        changed, n = everywhere.subn(WORD, text)
        if n:
            out[path], places[path] = changed, n
        if near and near.search(changed) and (company["name"] and company["name"] in text or n):
            look.append(path)
    return out, places, look


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("person")
    a.add_argument("--by", default="")
    a.add_argument("--write", action="store_true")
    a = a.parse_args()
    person = next((p for p in records(PEOPLE) if p["person_id"] == a.person), None)
    if not person:
        sys.exit("%s is not in %s" % (a.person, PEOPLE))
    if person["name"] == GONE:
        sys.exit("%s is forgotten already." % a.person)
    if a.write and a.by not in {p["id"] for p in config()["people"]}:
        sys.exit("Who decided it? --by with somebody of brain.json")
    company = next((c["name"] for c in records(COMPANIES) if c["company_id"] == person["company_id"]), "")
    out, places, look = plan(person)
    for path, n in places.items():
        print("- %s: %d %s" % (path, n, "place" if n == 1 else "places"))
    if a.write:
        my_turn()
        for path, text in out.items():
            write(path, text)
        if not read(FACTS):
            from facts import COLUMNS
            write(FACTS, COLUMNS + "\n")
        add_row(FACTS, {"date": today().isoformat(), "field": "forgotten", "value": mark(person["name"], company), "sure": "told", "source": "They asked for it", "by": a.by})
        address = person["email"].strip().lower()
        if address and address not in {r["address"].strip().lower() for r in records(DO_NOT_CONTACT)}:
            text = read(DO_NOT_CONTACT) or "address,date,reason,source,until\n"
            header, rows = parse(text)
            values = {"address": address, "date": today().isoformat(), "reason": "Asked to be forgotten"}
            write(DO_NOT_CONTACT, dump(header, rows + [[values.get(c, "") for c in header]]))
        print("Done. %s has no name now, and no list can bring them back." % a.person)
    else:
        print("Nothing was touched. With --by <who> --write it is done.")
    if look:
        print("Read these by eye, a first name or a surname is still there: %s" % ", ".join(look))
    print("The versions saved before still have the name in the history of git, and in the copies of the others. If it has to go from there too, a person decides it: it changes the history for everybody.")


if __name__ == "__main__":
    main()
