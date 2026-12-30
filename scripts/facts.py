#!/usr/bin/env python3
"""What we know of each company and person that a cell cannot say: where it comes from, its day and how sure we are (crm/facts.csv).

  python3 scripts/facts.py show C0014                      each fact, its source, its day, and what does not agree
  python3 scripts/facts.py plan [--tier A] [--segment rooms] [--n 20]     what is missing where it matters, and where to look first
  python3 scripts/facts.py add C0014 nights 17 --sure told --source I0055 --by manolo [--quote "..."] [--over K0003]
  python3 scripts/facts.py add C0014 van yes --sure told --source I0150 --by tom          a condition of the profile is a fact too
  python3 scripts/facts.py nothing C0021 website --source search --by agent               we looked there and there was none
  python3 scripts/facts.py conflicts | stale               two sources that say different things, and what is too old to believe
  python3 scripts/facts.py settle K0012 --by manolo --why "She corrected it on the phone"  a person says which one is right
  python3 scripts/facts.py email P0049 [--write]           the address that the others of that company suggest. Sends nothing
  python3 scripts/facts.py accept K0021 --by manolo        a person lets a campaign use a guess
  python3 scripts/facts.py domains [--n 50] [--write]      do those domains receive email? It asks the public DNS and no mail server
  python3 scripts/facts.py import list.csv --source "Restaurant fair, 2027-03-10" --sure published --by ana [--n 50] [--write]

`sure` says how we know: told, seen, published, reported, provider, pattern, inferred. A weaker one never takes the place of a stronger one,
and two that disagree stay side by side until a person settles it. Which facts are worth having, in playbooks/market.json.
"""
import argparse
import collections
import datetime
import importlib
import os
import re
import sys

from common import COMPANIES, DO_NOT_CONTACT, FACTS, LOG, PEOPLE, add_row, config, days_from_now, edit_row, parse, plain, read, records, today, tokens, write
from outside import flat, warning

COLUMNS = "fact_id,date,company_id,person_id,field,value,sure,source,quote,by,over"
SURE = {"told": (6, "they told us"), "seen": (6, "one of us saw it"), "published": (5, "it is published"), "written": (4, "in the table, with no source"),
        "reported": (4, "somebody else said it"), "provider": (3, "a database said it"), "accepted": (2, "a guess that a person accepted"),
        "pattern": (1, "a guess, from the other addresses"), "inferred": (1, "deduced"), "nothing": (0, "looked, and there was none")}
GUESS = ("pattern", "inferred")
WAYS = {"crm": ("our own notes and calls", "crm.py show"), "website": ("their website", "scripts/tools/scrape.py page"), "search": ("a web search", "scripts/tools/scrape.py search"),
        "partner": ("somebody who goes there", ""), "register": ("a public register", "scripts/tools/providers.py register"), "pattern": ("the other addresses of that company", "scripts/facts.py email"),
        "ask": ("ask them", ""), "hunter": ("Hunter, paid", "scripts/tools/providers.py hunter"), "apollo": ("Apollo, paid", "scripts/tools/providers.py apollo")}
UNKNOWN = re.compile(r"\W*(size |role )?(unknown|pending|not known)\b|\?*$", re.I)

SITE = re.compile(r"^https?://(www\.)?|^www\.|(?<=\w)/$", re.I)  # https://www.bar.example.com/ is bar.example.com


def number(text):
    m = re.search(r"-?\d+(?:[.,]\d{3})*(?:\.\d+)?", text or "")
    return float(m.group(0).replace(",", "")) if m else None


def same(a, b, near=0):
    """Do two sources say the same? With `near`, two numbers can be that many percent apart."""
    a, b = SITE.sub("", a.strip()), SITE.sub("", b.strip())
    x, y = number(a), number(b)
    for text, n in ((a, y), (b, x)):  # a register says 6 to 9, and somebody counted 8
        between = re.match(r"\W*(\d+) to (\d+)\b", text)
        if between and n is not None and int(between[1]) <= n <= int(between[2]):
            return True
    if near and x is not None and y is not None:
        return abs(x - y) * 100 <= near * max(abs(x), abs(y))
    if x is not None and y is not None and (re.fullmatch(r"\W*[\d.,]+\W*", a) or re.fullmatch(r"\W*[\d.,]+\W*", b)):
        return x == y
    return plain(a).strip() == plain(b).strip() or (tokens(a) == tokens(b) and bool(tokens(a)))


