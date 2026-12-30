#!/usr/bin/env python3
"""Who we sell to and how the market is divided, worked out from the files (playbooks/market.json, crm/).

  python3 scripts/market.py                            the whole picture: the profile, each segment, and what does not add up
  python3 scripts/market.py fit "Drumlahan"            one company against the profile, with the evidence of each condition
  python3 scripts/market.py fit [--write]              where the table says one tier and the evidence another. --write corrects the table
  python3 scripts/market.py learn                      who bought, who left and who did not, by each condition, with the numbers
  python3 scripts/market.py next [--n 10]              who to research next, what to find out, and why that one first
  python3 scripts/market.py people [--deals]           who is missing at each company, and the deals that hang on one person
  python3 scripts/market.py signals                    what happened to somebody lately, who has to act and until when
  python3 scripts/market.py alike [C0007]              companies like the best customers, with what they share
  python3 scripts/market.py where [rooms]              where to look for each segment: what gave good ones, and the dead ends
  python3 scripts/market.py count a.csv b.csv          how many there are, from how much two lists repeat. A list can be queue.csv:segment=arousa
  python3 scripts/market.py segments [rooms]           the segments, or who is in one

  python3 scripts/market.py criterion van kind=adds --by manolo --why "..." [--write]     change the profile. First it says who changes tier
  python3 scripts/market.py criterion alone --remove --by manolo --why "..." [--write]
  python3 scripts/market.py version --by manolo --why "..."      somebody changed the profile by hand: write down the version
  python3 scripts/market.py segment add "Bars" --in what --rule "size <= 5" [--say "..."]
  python3 scripts/market.py segment rename rooms "Inns" | merge often same "All" | split houses "Small" --rule "size <= 6" | remove six
  python3 scripts/market.py segment tag C0012 rooms    by hand, over the rule. With no-rooms it is taken out

A rule is like: type = restaurant; size >= 4; region has Arousa|Vigo; nights >= 10; decides = yes. Each ; is "and", each | is "or".
A condition is yes, no or unknown, and unknown is never a no.
"""
import argparse
import collections
import datetime
import functools
import json
import math
import re
import sys

import facts as facts_of
from common import Damaged, COMPANIES, DEALS, DO_NOT_CONTACT, FACTS, LOG, PEOPLE, SOURCES, closed, config, days_from_now, edit_row, edited, first_stage, lost, need_columns, parse, pipeline_of, plain, read, read_json, records, sales, table, talked_to, today, tokens, won, write

MARKET = "playbooks/market.json"
GONE = "Somebody who asked to be forgotten"
LISTS = ("types", "criteria", "tiers", "roles", "facts", "signals", "divisions", "segments", "contacts", "history")
LIMITS = "playbooks/limits.json"  # what each paid service may spend. engine.json has it in `settings`, so a change waits for a person
ABOUT = {"company": "The company", "now": "Why now", "people": "The people"}
KINDS = {"must": "It has to be true", "adds": "It puts it before others", "out": "It rules it out"}
EFFORT = {"one": "one by one", "few": "small groups", "many": "many at a time", "none": "nothing for now"}
WORKED_OUT = ("tier", "stage", "customer", "value", "signal", "touched", "answered", "days", "segments")
CONDITION = re.compile(r"\s*([A-Za-z_][\w-]*)\s*(>=|<=|!=|=|\bhasnt\b|\bhas\b|\bempty\b|\bknown\b)\s*(.*?)\s*$")
OVERLAP = 7  # under this many in both lists, an estimate from them moves too much with one name more or less. Our choice


def load(text=None):
    return {**{k: [] for k in LISTS}, **(read_json(MARKET, {}) if text is None else json.loads(text) if text.strip() else {})}


def limits(text=None):
    """{service: credits a month} of the ones that are switched on. A file that cannot be read switches nothing on."""
    try:
        d = json.loads(read(LIMITS) if text is None else text)
        return {x["id"]: x["month"] for x in d["providers"] if not wrong_limit(x) and x["month"]}
    except (ValueError, KeyError, TypeError):
        return {}


def wrong_limit(x):
    if not isinstance(x, dict) or not isinstance(x.get("id"), str) or not x["id"].strip():
        return "each one of providers has an id, like hunter"
    if not isinstance(x.get("month"), int) or isinstance(x["month"], bool) or x["month"] < 0:
        return "%s needs its credits for each month, a whole number" % x["id"]
    return ""


def wrong_limits(text):
    """What is wrong with limits.json, in sentences."""
    try:
        found = json.loads(text)["providers"]
        if not isinstance(found, list):
            raise TypeError
    except (ValueError, KeyError, TypeError):
        return ["%s has to be an object with a list called providers. Until then every paid service is off" % LIMITS]
    ids = [x.get("id") for x in found if isinstance(x, dict)]
    return ["%s: %s" % (LIMITS, w) for w in dict.fromkeys(filter(None, map(wrong_limit, found)))] + ["%s: %s is there twice" % (LIMITS, i) for i in sorted({str(i) for i in ids if ids.count(i) > 1})]


def conditions(rule):
    """[(field, operator, [values])] of a rule, or an error that says which piece cannot be read."""
    out = []
    for piece in filter(None, (p.strip() for p in (rule or "").split(";"))):
        m = CONDITION.match(piece)
        if not m or (m[2] in ("empty", "known")) == bool(m[3]) or (m[2] in (">=", "<=") and facts_of.number(m[3]) is None):
            raise ValueError("\"%s\" is not a condition. It is like size >= 4, or region has Arousa|Vigo" % piece)
        out.append((m[1], m[2], [v.strip() for v in m[3].split("|") if v.strip()]))
    return out


def holds(op, values, found):
    """Is a condition true for what was found? `found` is the list of values, or None when nobody knows."""
    if op == "empty":
        return found is None
    if op == "known":
        return found is not None
    if found is None:
        return None
    if op in (">=", "<="):
        numbers = [n for n in map(facts_of.number, found) if n is not None]
        limit = facts_of.number(values[0])
        return None if not numbers else any(n >= limit if op == ">=" else n <= limit for n in numbers)
    if op in ("has", "hasnt"):
        texts = [words(f) for f in found]
        return any(words(v) in t for v in values for t in texts if tokens(v)) == (op == "has")
    return any(plain(f).strip() == plain(v) for v in values for f in found) == (op == "=")


def words(text):
    return " %s " % " ".join(tokens(text))


