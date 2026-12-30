#!/usr/bin/env python3
"""Reads the file that LinkedIn gives to each person with their own data, on this computer, and says who to go back to.

  python3 scripts/network.py <zip or folder>                       conversations left half way, and who you know in our companies
  python3 scripts/network.py <zip or folder> --csv ~/network.csv   the same in a table, outside this repository
  python3 scripts/network.py <zip or folder> --me "https://www.linkedin.com/in/you"   if it cannot tell which side is yours

Nothing is sent anywhere, nothing is copied into this repository, and it does not open LinkedIn. It leaves out the emails and phones of
your contacts: they gave them to you, and not to the company. The text of the messages stays out of the output, except the last line of each one.
"""
import argparse
import collections
import csv
import datetime
import html
import io
import os
import re
import sys
import zipfile

import engine
from common import COMPANIES, DEALS, PEOPLE, ROOT, closed, plain, records, today, tokens
from outside import quoted

MONTHS = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
FRESH, REMIND, OLD = 7, 30, 365  # days: until when a silence is normal, until when one reminder is fine, and from when it is starting again
CLOSES = r"thanks|thank you|great|perfect|ok|okay|sure|will do|no (bother|problem|worries)|you('re| are) welcome|congrat\w*|happy (birthday|new year|christmas)|merry christmas|good luck|gracias|de nada|perfecto|vale|felicidades|merci|de rien|parfait|danke|obrigad[oa]"
THANKS = re.compile(r"^\W*(%s)\b[^?]{0,25}$" % CLOSES, re.I)  # a message that closes a conversation: nobody expects an answer
SALES = re.compile(r"\b(unsubscribe|book a (call|demo)|our (platform|agency|solution)|grow your|leads? generation|webinar|limited time|special offer)\b", re.I)
SUFFIX = {"sl", "slu", "sa", "ltd", "limited", "inc", "llc", "gmbh", "bv", "sarl", "sas", "srl", "co", "plc", "ag", "the"}


# ---- reading ----

def tables(path):
    """{file name in small letters: rows}. It takes a folder or a zip, also with the files inside another folder or split in parts."""
    found = {}
    if os.path.isdir(path):
        files = [(n, lambda full=os.path.join(d, n): open(full, "rb").read()) for d, _, names in os.walk(path) for n in names]
    elif zipfile.is_zipfile(path):
        z = zipfile.ZipFile(path)
        files = [(os.path.basename(i.filename), lambda i=i: z.read(i)) for i in z.infolist() if not i.is_dir()]
    else:
        sys.exit("%s is not a zip or a folder." % path)
    for name, get in sorted(files):
        if name.lower().endswith(".csv"):
            key = re.sub(r"(_\d+)+$", "", name[:-4].lower()).strip()
            found.setdefault(key, []).extend(rows_of(get().decode("utf-8-sig", "replace")))
    return found


def rows_of(text):
    """Connections.csv begins with some lines of notes. The table starts in the line with the most names of columns."""
    rows = list(csv.reader(io.StringIO(text)))
    head = next((i for i, r in enumerate(rows[:12]) if len(r) > 1 and ("First Name" in r or "CONVERSATION ID" in r or "From" in r)), 0)
    return [dict(zip([h.strip().lower() for h in rows[head]], r)) for r in rows[head + 1:] if any(c.strip() for c in r)] if rows else []


def when(v):
    """'2027-02-03 10:11:12 UTC', '03 Feb 2027', '2/3/27, 10:11 AM' or 'Feb 3, 2027'. The one with bars is month first, as the export writes it."""
    v = (v or "").strip()
    for pattern, order in ((r"(\d{4})-(\d{2})-(\d{2})", "ymd"), (r"(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})", "dmy"), (r"([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})", "mdy"), (r"(\d{1,2})/(\d{1,2})/(\d{2,4})", "mdy")):
        m = re.match(pattern, v)
        if m:
            got = {k: MONTHS.get(x.lower(), 0) if x.isalpha() else int(x) for k, x in zip(order, m.groups())}
            try:
                return datetime.date(got["y"] + (2000 if got["y"] < 100 else 0), got["m"], got["d"])
            except ValueError:
                return None
    return None


def address(url):
    """The part of a profile address that is always the same, whatever the language or the tail."""
    m = re.search(r"/in/([^/?#]+)", url or "")
    return m[1].lower() if m else ""


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text or ""))).strip()


# ---- who you know ----

def connections(found):
    out = {}
    for r in found.get("connections", ()):
        name = ("%s %s" % (r.get("first name", ""), r.get("last name", ""))).strip()
        if name:
            key = address(r.get("url", "")) or plain(name)
            out[key] = {"name": name, "company": r.get("company", "").strip(), "role": r.get("position", "").strip(), "since": when(r.get("connected on"))}
    return out