def age(row, day=None):
    """How many days ago. With `day` nobody opens the settings again for each row, and there can be 10,000."""
    try:
        return ((day or today()) - datetime.date.fromisoformat(row["date"])).days
    except ValueError:
        return None


class Facts:
    """All the facts, by what they are about. One pass over the file, whatever its size."""

    def __init__(self, rows=None):
        self.rows, self.day = records(FACTS) if rows is None else rows, today()
        gone = {i for r in self.rows for i in re.findall(r"K\d{4,}", r.get("over") or "")}
        self.of = collections.defaultdict(list)
        for r in self.rows:
            if r["fact_id"] not in gone:
                self.of[(r["person_id"] or r["company_id"], r["field"])].append(r)

    def now(self, who, field, days=0, near=0, cell=""):
        """What we believe today: {value, sure, source, date, id, stale, against}, or None. `against` is what a source as good says and does not agree."""
        rows = [r for r in self.of.get((who, field), ()) if r["sure"] != "nothing" and r["value"]]
        if cell and not UNKNOWN.match(cell) and not any(same(r["value"], cell, near) for r in rows if r["sure"] not in GUESS):
            rows = rows + [{"fact_id": "", "date": "", "value": cell, "sure": "written", "source": "the table", "quote": "", "by": ""}]
        if not rows:
            return None
        old = lambda r: bool(days and r["date"] and (age(r, self.day) or 0) > days)
        rank = lambda r: (not old(r), SURE.get(r["sure"], (0,))[0], r["date"], r["fact_id"])
        best = max(rows, key=rank)
        against = [r for r in rows if r is not best and not old(r) and r["sure"] not in (*GUESS, "accepted") and best["sure"] not in GUESS and not old(best) and not same(r["value"], best["value"], near)]
        return {**self.one(best), "stale": old(best), "against": against}

    def one(self, r):
        return {"value": r["value"], "sure": r["sure"], "source": r["source"], "date": r["date"], "id": r["fact_id"], "quote": r["quote"], "stale": False, "against": []}

    def looked(self, who, field, days=180):
        """The places where somebody has looked for it lately and found nothing."""
        return {plain(r["source"]) for r in self.of.get((who, field), ()) if r["sure"] == "nothing" and (age(r, self.day) or 0) <= days}


def shown(f):
    """A fact in one line, for a person."""
    end = [SURE[f["sure"]][1], f["source"] if f["sure"] != "written" else "", f["date"]]
    return "%s (%s)%s" % (flat(f["value"]) + warning(f["value"]), ", ".join(x for x in end if x), "".join(". BUT %s says %s (%s)" % (r["source"], flat(r["value"]) + warning(r["value"]), ", ".join(x for x in (SURE[r["sure"]][1], r["date"]) if x)) for r in f["against"]))


def cell_of(definition, row):
    """The cell of the CRM that a fact has, or ""."""
    column = (definition.get("column") or "").split(".")
    return row.get(column[1], "") if len(column) == 2 else ""


def tool(name):
    """A script of scripts/tools."""
    where = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tools")
    if where not in sys.path:
        sys.path.insert(0, where)
    return importlib.import_module(name)


def definitions(d=None):
    if d is None:
        import market
        d = market.load()
    known = {f["id"]: f for f in d["facts"]}
    for c in d["criteria"]:
        known.setdefault(c["id"], {"id": c["id"], "name": c["name"], "of": "company", "days": c.get("days"), "criterion": True})
    known.setdefault("signal", {"id": "signal", "name": "Something happened", "of": "company", "signals": [s["id"] for s in d["signals"]]})
    known.setdefault("left", {"id": "left", "name": "Why they stopped buying", "of": "company"})
    return known


def who_is(ref):
    """(company row, person row or None) of an id."""
    table = PEOPLE if ref.startswith("P") else COMPANIES
    row = next((r for r in records(table) if next(iter(r.values())) == ref), None)
    if not row:
        sys.exit("%s is not in %s" % (ref, table))
    if table == COMPANIES:
        return row, None
    return next((c for c in records(COMPANIES) if c["company_id"] == row["company_id"]), {}), row