def wrong(d, columns):
    """What is wrong with market.json, in sentences. web/src/lib/gtm/market.ts says the same."""
    out = []
    say = lambda t: out.append("%s: %s" % (MARKET, t))
    if not isinstance(d, dict):
        return ["%s has to be an object" % MARKET]
    d = {**{k: [] for k in LISTS}, **d}
    ids = {}
    for key in LISTS:
        found = d[key]
        if not isinstance(found, list) or (key != "types" and not all(isinstance(x, dict) for x in found)):
            say("%s has to be a list" % key)
            return out
        if key in ("types", "contacts", "history"):
            continue
        ids[key] = [x.get("id") for x in found]
        for n, x in enumerate(found):
            if not isinstance(x.get("id"), str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]*", x["id"]):
                say("%s has something with the id \"%s\". It has letters, numbers, - and _" % (key, x.get("id") or ""))
            elif x["id"] in ids[key][:n]:
                say("%s is twice in %s" % (x["id"], key))
            elif key != "tiers" and not str(x.get("name") or "").strip():
                say("%s has no name" % x["id"])
    for i in ids["facts"]:
        if i in ids["criteria"]:
            say("%s is a condition and a fact at the same time. Give one of them another id" % i)
    known = {*columns, *WORKED_OUT, *ids["facts"], *ids["criteria"]}
    for key, field in (("criteria", "read"), ("segments", "rule")):
        for x in d[key]:
            try:
                for name, _, _ in conditions(x.get(field)):
                    if name not in known:
                        say("%s asks for %s, which is not a column, a fact or a condition" % (x.get("id"), name))
                    elif name == "segments" or key == "criteria" and name in (*ids["criteria"], "tier"):
                        say("%s asks for %s, and that is worked out after it" % (x.get("id"), name))
            except ValueError as e:
                say("%s. %s" % (x.get("id"), e))
    for x in d["criteria"]:
        if x.get("kind") not in KINDS:
            say("%s has the kind \"%s\". It can be %s" % (x.get("id"), x.get("kind") or "", ", ".join(KINDS)))
        if x.get("about") not in ABOUT:
            say("%s is about \"%s\". It can be %s" % (x.get("id"), x.get("about") or "", ", ".join(ABOUT)))
    for x in d["tiers"]:
        if x.get("effort") not in EFFORT:
            say("%s has the effort \"%s\". It can be %s" % (x.get("id"), x.get("effort") or "", ", ".join(EFFORT)))
    if d["criteria"] and len(d["tiers"]) < 3:
        say("there have to be three tiers: all is true, something is pending, and ruled out")
    for x in d["facts"]:
        if x.get("of") not in ("company", "person"):
            say("%s is of \"%s\". A fact is of a company or of a person" % (x.get("id"), x.get("of") or ""))
        if not str(x.get("why") or "").strip():
            say("%s does not say what it is for. A field that nobody uses is not filled" % x.get("id"))
        for w in x.get("from") or []:
            if w not in facts_of.WAYS:
                say("%s looks in \"%s\". It can be %s" % (x.get("id"), w, ", ".join(facts_of.WAYS)))
    for x in d["segments"]:
        if x.get("by") not in ids["divisions"]:
            say("%s divides by \"%s\", which is not in divisions" % (x.get("id"), x.get("by") or ""))
        m = x.get("market")
        if m and not (isinstance(m, dict) and isinstance(m.get("n"), int) and str(m.get("how") or "").strip() and m.get("sure") in ("counted", "estimate")):
            say("%s says how many there are without saying how they were counted. It needs n, how, and sure (counted or estimate)" % x.get("id"))
    if not out and rules_of(d) != ((d["history"] or [{}])[-1].get("criteria") or {}):
        say("the profile changed and no version says why. python3 scripts/market.py version --by <who> --why \"...\"")
    return out


def problems():
    """For validate.py."""
    money = wrong_limits(read(LIMITS)) if read(LIMITS).strip() else []
    if not read(MARKET):
        return money
    try:
        d = read_json(MARKET, {})
    except Damaged as e:
        return money + [str(e)]
    fits = {f["id"] for f in config()["fits"]}
    out = money + wrong(d, known_columns())
    return out or ["%s: %s is a tier here, and it is not in the fits of the settings" % (MARKET, t["id"]) for t in d.get("tiers") or [] if t["id"] not in fits]


def rules_of(d):
    """The conditions in short, as each version keeps them."""
    return {c["id"]: " ".join(filter(None, (c.get("kind"), c.get("read")))) for c in d["criteria"]}