def core(name):
    return [t for t in tokens(name) if t not in SUFFIX]


def in_our_companies(people):
    """[(company of the CRM, person, sure)]. Sure when the name of the company is the same; not sure when one is inside the other."""
    ours = [(c, [core(n) for n in [c["name"], *filter(None, c["aliases"].split(";"))]]) for c in records(COMPANIES)]
    out = []
    for p in people.values():
        theirs = core(p["company"])
        for c, names in ours if theirs else ():
            whole = core(c["name"])
            same = theirs in names
            near = not same and len(whole) > 1 and (" %s " % " ".join(whole) in " %s " % " ".join(theirs) or len(theirs) > 1 and " %s " % " ".join(theirs) in " %s " % " ".join(whole))
            if same or near:
                out.append((c, p, same))
    return sorted(out, key=lambda x: (x[0]["name"], not x[2]))


# ---- conversations ----

def conversations(found, me=""):
    """[{who, url, last, mine, days, count, theirs, words, asked, action}] of the ones with one other person."""
    rows, threads = found.get("messages", ()), collections.defaultdict(list)
    for r in rows:
        if r.get("folder", "").upper() not in ("SPAM", "ARCHIVE_SPAM"):
            threads[r.get("conversation id", "")].append(r)
    if not me:  # whoever is in the most conversations is the owner of the file
        seen = collections.Counter(a for t in threads.values() for a in {address(u) for r in t for u in [r.get("sender profile url", ""), *r.get("recipient profile urls", "").split(",")]} if a)
        top = seen.most_common(2)
        if not top or len(top) > 1 and top[0][1] == top[1][1]:
            return None
        me = top[0][0]
    out, groups = [], 0
    for t in threads.values():
        t = sorted((r for r in t if clean(r.get("content"))), key=lambda r: r.get("date", ""))
        others = {address(u) for r in t for u in [r.get("sender profile url", ""), *r.get("recipient profile urls", "").split(",")]} - {me, ""}
        if len(others) > 1:
            groups += 1
            continue
        if not t or not when(t[-1].get("date")):
            continue
        end, mine = t[-1], address(t[-1].get("sender profile url")) == me
        theirs = [r for r in t if address(r.get("sender profile url")) != me]
        who = next((r.get("from") for r in theirs), "") or t[-1].get("to", "")
        words = clean(end.get("content"))
        tail = 0
        for r in reversed(t):  # how many of ours in a row at the end
            if address(r.get("sender profile url")) != me:
                break
            tail += 1
        c = {"who": who.strip(), "url": next(iter(others), ""), "last": when(end["date"]), "mine": mine, "days": (today() - when(end["date"])).days,
             "count": len(t), "theirs": len(theirs), "words": words, "asked": "?" in words, "tail": tail}
        c["action"] = action(c, clean(theirs[0].get("content")) if theirs else "")
        out.append(c)
    return out, groups


def action(c, first):
    """What to do with one, by who spoke last, when, and what they said. The text decides nothing else: a person reads it."""
    if c["theirs"] and c["count"] == c["theirs"] and SALES.search(first):
        return "leave"  # they sell us something and we never answered
    if not c["mine"]:
        if THANKS.match(c["words"]) and not c["asked"]:
            return "closed"
        return "answer" if c["days"] <= OLD else "start again"
    if not c["theirs"]:
        return "do not insist" if c["tail"] > 1 or c["days"] > REMIND * 3 else "wait" if c["days"] <= FRESH else "one reminder"
    if c["tail"] > 1:
        return "do not insist"
    return "wait" if c["days"] <= FRESH else "take it up" if c["days"] <= OLD else "start again"


ORDER = ("answer", "take it up", "one reminder", "start again")
SAY = {"answer": "THEY WROTE LAST AND YOU DID NOT ANSWER", "take it up": "THEY TALKED WITH YOU, AND IT STOPPED WITH YOUR MESSAGE",
       "one reminder": "YOU WROTE ONCE AND THEY NEVER ANSWERED. ONE REMINDER, AND NO MORE", "start again": "MORE THAN A YEAR AGO. IT IS A NEW FIRST MESSAGE"}


