#!/usr/bin/env python3
"""Where we have looked for customers and what each place gave, so that nobody searches the same place twice (crm/sources.csv).

  python3 scripts/sources.py find "<words>"       has somebody looked there already? Search here before you open a page
  python3 scripts/sources.py add --by ana --name "Members of the hotels association" --looked-for "hotels with a kitchen" \\
                                 --found 40 --kept 6 --minutes 90 --verdict again [--again-on 2027-09-01] [--match "hotels association"] [--link URL] [--segment small-hotels]
  python3 scripts/sources.py results              what became of the companies of each place: answered, open, won
  python3 scripts/sources.py introduced           who brought us companies, and what became of them
  python3 scripts/sources.py partners             the same against playbooks/partners.md: who is not on the page, and what we owe or have not thanked for

A company belongs to a place when its `source` in crm/companies.csv has the words of `match`.
"""
import argparse
import math
import re
import sys

from common import COMPANIES, DEALS, LOG, SOURCES, add_row, bought, closed, config, documents, need_columns, plain, records, today, tokens, write, read
from proof import table

PARTNERS = "playbooks/partners.md"
VERDICTS = {"again": "worth looking again", "once": "it gave what it had", "never": "do not go back", "not-tried": "nobody has tried it"}
COLUMNS = "source_id,date,by,name,match,link,looked_for,found,kept,minutes,verdict,again_on,notes"


def matches(words, text):
    """Is any of the pieces of `words` ("Lorient;restaurant fair") in the text, whole and in any case?"""
    padded = " %s " % " ".join(tokens(text))
    return any(piece in padded for piece in pieces(words))


def pieces(words):
    return [" %s " % " ".join(tokens(w)) for w in words.split(";") if tokens(w)]


def became(companies):
    """What happened with some companies: {companies, answered, open, won, value, quiet}."""
    ids, log, done = {c["company_id"] for c in companies}, records(LOG), closed()
    spoke = {i["company_id"] for i in log if i["direction"] in ("in", "both")}
    deals = [d for d in records(DEALS) if d["company_id"] in ids]
    ours = [d for d in deals if d["stage"] in bought()]
    return {"companies": len(ids), "answered": len(ids & spoke), "open": sum(d["stage"] not in done for d in deals), "won": len(ours),
            "value": sum(float(d["value_eur"] or 0) for d in ours)}


def said(r):
    parts = ["%d %s in the CRM" % (r["companies"], "company" if r["companies"] == 1 else "companies")]
    parts += ["%d answered" % r["answered"], "%d open" % r["open"], "%d won" % r["won"] + (", %s %s" % ("{:,.0f}".format(r["value"]), config()["currency"]) if r["value"] else "")]
    return ", ".join(parts)