class World:
    """The CRM read once. Everything here goes over each table a fixed number of times, so 10,000 companies take seconds."""

    def __init__(self, market=None):
        self.market = market or load()
        self.companies = records(COMPANIES)
        self.row_of = {c["company_id"]: c for c in self.companies}
        self.facts = facts_of.Facts()
        self.criteria = {c["id"]: c for c in self.market["criteria"]}
        self.defs = {f["id"]: f for f in self.market["facts"]}
        self.columns = {f["column"].split(".")[1]: f for f in self.market["facts"] if (f.get("column") or "").startswith("companies.")}
        self.parsed = {("c", c["id"]): conditions(c.get("read")) for c in self.market["criteria"]}
        self.parsed.update({("s", s["id"]): conditions(s.get("rule")) for s in self.market["segments"]})
        self.by = {s["id"]: s for s in self.market["segments"]}
        self.won, self.lost, self.closed = won(), lost(), closed()
        self.first = {first_stage(p["id"]) for p in config()["pipelines"]}
        self.levels = [t["id"] for t in self.market["tiers"]]
        day = today().isoformat()
        self.never = {r["address"].strip().lower() for r in records(DO_NOT_CONTACT) if not r.get("until") or r["until"] > day}
        self.dead = {r["value"] for r in self.facts.rows if r["field"] == "receives" and r["sure"] == "nothing"}  # domains that receive no email
        self.kept, self.at = {}, {}

    # Each table is gone over the first time that somebody asks for it. The radar only asks for the log, and only when something happened.

    @functools.cached_property
    def people(self):
        out = collections.defaultdict(list)
        for p in records(PEOPLE):
            if p["name"] != GONE:  # whoever asked to be forgotten is nobody we know
                out[p["company_id"]].append(p)
        return out

    @functools.cached_property
    def deals(self):
        out, bring = collections.defaultdict(list), {}
        for d in records(DEALS):
            at = (d["stage"], d.get("pipeline"))
            if at not in bring:
                bring[at] = (pipeline_of(d) or {}).get("customers", True)
            if bring[at]:  # a partner who says yes has bought nothing
                out[d["company_id"]].append(d)
        return out

    @functools.cached_property
    def log(self):
        out = collections.defaultdict(list)
        for i in records(LOG):
            if i["direction"] != "draft":
                out[i["company_id"]].append(i)
        return out

    @functools.cached_property
    def limits(self):
        return limits()

    # ---- what is known ----

    def buyer(self, c):
        return not self.market["types"] or not c["type"] or c["type"] in self.market["types"]

    def bought(self, c):
        return any(d["stage"] in self.won for d in self.deals.get(c["company_id"], ()))

    def over(self, c):
        """It had deals and every one of them is lost."""
        here = self.deals.get(c["company_id"], ())
        return bool(here) and all(d["stage"] in self.lost for d in here)

    def signals(self, c):
        """What happened to them and is still fresh, the newest first."""
        days = {s["id"]: s.get("days") or 30 for s in self.market["signals"]}
        found = [r for r in self.facts.of.get((c["company_id"], "signal"), ()) if r["value"] in days and 0 <= (facts_of.age(r, self.facts.day) or 0) <= days[r["value"]]]
        return sorted(found, key=lambda r: (r["date"], r["fact_id"]), reverse=True)

    def value(self, c):
        """What they pay, or what is open, or what was lost. None if no deal has an amount."""
        here = [d for d in self.deals.get(c["company_id"], ()) if d["value_eur"]]
        pick = [d for d in here if d["stage"] in self.won] or [d for d in here if d["stage"] not in self.closed] or here
        return sum(float(d["value_eur"]) for d in pick) if pick else None

    def look(self, c, field):
        """(values or None, evidence or None) of a field of a rule."""
        i = c["company_id"]
        if field in self.criteria:
            state = next(x["state"] for x in self.judge(c) if x["id"] == field)
            return (None if state == "unknown" else [state]), None
        d = self.defs.get(field) or self.columns.get(field)
        if d:
            f = self.facts.now(i, d["id"], d.get("days") or 0, d.get("near") or 0, facts_of.cell_of(d, c))
            return (None if not f or f["stale"] or f["against"] or f["sure"] == "inferred" else [f["value"]]), f
        deals, log = self.deals.get(i, ()), self.log.get(i, ())
        if field == "signal":
            here = self.signals(c)
            return [r["value"] for r in here] or ["none"], {**self.facts.one(here[0]), "value": here[0]["quote"] or here[0]["value"]} if here else None
        if field == "tier":
            return [self.tier(c)] if self.tier(c) else None, None
        if field == "stage":
            return [d["stage"] for d in deals] or None, None
        if field == "customer":
            return ["yes" if self.bought(c) else "no"], None
        if field == "value":
            v = self.value(c)
            return None if v is None else ["%.0f" % v], None
        if field in ("touched", "answered"):
            return ["yes" if any(x["direction"] in (("out", "both") if field == "touched" else ("in", "both")) for x in log) else "no"], None
        if field == "days":
            last = max((x["date"] for x in log), default="")
            return [str(facts_of.age({"date": last}, self.facts.day))] if last else None, None
        v = c.get(field, "")
        return None if not v or facts_of.UNKNOWN.match(v) else [v], None

    def rule(self, c, key):
        """(True, False or None when nobody can tell, the evidence) of a rule for a company."""
        states, proof = [], []
        for field, op, values in self.parsed[key]:
            found, f = self.look(c, field)
            states.append(holds(op, values, found))
            if f:
                proof.append(f)
        return (None if not states else False if False in states else None if None in states else True), proof

    # ---- one company ----

    def judge(self, c):
        """Each condition with its state, its evidence and what to ask. Unknown is unknown and not a no."""
        i = c["company_id"]
        if i in self.kept:
            return self.kept[i]
        out = []
        for k in self.market["criteria"]:
            f = self.facts.now(i, k["id"], k.get("days") or 0)
            proof, state, why = [f] if f else [], "unknown", ""
            if f:
                state = "unknown" if f["stale"] or f["against"] or f["sure"] == "inferred" else f["value"]
            elif k.get("read"):
                yes, proof = self.rule(c, ("c", k["id"]))
                state = {True: "yes", False: "no", None: "unknown"}[yes]
                if state == "no" and k["kind"] == "adds" and not proof:
                    state = "unknown"  # nobody wrote that it happened, and that is not knowing that it did not
            if state == "unknown":
                bad = next((p for p in proof if p["against"] or p["stale"] or p["sure"] == "inferred"), None)
                why = "nobody has asked" if not bad else "two sources disagree" if bad["against"] else "too old" if bad["stale"] else "only deduced"
            out.append({"id": k["id"], "name": k["name"], "kind": k["kind"], "about": k["about"], "state": state, "why": why, "proof": proof, "ask": k.get("ask", "")})
        self.kept[i] = out
        return out

    def tier(self, c):
        """The first when all that has to be true is true, the last when one is false or something rules it out, the middle one if not. "" without a profile."""
        seen = self.judge(c)
        if len(self.levels) < 3 or not any(x["kind"] == "must" for x in seen) or not self.buyer(c):
            return ""
        if self.barred(c) or any(map(self.against, seen)):
            return self.levels[-1]
        return self.levels[0] if all(x["state"] == "yes" for x in seen if x["kind"] == "must") else self.levels[1]

    @staticmethod
    def against(x):
        """Does this condition rule a company out? A no about the people does not: we speak to the wrong one, and that changes."""
        return x["kind"] == "out" and x["state"] == "yes" or x["kind"] == "must" and x["state"] == "no" and x["about"] != "people"

    @staticmethod
    def pending(x):
        return x["kind"] == "must" and (x["state"] == "unknown" or x["state"] == "no" and x["about"] == "people")

    def because(self, c):
        """Why that tier, in a few words."""
        seen = self.judge(c)
        against = ["%s: %s" % (x["name"], x["state"]) for x in seen if self.against(x)]
        if self.barred(c) or against:
            return "; ".join((["They asked us not to write"] if self.barred(c) else []) + against)
        why = collections.defaultdict(list)
        for x in filter(self.pending, seen):
            why[x["why"] or "it is no today"].append(x["name"])
        return "; ".join("%s: %s" % (k[0].upper() + k[1:], ", ".join(v)) for k, v in why.items()) or "All that has to be true is true"

    def tags(self, c):
        return [t.strip() for t in (c.get("segments") or "").split(";") if t.strip()]

    def placed(self, c):
        """{division: ([segments], [the ones that nobody can tell yet])}. What a person says by hand goes before the rule."""
        if c["company_id"] in self.at:
            return self.at[c["company_id"]]
        hand, out = self.tags(c), {}
        if not self.buyer(c):
            return out
        for d in self.market["divisions"]:
            ours = [s for s in self.market["segments"] if s["by"] == d["id"]]
            tagged = [s["id"] for s in ours if s["id"] in hand]
            states = {} if tagged else {s["id"]: self.rule(c, ("s", s["id"]))[0] for s in ours if "no-" + s["id"] not in hand and s.get("rule")}
            out[d["id"]] = (tagged or [i for i, x in states.items() if x], [i for i, x in states.items() if x is None])
        self.at[c["company_id"]] = out
        return out

    def segments_of(self, c):
        return [i for yes, _ in self.placed(c).values() for i in yes]

    def missing(self, c):
        """(the roles nobody has, how many people we should know, how many we know)."""
        text = [words(p["role"]) for p in self.people.get(c["company_id"], ()) if not re.match(r"former\b", p["role"], re.I)]
        gone = [r for r in self.market["roles"] if not any(words(w) in t for w in r.get("words") or [] for t in text)]
        size = self.look(c, "size")[0]
        n = facts_of.number(size[0]) if size else None
        want = next((x["people"] for x in self.market["contacts"] if n is not None and (not x.get("upto") or n <= x["upto"])), 1)
        return gone, want, len(text)

    def needed(self, c):
        """The roles that somebody has to have by now: some before the first message, others when a deal is going."""
        return [r for r in self.missing(c)[0] if r.get("need") == "first" or r.get("need") == "deal" and self.going(c)]

    def going(self, c):
        """Its deals that are open and past the first stage."""
        return [d for d in self.deals.get(c["company_id"], ()) if d["stage"] not in self.closed and d["stage"] not in self.first]

    def barred(self, c):
        """Everybody we know there asked us not to write, or the whole company did."""
        mails = [p["email"].lower() for p in self.people.get(c["company_id"], ()) if p["email"]]
        return bool(mails) and all(m in self.never or m.split("@")[-1] in self.never for m in mails)

    def before_writing(self, company, person, email, segment=""):
        """[(level, text)]: what a message needs and we do not know, or know badly. For campaign.py and its screen."""
        c = self.row_of.get(company)
        if not c:
            return []
        out, email = [], email.strip().lower()
        p = next((x for x in self.people.get(company, ()) if x["person_id"] == person or email and not person and x["email"].lower() == email), None)
        for d in self.market["facts"]:
            if not d.get("stop") or d["of"] == "person" and not p:
                continue
            what = d["name"][0].lower() + d["name"][1:]
            f = self.facts.now(p["person_id"] if d["of"] == "person" else company, d["id"], d.get("days") or 0, d.get("near") or 0, facts_of.cell_of(d, p if d["of"] == "person" else c))
            if d["id"] == "email" and (not email or f and f["value"].lower() != email):
                continue  # an address that somebody typed in the row is what they say it is
            if not f:
                if d["id"] != "email":
                    out.append(("block", "nobody knows this, and a message needs it: %s" % what))
            elif f["sure"] in facts_of.GUESS:
                out.append(("block", "the %s is a guess (%s). A person has to know it before: facts.py accept %s --by <who>" % (what, f["source"], f["id"])))
            elif f["against"]:
                out.append(("block", "two sources disagree about this: %s" % what))
            elif f["sure"] == "accepted":
                out.append(("warn", "the %s is a guess (%s), and somebody said yes to it" % (what, f["source"])))
        if email.split("@")[-1] in self.dead:
            out.append(("block", "their domain receives no email"))
        if self.levels and self.tier(c) == self.levels[-1] and not self.barred(c):  # crm/do-not-contact.csv says that by itself
            out.append(("block", "the profile rules them out. %s" % self.because(c)))
        if segment in self.by and segment not in self.segments_of(c):
            out.append(("warn", "this campaign is for %s, and nothing says that they are one" % self.by[segment]["name"]))
        return out

    def reopened(self, c):
        """The lost deal and the signal that came after it, if something changed since then."""
        gone = max(self.deals.get(c["company_id"], ()), key=lambda d: d.get("closed") or "", default=None) if self.over(c) else None
        after = [s for s in self.signals(c) if gone and s["date"] > (gone.get("closed") or "")]
        return (gone, after[0]) if after else None

    # ---- all of them ----

    def queue(self):
        """The companies worth some work: with a deal that is going first, then by tier. Who bought, who is out, who said no and who asked not to be written to are not here."""
        order = {t: n for n, t in enumerate(self.levels)}
        out = [c for c in self.companies if self.buyer(c) and not self.barred(c) and not self.bought(c) and (not self.levels or self.tier(c) != self.levels[-1]) and (not self.over(c) or self.reopened(c))]
        return sorted(out, key=lambda c: (not self.going(c), order.get(self.tier(c), 9), c["company_id"]))

    def doubts(self):
        """[(id, name, company id, definition, fact)] of all that disagrees or is too old."""
        if not self.facts.of:
            return []
        defs, out = facts_of.definitions(self.market), []
        rows = dict(self.row_of)
        rows.update({p["person_id"]: p for ps in self.people.values() for p in ps})
        for who, field in self.facts.of:
            d, row = defs.get(field), rows.get(who)
            if d and row and field != "signal":
                f = self.facts.now(who, field, d.get("days") or 0, d.get("near") or 0, facts_of.cell_of(d, row))
                if f and (f["against"] or f["stale"]):
                    out.append((who, row["name"], row["company_id"], d, f))
        return out

    def coverage(self):
        """(one row for each segment, who is in none of the first division, who is in two that contradict). Only companies that could buy."""
        rows = {s["id"]: {"id": s["id"], "name": s["name"], "by": s["by"], "say": s.get("say", ""), "market": s.get("market"), "companies": [], "maybe": 0, "best": 0,
                          "touched": 0, "answered": 0, "open": 0, "won": 0, "money": 0.0} for s in self.market["segments"]}
        main = next((d["id"] for d in self.market["divisions"] if d.get("main")), "")
        none, two = [], []
        for c in filter(self.buyer, self.companies):
            deals, log = self.deals.get(c["company_id"], ()), self.log.get(c["company_id"], ())
            for division, (yes, maybe) in self.placed(c).items():
                if division == main and not yes:
                    none.append(c)
                if len(yes) > 1:
                    two.append((c, yes))
                for s in maybe:
                    rows[s]["maybe"] += 1
                for s in yes:
                    r = rows[s]
                    r["companies"].append(c["company_id"])
                    r["best"] += self.tier(c) == (self.levels or [None])[0]
                    r["touched"] += any(x["direction"] in ("out", "both") for x in log)
                    r["answered"] += any(x["direction"] in ("in", "both") for x in log)
                    r["open"] += any(d["stage"] not in self.closed for d in deals)
                    r["won"] += self.bought(c)
                    r["money"] += sum(float(d["value_eur"] or 0) for d in deals if d["stage"] in self.won)
        return list(rows.values()), none, two

    def next(self):
        """[{company, ask, about, why}], the ones where an hour changes most at the top."""
        thin = {r["id"] for r in self.coverage()[0] if r["market"] and len(r["companies"]) * 10 < r["market"]["n"]}
        names, out = {s["id"]: s["name"] for s in self.market["signals"]}, []
        for c in self.queue():
            seen, again = self.judge(c), self.reopened(c)
            asks, need, signals = [x for x in seen if self.pending(x)], self.needed(c), self.signals(c)
            if not asks and not need and not again:
                continue
            why = []
            if again:
                why.append((0, "it was lost (%s), and since then: %s" % (again[0].get("lost_kind") or again[0]["lost_reason"], names[again[1]["value"]].lower())))
            elif signals:
                why.append((0, "%s on %s" % (names[signals[0]["value"]].lower(), signals[0]["date"])))
            if self.going(c):
                why.append((1, "a deal is going" + (", %s" % money(self.value(c)) if self.value(c) else "")))
            if len(asks) == 1:
                why.append((2, "one question away from %s" % self.levels[0]))
            if any(x["kind"] == "adds" and x["state"] == "yes" and x["about"] == "people" for x in seen):
                why.append((3, "somebody they trust told them"))
            if set(self.segments_of(c)) & thin:
                why.append((4, "we have few of that segment"))
            out.append({"company": c, "ask": asks[0]["ask"] if asks else "Who %s there?" % need[0]["name"].lower() if need else "Is it still a no?",
                        "about": "%s, %s" % (asks[0]["name"], asks[0]["why"] or "no") if asks else "nobody we know %s" % need[0]["name"].lower() if need else "what changed",
                        "why": [t for _, t in why], "place": [n for n, _ in why] or [9], "asks": len(asks)})
        return sorted(out, key=lambda x: (x["place"] + [9], x["asks"], -(self.value(x["company"]) or 0), x["company"]["company_id"]))

    def check(self):
        """What a person should look at: two sources that disagree, and a deal with somebody that the profile does not back. scripts/crm.py check and the app say the same."""
        out = []
        for who, name, company, d, f in self.doubts():
            if f["against"]:
                other = f["against"][0]
                out.append({"id": f["id"] or other["fact_id"], "company_id": company, "kind": "fact", "text": "%s, %s: %s says %s and %s says %s" % (name, d["name"][0].lower() + d["name"][1:], f["source"], f["value"], other["source"], other["value"])})
        for c in self.companies:
            tier = self.going(c) and self.tier(c)
            if tier and tier != c["fit"]:
                out.append({"id": c["company_id"], "company_id": c["company_id"], "kind": "fit", "text": "%s is %s in the table and the evidence says %s. %s" % (c["name"], c["fit"] or "nothing", tier, self.because(c))})
        return out