def wrong(field, value, sure, by, person):
    """Why a fact cannot be written, or None."""
    known = definitions()
    d = known.get(field)
    if not d:
        return "%s is not a fact that this company uses. A field that nobody uses is not filled. There are %s. Add it in Settings, with what it is for" % (field, ", ".join(known))
    if sure not in SURE or sure in ("written", "accepted"):
        return "sure is one of %s" % ", ".join(k for k in SURE if k not in ("written", "accepted", "nothing"))
    if d.get("criterion") and sure != "nothing" and value not in ("yes", "no"):
        return "%s is a condition, so it is yes or no. The figure goes in --quote" % field
    if d.get("signals") and sure != "nothing" and value not in d["signals"]:
        return "A signal is one of %s" % ", ".join(d["signals"])
    if (d.get("of") == "person") != bool(person):
        return "%s is of a %s, so it needs the id of one" % (field, d.get("of"))
    if by not in {p["id"] for p in config()["people"]} | {"agent"}:
        return "%s is not in brain.json" % by
    return None


def barred(address):
    """Is it in crm/do-not-contact.csv, the address or its whole domain?"""
    no = {r["address"].strip().lower() for r in records(DO_NOT_CONTACT) if not r.get("until") or r["until"] > today().isoformat()}
    return bool({address.lower(), address.lower().split("@")[-1]} & no)


def split_ids(text):
    return [x.strip() for x in (text or "").split(";") if x.strip()]


def is_date(text):
    try:
        return datetime.date.fromisoformat(text).isoformat() == text
    except ValueError:
        return False


def put(ref, field, value, sure, source, by, quote="", over="", date=""):
    """Write one fact, and its cell in the CRM if that is empty. Returns (id, what to tell)."""
    company, person = who_is(ref)
    problem = wrong(field, value, sure, by, person)
    if problem:
        sys.exit(problem)
    if field == "email" and value and barred(value):
        sys.exit("%s asked us not to write. The address was not written" % value)
    if not source.strip():
        sys.exit("Where does it come from? --source I0055, a page, or who said it")
    if sure != "nothing" and not value.strip():
        sys.exit("NOTHING WRITTEN. It needs what you found. If you looked and there was nothing: facts.py nothing %s %s" % (ref, field))
    if re.fullmatch(r"I\d{4,}", source.strip()) and not any(r["interaction_id"] == source.strip() for r in records(LOG)):
        sys.exit("NOTHING WRITTEN. %s says that it comes from there, and it is not in %s" % (source.strip(), LOG))
    was = [r for r in records(FACTS) if r["fact_id"] in split_ids(over)] if read(FACTS) else []
    if len(was) < len(split_ids(over)) or any((r["person_id"] or r["company_id"], r["field"]) != (ref, field) for r in was):
        sys.exit("NOTHING WRITTEN. --over is the row that it replaces, like K0012, and it has to say the same thing of %s" % ref)
    if date and (not is_date(date) or date > days_from_now(1).isoformat()):
        sys.exit("NOTHING WRITTEN. --date is the day it was found, like %s" % today().isoformat())
    if not read(FACTS):
        write(FACTS, COLUMNS + "\n")
    d, said = definitions()[field], []
    cell = cell_of(d, person or company)
    before = Facts().now(ref, field, d.get("days") or 0, d.get("near") or 0, cell)
    new = add_row(FACTS, {"date": date or today().isoformat(), "company_id": company.get("company_id", ""), "person_id": person["person_id"] if person else "", "field": field,
                          "value": value, "sure": sure, "source": source, "quote": quote, "by": by, "over": over})
    if sure == "nothing":
        return new, said
    if before and not over and not same(before["value"], value, d.get("near") or 0):
        if SURE[sure][0] < SURE[before["sure"]][0] and sure in GUESS:
            said.append("We already have %s. A guess does not replace it" % shown(before))
        else:
            said.append("IT DOES NOT AGREE with %s. Both stay until a person says which: facts.py settle %s" % (shown(before), new))
    if d.get("column") and (not cell or UNKNOWN.match(cell)) and sure not in GUESS:
        edit_row(PEOPLE if person else COMPANIES, ref, {d["column"].split(".")[1]: value})
        said.append("The cell %s was empty, and has it now" % d["column"])
    elif d.get("column") and over and sure not in GUESS and not same(cell, value):
        edit_row(PEOPLE if person else COMPANIES, ref, {d["column"].split(".")[1]: value})
        said.append("The cell %s said %r, and has the new one" % (d["column"], cell))
    return new, said


