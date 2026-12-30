#!/usr/bin/env python3
"""Ask a public register, or a paid provider if this company has one, about a company or a person.

Free, and with no account:
  python3 scripts/tools/providers.py register fr "Kerbrat" [--place 29]          the register of companies of France
  python3 scripts/tools/providers.py register lei "Kerbrat"                      companies of the world with an LEI number
  python3 scripts/tools/providers.py register vat FR12345678901                  is that VAT number real, and whose is it (the EU)
  python3 scripts/tools/providers.py register fr "Kerbrat" --for C0002 --write   writes how many people work there, with its source
  python3 scripts/tools/providers.py count fr --activity 56.10A --place 29 [--staff 02,03,11]     how many there are, for the size of a segment
Free, with a key of the person:
  python3 scripts/tools/providers.py register gb "Kerbrat"                       Companies House, COMPANIES_HOUSE_KEY
Paid, and off until a person switches it on:
  python3 scripts/tools/providers.py hunter P0049                                the work email of one person, HUNTER_API_KEY
  python3 scripts/tools/providers.py apollo P0049                                the same in Apollo, APOLLO_API_KEY
  python3 scripts/tools/providers.py budget                                      what each one can spend in a month, and what is left

A paid one works only with its key in the environment and its credits for each month in playbooks/limits.json, and those count when a
person has said yes to them (scripts/yes.py): an agent cannot give itself money. Every answer is written in crm/facts.csv, also when it is nothing, so nobody pays twice for the same question. Only the name and the company are sent.
"""
import argparse
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

import base  # noqa: F401  puts scripts/ in the path
import apart
import facts
import market
import yes
from common import COMPANIES, FACTS, PEOPLE, git, records, today
from web import WHO, host_of

FR = "https://recherche-entreprises.api.gouv.fr/search?"
STAFF = {"00": "0", "01": "1 to 2", "02": "3 to 5", "03": "6 to 9", "11": "10 to 19", "12": "20 to 49", "21": "50 to 99", "22": "100 to 199", "31": "200 to 249", "32": "250 to 499",
         "41": "500 to 999", "42": "1000 to 1999", "51": "2000 to 4999", "52": "5000 to 9999", "53": "10000 or more"}
PAID = {"hunter": {"name": "Hunter", "key": "HUNTER_API_KEY", "most": 1}, "apollo": {"name": "Apollo", "key": "APOLLO_API_KEY", "most": 1}}