# ---- changing it ----

def money(v):
    return "%s %s" % ("{:,.0f}".format(v), config()["currency"])


def copy(d):
    return json.loads(json.dumps(d))


def moves(old, new):
    """[(company, tier before, tier now)] between two profiles, with what we know today."""
    was, now = World(old), World(new)
    return [(c, was.tier(c), now.tier(c)) for c in now.companies if was.tier(c) != now.tier(c)]


def back_to(d, version):
    """The profile as it was in a version, with the words of today."""
    known, then = {c["id"]: c for c in d["criteria"]}, []
    for i, rule in version["criteria"].items():
        kind, _, how = rule.partition(" ")
        then.append({**known.get(i, {"id": i, "name": i, "about": "company"}), "kind": kind, "read": how})
    return {**d, "criteria": then}


def known_columns():
    return table(COMPANIES)[0] + ["segments"]


def save(d):
    """Writes it only if it is right."""
    from settings import write_json
    bad = wrong(d, known_columns())
    if bad:
        sys.exit("Nothing was changed.\n" + "\n".join("- " + w for w in bad))
    write(MARKET, write_json(read(MARKET), d))


def told(changes):
    return ", ".join("%s to %s" % (c["company_id"], t or "none") for c, _, t in changes[:12]) + (" and %d more" % (len(changes) - 12) if len(changes) > 12 else "")


def differs(old, new):
    """What changed between two sets of conditions, in words."""
    return ". ".join([*("%s is new, %s" % (i, new[i]) for i in new if i not in old), *("%s is gone" % i for i in old if i not in new),
                      *("%s was %s and is %s" % (i, old[i], new[i]) for i in new if i in old and old[i] != new[i])])