def settle(fact, by, why):
    """A person chooses one of the values that do not agree. The others keep their row, and stop counting."""
    if by not in {p["id"] for p in config()["people"]}:
        sys.exit("A person settles it, with their name in --by")
    row = next((r for r in records(FACTS) if r["fact_id"] == fact), None)
    if not row:
        sys.exit("%s is not in %s" % (fact, FACTS))
    who = row["person_id"] or row["company_id"]
    rest = [r["fact_id"] for r in Facts().of[(who, row["field"])] if r["sure"] != "nothing"]
    return put(who, row["field"], row["value"], "told" if row["sure"] in GUESS else row["sure"], "%s, settled by %s" % (row["source"], by), by, why, ";".join(rest))


def accept(fact, by):
    if by not in {p["id"] for p in config()["people"]}:
        sys.exit("Only a person can accept a guess, with their name in --by")
    row = next((r for r in records(FACTS) if r["fact_id"] == fact), None)
    if not row or row["sure"] not in GUESS:
        sys.exit("%s is not a guess" % fact)
    return add_row(FACTS, {**{k: row[k] for k in ("company_id", "person_id", "field", "value", "source")}, "date": today().isoformat(), "sure": "accepted", "by": by, "over": fact,
                           "quote": "%s knows that it is a guess" % by})


# ---- emails ----

def pieces(name):
    words = tokens(name)
    return (words[0], words[-1]) if len(words) > 1 else (words[0], "") if words else ("", "")


PATTERNS = {"first.last": lambda f, l: f + "." + l, "first": lambda f, l: f, "last": lambda f, l: l, "flast": lambda f, l: f[:1] + l, "f.last": lambda f, l: f[:1] + "." + l,
            "firstlast": lambda f, l: f + l, "first_last": lambda f, l: f + "_" + l, "last.first": lambda f, l: l + "." + f, "firstl": lambda f, l: f + l[:1]}


def suggest(person, facts=None):
    """(address, what it is taken from) for somebody, from addresses of the same company that we know are real. None without evidence."""
    first, last = pieces(person["name"])
    facts = facts or Facts()
    count, seen = collections.Counter(), []
    for p in records(PEOPLE):
        if p["company_id"] != person["company_id"] or p["person_id"] == person["person_id"] or "@" not in p["email"]:
            continue
        known = facts.now(p["person_id"], "email", cell=p["email"])
        if known and known["sure"] in (*GUESS, "accepted"):
            continue  # a guess is not evidence of another guess
        local, domain = p["email"].lower().split("@", 1)
        f, l = pieces(p["name"])
        for name, make in PATTERNS.items():
            if f and (l or name == "first") and make(f, l) == local:
                count[(name, domain)] += 1
                seen.append((name, domain, p["email"]))
    if not count or not first:
        return None
    (name, domain), n = count.most_common(1)[0]
    if name != "first" and not last:
        return None
    of = [e for x, d, e in seen if (x, d) == (name, domain)]
    return PATTERNS[name](first, last) + "@" + domain, "like %s" % ", ".join(of[:3]), n


def receives(domain, ask=None):
    """True if the domain says who takes its email, False if nobody can, None if it cannot be known from here. No mail server is touched."""
    if ask is None:
        ask = tool("mail_domain").ask
    try:
        found = ask(domain, "MX")
        if found:
            return any(not re.fullmatch(r"0 \.?", m) for m in found)
        return None if ask(domain, "A") else False  # with no MX, email goes to the address of the website, and few of those take it
    except (OSError, ValueError):
        return None


def domains(n, save, ask=None):
    """The domains of the addresses that a message could go to and that nobody has checked for a year."""
    facts, out = Facts(), []
    people = {}
    for p in records(PEOPLE):
        if "@" in p["email"]:
            people.setdefault(p["email"].lower().split("@", 1)[1], []).append(p)
    done = {r["value"]: r for r in facts.rows if r["field"] == "receives" and (age(r) or 0) < 365}
    todo = [d for d in people if d not in done]
    for d in todo[:n]:
        out.append((d, receives(d, ask), people[d]))
        if save and out[-1][1] is not None:
            if not read(FACTS):
                write(FACTS, COLUMNS + "\n")
            add_row(FACTS, {"date": today().isoformat(), "company_id": people[d][0]["company_id"], "field": "receives", "value": d, "sure": "published" if out[-1][1] else "nothing", "source": "public DNS", "by": "agent"})
    return out, len(todo) - len(out)