def ask(url, headers=None, body=None):
    """The JSON of one request, or a sentence for a person. Nobody asks twice by itself."""
    host = urllib.parse.urlsplit(url).netloc
    request = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers={"User-Agent": WHO, "Accept": "application/json", "Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=20) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return {}
        sys.exit("%s said no (%d%s). Nothing was written" % (host, e.code, {401: ", the key is not right", 402: ", there are no credits left there", 403: ", the key cannot do that", 429: ", too many questions at once. Wait a minute"}.get(e.code, "")))
    except (OSError, ValueError) as e:
        sys.exit("%s did not answer (%s). Nothing was written. Everything else works without it" % (host, getattr(e, "reason", e)))


# ---- registers ----

def france(q, get=ask):
    found = get(FR + urllib.parse.urlencode({k: v for k, v in q.items() if v}))
    out = []
    for r in found.get("results") or []:
        head = r.get("siege") or {}
        out.append({"id": r.get("siren", ""), "name": r.get("nom_complet", ""), "place": head.get("libelle_commune") or head.get("commune") or "", "open": r.get("etat_administratif") == "A",
                    "size": STAFF.get(r.get("tranche_effectif_salarie") or "", ""), "no": bool((r.get("complements") or {}).get("opposition_diffusion_commerciale")), "source": "Register of France, SIREN %s" % r.get("siren", "")})
    return out, found.get("total_results") or 0


def lei(name, get=ask):
    found = get("https://api.gleif.org/api/v1/lei-records?" + urllib.parse.urlencode({"filter[entity.legalName]": name, "page[size]": 10}))
    out = []
    for r in found.get("data") or []:
        e = (r.get("attributes") or {}).get("entity") or {}
        where = e.get("legalAddress") or {}
        out.append({"id": r.get("id", ""), "name": (e.get("legalName") or {}).get("name", ""), "place": ", ".join(x for x in (where.get("city"), where.get("country")) if x), "open": e.get("status") == "ACTIVE", "size": "", "no": False,
                    "source": "GLEIF, LEI %s" % r.get("id", "")})
    return out, len(out)


def vat(number, get=ask):
    number = re.sub(r"[^A-Za-z0-9]", "", number).upper()
    r = get("https://ec.europa.eu/taxation_customs/vies/rest-api/ms/%s/vat/%s" % (urllib.parse.quote(number[:2]), urllib.parse.quote(number[2:])))
    if r.get("userError") not in (None, "", "VALID", "INVALID"):
        sys.exit("The country of that number is not answering now (%s). It is not a no. Try later" % r["userError"])
    if not r.get("isValid"):
        return [], 0
    return [{"id": number, "name": (r.get("name") or "").strip("- "), "place": " ".join((r.get("address") or "").split()), "open": True, "size": "", "no": False, "source": "VIES, %s" % number}], 1


def britain(name, get=ask):
    key = os.environ.get("COMPANIES_HOUSE_KEY") or sys.exit("Companies House asks for a key, in COMPANIES_HOUSE_KEY. A person makes it at developer.company-information.service.gov.uk")
    found = get("https://api.company-information.service.gov.uk/search/companies?" + urllib.parse.urlencode({"q": name, "items_per_page": 10}), {"Authorization": "Basic " + base64.b64encode((key + ":").encode()).decode()})
    out = [{"id": r.get("company_number", ""), "name": r.get("title", ""), "place": r.get("address_snippet", ""), "open": r.get("company_status") == "active", "size": "", "no": False,
            "source": "Companies House, %s" % r.get("company_number", "")} for r in found.get("items") or []]
    return out, found.get("total_results") or len(out)


# ---- the paid ones ----

def spent(who, rows=None):
    """The credits that a provider has used this month. The facts are the account: each answer says what it cost."""
    month = today().isoformat()[:7]
    rows = records(FACTS) if rows is None else rows
    return sum(int(m.group(1)) for r in rows if r["source"].startswith(PAID[who]["name"]) and r["date"][:7] == month for m in [re.match(r"(\d+) credits?\b", r["quote"])] if m)


def unsaid():
    """{service: credits} that this copy gives and no person has said yes to. What is in main had its yes on the way there."""
    here = market.limits()
    main = market.limits(git("show", "refs/remotes/origin/main:" + market.LIMITS)) if git("remote").strip() else {}
    more = {k: n for k, n in here.items() if n > main.get(k, 0)}
    return {} if more and yes.standing("share", market.LIMITS, apart.on_disk(market.LIMITS)[1]) else more


def allowed(who, then="budget"):
    """The key, if this provider can be used now, or a sentence that says why not."""
    p = PAID[who]
    limit, more = market.limits().get(who, 0), unsaid()
    if not limit:
        sys.exit("%s is paid and this company has not switched it on. A person gives it credits for each month in playbooks/limits.json. Free first: scripts/tools/scrape.py emails, then facts.py email" % p["name"])
    if who in more:
        sys.exit("NOTHING WAS SPENT. Nobody has said yes to what %s gives to %s.\n%s" % (market.LIMITS, p["name"], yes.request(
            "share", "let these spend each month: %s" % ", ".join("%s, %d credits" % (PAID.get(k, {"name": k})["name"], n) for k, n in more.items()),
            {market.LIMITS: apart.on_disk(market.LIMITS)[1]}, "python3 scripts/tools/providers.py " + then)))
    if spent(who) + p["most"] > limit:
        sys.exit("%s has used its %d credits of this month. It goes on the 1st, or a person gives it more" % (p["name"], limit))
    return os.environ.get(p["key"]) or sys.exit("%s needs its key in %s, and it is not there. Nothing was spent" % (p["name"], p["key"]))


def hunter(first, last, domain, company, key, get=ask):
    """(address, what it cost, how sure it says it is)."""
    d = (get("https://api.hunter.io/v2/email-finder?" + urllib.parse.urlencode({"domain": domain, "first_name": first, "last_name": last}), {"X-API-KEY": key}) or {}).get("data") or {}
    state = (d.get("verification") or {}).get("status") or "not checked"
    return d.get("email") or "", 1 if d.get("email") else 0, "%s, %s of 100 by their count" % (state, d.get("score", "?"))


def apollo(first, last, domain, company, key, get=ask):
    q = {"first_name": first, "last_name": last, "organization_name": company, "domain": domain, "reveal_personal_emails": "false", "reveal_phone_number": "false"}
    p = (get("https://api.apollo.io/api/v1/people/match?" + urllib.parse.urlencode({k: v for k, v in q.items() if v}), {"x-api-key": key}, {}) or {}).get("person") or {}
    mail = p.get("email") or ""
    return "" if "not_unlocked" in mail else mail, 1 if p else 0, p.get("email_status") or "not checked"


def find(who, ref, get=ask):
    """Ask a paid provider for the address of one person, and write what it says and what it cost."""
    person = next((p for p in records(PEOPLE) if p["person_id"] == ref), None) or sys.exit("%s is not in %s" % (ref, PEOPLE))
    company = next(c for c in records(COMPANIES) if c["company_id"] == person["company_id"])
    known = facts.Facts()
    if person["email"]:
        sys.exit("We have %s already. Nothing was asked" % person["email"])
    if PAID[who]["name"].lower() in known.looked(ref, "email") or any(r["source"].startswith(PAID[who]["name"]) for r in known.of.get((ref, "email"), ())):
        sys.exit("%s was asked about %s already. facts.py show %s" % (PAID[who]["name"], person["name"], ref))
    key = allowed(who, "%s %s" % (who, ref))
    site = known.now(company["company_id"], "website")
    others = [p["email"].split("@")[1] for p in records(PEOPLE) if p["company_id"] == company["company_id"] and "@" in p["email"]]
    domain = host_of(site["value"]) if site else others[0] if others else ""
    if who == "hunter" and not domain:
        sys.exit("Hunter needs the website of %s. Find that first: it is free" % company["name"])
    first, last = facts.pieces(person["name"])
    mail, cost, said = {"hunter": hunter, "apollo": apollo}[who](first, last, domain, company["name"], key, get)
    quote = "%d credit%s, %s" % (cost, "" if cost == 1 else "s", said)
    new, told = facts.put(ref, "email", mail.lower(), "provider" if mail else "nothing", PAID[who]["name"], "agent", quote)
    return "%s: %s (%s). Written, %s.%s" % (person["name"], mail or "nothing", quote, new, "".join(" " + t + "." for t in told))


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what", required=True)
    p = s.add_parser("register")
    p.add_argument("which", choices=("fr", "lei", "vat", "gb"))
    p.add_argument("name")
    p.add_argument("--place", default="", help="France: the number of the department")
    p.add_argument("--for", dest="company", default="")
    p.add_argument("--take", default="", help="the number of the right one, if there are several")
    p.add_argument("--write", action="store_true")
    p = s.add_parser("count")
    p.add_argument("which", choices=("fr",))
    p.add_argument("--activity", required=True, help="the code of the activity, like 56.10A")
    p.add_argument("--place", default="")
    p.add_argument("--staff", default="", help="codes of size, like 02,03,11: " + ", ".join("%s is %s" % x for x in STAFF.items()))
    for w in PAID:
        s.add_parser(w).add_argument("person")
    s.add_parser("budget")
    a = a.parse_args()
    if a.what == "budget":
        on, more = {k: n for k, n in market.limits().items() if k in PAID}, unsaid()
        for k, n in on.items():
            print("- %s: %d of %d credits used this month. The key is %s%s" % (PAID[k]["name"], spent(k), n, "here" if os.environ.get(PAID[k]["key"]) else "NOT here (%s)" % PAID[k]["key"], ". NOBODY HAS SAID YES to that many yet, so it does not work" if k in more else ""))
        print("The registers are free. The rest is off." if on else "Every paid provider is off, and the registers are free.")
    elif a.what in PAID:
        print(find(a.what, a.person))
    elif a.what == "count":
        n = france({"activite_principale": a.activity, "departement": a.place, "tranche_effectif_salarie": a.staff, "etat_administratif": "A", "per_page": 1})[1]
        print("%d companies that are open%s.%s" % (n, ", with activity %s%s%s" % (a.activity, " in " + a.place if a.place else "", " and size " + a.staff if a.staff else ""), " It stops counting at 10,000, so there are more. Ask by place" if n >= 10000 else ""))
        print("Write it in the segment with its source: Register of France, %s. It counts a kind of company, and not who needs what you sell." % today().isoformat())
    else:
        found, n = {"fr": lambda: france({"q": a.name, "departement": a.place, "per_page": 10}), "lei": lambda: lei(a.name), "vat": lambda: vat(a.name), "gb": lambda: britain(a.name)}[a.which]()
        for r in found:
            print("- %s %s, %s%s%s%s" % (r["id"], r["name"], r["place"] or "no place", ", %s people" % r["size"] if r["size"] else "", "" if r["open"] else ". CLOSED", ". They asked that nobody uses this to sell to them" if r["no"] else ""))
        print("%d in all." % n if n else "Nobody there with that name. Write it, so that nobody looks again: facts.py nothing <id> size --source register --by agent")
        if a.company and found:
            take = [r for r in found if r["id"] == a.take] if a.take else found
            if len(take) != 1:
                sys.exit("Which one is %s? Say it with --take <number>. A register has many companies with nearly the same name" % a.company)
            if take[0]["no"]:
                sys.exit("They asked the register that nobody uses their data to sell. Nothing was written")
            if not take[0]["size"]:
                sys.exit("The register does not say how many people work there. Nothing was written")
            if a.write:
                new, told = facts.put(a.company, "size", take[0]["size"], "published", take[0]["source"], "agent")
                print("Written, %s.%s" % (new, "".join(" " + t + "." for t in told)))
            else:
                print("It would write that %s people work at %s. With --write it does." % (take[0]["size"], a.company))


if __name__ == "__main__":
    main()