def new_version(d, before, by, why):
    if by not in {p["id"] for p in config()["people"]}:
        sys.exit("%s is not in brain.json. A person changes the profile, with their name in --by" % by)
    last = d["history"][-1] if d["history"] else {"version": 0, "criteria": {}}
    changes = moves(before, d)
    d["history"] = d["history"] + [{"version": last["version"] + 1, "date": today().isoformat(), "by": by, "changed": differs(last["criteria"], rules_of(d)) or "Only the words",
                                    "why": why, "moved": told(changes), "criteria": rules_of(d)}]
    return changes


def change_criterion(world, a):
    d = copy(world.market)
    found = next((c for c in d["criteria"] if c["id"] == a.id), None)
    if a.remove:
        d["criteria"].remove(found or sys.exit("There is no condition %s" % a.id))
    else:
        if not found:
            found = {"id": a.id, "name": a.id.replace("_", " ").capitalize(), "about": "company", "kind": "must"}
            d["criteria"].append(found)
        for pair in a.values:
            key, eq, value = pair.partition("=")
            if not eq or key not in ("name", "about", "kind", "means", "counts", "not", "ask", "read", "days"):
                sys.exit("\"%s\" is not something of a condition. They are name, about, kind, means, counts, not, ask, read, days" % pair)
            found[key] = int(value) if key == "days" and value.isdigit() else value
    bad = [w for w in wrong(d, known_columns()) if "no version says why" not in w]
    if bad:
        sys.exit("\n".join(bad))
    changes = new_version(d, world.market, a.by, a.why)
    print("Version %d. %s." % (d["history"][-1]["version"], d["history"][-1]["changed"]))
    for c, before, now in changes[:30]:
        print("  %s %s: %s to %s" % (c["company_id"], c["name"], before or "none", now or "none"))
    print("  %d of %d change tier." % (len(changes), len(world.companies)) if changes else "  Nobody changes tier.")
    if a.write:
        save(d)
        print("Written. The table does not change by itself: market.py fit --write")
    else:
        print("Nothing was written. With --write it is.")


def opposite(rule):
    """The rule for everybody else, of a rule with one condition. "" if it has more."""
    found = conditions(rule)
    if len(found) != 1:
        return ""
    field, op, values = found[0]
    other = {"=": "!=", "!=": "=", "has": "hasnt", "hasnt": "has", "empty": "known", "known": "empty"}.get(op)
    if other:
        return " ".join(filter(None, (field, other, "|".join(values))))
    n = facts_of.number(values[0])
    return "%s %s %d" % (field, "<=" if op == ">=" else ">=", n - 1 if op == ">=" else n + 1) if n == int(n) else ""


def joined(a, b):
    """One rule for two that differ in the values of one condition. "" if it is not that simple, and then a person writes it."""
    x, y = conditions(a), conditions(b)
    if x == y:
        return a
    mine, theirs = [c for c in x if c not in y], [c for c in y if c not in x]
    text = lambda found: "; ".join(" ".join(filter(None, (f, o, "|".join(v)))) for f, o, v in found)
    if len(mine) == 1 and len(theirs) == 1 and len(x) > 1 and opposite(text(mine)) == text(theirs):
        return text([c for c in x if c in y])  # the two halves of one that was divided
    if len(mine) != 1 or len(theirs) != 1 or mine[0][0] != theirs[0][0]:
        return ""
    (field, op, values), (_, other, more) = mine[0], theirs[0]
    both = [c for c in x if c in y]
    if op == other and op in ("=", "has"):
        both.append((field, op, list(dict.fromkeys(values + more))))
    elif {op, other} == {">=", "<="}:
        both.append((field, "known", []))
    else:
        return ""
    return text(both)


def change_segment(world, a):
    from settings import new_id
    d, act, said = copy(world.market), a.act, a.words
    if len(said) < {"rename": 2, "merge": 2, "split": 2, "tag": 2}.get(act, 1):
        sys.exit("segment %s needs more. market.py --help has an example of each" % act)
    ids = {s["id"]: s for s in d["segments"]}
    find = lambda i: ids.get(i) or next((s for s in d["segments"] if s["name"].lower() == i.lower()), None) or sys.exit("There is no segment %s. There are %s" % (i, ", ".join(ids) or "none"))
    taken = [*ids, *(x["id"] for x in d["criteria"] + d["facts"])]
    retag = None
    if act == "tag":
        c, off = one(world, said[0]), said[1].startswith("no-") and said[1] not in ids
        s = find(said[1][3:] if off else said[1])
        need_columns(COMPANIES, ["segments"])
        near = {x["id"] for x in d["segments"] if x["by"] == s["by"]}
        keep = [t for t in world.tags(c) if t not in (s["id"], "no-" + s["id"]) and (off or t not in near)]
        edit_row(COMPANIES, c["company_id"], {"segments": ";".join(keep + [("no-" if off else "") + s["id"]])})
        print("%s %s is %s %s, by hand." % (c["company_id"], c["name"], "out of" if off else "in", s["name"]))
        return
    if act == "add":
        by = a.by or next((x["id"] for x in d["divisions"] if x.get("main")), "")
        d["segments"].append({"id": new_id(said[0], taken), "name": said[0], "by": by, "rule": a.rule, "say": a.say})
    elif act == "rename":
        find(said[0])["name"] = said[1]
    elif act == "remove":
        gone = find(said[0])
        d["segments"].remove(gone)
        retag = (gone["id"], "")
    elif act == "merge":
        first, second = find(said[0]), find(said[1])
        if first["by"] != second["by"] or first is second:
            sys.exit("%s and %s divide the market in different ways, so they cannot be one" % (first["name"], second["name"]))
        first["rule"] = a.rule or joined(first["rule"], second["rule"]) or sys.exit("These two rules do not join by themselves. Write the new one with --rule. They are \"%s\" and \"%s\"" % (first["rule"], second["rule"]))
        first["name"] = said[2] if len(said) > 2 else "%s and %s" % (first["name"], second["name"][0].lower() + second["name"][1:])
        first["say"] = a.say or first.get("say", "")
        x, y = first.pop("market", None), second.get("market")
        if x and y:
            first["market"] = {**x, "n": x["n"] + y["n"], "how": "%s. %s" % (x["how"].rstrip("."), y["how"]), "sure": "estimate" if "estimate" in (x["sure"], y["sure"]) else "counted"}
        d["segments"].remove(second)
        retag = (second["id"], first["id"])
    elif act == "split":
        old = find(said[0])
        try:
            rest = opposite(a.rule) if a.rule else ""
        except ValueError:
            rest = ""
        if not rest:
            sys.exit("Split by one condition with --rule, like \"size <= 6\", so that the rest is clear")
        d["segments"].insert(d["segments"].index(old) + 1, {"id": new_id(said[1], taken), "name": said[1], "by": old["by"], "rule": "; ".join(filter(None, (old["rule"], a.rule))), "say": a.say})
        old["rule"] = "; ".join(filter(None, (old["rule"], rest)))
        old.pop("market", None)  # the count was of the two together
    save(d)
    if retag and "segments" in parse(read(COMPANIES))[0]:
        change = lambda t: {retag[0]: retag[1], "no-" + retag[0]: retag[1] and "no-" + retag[1]}.get(t, t)
        text, n = edited(COMPANIES, lambda r: {"segments": ";".join(dict.fromkeys(filter(None, map(change, r["segments"].split(";")))))} if {retag[0], "no-" + retag[0]} & set(r["segments"].split(";")) else None)
        if n:
            write(COMPANIES, text)
    print("Done. The segments now:")
    segments(World())


# ---- how many there are ----