def find(words):
    want = set(tokens(words))
    near = lambda text: len(want & set(tokens(text))) >= max(1, (len(want) + 1) // 2)
    out = []
    for r in records(SOURCES):
        if near(" ".join((r["name"], r["match"], r["looked_for"], r["link"]))):
            again = " Again from %s." % r["again_on"] if r["again_on"] else ""
            out.append("%s %s %s. Looked for %s. Found %s, kept %s, %s minutes. %s.%s %s" % (
                r["source_id"], r["date"], r["name"], r["looked_for"] or "nothing in particular", r["found"] or "?", r["kept"] or "?", r["minutes"] or "?",
                VERDICTS[r["verdict"]].capitalize(), again, r["notes"]))
    there = [c for c in records(COMPANIES) if near(c["source"])]
    if there:
        out.append("In the CRM from there: %s" % ", ".join("%s (%s)" % (c["name"], c["company_id"]) for c in there[:12]))
    out += ["Also in %s" % path for path, _, body in documents() if path.startswith("notes/") and len(want) > 1 and want <= set(tokens(body))][:5]
    return out


def results():
    companies, taken, out = records(COMPANIES), set(), []
    padded = [(c, " %s " % " ".join(tokens(c["source"]))) for c in companies]
    for r in records(SOURCES):
        want = pieces(r["match"])
        own = [c for c, text in padded if want and c["company_id"] not in taken and any(w in text for w in want)]
        taken |= {c["company_id"] for c in own}
        out.append((r, became(own)))
    rest = [c for c in companies if c["company_id"] not in taken]
    return sorted(out, key=lambda x: (-x[1]["won"], -x[1]["open"], -x[1]["companies"])), rest


def introduced():
    """[(company or person that brought them, the companies they brought)], the most first."""
    companies = {c["company_id"]: c for c in records(COMPANIES)}
    # Who has each name, in the order of the table, so that 20,000 companies are read once and not once for each one.
    firms, people = {}, {}
    names = lambda row: [row["name"], *filter(None, row["aliases"].split(";"))]

    def put(where, name, at, i):
        words = tuple(tokens(name))
        if words:
            where.setdefault(words, []).append((at, i))

    for at, c in enumerate(companies.values()):
        for n in names(c):
            if len(plain(n)) > 4:
                put(firms, n, at, c["company_id"])
    for at, p in enumerate(records("crm/people.csv")):
        if p["company_id"] in companies:
            for n in names(p):
                if " " in n:
                    put(people, n, at, p["company_id"])
    longest = max(map(len, [*firms, *people]), default=0)

    def said(where, words, but):
        """The first of the table whose name is in these words, and who is not `but`."""
        spans = {tuple(words[a:z]) for a in range(len(words)) for z in range(a + 1, min(len(words), a + longest) + 1)}
        return min((next(((at, i) for at, i in where[w] if i != but), (math.inf, None)) for w in spans if w in where), default=(0, None))[1]

    out = {}
    for c in companies.values():
        own = c["company_id"]
        by = next((i for i in re.findall(r"\bC\d{4}\b", c["source"]) if i in companies and i != own), None)
        if not by and c["source"]:
            words = tokens(c["source"])
            by = said(firms, words, own) or said(people, words, own)
        if by:
            out.setdefault(by, []).append(c)
    won = bought()
    ours = {}
    for d in records(DEALS):
        ours[d["company_id"]] = ours.get(d["company_id"], 0) + (d["stage"] in won)
    return sorted(((companies[i], brought) for i, brought in out.items()), key=lambda x: (-sum(ours.get(c["company_id"], 0) for c in x[1]), -len(x[1])))


def partners():
    """What is missing from the page of partners. Every deal that somebody brought and that was won has one row in "Owed", paid, thanked or not yet."""
    page = read(PARTNERS)
    known = {i for r in table(page, "who") for i in re.findall(r"\bC\d{4}\b", " ".join(r))}
    owed = {i: (r + [""] * 5)[:5] for r in table(page, "owed") for i in re.findall(r"\bD\d{4}\b", r[0])}
    paid, out = bought(), []
    for by, brought in introduced():
        ours = [d for d in records(DEALS) if d["stage"] in paid and d["company_id"] in {c["company_id"] for c in brought}]
        if by["company_id"] not in known:
            out.append("%s (%s) has brought us %s and is not in %s" % (by["name"], by["company_id"], ", ".join(c["name"] for c in brought), PARTNERS))
        out += ["%s, won through %s: no row in \"Owed\"" % (d["deal_id"], by["name"]) for d in ours if d["deal_id"] not in owed]
    out += ["%s: %s still to %s, %s" % (i, r[2], r[1], r[3] or "with no day") for i, r in owed.items() if not re.match(r"\d{4}-\d{2}-\d{2}$", r[4])]
    return out


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what", required=True)
    s.add_parser("find").add_argument("words")
    n = s.add_parser("add")
    for flag, need in (("by", 1), ("name", 1), ("looked-for", 1), ("found", 0), ("kept", 0), ("minutes", 0), ("match", 0), ("link", 0), ("again-on", 0), ("notes", 0), ("date", 0), ("segment", 0)):
        n.add_argument("--" + flag, required=bool(need), default="")
    n.add_argument("--verdict", required=True, choices=list(VERDICTS))
    s.add_parser("results")
    s.add_parser("introduced")
    s.add_parser("partners")
    a = a.parse_args()
    if a.what == "find":
        print("\n".join(find(a.words)) or "Nobody has looked there, or nobody wrote it.")
    elif a.what == "add":
        numbers = (a.found, a.kept, a.minutes)
        if any(x and not x.isdigit() for x in numbers):
            sys.exit("--found, --kept and --minutes are numbers. Leave them out if nobody counted.")
        if a.found and a.kept and int(a.kept) > int(a.found):
            sys.exit("You cannot keep %s of %s." % (a.kept, a.found))
        if a.verdict != "not-tried" and not a.found:
            sys.exit("How many did it give? 0 is an answer: --found 0")
        if a.by not in {p["id"] for p in config()["people"]}:
            sys.exit("%s is not in brain.json" % a.by)
        if a.segment:
            import market
            known = {x["id"] for x in market.load()["segments"]}
            gone = [x for x in re.split(r"[;,]\s*", a.segment) if x not in known]
            if gone:
                sys.exit("%s is not a segment. They are: %s" % (gone[0], ", ".join(sorted(known)) or "none yet"))
        if not read(SOURCES):
            write(SOURCES, COLUMNS + "\n")
        if a.segment:
            need_columns(SOURCES, ["segment"])
        print("Written, %s." % add_row(SOURCES, {"date": a.date or today().isoformat(), "by": a.by, "name": a.name, "match": a.match, "link": a.link, "looked_for": a.looked_for, "found": a.found,
                                                "kept": a.kept, "minutes": a.minutes, "verdict": a.verdict, "again_on": a.again_on, "notes": a.notes, **({"segment": ";".join(re.split(r"[;,]\s*", a.segment))} if a.segment else {})}))
    elif a.what == "results":
        rows, rest = results()
        if not rows:
            sys.exit("No place is written down yet. After you look somewhere, also if it gave nothing: sources.py add")
        for r, b in rows:
            print("- %s %s: %s. %s" % (r["source_id"], r["name"], said(b), VERDICTS[r["verdict"]].capitalize()))
        print("- From no place in the list: %s" % said(became(rest)) if rest else "Every company has its place.")
    elif a.what == "partners":
        out = partners()
        print("\n".join("- " + x for x in out) or "Everybody who brought us somebody is on the page, and we owe nothing.")
        sys.exit(1 if out else 0)
    else:
        rows = introduced()
        if not rows:
            print("Nobody has brought us a company yet, or it is not written. It goes in `source`, in crm/companies.csv, with the name or the id of whoever did.")
        for who, brought in rows:
            print("- %s (%s, %s): %s. %s" % (who["name"], who["company_id"], who["type"], said(became(brought)), ", ".join(c["name"] for c in brought)))


if __name__ == "__main__":
    main()