# ---- a list ----

LIST_COLUMNS = {"name": ("name", "company"), "website": ("website", "web", "domain"), "person": ("person", "contact"), "source": ("source",)}


def bring(text, source, sure, by, n, save):
    """Bring a list. It says what each row would do. Doing it again goes on where it stopped, because what is in the CRM is found first."""
    from forget import mark
    s = tool("scrape")
    bare, blocked, domain_of, known, host_of = s.bare, s.blocked, s.domain_of, s.known, s.host_of
    header, rows = parse(text)
    pick = lambda d, key: next((d[c].strip() for c in LIST_COLUMNS.get(key, (key,)) if d.get(c, "").strip()), "")
    if not any(c in header for c in LIST_COLUMNS["name"]):
        sys.exit("The list needs a column called name or company")
    by_domain, by_name = known()
    no, defs = blocked(), definitions()
    gone = {r["value"] for r in records(FACTS) if r["field"] == "forgotten"} if read(FACTS) else set()
    has = {(p["company_id"], plain(p["name"])) for p in records(PEOPLE)}
    own = parse(read(COMPANIES))[0]
    out, done, lines, facts = collections.Counter(), 0, [], Facts()
    for r in rows:
        d = dict(zip(header, r))
        name, site, email = pick(d, "name"), host_of(pick(d, "website")), d.get("email", "").strip().lower()
        if not name:
            out["with no name"] += 1
            continue
        if (site and site in no) or email in no or (email and email.split("@")[-1] in no) or mark(pick(d, "person"), name) in gone:
            out["asked us not to write, or to be forgotten"] += 1
            lines.append("- %s: never. They are in crm/do-not-contact.csv or asked to be forgotten" % name)
            continue
        found = by_domain.get(site or domain_of(email))
        how = "the same website"
        if not found:
            found, how = by_name.get(bare(name)), "the same name"
        far = found and how == "the same name" and d.get("country") and found["country"] and plain(d["country"]) != plain(found["country"])
        fields = [(k, v.strip()) for k, v in d.items() if k in defs and v.strip() and defs[k].get("of") == "company" and not defs[k].get("criterion")]
        if site and "website" in defs and not any(k == "website" for k, _ in fields):
            fields.append(("website", pick(d, "website")))
        person = pick(d, "person")
        if far:
            out["to look at"] += 1
            lines.append("- %s: LOOK. %s (%s) has the same name in %s. If it is another one, change the name in the list" % (name, found["name"], found["company_id"], found["country"]))
            continue
        missing = [(k, v) for k, v in fields if not found or not any(same(x["value"], v) for x in facts.of.get((found["company_id"], k), ()))
                   and not (cell_of(defs[k], found) and same(cell_of(defs[k], found), v, defs[k].get("near") or 0))]
        new_person = person and not (found and (found["company_id"], plain(person)) in has)
        if found and not missing and not new_person:
            out["already here"] += 1
            continue
        if done >= n:
            out["left for the next time"] += 1
            continue
        done += 1
        out["with something new for one that we have" if found else "new"] += 1
        lines.append("- %s: %s%s" % (name, "%s, by %s" % (found["company_id"], how) if found else "new", ". " + ", ".join("%s %s" % x for x in missing) if missing else ""))
        if not save:
            continue
        if not found:
            values = {k: d[k].strip() for k in ("type", "country", "region") if d.get(k)}
            ref = add_row(COMPANIES, {**{k: v for k, v in values.items() if k in own}, "name": name, "source": pick(d, "source") or source})
            found = next(c for c in records(COMPANIES) if c["company_id"] == ref)
            by_name.setdefault(bare(name), found)
            if site:
                by_domain.setdefault(site, found)
        for k, v in missing:
            put(found["company_id"], k, v, sure, pick(d, "source") or source, by)
        if new_person:
            p = add_row(PEOPLE, {"name": person, "company_id": found["company_id"], "role": d.get("role", "").strip()})
            has.add((found["company_id"], plain(person)))
            if email:
                put(p, "email", email, sure, pick(d, "source") or source, by)
        facts = Facts()
    return lines, out