def names_in(spec):
    """The companies of a list, each one once: {bare name}. The list can be a part of a file, like queue.csv:segment=arousa."""
    scrape = facts_of.tool("scrape")
    path, _, part = spec.partition(".csv:")
    path += ".csv" if part else ""
    text = read(path)
    if not text:
        try:
            with open(path, encoding="utf-8-sig", newline="") as f:
                text = f.read()
        except OSError:
            sys.exit("There is no list %s" % path)
    header, rows = parse(text)
    column = next((c for c in ("name", "company") if c in header and (c != "name" or "company" not in header)), None) or sys.exit("%s needs a column called name or company" % path)
    key, _, value = part.partition("=")
    rows = [dict(zip(header, r)) for r in rows]
    return {scrape.bare(r[column]) for r in rows if not part or plain(r.get(key, "")) == plain(value)} - {""}


def estimate(a, b, both):
    """(how many there are, from, to) out of two lists and how many names repeat. The estimator of Chapman, with the usual range of its variance."""
    n = (a + 1) * (b + 1) / (both + 1) - 1
    spread = 1.959964 * math.sqrt((a + 1) * (b + 1) * (a - both) * (b - both) / ((both + 1) ** 2 * (both + 2)))
    return int(n), max(a + b - both, int(n - spread)), int(n + spread)


def count(specs):
    if len(specs) != 2:
        sys.exit("It takes two lists, made by different people or from different places")
    x, y = map(names_in, specs)
    both = len(x & y)
    seen = len(x | y)
    print("%d in the first, %d in the second, %d in both. Seen so far: %d different." % (len(x), len(y), both, seen))
    if both < OVERLAP:
        print("TOO LITTLE IN COMMON to say how many there are. It takes %d in both, and there %s %d.%s" % (OVERLAP, "is" if both == 1 else "are", both,
              " What can be said: there are many more than these %d, or each list looks at another part of the market." % seen))
        return
    n, low, high = estimate(len(x), len(y), both)
    print("There are about %d, between %d and %d. We know %d%% of them." % (n, low, high, round(100 * seen / n)))
    print("It is true if the two lists do not come from each other. If they do, there are more than it says.")


# ---- saying it ----

STATE = {"yes": "YES    ", "no": "NO     ", "unknown": "PENDING"}


def about(world, c):
    out = ["%s %s, %s. The evidence says %s and the table says %s." % (c["company_id"], c["name"], c["type"] or "no type", world.tier(c) or "nothing", c["fit"] or "nothing")]
    if not world.buyer(c):
        return out[:1] + ["Those do not buy. Their worth is what they bring: sources.py introduced"]
    for x in world.judge(c):
        if x["kind"] == "must" or x["state"] != "unknown":
            out.append("  %s %s%s. %s" % (STATE[x["state"]], x["name"], {"must": "", "adds": " (adds)", "out": " (rules out)"}[x["kind"]],
                                          ". ".join(filter(None, (x["why"][:1].upper() + x["why"][1:], "; ".join(facts_of.shown(p) for p in x["proof"]))))))
    pending = next(filter(world.pending, world.judge(c)), None)
    if pending and world.tier(c) != world.levels[-1]:
        out.append("  Ask: %s" % pending["ask"])
    out.append("  Segments: %s" % (", ".join(world.by[i]["name"] for i in world.segments_of(c)) or "none"))
    gone, want, have = world.missing(c)
    if world.market["roles"]:
        out.append("  People: %d known%s%s" % (have, ", and with that size we want %d" % want if have < want else "", ". Not known: who %s" % ", ".join(r["name"].lower() for r in gone) if gone else ""))
    step = next((t for t in world.market["tiers"] if t["id"] == world.tier(c)), None)
    return out + (["  With %s: %s. Not: %s" % (step["id"], step.get("does", ""), step.get("not", ""))] if step else [])


def best(world):
    """(how many are in the first tier, how many could buy). Whoever says how many fit takes it from here, and `best` in web/src/lib/gtm/market.ts counts the same."""
    buyers = [c for c in world.companies if world.buyer(c)]
    return sum(bool(world.levels) and world.tier(c) == world.levels[0] for c in buyers), len(buyers)


def off(world):
    """[(company, its tier)] where the table does not say what the evidence says. A company that said no keeps what it had."""
    return [(c, world.tier(c)) for c in world.companies if world.tier(c) and world.tier(c) != c["fit"] and not world.over(c)]


def short(c, world=None):
    """One company in two lines, for crm.py show: what the evidence says, what is pending and who is not known. [] without a profile."""
    world = world or World()
    if not world.criteria or not world.buyer(c):
        return []
    tier, gone = world.tier(c), [r["name"].lower() for r in world.needed(c)]
    out = [] if world.bought(c) else ["  %s%s. %s%s" % ("Fit: " if tier == c["fit"] else "BY THE EVIDENCE IT IS ", tier, world.because(c), ". Nobody we know there %s" % " or ".join(gone) if gone else "")]
    names = {s["id"]: s["name"] for s in world.market["signals"]}
    return out + ["  %s, %s (%s)" % (names[r["value"]], r["date"], r["source"]) for r in world.signals(c)[:2]]


def hanging(world):
    """The open deals past the first stage where one person has talked to us, or nobody. Every page that says how many deals hang on one person takes them from here, and `hanging` in web/src/lib/gtm/market.ts counts the same."""
    return [d for d in sales() if d["stage"] not in world.closed | world.first and len(talked_to(world.log.get(d["company_id"], ()))) < 2]


def picture(world):
    d = world.market
    if not d["criteria"]:
        print("There is no profile of a good customer yet. The skill `market` makes the first one from three real customers, or from three you would like to have.")
        print("%d companies are in the CRM." % len(world.companies))
        return
    last = d["history"][-1]
    print("WHO WE SELL TO, version %s of %s. %s" % (last["version"], last["date"], last["changed"]))
    for kind in KINDS:
        print("  %s: %s" % (KINDS[kind], "; ".join(c["name"] for c in d["criteria"] if c["kind"] == kind) or "nothing"))
    buyers = [c for c in world.companies if world.buyer(c)]
    n = collections.Counter(world.tier(c) for c in buyers)
    print("  %d companies could buy: %s" % (len(buyers), ", ".join("%d %s, %s" % (n[t["id"]], t["id"], EFFORT[t["effort"]]) for t in d["tiers"])))
    segments(world)
    one_only = hanging(world)
    print("\nTO LOOK AT\n  Tiers that the evidence does not back: %d. market.py fit\n  Facts where two sources disagree: %d. facts.py conflicts" % (len(off(world)), sum(bool(f["against"]) for *_, f in world.doubts())))
    print("  Deals that hang on one person: %d, %s. market.py people --deals" % (len(one_only), money(worth(one_only))))


def segments(world):
    rows, none, two = world.coverage()
    for d in world.market["divisions"]:
        here = [r for r in rows if r["by"] == d["id"]]
        if here:
            print("\n%-28s %9s %5s %5s %8s %9s %5s %4s %8s" % (d["name"].upper(), "there are", "have", (world.levels or ["best"])[0], "touched", "answered", "open", "won", "money"))
        for r in here:
            m = r["market"]
            print("  %-26s %9s %5d %5d %8d %9d %5d %4d %8s%s" % (r["name"][:26], ("~%d" if m["sure"] == "estimate" else "%d") % m["n"] if m else "?", len(r["companies"]), r["best"], r["touched"],
                                                                r["answered"], r["open"], r["won"], "{:,.0f}".format(r["money"]) if r["money"] else "", "   and %d that nobody can tell" % r["maybe"] if r["maybe"] else ""))
    if none:
        print("\nIn no segment: " + ", ".join("%s %s" % (c["company_id"], c["name"]) for c in none[:8]) + (" and %d more" % (len(none) - 8) if len(none) > 8 else ""))
    for r in rows:
        if r["market"] and len(r["companies"]) > r["market"]["n"]:
            print("Count again: we have %d in %s and only %d were counted" % (len(r["companies"]), r["name"], r["market"]["n"]))
    for c, yes in two[:8]:
        print("In two that contradict: %s %s is in %s. Choose one: market.py segment tag %s %s" % (c["company_id"], c["name"], " and ".join(world.by[i]["name"] for i in yes), c["company_id"], yes[0]))