def joined(people, talks):
    """Each conversation with what the CRM has about that person. By name, and only if the name is of one person here."""
    ours = collections.defaultdict(list)
    for p in records(PEOPLE):
        ours[" ".join(tokens(p["name"]))].append(p)
    companies = {c["company_id"]: c for c in records(COMPANIES)}
    open_deals = {d["company_id"] for d in records(DEALS) if d["stage"] not in closed()}
    for t in talks:
        same = ours.get(" ".join(tokens(t["who"])), [])
        theirs = core(people.get(t["url"], {}).get("company", ""))
        t["works"] = people.get(t["url"], {}).get("company", "")
        t["crm"], t["doubt"], t["deal"] = "", "", False
        if len(same) == 1:
            c = companies.get(same[0]["company_id"], {})
            if theirs and c and theirs not in [core(n) for n in [c["name"], *filter(None, c["aliases"].split(";"))]]:
                t["doubt"] = "same name as %s of %s, and LinkedIn says %s" % (same[0]["person_id"], c["name"], t["works"])
            else:
                t["crm"], t["deal"] = same[0]["person_id"], same[0]["company_id"] in open_deals
        elif same:
            t["doubt"] = "there are %d people with that name here" % len(same)
    return talks


def inside_a_repository(path):
    d = os.path.dirname(os.path.realpath(os.path.expanduser(path)))
    while True:
        if os.path.exists(os.path.join(d, ".git")) or d == os.path.realpath(ROOT):
            return True
        if d == os.path.dirname(d):
            return False
        d = os.path.dirname(d)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("export")
    a.add_argument("--me", default="")
    a.add_argument("--csv", default="")
    a.add_argument("--top", type=int, default=15, help="how many of each kind")
    a = a.parse_args()
    if a.csv and inside_a_repository(a.csv):
        sys.exit("%s is inside a repository, and these are private conversations. Choose a folder outside, like ~/network.csv" % a.csv)
    if inside_a_repository(os.path.join(os.path.abspath(a.export), "x") if os.path.isdir(a.export) else a.export):
        print("CAREFUL: the export is inside a repository. Move it out before you save.\n", file=sys.stderr)
    found = tables(a.export)
    people = connections(found)
    talk = conversations(found, address(a.me) or a.me.lower())
    if not people and "messages" not in found:
        sys.exit("There is no Connections.csv and no messages.csv in it. LinkedIn sends the quick part first, in some minutes, and the complete one within a day.")
    print("%d contacts." % len(people), end=" ")
    if "messages" not in found:
        print("There are no messages yet: this is the quick part. The complete one arrives within a day, in another link.")
    elif talk is None:
        sys.exit("\nI cannot tell which of the two sides is you. Say it with --me and the address of your profile.")
    talks, groups = talk or ([], 0)
    talks = joined(people, talks)
    if talks:
        count = collections.Counter(t["action"] for t in talks)
        print("%d conversations with one person, and %d of groups that I do not look at." % (len(talks), groups))
        print("Nothing to do in %d: %s." % (sum(n for k, n in count.items() if k not in ORDER), ", ".join("%d %s" % (n, k) for k, n in count.items() if k not in ORDER) or "none"))
        for kind in ORDER:
            rows = sorted((t for t in talks if t["action"] == kind), key=lambda t: (not t["deal"], not t["crm"], t["days"]))
            if rows:
                print("\n%s (%d)" % (SAY[kind], len(rows)))
            for t in rows[:a.top]:
                tags = [t["crm"] and t["crm"] + (", open deal" if t["deal"] else ""), t["doubt"]]
                print("- %s%s, %d days ago%s. %s" % (t["who"], ", " + t["works"] if t["works"] else "", t["days"], "".join(" [%s]" % x for x in tags if x), quoted(t["words"], 110)))
            if len(rows) > a.top:
                print("  and %d more. --top %d shows them all" % (len(rows) - a.top, len(rows)))
    known = in_our_companies(people)
    print("\nWHO YOU KNOW IN THE COMPANIES OF THE CRM")
    here = {" ".join(tokens(p["name"])) for p in records(PEOPLE)}
    for c, p, sure in known:
        print("- %s (%s): %s, %s%s%s" % (c["name"], c["company_id"], p["name"], p["role"] or "no role", "" if sure else ". NOT SURE, LinkedIn says %s" % p["company"],
                                        "" if " ".join(tokens(p["name"])) in here else ". Not in the CRM"))
    if not known:
        print("Nobody, by the name of the company.")
    if a.csv:
        with open(engine.for_text(os.path.expanduser(a.csv)), "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["what", "who", "works_at", "last", "days", "who_spoke_last", "crm", "doubt", "last_words"])
            for t in sorted(talks, key=lambda t: (ORDER + ("wait", "closed", "do not insist", "leave")).index(t["action"])):
                w.writerow([t["action"], t["who"], t["works"], t["last"], t["days"], "you" if t["mine"] else "they", t["crm"], t["doubt"], t["words"][:200]])
        print("\nWritten in %s. It has private conversations: delete it when you finish." % a.csv)


if __name__ == "__main__":
    main()