# ---- what is missing ----

def plan(world, tier="", segment="", n=20):
    """[(company, person or None, definition, where to look first)] of what is missing where it matters, the companies that matter most first."""
    out = []
    for c in world.queue():
        level = world.tier(c)
        if (tier and level != tier) or (segment and segment not in world.segments_of(c)):
            continue
        for d in world.market["facts"]:
            if level not in (d.get("for") or []):
                continue
            of = [(c, None)] if d["of"] == "company" else [(c, p) for p in world.people.get(c["company_id"], [])]
            for company, person in of:
                who = person["person_id"] if person else company["company_id"]
                now = world.facts.now(who, d["id"], d.get("days") or 0, d.get("near") or 0, cell_of(d, person or company))
                if now and not now["stale"] and now["sure"] not in GUESS:
                    continue
                looked = world.facts.looked(who, d["id"])
                start = (d.get("from") or []).index(now["sure"]) if now and now["sure"] in (d.get("from") or []) else 0
                ways = [w for w in d.get("from") or [] if w not in looked and not (now and now["sure"] == "pattern" and w == "pattern")]
                paid = {"hunter", "apollo"} - set(world.limits)
                ways = [w for w in ways[start:] if w not in paid]
                out.append((company, person, d, ways[0] if ways else "", now, looked))
        if len(out) >= n:
            break
    return out[:n]


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what", required=True)
    s.add_parser("show").add_argument("id")
    p = s.add_parser("plan")
    p.add_argument("--tier", default="")
    p.add_argument("--segment", default="")
    p.add_argument("--n", type=int, default=20)
    for name in ("add", "nothing"):
        p = s.add_parser(name)
        p.add_argument("id")
        p.add_argument("field")
        if name == "add":
            p.add_argument("value")
            p.add_argument("--sure", required=True)
            p.add_argument("--quote", default="")
            p.add_argument("--over", default="")
        p.add_argument("--source", required=True)
        p.add_argument("--by", required=True)
        p.add_argument("--date", default="")
    s.add_parser("conflicts")
    s.add_parser("stale")
    p = s.add_parser("settle")
    p.add_argument("id")
    p.add_argument("--by", required=True)
    p.add_argument("--why", required=True)
    p = s.add_parser("accept")
    p.add_argument("id")
    p.add_argument("--by", required=True)
    p = s.add_parser("email")
    p.add_argument("id")
    p.add_argument("--write", action="store_true")
    p = s.add_parser("domains")
    p.add_argument("--n", type=int, default=50)
    p.add_argument("--write", action="store_true")
    p = s.add_parser("import")
    p.add_argument("list")
    p.add_argument("--source", required=True)
    p.add_argument("--sure", required=True)
    p.add_argument("--by", required=True)
    p.add_argument("--n", type=int, default=50)
    p.add_argument("--write", action="store_true")
    a = a.parse_args()

    if a.what in ("add", "nothing"):
        new, said = put(a.id, a.field, getattr(a, "value", ""), getattr(a, "sure", "nothing"), a.source, a.by, getattr(a, "quote", ""), getattr(a, "over", ""), a.date)
        print("\n".join(["Written, %s." % new] + said))
    elif a.what == "show":
        company, person = who_is(a.id)
        facts, seen = Facts(), 0
        for field, d in definitions().items():
            f = facts.now(a.id, field, d.get("days") or 0, d.get("near") or 0, cell_of(d, person or company))
            looked = facts.looked(a.id, field)
            if f or looked:
                seen += 1
                print("- %s: %s%s" % (d["name"], shown(f) + (". TOO OLD, look again" if f["stale"] else "") if f else "nothing yet", ". Looked in %s and found nothing" % ", ".join(sorted(looked)) if looked and not f else ""))
        print("" if seen else "Nothing is written about %s yet. facts.py plan says what is worth finding." % a.id, end="" if seen else "\n")
    elif a.what in ("conflicts", "stale"):
        import market
        world, found = market.World(), []
        for who, name, _, d, f in world.doubts():
            if a.what == "conflicts" and f["against"]:
                found.append("- %s %s, %s: %s. The rows: %s" % (who, name, d["name"].lower(), shown(f), ", ".join(x or "the table" for x in [f["id"], *(r["fact_id"] for r in f["against"])])))
            if a.what == "stale" and f["stale"]:
                found.append("- %s %s, %s: %s. Older than %d days" % (who, name, d["name"].lower(), shown(f), d["days"]))
        print("\n".join(found) or ("No two sources disagree." if a.what == "conflicts" else "Nothing is too old."))
    elif a.what == "settle":
        print("\n".join(["Settled, %s. The others stay in the file and stop counting." % settle(a.id, a.by, a.why)[0]]))
    elif a.what == "accept":
        print("Written, %s. A campaign can use it, and it says that it is a guess." % accept(a.id, a.by))
    elif a.what == "email":
        company, person = who_is(a.id)
        if not person:
            sys.exit("An email is of a person. Give the id of one, like P0012")
        if person["email"]:
            sys.exit("%s has %s already" % (person["name"], person["email"]))
        found = suggest(person)
        if not found:
            sys.exit("There is no evidence for a guess: no address of %s that we know is real. Look on their website, or ask." % (company.get("name") or "that company"))
        address, why, n = found
        ok = receives(address.split("@")[1])
        if ok is False:
            sys.exit("%s would be the address, and its domain receives no email. Nothing was written." % address)
        print("%s, %s. %d %s. %s" % (address, why, n, "example" if n == 1 else "examples", {True: "The domain receives email", None: "Nobody can tell from here if the domain receives email"}[ok]))
        print("It is a guess. Nobody has written to it, and we did not ask their server.")
        if a.write:
            new, _ = put(a.id, "email", address, "pattern", why, "agent")
            print("Written, %s. A campaign stops at it until a person says yes: facts.py accept %s --by <who>" % (new, new))
    elif a.what == "domains":
        out, left = domains(a.n, a.write)
        for d, ok, who in out:
            print("- %s: %s" % (d, {True: "receives email", False: "RECEIVES NONE. Do not write to %s" % ", ".join(p["person_id"] for p in who[:5]), None: "nobody can tell from here"}[ok]))
        print("%d more to look at." % left if left else "All the domains are looked at." if out else "There is no domain to look at.")
        if out and not a.write:
            print("Nothing was written. With --write it is remembered for a year.")
    elif a.what == "import":
        if a.sure not in SURE or a.sure in ("written", "accepted", "nothing"):
            sys.exit("sure is one of told, seen, published, reported, provider, pattern, inferred")
        try:
            with open(a.list, encoding="utf-8", newline="") as f:
                text = f.read()
        except OSError as e:
            sys.exit("NOTHING WRITTEN. %s cannot be opened: %s" % (a.list, e.strerror.lower()))
        except ValueError:
            sys.exit("NOTHING WRITTEN. %s is not in UTF-8, so its accents would be lost. In Excel, save it as \"CSV UTF-8\"" % a.list)
        lines, out = bring(text, a.source, a.sure, a.by, a.n, a.write)
        print("\n".join(lines[:60] + (["... and %d more" % (len(lines) - 60)] if len(lines) > 60 else [])))
        print("%s: %s." % ("Written" if a.write else "Nothing was written. This is what it would do", ", ".join("%d %s" % (n, k) for k, n in out.items()) or "the list is empty"))
        if out["left for the next time"]:
            print("Run it again to go on. What is already here is not added twice.")
    elif a.what == "plan":
        import market
        world = market.World()
        rows = plan(world, a.tier, a.segment, a.n)
        for c, p, d, way, now, looked in rows:
            why = "too old" if now and now["stale"] else "only a guess, %s" % now["value"] if now else "missing"
            print("- %s %s%s: %s, %s. Look first in %s%s" % (c["company_id"], c["name"], ", %s" % p["name"] if p else "", d["name"].lower(), why, WAYS[way][0] if way in WAYS else "nothing more: all the places are done",
                                                              " (%s)" % WAYS[way][1] if way in WAYS and WAYS[way][1] else ""))
        print("Nothing that matters is missing." if not rows else "%d things. Stop at the first place that gives it, and write also what you did not find: facts.py nothing" % len(rows))


if __name__ == "__main__":
    main()