def groups(world):
    """{"bought", "left", "lost"}: the companies whose story has an end."""
    out = {"bought": [], "left": [], "lost": []}
    for c in filter(world.buyer, world.companies):
        key = "left" if world.facts.now(c["company_id"], "left") else "bought" if world.bought(c) else "lost" if world.over(c) else ""
        if key:
            out[key].append(c)
    return out


def learn(world):
    from works import ENOUGH
    who = groups(world)
    others = who["left"] + who["lost"]
    print("Bought %d, left %d, lost %d." % tuple(len(who[k]) for k in ("bought", "left", "lost")))
    if min(len(who["bought"]), len(others)) < ENOUGH:
        print("TOO FEW TO CONCLUDE. It takes %d on each side. Until then it is a list of cases to read one by one, and the profile is what we believe." % ENOUGH)
    for name in who:
        for c in who[name]:
            deals = world.deals.get(c["company_id"], [])
            ours = next((d for d in deals if d["stage"] in world.won and d["opened"] and d.get("closed")), None)
            text = "%s%s" % (money(world.value(c) or 0), ", in %d days" % (facts_of.age({"date": ours["opened"]}) - facts_of.age({"date": ours["closed"]})) if ours else "") if name == "bought" else (
                world.facts.now(c["company_id"], "left")["value"] if name == "left" else "; ".join(filter(None, (d["lost_reason"] for d in deals))))
            print("  %-7s %s %s: %s" % (name, c["company_id"], c["name"], text))
    if not who["bought"] and not others:
        print("Nobody has bought and nobody has said no. Ask three people who have the problem, and write the profile as something to prove.")
        return
    print("\n%-36s %-22s %s" % ("yes, no, nobody knows", "bought", "the others"))
    unknown = 0
    for k in world.market["criteria"]:
        cells = []
        for side in (who["bought"], others):
            n = collections.Counter(next(x["state"] for x in world.judge(c) if x["id"] == k["id"]) for c in side)
            cells.append("%d, %d, %d" % (n["yes"], n["no"], n["unknown"]))
            unknown += n["unknown"] if side is who["bought"] and k["kind"] == "must" else 0
        print("  %-34s %-22s %s" % (k["name"], *cells))
    if unknown:
        print("\n%d answers are missing about customers who pay us. They cost one question each: ask them first." % unknown)
    odd = [c for c in who["bought"] if any(map(world.against, world.judge(c)))]
    for c in odd:
        print("%s pays us and the profile rules it out (%s). One of the two is wrong. Read that case first." % (c["name"], world.because(c)))
    paid = [world.value(c) for c in who["bought"] if world.value(c)]
    if paid:
        import statistics
        print("A customer pays %s in the middle, from %s to %s." % (money(statistics.median(paid)), money(min(paid)), money(max(paid))))


def signals(world):
    """What happened, who acts, until when, and if somebody did."""
    rows, kinds = [], {s["id"]: s for s in world.market["signals"]}
    some = {who for who, field in world.facts.of if field == "signal"}
    for c in world.companies if some else ():
        if c["company_id"] not in some:
            continue
        for r in world.signals(c):
            s = kinds[r["value"]]
            until = (datetime.date.fromisoformat(r["date"]) + datetime.timedelta(days=s.get("within") or 7)).isoformat()
            did = min((x["date"] for x in world.log.get(c["company_id"], ()) if x["direction"] in ("out", "both") and x["date"] > r["date"]), default="")
            rows.append((c, s, r, until, did))
    return sorted(rows, key=lambda x: (bool(x[4]), x[3], x[0]["company_id"]))


def waiting(owner=None, days=3):
    """The lines of the radar: what happened to somebody and nobody has done anything about, the late ones first."""
    if not any(r["field"] == "signal" for r in records(FACTS)):
        return []
    last = days_from_now(days).isoformat()
    return ["- %s | %s %s: %s, %s. %s (%s)" % (until, c["company_id"], c["name"], s["name"][0].lower() + s["name"][1:], r["date"], ("Say: " + s["say"]) if s.get("say") else "Decide what we say", r["fact_id"])
            for c, s, r, until, did in signals(World()) if not did and until <= last and (not owner or not s.get("who") or s["who"] == owner)][:5]


def traits(world, c):
    """What another company can share with this one."""
    out = {("segment", world.by[i]["name"]) for i in world.segments_of(c) if world.by[i]["by"] != "moment"}
    out |= {(k, c[k]) for k in ("country", "region") if c[k]} | {("name", "brought by " + i) for i in re.findall(r"C\d{4,}", c["source"])}
    size = world.look(c, "size")[0]
    return out, facts_of.number(size[0]) if size else None


def alike(world, ref=""):
    """(the best customers, [(company, the one it looks like, what they share)]). The best are the three that pay most and have not left."""
    bought = [c for c in world.companies if world.bought(c) and not world.facts.now(c["company_id"], "left")]
    if ref and not any(c["company_id"] == ref for c in world.companies):
        sys.exit("There is no company %s. Look for it with crm.py find" % ref)
    if ref and not any(c["company_id"] == ref for c in bought):
        sys.exit("%s has not bought anything that it still has, so it is not one to look like" % ref)
    models = [c for c in bought if c["company_id"] == ref] if ref else sorted(bought, key=lambda c: -(world.value(c) or 0))[:3]
    of, out = {m["company_id"]: traits(world, m) for m in models}, []
    for c in world.queue():
        mine, size = traits(world, c)
        best = None
        for m in models:
            theirs, other = of[m["company_id"]]
            both = sorted(v for _, v in mine & theirs) + (["%d people and %d" % (size, other)] if size and other and abs(size - other) <= 0.35 * max(size, other) else [])
            if len(both) >= 2 and (not best or len(both) > len(best[1])):
                best = (m, both)
        if best:
            out.append((c, *best))
    return models, sorted(out, key=lambda x: (-len(x[2]), x[0]["company_id"]))


def places(world, segment=""):
    """(what gave good ones, the dead ends, what nobody tried) of the ledger of places. Each: (row, its companies, how many are of the best tier, won)."""
    from sources import matches
    good, dead, untried = [], [], []
    for r in records(SOURCES):
        mine = [c for c in world.companies if r["match"] and matches(r["match"], c["source"]) and (not segment or segment in world.segments_of(c))]
        row = (r, mine, sum(world.tier(c) == world.levels[0] for c in mine) if world.levels else 0, sum(map(world.bought, mine)))
        named = [s.strip() for s in (r.get("segment") or "").split(";") if s.strip()]
        if segment and named and segment not in named:
            continue
        if r["verdict"] == "not-tried":
            untried.append(row)
        elif r["verdict"] == "never" or r["kept"] == "0":
            dead.append(row)
        elif mine or named or not segment:
            good.append(row)
    return sorted(good, key=lambda x: (-x[3], -x[2] / max(1.0, float(x[0]["minutes"] or 60)), -len(x[1]))), dead, untried


def one(world, said):
    from common import named
    found = [c for c in world.companies if c["company_id"] == said] if re.fullmatch(r"C\d{4,}", said) else named(said)[0]
    if len(found) != 1:
        sys.exit("%s. %s" % ("Several companies fit" if found else "No company is called that", ", ".join("%s %s" % (c["company_id"], c["name"]) for c in found[:8]) or "Look for it with crm.py find"))
    return found[0]


def show_fit(world, save_it):
    if not world.criteria:
        sys.exit("There is no profile yet, so there is nothing to compare with. The skill `market` makes the first one.")
    differ = off(world)
    for c, t in differ[:40]:
        print("- %s %s: the table says %s and the evidence %s. %s%s" % (c["company_id"], c["name"], c["fit"] or "nothing", t, world.because(c), ". It buys already, so ask when you see them" if world.bought(c) else ""))
    if save_it and differ:
        to = {c["company_id"]: t for c, t in differ if not world.bought(c)}
        write(COMPANIES, edited(COMPANIES, lambda r: {"fit": to[r["company_id"]]} if r["company_id"] in to else None)[0])
        print("%d changed in the table. The ones that buy stay as they are." % len(to))
    else:
        print("%d differ. With --write, the table takes what the evidence says." % len(differ) if differ else "The table says the same as the evidence.")


def worth(rows):
    return sum(float(d["value_eur"] or 0) for d in rows)


def show_people(world, only_deals):
    n, on_one = 0, collections.defaultdict(list)
    for d in hanging(world):
        on_one[d["company_id"]].append(d)
    for c in world.companies:
        risk = on_one.get(c["company_id"])
        if not risk and (not world.buyer(c) or only_deals and not world.going(c) or world.barred(c) or world.over(c)):
            continue
        gone, want, have = world.missing(c)
        need = [r["name"].lower() for r in world.needed(c)] if world.buyer(c) else []
        if need or have < want or risk:
            n += 1
            if n <= 40:
                print("- %s %s: %d known, %d talked to us%s%s%s" % (c["company_id"], c["name"], have, len(talked_to(world.log.get(c["company_id"], ()))), ", want %d" % want if have < want else "", ". Not known: who %s" % " or ".join(need) if need else "",
                                                  ". RISK, %s hang on one person" % money(worth(risk)) if risk else ""))
    print("%d companies with somebody missing." % n if n else "Nobody is missing where it matters.")


def show_places(world, segment):
    good, dead, untried = places(world, segment)
    for r, mine, best, bought in good:
        print("- %s %s, %s. Kept %s of %s, %d here now, %d of the best tier, %d bought. %s minutes%s" % (
            r["source_id"], r["name"], r["date"], r["kept"] or "?", r["found"] or "?", len(mine), best, bought, r["minutes"] or "?",
            ". Again from %s" % r["again_on"] if r["again_on"] else ". It gave what it had" if r["verdict"] == "once" else ""))
    for r, *_ in untried:
        print("- NOT TRIED %s. %s" % (r["name"], r["notes"]))
    if dead:
        print("DEAD ENDS, do not repeat them: " + ". ".join("%s (%s, kept %s of %s)" % (r["name"], r["date"], r["kept"] or 0, r["found"] or 0) for r, *_ in dead))
    if not good and not dead and not untried:
        print("No place is written down yet. playbooks/prospecting.md has where to begin on the first day, free.")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="what")
    p = s.add_parser("fit")
    p.add_argument("company", nargs="?")
    p.add_argument("--write", action="store_true")
    s.add_parser("learn")
    s.add_parser("signals")
    s.add_parser("next").add_argument("--n", type=int, default=10)
    s.add_parser("people").add_argument("--deals", action="store_true")
    s.add_parser("alike").add_argument("company", nargs="?", default="")
    s.add_parser("where").add_argument("segment", nargs="?", default="")
    s.add_parser("segments").add_argument("segment", nargs="?", default="")
    s.add_parser("count").add_argument("lists", nargs="+")
    p = s.add_parser("segment")
    p.add_argument("act", choices=("add", "rename", "merge", "split", "remove", "tag"))
    p.add_argument("words", nargs="+")
    for flag in ("--rule", "--say"):
        p.add_argument(flag, default="")
    p.add_argument("--in", dest="by", default="")
    p = s.add_parser("criterion")
    p.add_argument("id")
    p.add_argument("values", nargs="*")
    p.add_argument("--remove", action="store_true")
    p.add_argument("--write", action="store_true")
    for x in (p, s.add_parser("version")):
        x.add_argument("--by", required=True)
        x.add_argument("--why", required=True)
    a = a.parse_args()
    if a.what == "count":
        return count(a.lists)
    world = World()
    if a.what is None:
        picture(world)
    elif a.what == "fit" and a.company:
        print("\n".join(about(world, one(world, a.company))))
    elif a.what == "fit":
        show_fit(world, a.write)
    elif a.what == "learn":
        learn(world)
    elif a.what == "next":
        rows = world.next()
        for n, x in enumerate(rows[:a.n], 1):
            print("%d. %s %s. %s (%s)%s" % (n, x["company"]["company_id"], x["company"]["name"], x["ask"], x["about"], ". First because %s" % ", ".join(x["why"]) if x["why"] else ""))
        print("%d in all." % len(rows) if rows else "Nobody. Either all who are worth it have their answers, or there is no profile yet.")
    elif a.what == "people":
        show_people(world, a.deals)
    elif a.what == "signals":
        rows = signals(world)
        for c, kind, r, until, did in rows[:40]:
            state = "done on %s" % did if did else "%s, %s until %s" % ("LATE" if until < today().isoformat() else "to do", kind.get("who") or "nobody decided who", until)
            print("- %s %s: %s, %s (%s). %s%s" % (c["company_id"], c["name"], kind["name"].lower(), r["date"], r["source"], state[0].upper() + state[1:], ". Say: %s" % kind["say"] if kind.get("say") and not did else ""))
        print("%d in all. Does one of them bring more answers than the rest? works.py compare \"answered signal=<which>\"" % len(rows) if rows else "Nothing is written lately. The skill `signals` goes and looks.")
    elif a.what == "alike":
        models, rows = alike(world, a.company)
        if not models:
            sys.exit("Nobody has bought yet, so there is nobody to look like. Use the profile: market.py next")
        print("The best customers: %s" % ", ".join("%s %s (%s)" % (m["company_id"], m["name"], money(world.value(m) or 0)) for m in models))
        for c, m, both in rows[:15]:
            print("- %s %s, %s, is like %s: %s" % (c["company_id"], c["name"], world.tier(c) or "no tier", m["name"], ", ".join(both)))
        print("%d in the CRM. For new ones, look where the best came from: market.py where" % len(rows) if rows else "Nobody in the CRM shares two things with them.")
    elif a.what == "where":
        show_places(world, a.segment)
    elif a.what == "segments" and a.segment:
        x = next((x for x in world.market["segments"] if a.segment.lower() in (x["id"], x["name"].lower())), None) or sys.exit("There is no segment %s" % a.segment)
        here = [c for c in world.companies if world.buyer(c) and x["id"] in world.segments_of(c)]
        print("%s: %s\nWe say: %s" % (x["name"], x.get("rule") or "only by hand", x.get("say") or "nothing decided"))
        if x.get("market"):
            print("There are %d, %s. %s (%s, %s)" % (x["market"]["n"], x["market"]["sure"], x["market"]["how"], x["market"].get("source", ""), x["market"].get("on", "")))
        print("\n".join("- %s %s, %s%s" % (c["company_id"], c["name"], world.tier(c) or "no tier", ", by hand" if x["id"] in world.tags(c) else "") for c in here[:60]) or "Nobody yet.")
    elif a.what == "segments":
        segments(world)
    elif a.what == "segment":
        change_segment(world, a)
    elif a.what == "criterion":
        change_criterion(world, a)
    elif a.what == "version":
        d = copy(world.market)
        if d["history"] and rules_of(d) == d["history"][-1]["criteria"]:
            sys.exit("The profile is the same as in version %s." % d["history"][-1]["version"])
        changes = new_version(d, back_to(d, d["history"][-1]) if d["history"] else {**d, "criteria": []}, a.by, a.why)
        save(d)
        print("Version %d. %s. %s" % (d["history"][-1]["version"], d["history"][-1]["changed"], "Change tier: %s" % told(changes) if changes else "Nobody changes tier."))


if __name__ == "__main__":
    main()
